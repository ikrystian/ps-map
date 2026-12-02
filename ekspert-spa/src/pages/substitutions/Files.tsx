import { FileText, Loader2, Trash2, Upload } from "lucide-react"
import { useRef, useState, type ReactNode } from "react"
import { useToast } from "@/components/toast"
import { IconButton, cn } from "@/components/ui"
import { api, apiBlob } from "@/lib/api"
import { saveFile } from "@/lib/native"
import { fileSize } from "@shared/substitutions/client"
import { MAX_FILE_MB } from "@shared/substitutions/constants"
import type { FileDTO } from "@shared/substitutions/types"

const ACCEPT = ".pdf,.doc,.docx,.jpg,.jpeg,.png"

const KIND_LABELS: Record<string, string> = {
  PELNOMOCNICTWO: "pełnomocnictwo",
  RAPORT: "załącznik raportu",
}

const filePath = (orderId: string, fileId: string) => `/api/substitutions/${orderId}/files/${fileId}`

/** Lista plików zlecenia. Pobranie idzie przez API z tokenem, a plik trafia do systemu (zapis albo udostępnienie). */
export function OrderFiles({
  orderId,
  files,
  canDelete = false,
  onDeleted,
}: {
  orderId: string
  files: FileDTO[]
  canDelete?: boolean
  onDeleted?: (fileId: string) => void
}) {
  const toast = useToast()
  const [busy, setBusy] = useState<string | null>(null)

  const download = async (file: FileDTO) => {
    setBusy(file.id)
    try {
      await saveFile(await apiBlob(filePath(orderId, file.id)), file.nazwa)
    } catch (e) {
      toast.error(e)
    } finally {
      setBusy(null)
    }
  }

  const remove = async (file: FileDTO) => {
    setBusy(file.id)
    try {
      await api(filePath(orderId, file.id), { method: "DELETE" })
      onDeleted?.(file.id)
    } catch (e) {
      toast.error(e)
    } finally {
      setBusy(null)
    }
  }

  if (files.length === 0) return null

  return (
    <ul className="mt-2.5 space-y-2">
      {files.map((file) => (
        <li key={file.id} className="flex items-center gap-2.5 rounded-xl border border-border/50 bg-card px-3 py-2.5 text-[13.5px]">
          <FileText className="size-4 shrink-0 text-muted-foreground" aria-hidden />
          <button
            type="button"
            onClick={() => void download(file)}
            disabled={busy === file.id}
            className="min-w-0 flex-1 truncate text-left font-medium active:text-primary"
          >
            {file.nazwa}
            <span className="block text-xs font-normal text-muted-foreground">
              {KIND_LABELS[file.rodzaj] ? `${KIND_LABELS[file.rodzaj]} · ` : ""}
              {fileSize(file.rozmiar)}
            </span>
          </button>
          {busy === file.id && <Loader2 className="size-4 shrink-0 animate-spin text-primary" aria-hidden />}
          {canDelete && file.mojPlik && (
            <IconButton label="Usuń plik" onClick={() => void remove(file)} disabled={busy === file.id} className="size-9 text-muted-foreground">
              <Trash2 className="size-4" aria-hidden />
            </IconButton>
          )}
        </li>
      ))}
    </ul>
  )
}

/**
 * Pole „wybierz pliki”. `ensureOrderId` pozwala kreatorowi zapisać szkic,
 * zanim trafi do niego pierwszy plik.
 */
export function FileDropzone({
  ensureOrderId,
  rodzaj = "DOKUMENT",
  onUploaded,
  hint = `PDF, DOCX, JPG do ${MAX_FILE_MB} MB.`,
  label,
  disabled = false,
}: {
  ensureOrderId: () => Promise<string>
  rodzaj?: "DOKUMENT" | "PELNOMOCNICTWO" | "RAPORT"
  onUploaded: (file: FileDTO) => void
  hint?: string
  label?: ReactNode
  disabled?: boolean
}) {
  const toast = useToast()
  const inputRef = useRef<HTMLInputElement>(null)
  const [uploading, setUploading] = useState(false)

  const upload = async (list: FileList | null) => {
    if (!list || list.length === 0) return
    setUploading(true)
    try {
      const orderId = await ensureOrderId()
      for (const file of Array.from(list)) {
        if (file.size > MAX_FILE_MB * 1024 * 1024) {
          toast.error(new Error(`${file.name}: plik jest większy niż ${MAX_FILE_MB} MB`))
          continue
        }
        const form = new FormData()
        form.append("file", file)
        form.append("rodzaj", rodzaj)
        try {
          onUploaded(await api<FileDTO>(`/api/substitutions/${orderId}/files`, { method: "POST", formData: form }))
        } catch (e) {
          toast.error(new Error(`${file.name}: ${e instanceof Error ? e.message : "nie udało się dodać pliku"}`))
        }
      }
    } catch (e) {
      toast.error(e)
    } finally {
      setUploading(false)
      if (inputRef.current) inputRef.current.value = ""
    }
  }

  return (
    <button
      type="button"
      disabled={disabled || uploading}
      onClick={() => inputRef.current?.click()}
      className={cn(
        "flex min-h-20 w-full flex-col items-center justify-center gap-1 rounded-xl border-[1.5px] border-dashed border-border/70 bg-background/30 px-4 py-4 text-center text-[13.5px] text-muted-foreground transition-colors active:bg-muted/50 disabled:opacity-60"
      )}
    >
      <input ref={inputRef} type="file" multiple accept={ACCEPT} className="hidden" onChange={(e) => void upload(e.target.files)} />
      {uploading ? <Loader2 className="size-5 animate-spin text-primary" aria-hidden /> : <Upload className="size-5" aria-hidden />}
      <span>
        {label ?? (
          <>
            Dodaj plik <b className="text-primary">z telefonu</b>
          </>
        )}
      </span>
      {hint && <span className="text-xs">{hint}</span>}
    </button>
  )
}
