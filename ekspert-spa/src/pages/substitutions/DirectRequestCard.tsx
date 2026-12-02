import { Check, CircleCheck, Clock, Hourglass, X } from "lucide-react"
import { useState } from "react"
import { Link } from "react-router-dom"
import { Button, cn } from "@/components/ui"
import { useToast } from "@/components/toast"
import { api } from "@/lib/api"
import { plural } from "@/lib/format"
import { zl } from "@shared/substitutions/client"
import { czynnoscLabel } from "@shared/substitutions/constants"
import type { DirectRequestDTO } from "@shared/substitutions/types"
import { formatTermin } from "@shared/substitutions/time"
import { Countdown, Pill } from "./ui"
import { SUBSTITUTIONS_PATH, useInvalidateSubstitutions } from "./queries"

export type RequestAnswer = "TAK" | "NIE"

/**
 * Zapytanie „czy możesz mnie zastąpić” od konkretnego prawnika — nad giełdą,
 * z licznikiem na odpowiedź. Po odpowiedzi karta zostaje z potwierdzeniem.
 */
export function DirectRequestCard({
  request,
  answer,
  onAnswered,
}: {
  request: DirectRequestDTO
  answer?: RequestAnswer
  onAnswered: (answer: RequestAnswer) => void
}) {
  const toast = useToast()
  const invalidate = useInvalidateSubstitutions()
  const [busy, setBusy] = useState<RequestAnswer | null>(null)
  const term = formatTermin(request.termin, request.terminMaGodzine, request.terminDoUstalenia)

  const respond = async (decyzja: RequestAnswer) => {
    setBusy(decyzja)
    try {
      const result = await api<{ message: string }>(`/api/substitutions/${request.id}/actions`, {
        method: "POST",
        body: { action: "respond", decyzja },
      })
      toast.success(result.message)
      onAnswered(decyzja)
      void invalidate()
    } catch (error) {
      toast.error(error)
    } finally {
      setBusy(null)
    }
  }

  if (answer) {
    const accepted = answer === "TAK"
    return (
      <div
        className={cn(
          "flex items-center gap-3.5 rounded-2xl border p-4",
          accepted ? "border-primary/60 bg-primary/5" : "border-border/40 bg-card"
        )}
      >
        <div
          className={cn(
            "grid size-11 shrink-0 place-items-center rounded-xl",
            accepted ? "bg-primary/15 text-primary" : "bg-muted text-muted-foreground"
          )}
        >
          {accepted ? <CircleCheck className="size-5" aria-hidden /> : <X className="size-5" aria-hidden />}
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-[15px] font-semibold">
            {accepted
              ? `Potwierdzone. Zastępstwo dla: ${request.zlecajacy.nazwa}, ${term}.`
              : `Odmówiłeś. ${request.zlecajacy.nazwa} dostał(a) informację.`}
          </p>
          <p className="text-[13px] text-muted-foreground">
            {accepted ? "Dane sprawy i dokumenty są już w „Przyjętych”." : "Zlecenie trafiło na giełdę dla innych."}
          </p>
          {accepted && (
            <Link to={`${SUBSTITUTIONS_PATH}/przyjete`} className="mt-2 inline-block text-sm font-medium text-primary underline-offset-2 hover:underline">
              Przejdź do przyjętych
            </Link>
          )}
        </div>
      </div>
    )
  }

  return (
    <div className="space-y-3.5 rounded-2xl border border-secondary/50 bg-secondary/10 p-4">
      <div className="flex items-start gap-3">
        <div className="grid size-11 shrink-0 place-items-center rounded-xl bg-secondary/15 text-secondary">
          <Hourglass className="size-5" aria-hidden />
        </div>
        <div className="min-w-0">
          <Pill className="mb-1 bg-secondary text-secondary-foreground">Zapytanie do Ciebie</Pill>
          <p className="text-[15px] font-semibold leading-snug">{request.zlecajacy.nazwa} prosi Cię o zastępstwo</p>
        </div>
      </div>

      <p className="text-[13px] text-foreground/80">
        {[
          request.tytul,
          czynnoscLabel(request.czynnosc),
          [request.miejsce, request.wydzial].filter(Boolean).join(", "),
          term,
          `${zl(request.stawka)} netto${request.fakturaVat ? ", faktura VAT" : ""}`,
        ]
          .filter(Boolean)
          .join(" · ")}
      </p>

      <p className="text-xs text-muted-foreground">
        {request.wspolpraca > 0 ? `Współpracowaliście już ${request.wspolpraca} ${plural(request.wspolpraca, "raz", "razy", "razy")}. ` : ""}
        Jeśli nie odpowiesz, zlecenie po czasie trafi na giełdę.
      </p>

      <p className="inline-flex items-center gap-1.5 text-[12.5px] font-semibold text-secondary">
        <Clock className="size-3.5" aria-hidden />
        Na odpowiedź: <Countdown to={request.zapytanieWazneDo} />
      </p>

      <div className="grid grid-cols-2 gap-2">
        <Button variant="outline" size="sm" onClick={() => respond("NIE")} loading={busy === "NIE"} disabled={!!busy}>
          Nie tym razem
        </Button>
        <Button size="sm" onClick={() => respond("TAK")} loading={busy === "TAK"} disabled={!!busy}>
          {busy !== "TAK" && <Check className="size-4" aria-hidden />}
          Jestem dostępny
        </Button>
      </div>
    </div>
  )
}
