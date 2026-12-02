import { Check, CircleCheck, Clock, Info, Lock, Send, User } from "lucide-react"
import { useState } from "react"
import { Link } from "react-router-dom"
import { Button, Card, Field, cn } from "@/components/ui"
import { Sheet } from "@/components/Sheet"
import { useToast } from "@/components/toast"
import { api } from "@/lib/api"
import { normalizeInteger, formatOffersCount, plural } from "@/lib/format"
import { zl } from "@shared/substitutions/client"
import {
  KOGO_FULL,
  SELECTION_MODE_LABELS,
  czynnoscLabel,
  dziedzinaLabel,
  ktoryTerminText,
  rolaLabel,
  whoList,
} from "@shared/substitutions/constants"
import { formatTermin } from "@shared/substitutions/time"
import type { MarketOrderDTO } from "@shared/substitutions/types"
import { Countdown, DefinitionList, IdBadge, InfoBox, RemotePill, SectionLabel, SubAvatar, UrgentPill } from "./ui"
import { SUBSTITUTIONS_PATH, useInvalidateSubstitutions } from "./queries"

interface MarketOrderSheetProps {
  order: MarketOrderDTO | null
  onClose: () => void
  /** Aplikant przed upływem 6 miesięcy aplikacji tylko ogląda. */
  canTake: boolean
}

/** Arkusz zlecenia z giełdy: szczegóły publiczne, zlecający i formularz oferty. */
export function MarketOrderSheet({ order, onClose, canTake }: MarketOrderSheetProps) {
  return (
    <Sheet open={!!order} title={order?.tytul ?? "Zlecenie"} onClose={onClose}>
      {order && <MarketOrderBody key={order.id} order={order} canTake={canTake} onClose={onClose} />}
    </Sheet>
  )
}

function MarketOrderBody({ order, canTake, onClose }: { order: MarketOrderDTO; canTake: boolean; onClose: () => void }) {
  const term = formatTermin(order.termin, order.terminMaGodzine, order.terminDoUstalenia)

  return (
    <div className="space-y-5">
      <div>
        <div className="flex flex-wrap items-center gap-2">
          <IdBadge numer={order.numer} />
          {order.pilne && <UrgentPill />}
          {order.typMiejsca === "ZDALNIE" && <RemotePill />}
        </div>
        <p className="mt-2 inline-flex items-center gap-1.5 text-[12.5px] font-semibold text-secondary">
          <Clock className="size-3.5" aria-hidden />
          {order.przyjmujeOferty ? (
            <>
              Oferty przyjmowane jeszcze: <Countdown to={order.ofertyDo} />
            </>
          ) : (
            "Zlecenie nie przyjmuje już ofert"
          )}
        </p>
      </div>

      <DefinitionList
        items={[
          ["Czynność", [czynnoscLabel(order.czynnosc), ktoryTerminText(order.ktoryTermin)].filter(Boolean).join(", ")],
          ["Miejsce", [order.miejsce, order.wydzial].filter(Boolean).join(", ")],
          ["Termin", term],
          ["Dziedzina", dziedzinaLabel(order.dziedzina)],
          ["Rola zastępcy", rolaLabel(order.rolaZastepcy)],
          ["Kogo szuka", whoList(order).map((r) => KOGO_FULL[r]).join(", ")],
          [
            "Wynagrodzenie",
            `${order.stawka ? `${zl(order.stawka)} netto` : "czeka na propozycje"}${order.fakturaVat ? ", faktura VAT" : ", bez faktury"}`,
          ],
          ["Oferty", `${formatOffersCount(order.liczbaOfert)} · ${SELECTION_MODE_LABELS[order.trybWyboru].long}`],
        ]}
      />

      {order.opis && (
        <>
          <SectionLabel icon={Info} className="mt-0">
            Opis
          </SectionLabel>
          <p className="whitespace-pre-line text-[13.5px] text-foreground/80">{order.opis}</p>
        </>
      )}

      <InfoBox variant="lock" icon={Lock}>
        Sygnaturę, dane stron i dokumenty zobaczysz, gdy zlecający Cię wybierze. Tak chronimy tajemnicę zawodową.
      </InfoBox>

      <div>
        <SectionLabel icon={User} className="mt-0">
          Zlecający
        </SectionLabel>
        <div className="flex items-center gap-3">
          <SubAvatar inicjaly={order.zlecajacy.inicjaly} kolor={order.zlecajacy.kolor} />
          <div className="min-w-0">
            <p className="font-semibold">{order.zlecajacy.nazwa}</p>
            <p className="text-xs text-muted-foreground">
              {[
                order.zlecajacy.miasto,
                order.zlecajacy.zweryfikowany ? "zweryfikowany" : null,
                `${order.zlecajacy.zlecenia} ${plural(order.zlecajacy.zlecenia, "zlecenie", "zlecenia", "zleceń")}, ${order.zlecajacy.anulowane} ${plural(order.zlecajacy.anulowane, "anulowane", "anulowane", "anulowanych")}`,
              ]
                .filter(Boolean)
                .join(" · ")}
            </p>
          </div>
        </div>
      </div>

      <OfferSection order={order} canTake={canTake} onClose={onClose} />
    </div>
  )
}

