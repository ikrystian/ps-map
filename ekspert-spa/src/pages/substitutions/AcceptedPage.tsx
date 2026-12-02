import { CalendarPlus, ChevronDown, CircleCheck, FileText, Lock, Mail, MapPin, ShieldCheck, Star } from "lucide-react"
import { useEffect, useRef, useState } from "react"
import { useSearchParams } from "react-router-dom"
import { Sheet } from "@/components/Sheet"
import { Screen } from "@/components/Screen"
import { useToast } from "@/components/toast"
import { Button, Card, EmptyState, ErrorState, Field, ListSkeleton, PageHeader, cn } from "@/components/ui"
import { api } from "@/lib/api"
import { plural } from "@/lib/format"
import { saveFile } from "@/lib/native"
import { zl } from "@shared/substitutions/client"
import { AUTO_CLOSE_HOURS, LATE_RESIGNATION_HOURS, PRZEBIEG_RAPORTU, przebiegLabel, rolaLabel, type PrzebiegKey } from "@shared/substitutions/constants"
import { formatShort, formatTermin, hoursUntil, shiftDay, termEnd, warsawDay } from "@shared/substitutions/time"
import type { AcceptedOrderDTO, FileDTO } from "@shared/substitutions/types"
import { FileDropzone, OrderFiles } from "./Files"
import { StarRating } from "./OfferCard"
import { useSubstitutionAccess } from "./SubstitutionsLayout"
import { SectionNav } from "./SectionNav"
import { useAcceptedQuery, useInvalidateSubstitutions } from "./queries"
import { DefinitionList, IdBadge, InfoBox, RemotePill, SectionLabel, StatusPill } from "./ui"

const ACTIVE = ["PRZYDZIELONE", "POTWIERDZONE", "WYKONANE"]

export function AcceptedPage() {
  const access = useSubstitutionAccess()
  const [params] = useSearchParams()
  const linkedId = params.get("zlecenie")
  const { data: orders, error, isPending, refetch } = useAcceptedQuery()
  const header = <PageHeader title="Przyjęte" subtitle="Zastępstwa, w których to Ty jesteś zastępcą" children={<SectionNav current="przyjete" />} />

  // Link z powiadomienia — przewijamy do otwartej karty
  const scrolled = useRef(false)
  useEffect(() => {
    if (!linkedId || !orders || scrolled.current) return
    scrolled.current = true
    const timer = setTimeout(() => document.getElementById(`zlecenie-${linkedId}`)?.scrollIntoView({ behavior: "smooth" }), 150)
    return () => clearTimeout(timer)
  }, [linkedId, orders])

  if (isPending) {
    return (
      <Screen header={header}>
        <ListSkeleton rows={3} label="Wczytywanie przyjętych zastępstw…" />
      </Screen>
    )
  }

  if (error) {
    return (
      <Screen header={header}>
        <ErrorState error={error} onRetry={() => void refetch()} />
      </Screen>
    )
  }

  const list = orders ?? []
  const firstActive = list.find((o) => ACTIVE.includes(o.status))?.id

  return (
    <Screen header={header}>
      <div className="space-y-4">
        {list.length === 0 ? (
          <EmptyState icon={CircleCheck} title="Nie masz jeszcze przyjętych zastępstw" action={undefined}>
            Gdy zlecający wybierze Twoją ofertę, zobaczysz tu termin, dane sprawy i dokumenty.
          </EmptyState>
        ) : (
          list.map((order) => (
            <AcceptedOrderCard
              key={order.id}
              order={order}
              aplikant={access.rola === "APLIKANT"}
              defaultOpen={linkedId ? linkedId === order.id : order.id === firstActive}
              highlighted={linkedId === order.id}
            />
          ))
        )}

        <InfoBox variant="lock" icon={Lock}>
          Sygnaturę, dane stron, instrukcję i pliki widzisz od wyboru do zamknięcia zlecenia. Po anulowaniu przestają być dostępne, a
          pliki usuwamy 30 dni po zamknięciu.
        </InfoBox>
      </div>
    </Screen>
  )
}

function icsText(value: string): string {
  return value.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n")
}

