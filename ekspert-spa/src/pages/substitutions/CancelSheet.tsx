import { Loader2 } from "lucide-react"
import { useState } from "react"
import { Sheet } from "@/components/Sheet"
import { useToast } from "@/components/toast"
import { Button, Field } from "@/components/ui"
import { api } from "@/lib/api"
import { useInvalidateSubstitutions } from "./queries"

export interface CancelTarget {
  id: string
  numer: string | null
  hasSubstitute: boolean
}

/** Anulowanie zlecenia: pyta o powód i powiadamia zgłoszonych oraz wybranego zastępcę. */
export function CancelSheet({ order, onClose, onDone }: { order: CancelTarget | null; onClose: () => void; onDone?: () => void }) {
  return (
    <Sheet open={!!order} title={`Anulować zlecenie${order?.numer ? ` ${order.numer}` : ""}?`} onClose={onClose}>
      {order && <CancelForm key={order.id} order={order} onClose={onClose} onDone={onDone} />}
    </Sheet>
  )
}

function CancelForm({ order, onClose, onDone }: { order: CancelTarget; onClose: () => void; onDone?: () => void }) {
  const toast = useToast()
  const invalidate = useInvalidateSubstitutions()
  const [reason, setReason] = useState("")
  const [busy, setBusy] = useState(false)

  const submit = async () => {
    if (reason.trim().length < 3) {
      toast.error(new Error("Podaj powód anulowania."))
      return
    }
    setBusy(true)
    try {
      const result = await api<{ message: string }>(`/api/substitutions/${order.id}/actions`, {
        method: "POST",
        body: { action: "cancel", powod: reason.trim() },
      })
      toast.success(result.message)
      void invalidate()
      onDone?.()
      onClose()
    } catch (e) {
      toast.error(e)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground">
        {order.hasSubstitute
          ? "Wybrany zastępca dostanie maila (a przy terminie do 24 h także SMS), że nie musi się stawiać."
          : "Wszyscy zgłoszeni dostaną informację, że zlecenie jest nieaktualne."}
      </p>
      <Field label="Powód *">
        {(p) => (
          <textarea
            {...p}
            rows={3}
            maxLength={500}
            placeholder="Np. klient cofnął zlecenie, termin zdjęty z wokandy."
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            className="field min-h-24"
          />
        )}
      </Field>
      <div className="grid grid-cols-2 gap-2">
        <Button variant="outline" onClick={onClose} disabled={busy}>
          Zostaw aktywne
        </Button>
        <Button variant="danger" onClick={submit} disabled={busy}>
          {busy && <Loader2 className="size-4 animate-spin" aria-hidden />}
          Anuluj zlecenie
        </Button>
      </div>
    </div>
  )
}