/** Formularz oferty albo status własnej oferty. */
function OfferSection({ order, canTake, onClose }: { order: MarketOrderDTO; canTake: boolean; onClose: () => void }) {
  const toast = useToast()
  const invalidate = useInvalidateSubstitutions()
  const [mode, setMode] = useState<"stawka" | "inna">("stawka")
  const [amount, setAmount] = useState("")
  const [note, setNote] = useState("")
  const [invoice, setInvoice] = useState(order.fakturaVat)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const first = order.trybWyboru === "PIERWSZY"
  const offer = order.mojaOferta

  const submit = async () => {
    const custom = !order.stawka || mode === "inna"
    const value = parseInt(amount, 10)
    if (!first && custom && !(value > 0)) {
      setError("Wpisz stawkę.")
      return
    }
    setBusy(true)
    setError(null)
    try {
      const result = await api<{ message: string }>(`/api/substitutions/${order.id}/offers`, {
        method: "POST",
        body: {
          przyjmujeStawke: !custom,
          stawka: custom && !first ? value : null,
          notatka: note.trim() || null,
          fakturaVat: invoice,
        },
      })
      toast.success(result.message)
      void invalidate()
      if (first) onClose()
    } catch (e) {
      setError(e instanceof Error ? e.message : "Wystąpił błąd. Spróbuj ponownie.")
    } finally {
      setBusy(false)
    }
  }

  const withdraw = async () => {
    setBusy(true)
    try {
      const result = await api<{ message: string }>(`/api/substitutions/${order.id}/offers`, { method: "DELETE" })
      toast.success(result.message)
      void invalidate()
    } catch (e) {
      toast.error(e)
    } finally {
      setBusy(false)
    }
  }

  if (offer?.status === "OCZEKUJE") {
    return (
      <div className="space-y-3">
        <InfoBox variant="success" icon={CircleCheck}>
          <b>Oferta wysłana: {zl(offer.stawka)} netto</b>
          <br />
          Zlecający wybiera spośród ofert. Odpowiedź dostaniesz mailem. Do tego czasu możesz wycofać ofertę.
        </InfoBox>
        <Button variant="danger" size="sm" onClick={withdraw} loading={busy}>
          Wycofaj ofertę
        </Button>
      </div>
    )
  }

  if (offer?.status === "WYBRANA") {
    return (
      <InfoBox variant="success" icon={CircleCheck}>
        Zlecający wybrał Ciebie.{" "}
        <Link to={`${SUBSTITUTIONS_PATH}/przyjete`} className="font-semibold text-primary underline-offset-2 hover:underline">
          Przejdź do przyjętych
        </Link>
      </InfoBox>
    )
  }

  if (offer?.status === "ODRZUCONA") {
    return <InfoBox>Zlecenie jest obsadzone — zlecający wybrał innego zastępcę. Dziękujemy za zgłoszenie.</InfoBox>
  }

  if (offer?.status === "REZYGNACJA") {
    return <InfoBox variant="warn">Zrezygnowałeś z tego zlecenia.</InfoBox>
  }

  if (!order.przyjmujeOferty) {
    return <InfoBox>To zlecenie nie przyjmuje już ofert.</InfoBox>
  }

  if (!canTake) {
    return <InfoBox variant="warn">Zgłosisz się do zleceń po 6 miesiącach aplikacji.</InfoBox>
  }

  const choiceClass = (active: boolean) =>
    cn(
      "flex cursor-pointer items-start gap-3 rounded-xl border p-3.5 transition-colors",
      active ? "border-primary bg-primary/10" : "border-border/60 bg-card"
    )

  return (
    <Card className="space-y-4">
      <SectionLabel icon={Send} className="mt-0 mb-0">
        {first ? "Przyjęcie zlecenia" : "Twoja oferta"}
      </SectionLabel>

      {order.stawka ? (
        <div className="space-y-2.5" role="radiogroup" aria-label="Stawka">
          <label className={choiceClass(mode === "stawka")}>
            <input
              type="radio"
              name="stawka"
              className="mt-1 size-4 accent-primary"
              checked={mode === "stawka"}
              onChange={() => setMode("stawka")}
            />
            <b className="text-[14px]">Przyjmuję stawkę {zl(order.stawka)} netto</b>
          </label>
          {!first && (
            <label className={choiceClass(mode === "inna")}>
              <input
                type="radio"
                name="stawka"
                className="mt-1 size-4 accent-primary"
                checked={mode === "inna"}
                onChange={() => setMode("inna")}
              />
              <div className="min-w-0 flex-1">
                <b className="text-[14px]">Proponuję inną</b>
                <div className="mt-2 flex items-center gap-2">
                  <input
                    type="text"
                    inputMode="numeric"
                    placeholder="kwota"
                    value={amount}
                    onFocus={() => setMode("inna")}
                    onChange={(e) => setAmount(normalizeInteger(e.target.value))}
                    className="field h-11 max-w-[9rem] py-0"
                  />
                  <span className="whitespace-nowrap text-xs text-muted-foreground">zł netto</span>
                </div>
              </div>
            </label>
          )}
        </div>
      ) : (
        <Field label="Twoja stawka netto">
          {(props) => (
            <div className="flex items-center gap-2">
              <input
                {...props}
                type="text"
                inputMode="numeric"
                placeholder="np. 250"
                value={amount}
                onChange={(e) => setAmount(normalizeInteger(e.target.value))}
                className="field max-w-[10rem]"
              />
              <span className="whitespace-nowrap text-xs text-muted-foreground">zł netto</span>
            </div>
          )}
        </Field>
      )}

      <Field label="Krótka notatka (opcjonalnie)">
        {(props) => (
          <textarea
            {...props}
            rows={2}
            maxLength={1000}
            placeholder="Np. znam ten wydział, będę 30 minut wcześniej."
            value={note}
            onChange={(e) => setNote(e.target.value)}
            className="field min-h-20"
          />
        )}
      </Field>

      <label className="flex min-h-11 cursor-pointer items-center gap-2.5 text-[14px]">
        <input
          type="checkbox"
          className="size-5 accent-primary"
          checked={invoice}
          onChange={(e) => setInvoice(e.target.checked)}
        />
        <span>
          Wystawię fakturę VAT
          {order.fakturaVat && <span className="block text-xs text-muted-foreground">zlecający jej wymaga</span>}
        </span>
      </label>

      {error && <p className="text-[13px] text-destructive">{error}</p>}

      <Button onClick={submit} loading={busy} disabled={busy} className="w-full">
        {!busy && (first ? <Check className="size-4" aria-hidden /> : <Send className="size-4" aria-hidden />)}
        {first ? "Przyjmuję zlecenie" : "Wyślij ofertę"}
      </Button>
      <p className="text-center text-xs text-muted-foreground">
        {first ? "Kto pierwszy przyjmie, ten bierze zlecenie." : "Zlecający wybiera sam spośród ofert."}
      </p>
    </Card>
  )
}