/** Plik .ics z terminem zastępstwa — do importu w kalendarzu. */
function icsBlob(order: AcceptedOrderDTO): Blob | null {
  if (!order.termin) return null
  const stamp = (d: Date) => d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "")
  const start = new Date(order.termin)
  const timing = order.terminMaGodzine
    ? [`DTSTART:${stamp(start)}`, `DTEND:${stamp(new Date(start.getTime() + 3600_000))}`]
    : [`DTSTART;VALUE=DATE:${warsawDay(start).replace(/-/g, "")}`, `DTEND;VALUE=DATE:${shiftDay(warsawDay(start), 1).replace(/-/g, "")}`]
  const location = [order.miejsce, order.wydzial, order.adres].filter(Boolean).join(", ")
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//ProstaSprawa//Zastepstwa procesowe//PL",
    "BEGIN:VEVENT",
    `UID:${order.id}@prostasprawa.pl`,
    `DTSTAMP:${stamp(new Date())}`,
    ...timing,
    `SUMMARY:${icsText(`Zastępstwo: ${order.tytul}`)}`,
    `LOCATION:${icsText(location)}`,
    `DESCRIPTION:${icsText(`${order.numer ?? ""} · zlecający: ${order.zlecajacy.nazwa}${order.poufne.sygnatura ? ` · sygn. ${order.poufne.sygnatura}` : ""}`)}`,
    "END:VEVENT",
    "END:VCALENDAR",
  ]
  return new Blob([lines.join("\r\n")], { type: "text/calendar;charset=utf-8" })
}

function Step({ n, state, title, note }: { n: number; state: "ok" | "akt" | ""; title: string; note: string }) {
  return (
    <div className={cn("flex items-center gap-3 text-[13.5px]", state === "" ? "text-muted-foreground" : state === "ok" ? "text-foreground/80" : "text-foreground")}>
      <span
        className={cn(
          "grid size-7 flex-none place-items-center rounded-full border-2 text-xs font-bold",
          state === "ok" && "border-primary bg-primary text-primary-foreground",
          state === "akt" && "border-secondary text-secondary",
          state === "" && "border-border"
        )}
      >
        {n}
      </span>
      <div className="min-w-0">
        <b>{title}</b>
        {note && <div className="text-xs text-muted-foreground">{note}</div>}
      </div>
    </div>
  )
}

