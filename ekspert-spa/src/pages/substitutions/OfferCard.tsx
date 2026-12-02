import { Check, Mail, Star, UserRound } from "lucide-react"
import { useState } from "react"
import { Button, cn } from "@/components/ui"
import { API_URL } from "@/lib/api"
import { openExternal } from "@/lib/native"
import { zl } from "@shared/substitutions/client"
import type { OfferDTO, PersonCardDTO } from "@shared/substitutions/types"
import { Pill, PersonMeta, SubAvatar } from "./ui"

/** Karta zgłoszenia w szczegółach zlecenia. */
export function OfferCard({
  offer,
  state,
  onChoose,
  busy,
}: {
  offer: Pick<OfferDTO, "stawka" | "fakturaVat" | "notatka" | "email"> & { osoba: PersonCardDTO }
  state?: "wybrana" | "zgaszona"
  onChoose?: () => void
  busy?: boolean
}) {
  const person = offer.osoba
  return (
    <div
      className={cn(
        "rounded-2xl border p-4 transition-all",
        state === "wybrana" ? "border-primary bg-primary/10" : "border-border/40 bg-card",
        state === "zgaszona" && "opacity-50"
      )}
    >
      <div className="flex items-start gap-3">
        <SubAvatar inicjaly={person.inicjaly} kolor={person.kolor} />
        <div className="min-w-0 flex-1">
          <b className="block break-words text-[15px]">{person.nazwa}</b>
          {person.rola === "APLIKANT" && <Pill className="mt-1 border border-border/70 text-foreground/80">upoważnienie, nie substytucja</Pill>}
          <div className="mt-1.5">
            <PersonMeta osoba={person} compact />
          </div>
        </div>
        <div className="shrink-0 text-right">
          <b className="text-xl tabular-nums">{zl(offer.stawka)}</b>
          <div className="text-xs text-muted-foreground">netto{offer.fakturaVat ? ", faktura VAT" : ", bez faktury"}</div>
        </div>
      </div>

      {offer.notatka && (
        <div className="mt-3 rounded-lg border-l-[3px] border-border bg-muted/40 px-3 py-2.5 text-[13.5px] text-foreground/80">{offer.notatka}</div>
      )}

      <div className="mt-3 flex flex-wrap items-center gap-1 border-t border-border/40 pt-2.5">
        {state === "wybrana" && (
          <Pill className="mr-auto bg-primary text-primary-foreground">
            <Check className="size-3" aria-hidden />
            Wybrany
          </Pill>
        )}
        <button
          type="button"
          onClick={() => void openExternal(`${API_URL}/ekspert/${person.slug}`)}
          className="inline-flex min-h-10 items-center gap-1.5 rounded-lg px-2.5 text-[13px] font-medium text-muted-foreground active:bg-muted"
        >
          <UserRound className="size-3.5" aria-hidden />
          Profil
        </button>
        {offer.email && (
          <a href={`mailto:${offer.email}`} className="inline-flex min-h-10 items-center gap-1.5 rounded-lg px-2.5 text-[13px] font-medium text-muted-foreground active:bg-muted">
            <Mail className="size-3.5" aria-hidden />
            Napisz
          </a>
        )}
        {onChoose && (
          <Button size="sm" className="ml-auto min-h-10" onClick={onChoose} loading={busy} disabled={busy}>
            Wybieram
          </Button>
        )}
      </div>
    </div>
  )
}

/** Ocena 1–5 gwiazdkami; bez `onChange` tylko pokazuje wynik. */
export function StarRating({ value, onChange, disabled }: { value: number; onChange?: (v: number) => void; disabled?: boolean }) {
  const [hover, setHover] = useState(0)
  const shown = hover || value
  const interactive = !!onChange && !disabled
  return (
    <div className="flex gap-1" onMouseLeave={() => setHover(0)}>
      {[1, 2, 3, 4, 5].map((n) => (
        <button
          key={n}
          type="button"
          aria-label={`${n} na 5`}
          disabled={!interactive}
          onMouseEnter={() => interactive && setHover(n)}
          onClick={() => onChange?.(n)}
          className={cn("min-h-11 min-w-9 p-0.5", n <= shown ? "text-secondary" : "text-border", !interactive && "cursor-default")}
        >
          <Star className={cn("size-7", n <= shown && "fill-current")} aria-hidden />
        </button>
      ))}
    </div>
  )
}
