import { Download, Lock, Pencil } from "lucide-react"
import { useState } from "react"
import { Button, Card, Field } from "@/components/ui"
import { useToast } from "@/components/toast"
import { api, apiBlob } from "@/lib/api"
import { saveFile } from "@/lib/native"
import type { ConfidentialDTO, FileDTO } from "@shared/substitutions/types"
import { FileDropzone, OrderFiles } from "./Files"
import { DefinitionList } from "./ui"
import { useInvalidateSubstitutions } from "./queries"

/**
 * Dane poufne zlecenia: sygnatura, strony, instrukcja i pliki.
 * Zlecający może je uzupełniać także po wyborze zastępcy; wybrany zastępca tylko czyta.
 */
export function ConfidentialSection({
  orderId,
  numer,
  data,
  files,
  editable,
  note,
  powerOfAttorney,
}: {
  orderId: string
  numer: string | null
  data: ConfidentialDTO
  files: FileDTO[]
  editable: boolean
  note: string
  /** Nazwa wzoru do pobrania, np. „Wzór pełnomocnictwa substytucyjnego”; brak — bez przycisku. */
  powerOfAttorney?: string | null
}) {
  const toast = useToast()
  const invalidate = useInvalidateSubstitutions()
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState<ConfidentialDTO>(data)
  const [busy, setBusy] = useState(false)
  const [downloading, setDownloading] = useState(false)

  const save = async () => {
    setBusy(true)
    try {
      const result = await api<{ message: string }>(`/api/substitutions/${orderId}`, { method: "PATCH", body: { poufne: draft } })
      toast.success(result.message)
      setEditing(false)
      void invalidate()
    } catch (e) {
      toast.error(e)
    } finally {
      setBusy(false)
    }
  }

  const downloadTemplate = async () => {
    setDownloading(true)
    try {
      const blob = await apiBlob(`/api/substitutions/${orderId}/power-of-attorney`)
      await saveFile(blob, `wzor-${numer ?? orderId}.doc`)
    } catch (e) {
      toast.error(e)
    } finally {
      setDownloading(false)
    }
  }

  const empty = <span className="text-muted-foreground">nie podano</span>

  return (
    <Card className="space-y-4 border-secondary/50 bg-secondary/5">
      <div className="flex items-center gap-2">
        <Lock className="size-3.5 text-secondary" aria-hidden />
        <h3 className="text-[11px] font-bold uppercase tracking-wider text-secondary">Dane poufne</h3>
        {editable && !editing && (
          <button
            type="button"
            onClick={() => {
              setDraft(data)
              setEditing(true)
            }}
            className="ml-auto inline-flex min-h-9 items-center gap-1 text-[13px] font-semibold text-primary"
          >
            <Pencil className="size-3.5" aria-hidden />
            Uzupełnij
          </button>
        )}
      </div>

      {editing ? (
        <div className="space-y-3.5">
          <Field label="Sygnatura akt">
            {(p) => <input {...p} value={draft.sygnatura} maxLength={100} onChange={(e) => setDraft({ ...draft, sygnatura: e.target.value })} className="field" />}
          </Field>
          <Field label="Strony">
            {(p) => <input {...p} value={draft.strony} maxLength={500} onChange={(e) => setDraft({ ...draft, strony: e.target.value })} className="field" />}
          </Field>
          <Field label="Instrukcja dla zastępcy">
            {(p) => (
              <textarea
                {...p}
                rows={4}
                maxLength={4000}
                value={draft.instrukcja}
                onChange={(e) => setDraft({ ...draft, instrukcja: e.target.value })}
                className="field min-h-28"
              />
            )}
          </Field>
          <div className="grid grid-cols-2 gap-2">
            <Button variant="outline" onClick={() => setEditing(false)} disabled={busy}>
              Anuluj
            </Button>
            <Button onClick={save} loading={busy}>
              Zapisz
            </Button>
          </div>
        </div>
      ) : (
        <>
          <DefinitionList
            items={[
              ["Sygnatura", data.sygnatura || empty],
              ["Strony", data.strony || empty],
            ]}
          />
          {data.instrukcja && (
            <div className="whitespace-pre-line rounded-lg border-l-[3px] border-secondary bg-card px-3 py-2.5 text-[13.5px] text-foreground/80">
              {data.instrukcja}
            </div>
          )}
        </>
      )}

      <OrderFiles orderId={orderId} files={files} canDelete={editable} onDeleted={() => void invalidate()} />
      {editable && (
        <FileDropzone ensureOrderId={async () => orderId} onUploaded={() => void invalidate()} label={<>Dodaj dokument albo <b className="text-primary">pełnomocnictwo</b></>} />
      )}

      <p className="text-xs text-muted-foreground">{note}</p>
      {powerOfAttorney && (
        <Button variant="ghost" size="sm" onClick={downloadTemplate} loading={downloading} className="justify-start px-0">
          {!downloading && <Download className="size-4" aria-hidden />}
          {powerOfAttorney}
        </Button>
      )}
    </Card>
  )
}