/** Zastępstwo przyjęte przez eksperta: potwierdzenie, dane sprawy, raport i rezygnacja. */
function AcceptedOrderCard({
  order,
  aplikant,
  defaultOpen,
  highlighted,
}: {
  order: AcceptedOrderDTO
  aplikant: boolean
  defaultOpen: boolean
  highlighted: boolean
}) {
  const toast = useToast()
  const invalidate = useInvalidateSubstitutions()
  const [open, setOpen] = useState(defaultOpen)
  const [busy, setBusy] = useState<string | null>(null)
  const [przebieg, setPrzebieg] = useState<PrzebiegKey>("ODBYLA_SIE")
  const [nextTerm, setNextTerm] = useState("")
  const [note, setNote] = useState("")
  const [noteError, setNoteError] = useState(false)
  const [files, setFiles] = useState<FileDTO[]>(order.pliki)
  const [resignOpen, setResignOpen] = useState(false)
  const [resignReason, setResignReason] = useState("")

  const owner = order.zlecajacy
  const term = formatTermin(order.termin, order.terminMaGodzine, order.terminDoUstalenia)
  const start = order.termin && !order.terminDoUstalenia ? termEnd(order.termin, order.terminMaGodzine) : null
  const lateResign = !!start && hoursUntil(start) < LATE_RESIGNATION_HOURS
  const stawka = order.stawkaUzgodniona ?? order.mojaOferta?.stawka ?? order.stawka
  const status = order.status

  const act = async (key: string, body: Record<string, unknown>) => {
    setBusy(key)
    try {
      const result = await api<{ message: string }>(`/api/substitutions/${order.id}/actions`, { method: "POST", body })
      toast.success(result.message)
      void invalidate()
      return true
    } catch (e) {
      toast.error(e)
      return false
    } finally {
      setBusy(null)
    }
  }

  const sendReport = async () => {
    if (note.trim().length < 10) {
      setNoteError(true)
      toast.error(new Error("Napisz w notatce, co się wydarzyło (min. 10 znaków)."))
      return
    }
    await act("report", { action: "report", przebieg, kolejnyTermin: nextTerm || null, notatka: note.trim() })
  }

  const downloadIcs = async () => {
    const blob = icsBlob(order)
    if (!blob) return
    try {
      await saveFile(blob, `zastepstwo-${(order.numer ?? order.id).replace(/\//g, "-")}.ics`)
    } catch (e) {
      toast.error(e)
    }
  }

  const steps: ("ok" | "akt" | "")[] =
    status === "PRZYDZIELONE"
      ? ["akt", "", ""]
      : status === "POTWIERDZONE"
        ? ["ok", order.naMiejscuAt ? "ok" : "akt", order.naMiejscuAt ? "akt" : ""]
        : ["ok", "ok", "ok"]

  return (
    <div id={`zlecenie-${order.id}`} className="scroll-mt-4">
    <Card flush className={cn("overflow-hidden transition-shadow", highlighted && "border-primary/60 shadow-[0_0_0_3px] shadow-primary/15")}>
      <button type="button" onClick={() => setOpen((v) => !v)} className="flex w-full items-start gap-3 px-4 py-4 text-left">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <IdBadge numer={order.numer} />
            <StatusPill status={status} perspective="substitute" />
            {order.typMiejsca === "ZDALNIE" && <RemotePill />}
          </div>
          <h3 className="mt-2 break-words text-[15px] font-semibold leading-snug">{order.tytul}</h3>
          {!open && (
            <p className="mt-1 text-xs text-muted-foreground">{[term, order.miejsce, `zlecający: ${owner.nazwa}`].filter(Boolean).join(" · ")}</p>
          )}
        </div>
        <div className="shrink-0 text-right">
          <div className="text-lg font-bold tabular-nums">{zl(stawka)}</div>
          <div className="text-xs text-muted-foreground">netto</div>
        </div>
        <ChevronDown className={cn("mt-1 size-4 shrink-0 text-muted-foreground transition-transform", open && "rotate-180")} aria-hidden />
      </button>

      {open && (
        <div className="space-y-5 border-t border-border/40 px-4 pb-5 pt-4">
          <p className="text-xs text-muted-foreground">
            Zlecający: {owner.nazwa}, {owner.kontakt.kancelaria}
            {owner.zweryfikowany ? " · zweryfikowany" : ""}
            {` · ${owner.zlecenia} ${plural(owner.zlecenia, "zlecenie", "zlecenia", "zleceń")}, ${owner.anulowane} ${plural(owner.anulowane, "anulowane", "anulowane", "anulowanych")}`}
          </p>

          {status !== "ANULOWANE" && (
            <div className="space-y-2.5 rounded-xl border border-border/40 bg-muted/30 p-4">
              <Step n={1} state={steps[0]} title="Potwierdź przyjęcie" note={status === "PRZYDZIELONE" && order.potwierdzenieDo ? `do ${formatShort(order.potwierdzenieDo)}` : order.potwierdzonoAt ? `potwierdzone ${formatShort(order.potwierdzonoAt)}` : ""} />
              <Step n={2} state={steps[1]} title="W dniu terminu" note={'„Jestem na miejscu”'} />
              <Step n={3} state={steps[2]} title="Raport po czynności" note="przebieg i kolejny termin" />
            </div>
          )}

          <div>
            <SectionLabel icon={MapPin} className="mt-0">
              Termin i miejsce
            </SectionLabel>
            <DefinitionList
              items={[
                ["Kiedy", term],
                ["Gdzie", [order.miejsce, order.wydzial].filter(Boolean).join(", ")],
                ["Adres", order.adres],
                ["Występujesz jako", `${rolaLabel(order.rolaZastepcy)}, ${aplikant ? "na upoważnienie" : "substytut"}`],
                ["Kontakt", status === "ANULOWANE" ? null : [owner.kontakt.telefon, owner.kontakt.email].filter(Boolean).join(" · ") || null],
              ]}
            />
          </div>

          {status !== "ANULOWANE" && (
            <div>
              <SectionLabel icon={Lock}>Dane sprawy, odsłonięte dla Ciebie</SectionLabel>
              <DefinitionList
                items={[
                  ["Sygnatura", order.poufne.sygnatura || <span className="text-muted-foreground">zlecający jeszcze nie podał</span>],
                  ["Strony", order.poufne.strony || <span className="text-muted-foreground">zlecający jeszcze nie podał</span>],
                ]}
              />
              {order.poufne.instrukcja && (
                <div className="mt-3 whitespace-pre-line rounded-lg border-l-[3px] border-secondary bg-card px-3 py-2.5 text-[13.5px] text-foreground/80">
                  {order.poufne.instrukcja}
                </div>
              )}
              <OrderFiles
                orderId={order.id}
                files={files}
                canDelete={status === "PRZYDZIELONE" || status === "POTWIERDZONE" || status === "WYKONANE"}
                onDeleted={(id) => setFiles((list) => list.filter((f) => f.id !== id))}
              />
            </div>
          )}

          {status === "PRZYDZIELONE" && (
            <div className="space-y-3">
              <SectionLabel icon={ShieldCheck} className="mt-0">
                Potwierdzenie
              </SectionLabel>
              <p className="text-[13.5px] text-foreground/80">
                Zlecający wybrał Twoją ofertę. Potwierdź, że przyjmujesz {aplikant ? "zastępstwo na upoważnienie" : "substytucję"}. Zlecający
                dostanie od nas maila.
              </p>
              <Button onClick={() => void act("confirm", { action: "confirm" })} loading={busy === "confirm"} disabled={!!busy}>
                {busy !== "confirm" && <CircleCheck className="size-4" aria-hidden />}
                Potwierdzam przyjęcie
              </Button>
              <Button variant="danger" onClick={() => setResignOpen(true)} disabled={!!busy}>
                Rezygnuję
              </Button>
              <InfoBox>Potwierdzenie przyjęcia substytucji wymaga też Kodeksu Etyki Adwokackiej (§ 42) przy zastępstwie dla kolegi z innej miejscowości.</InfoBox>
            </div>
          )}

          {status === "POTWIERDZONE" && (
            <div className="space-y-4">
              <SectionLabel icon={MapPin} className="mt-0">
                W dniu terminu
              </SectionLabel>
              <Button variant="outline" onClick={() => void act("on-site", { action: "on-site" })} loading={busy === "on-site"} disabled={!!busy || !!order.naMiejscuAt}>
                {busy !== "on-site" && <MapPin className="size-4" aria-hidden />}
                Jestem na miejscu
              </Button>
              <p className="text-xs text-muted-foreground">
                {order.naMiejscuAt ? `Zlecający wie, że jesteś na miejscu (${formatShort(order.naMiejscuAt)}).` : "Opcjonalnie. Zlecający dostanie powiadomienie."}
              </p>

              <SectionLabel icon={FileText}>Raport po czynności</SectionLabel>
              <Field label="Przebieg">
                {(p) => (
                  <select {...p} value={przebieg} onChange={(e) => setPrzebieg(e.target.value as PrzebiegKey)} className="field">
                    {PRZEBIEG_RAPORTU.map((item) => (
                      <option key={item.value} value={item.value}>
                        {item.label}
                      </option>
                    ))}
                  </select>
                )}
              </Field>
              <Field label="Kolejny termin">
                {(p) => <input {...p} type="datetime-local" value={nextTerm} onChange={(e) => setNextTerm(e.target.value)} className="field" />}
              </Field>
              <Field label="Notatka dla zlecającego *" error={noteError ? "Napisz co najmniej 10 znaków." : undefined}>
                {(p) => (
                  <textarea
                    {...p}
                    rows={4}
                    maxLength={4000}
                    placeholder="Co się wydarzyło, jakie wnioski złożyłeś, co trzeba zrobić dalej."
                    value={note}
                    onChange={(e) => {
                      setNote(e.target.value)
                      setNoteError(false)
                    }}
                    className="field min-h-28"
                  />
                )}
              </Field>
              <FileDropzone
                rodzaj="RAPORT"
                ensureOrderId={async () => order.id}
                onUploaded={(file) => setFiles((list) => [...list, file])}
                label="Dodaj zdjęcie protokołu albo notatkę (opcjonalnie)"
                hint=""
              />
              <div className="grid gap-2">
                <Button onClick={sendReport} loading={busy === "report"} disabled={!!busy}>
                  {busy !== "report" && <CircleCheck className="size-4" aria-hidden />}
                  Oznacz jako wykonane
                </Button>
                <Button variant="danger" onClick={() => setResignOpen(true)} disabled={!!busy}>
                  Rezygnuję
                </Button>
              </div>
            </div>
          )}

          {(status === "WYKONANE" || status === "ZAMKNIETE") && (
            <div className="space-y-3">
              <InfoBox variant="success" icon={CircleCheck}>
                {status === "WYKONANE" ? (
                  <>
                    <b>Raport wysłany.</b> Zlecający ma {AUTO_CLOSE_HOURS} godzin na potwierdzenie. Potem zamkniemy zlecenie automatycznie i trafi
                    ono do Twoich rozliczeń.
                  </>
                ) : (
                  <>
                    <b>Zlecenie zamknięte{order.zamknietoAt ? ` ${formatShort(order.zamknietoAt)}` : ""}.</b> Jest w Twoich rozliczeniach — rozliczacie
                    się bezpośrednio.
                  </>
                )}
              </InfoBox>
              {order.raport && (
                <>
                  <DefinitionList
                    items={[
                      ["Przebieg", przebiegLabel(order.raport.przebieg)],
                      ["Kolejny termin", order.raport.kolejnyTermin ? formatTermin(order.raport.kolejnyTermin, true, false) : null],
                    ]}
                  />
                  {order.raport.notatka && (
                    <div className="whitespace-pre-line rounded-lg border-l-[3px] border-primary bg-muted/40 px-3 py-2.5 text-[13.5px] text-foreground/80">
                      {order.raport.notatka}
                    </div>
                  )}
                </>
              )}
              {status === "ZAMKNIETE" && order.ocena != null && (
                <div className="flex flex-wrap items-center gap-2 text-[13px] text-muted-foreground">
                  <Star className="size-4 text-secondary" aria-hidden />
                  Ocena zlecającego:
                  <StarRating value={order.ocena} />
                </div>
              )}
            </div>
          )}

          {status === "ANULOWANE" && (
            <InfoBox variant="warn">
              Zlecający anulował zlecenie{order.anulowanoAt ? ` ${formatShort(order.anulowanoAt)}` : ""}. Powód: {order.powodAnulowania}. Nie musisz
              stawiać się na czynności. Dane sprawy nie są już dostępne.
            </InfoBox>
          )}

          {status !== "ANULOWANE" && (
            <div className="flex flex-wrap gap-2">
              {owner.kontakt.email && (
                <a
                  href={`mailto:${owner.kontakt.email}?subject=${encodeURIComponent(`Zastępstwo ${order.numer ?? ""}`)}`}
                  className="inline-flex min-h-10 items-center gap-1.5 rounded-lg px-3 text-[13px] font-medium text-muted-foreground active:bg-muted"
                >
                  <Mail className="size-4" aria-hidden />
                  Napisz do zlecającego
                </a>
              )}
              {order.termin && !order.terminDoUstalenia && (
                <button
                  type="button"
                  onClick={() => void downloadIcs()}
                  className="inline-flex min-h-10 items-center gap-1.5 rounded-lg px-3 text-[13px] font-medium text-muted-foreground active:bg-muted"
                >
                  <CalendarPlus className="size-4" aria-hidden />
                  Dodaj do kalendarza
                </button>
              )}
            </div>
          )}
        </div>
      )}

      <ResignSheet
        open={resignOpen}
        numer={order.numer}
        lateResign={lateResign}
        startLabel={start ? formatShort(start) : term}
        reason={resignReason}
        onReason={setResignReason}
        busy={busy === "resign"}
        onClose={() => setResignOpen(false)}
        onConfirm={async () => {
          const ok = await act("resign", { action: "resign", powod: resignReason.trim() || null })
          if (ok) setResignOpen(false)
        }}
      />
    </Card>
    </div>
  )
}

function ResignSheet({
  open,
  numer,
  lateResign,
  startLabel,
  reason,
  onReason,
  busy,
  onClose,
  onConfirm,
}: {
  open: boolean
  numer: string | null
  lateResign: boolean
  startLabel: string
  reason: string
  onReason: (value: string) => void
  busy: boolean
  onClose: () => void
  onConfirm: () => void
}) {
  return (
    <Sheet open={open} title={`Zrezygnować z zastępstwa${numer ? ` ${numer}` : ""}?`} onClose={onClose}>
      <div className="space-y-4">
        <p className="text-sm text-muted-foreground">
          Zlecenie wróci na giełdę, a zlecający dostanie informację{lateResign ? " mailem i SMS-em" : ""}.
        </p>
        {lateResign && (
          <InfoBox variant="warn">
            Do terminu ({startLabel}) zostało mniej niż {LATE_RESIGNATION_HOURS} godziny. Rezygnacja zostanie w Twojej statystyce widocznej
            dla zlecających.
          </InfoBox>
        )}
        <Field label="Powód (opcjonalnie)">
          {(p) => <textarea {...p} rows={3} maxLength={500} value={reason} onChange={(e) => onReason(e.target.value)} className="field min-h-24" />}
        </Field>
        <div className="grid grid-cols-2 gap-2">
          <Button variant="outline" onClick={onClose} disabled={busy}>
            Wróć
          </Button>
          <Button variant="danger" onClick={onConfirm} loading={busy} disabled={busy}>
            Rezygnuję
          </Button>
        </div>
      </div>
    </Sheet>
  )
}
