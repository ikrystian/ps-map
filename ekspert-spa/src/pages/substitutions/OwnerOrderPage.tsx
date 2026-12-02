import { Archive, Bell, CircleCheck, Clock, FileText, Hourglass, Lock, MapPinCheck, MoreHorizontal, Pencil, Send, ShieldCheck, Star, X } from "lucide-react"
import { useState } from "react"
import { Navigate, useNavigate, useParams } from "react-router-dom"
import { ActionSheet, ConfirmSheet, Sheet, type SheetAction } from "@/components/Sheet"
import { Screen } from "@/components/Screen"
import { useToast } from "@/components/toast"
import { Button, Card, Chips, EmptyState, ErrorState, Field, IconButton, ListSkeleton, PageHeader } from "@/components/ui"
import { api } from "@/lib/api"
import { formatOffersCount } from "@/lib/format"
import { zl } from "@shared/substitutions/client"
import {
  AUTO_CLOSE_HOURS,
  KOGO,
  czynnoscLabel,
  dziedzinaLabel,
  ktoryTerminText,
  przebiegLabel,
  rolaLabel,
} from "@shared/substitutions/constants"
import { formatShort, formatTermin } from "@shared/substitutions/time"
import type { OfferDTO, OwnerOrderDTO } from "@shared/substitutions/types"
import { CancelSheet, type CancelTarget } from "./CancelSheet"
import { ConfidentialSection } from "./ConfidentialSection"
import { OfferCard, StarRating } from "./OfferCard"
import { OrderFiles } from "./Files"
import { SUBSTITUTIONS_PATH, useInvalidateSubstitutions, useOwnerOrderQuery } from "./queries"
import { Countdown, DefinitionList, IdBadge, InfoBox, SectionLabel, StatusPill, Timeline, UrgentPill, type TimelineItem } from "./ui"

type SortKey = "stawka" | "ocena" | "zastepstwa"

const SORT_OPTIONS: { value: SortKey; label: string }[] = [
  { value: "stawka", label: "Najniższa stawka" },
  { value: "ocena", label: "Najwyżej oceniani" },
  { value: "zastepstwa", label: "Najwięcej zastępstw" },
]

/** Przebieg zlecenia: kroki i to, na którym jest teraz. */
function timeline(o: OwnerOrderDTO): TimelineItem[] {
  const substitute = o.zastepca?.nazwa
  const steps = [
    {
      title: o.zapytanieDo ? `Zapytanie do: ${o.zapytanieDo.nazwa}` : "Opublikowane",
      note:
        o.status === "ZAPYTANIE" && o.zapytanieWazneDo
          ? `odpowiedź do ${formatShort(o.zapytanieWazneDo)}`
          : o.opublikowanoAt
            ? `${o.zapytanieDo ? "na giełdzie od " : ""}${formatShort(o.opublikowanoAt)}`
            : o.zapytanieDo && o.zapytanieOdpowiedz === "PRZYJETE"
              ? "przyjęte bez giełdy"
              : null,
    },
    { title: "Oferty", note: o.liczbaOfert ? formatOffersCount(o.liczbaOfert) : "czekamy na pierwszą" },
    { title: "Wybór zastępcy", note: o.wybranoAt ? `${substitute ?? ""}, ${formatShort(o.wybranoAt)}` : "decydujesz Ty" },
    { title: "Potwierdzenie przyjęcia", note: o.potwierdzonoAt ? formatShort(o.potwierdzonoAt) : "zastępca klika „Potwierdzam przyjęcie”" },
    { title: "Raport po czynności", note: o.raport?.wykonanoAt ? formatShort(o.raport.wykonanoAt) : "przebieg, kolejny termin, notatka" },
    {
      title: "Zamknięte",
      note: o.zamknietoAt
        ? `${formatShort(o.zamknietoAt)}${o.zamknietoAutomatycznie ? ", automatycznie po 48 h" : ""}`
        : "po Twoim potwierdzeniu albo po 48 h",
    },
  ]
  const reached = o.zamknietoAt ? 6 : o.raport?.wykonanoAt ? 5 : o.potwierdzonoAt ? 4 : o.wybranoAt ? 3 : o.liczbaOfert ? 2 : o.opublikowanoAt || o.status === "ZAPYTANIE" ? 1 : 0
  const position =
    ({ SZKIC: 0, ZAPYTANIE: 0, OPUBLIKOWANE: o.liczbaOfert ? 2 : 1, PRZYDZIELONE: 3, POTWIERDZONE: 4, WYKONANE: 5, ZAMKNIETE: 6 } as Record<string, number>)[
      o.status
    ] ?? reached

  const items: TimelineItem[] = steps.map((step, index) => ({
    ...step,
    state: index < position ? "ok" : index === position ? "teraz" : "przyszle",
  }))
  if (o.status === "ANULOWANE" || o.status === "WYGASLO") {
    return [
      ...items.slice(0, reached).map((i) => ({ ...i, state: "ok" as const })),
      {
        state: "teraz",
        title: o.status === "ANULOWANE" ? "Anulowane" : "Wygasło",
        note:
          o.status === "ANULOWANE"
            ? `${o.anulowanoAt ? formatShort(o.anulowanoAt) : ""}${o.powodAnulowania ? ` · ${o.powodAnulowania}` : ""}`
            : "termin minął bez zastępcy",
      },
    ]
  }
  return items
}

const EDITABLE = ["ZAPYTANIE", "OPUBLIKOWANE"]
const CANCELLABLE = ["ZAPYTANIE", "OPUBLIKOWANE", "PRZYDZIELONE", "POTWIERDZONE"]
const FINAL = ["ZAMKNIETE", "WYGASLO", "ANULOWANE"]

export function OwnerOrderPage() {
  const { id = "" } = useParams<{ id: string }>()
  const navigate = useNavigate()
  const toast = useToast()
  const invalidate = useInvalidateSubstitutions()
  const { data: view, error, isPending, refetch } = useOwnerOrderQuery(id)

  const [sort, setSort] = useState<SortKey>("stawka")
  const [choosing, setChoosing] = useState<OfferDTO | null>(null)
  const [cancelTarget, setCancelTarget] = useState<CancelTarget | null>(null)
  const [problemOpen, setProblemOpen] = useState(false)
  const [problemText, setProblemText] = useState("")
  const [rating, setRating] = useState(0)
  const [comment, setComment] = useState("")
  const [busy, setBusy] = useState<string | null>(null)
  const [menuOpen, setMenuOpen] = useState(false)

  const act = async (key: string, body: Record<string, unknown>) => {
    setBusy(key)
    try {
      const result = await api<{ message: string }>(`/api/substitutions/${id}/actions`, { method: "POST", body })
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

  const header = (
    <PageHeader
      title={view?.zlecenie.tytul || "Zlecenie"}
      subtitle={view?.zlecenie.numer ?? undefined}
      back={`${SUBSTITUTIONS_PATH}/moje`}
      action={
        view && (EDITABLE.includes(view.zlecenie.status) || CANCELLABLE.includes(view.zlecenie.status) || FINAL.includes(view.zlecenie.status)) ? (
          <IconButton label="Akcje zlecenia" onClick={() => setMenuOpen(true)}>
            <MoreHorizontal className="size-5" aria-hidden />
          </IconButton>
        ) : undefined
      }
    />
  )

  if (isPending) {
    return (
      <Screen header={header}>
        <ListSkeleton rows={4} label="Wczytywanie zlecenia…" />
      </Screen>
    )
  }

  if (error || !view) {
    return (
      <Screen header={header}>
        <ErrorState error={error ?? new Error("Nie znaleziono zlecenia")} onRetry={() => void refetch()} />
      </Screen>
    )
  }

  // Zlecenie widoczne jako zastępca albo szkic — przechodzimy do właściwego ekranu
  if (view.widok === "substitute") return <Navigate to={`${SUBSTITUTIONS_PATH}/przyjete`} replace />
  if (view.widok !== "owner") return <Navigate to={SUBSTITUTIONS_PATH} replace />
  if (view.zlecenie.status === "SZKIC") return <Navigate to={`${SUBSTITUTIONS_PATH}/dodaj?zlecenie=${id}`} replace />

  const order = view.zlecenie
  const selectedOffer = order.oferty.find((o) => o.status === "WYBRANA")
  const editable = EDITABLE.includes(order.status)
  const cancellable = CANCELLABLE.includes(order.status)
  const final = FINAL.includes(order.status)
  const confidentialEditable = !final && order.status !== "WYKONANE"
  const isAplikant = order.zastepca?.rola === "APLIKANT"
  const autoCloseAt = order.raport?.wykonanoAt
    ? new Date(new Date(order.raport.wykonanoAt).getTime() + AUTO_CLOSE_HOURS * 3600_000).toISOString()
    : null
  const term = formatTermin(order.termin, order.terminMaGodzine, order.terminDoUstalenia)
  const pending = order.oferty.filter((o) => o.status === "OCZEKUJE")
  const offers = [...order.oferty]
    .filter((o) => o.status === "OCZEKUJE" || o.status === "ODRZUCONA")
    .sort((a, b) => {
      if (sort === "stawka") return a.stawka - b.stawka
      if (sort === "ocena") return (b.osoba.statystyki.ocena ?? 0) - (a.osoba.statystyki.ocena ?? 0)
      return b.osoba.statystyki.zastepstwa - a.osoba.statystyki.zastepstwa
    })

  const menuActions: SheetAction[] = []
  if (editable) menuActions.push({ label: "Edytuj zlecenie", icon: Pencil, onSelect: () => navigate(`${SUBSTITUTIONS_PATH}/dodaj?zlecenie=${order.id}`) })
  if (cancellable) {
    menuActions.push({
      label: "Anuluj zlecenie",
      hint: "Powiadomimy zgłoszonych i zastępcę",
      icon: X,
      danger: true,
      onSelect: () => setCancelTarget({ id: order.id, numer: order.numer, hasSubstitute: !!order.zastepca }),
    })
  }
  if (final) {
    menuActions.push({
      label: order.zarchiwizowane ? "Przywróć z archiwum" : "Archiwizuj",
      icon: Archive,
      onSelect: () => void act("archive", { action: "archive", zarchiwizowane: !order.zarchiwizowane }),
    })
  }

  const contact = order.zastepca && (
    <div className="mt-3.5 grid gap-2">
      {order.zastepca.kontakt.telefon && (
        <a href={`tel:${order.zastepca.kontakt.telefon}`} className="inline-flex min-h-11 items-center justify-center rounded-xl border border-input px-4 text-[15px] font-medium">
          Zadzwoń: {order.zastepca.kontakt.telefon}
        </a>
      )}
      {order.zastepca.kontakt.email && (
        <a
          href={`mailto:${order.zastepca.kontakt.email}?subject=${encodeURIComponent(`Zastępstwo ${order.numer ?? ""}`)}`}
          className="inline-flex min-h-11 items-center justify-center rounded-xl border border-input px-4 text-[15px] font-medium"
        >
          Napisz do zastępcy
        </a>
      )}
    </div>
  )

  return (
    <Screen header={header}>
      <div className="space-y-5">
        <div className="flex flex-wrap items-center gap-1.5">
          <IdBadge numer={order.numer} />
          <StatusPill status={order.status} liczbaOfert={pending.length} />
          {order.pilne && <UrgentPill />}
        </div>

        {order.status === "ZAPYTANIE" && order.zapytanieDo && (
          <Card className="space-y-3.5">
            <div className="flex items-center justify-between gap-3">
              <h2 className="font-serif text-lg font-semibold">Zapytanie wysłane</h2>
              <span className="inline-flex items-center gap-1.5 text-[12.5px] font-semibold text-secondary">
                <Clock className="size-3.5" aria-hidden />
                Na odpowiedź: <Countdown to={order.zapytanieWazneDo} />
              </span>
            </div>
            <OfferCard
              offer={{ stawka: order.stawka ?? 0, fakturaVat: order.fakturaVat, notatka: null, email: null, osoba: order.zapytanieDo }}
            />
            <InfoBox icon={Hourglass}>
              Czekamy na odpowiedź. Jeśli {order.zapytanieDo.nazwa} odmówi albo nie odpowie, zlecenie samo trafi na giełdę i
              powiadomimy pasujących prawników.
            </InfoBox>
          </Card>
        )}

        {order.status === "OPUBLIKOWANE" && (
          <section className="space-y-3">
            <div className="flex items-center justify-between gap-3">
              <h2 className="font-serif text-lg font-semibold">Oferty ({pending.length})</h2>
              {order.przyjmujeOferty ? (
                <span className="inline-flex items-center gap-1.5 text-[12.5px] font-semibold text-secondary">
                  <Clock className="size-3.5" aria-hidden />
                  do {order.ofertyDo ? formatShort(order.ofertyDo) : "—"}: <Countdown to={order.ofertyDo} />
                </span>
              ) : (
                <span className="text-xs text-muted-foreground">Termin ofert minął</span>
              )}
            </div>
            {pending.length === 0 ? (
              <EmptyState icon={Hourglass} title="Czekamy na pierwsze oferty">
                Powiadomiliśmy pasujących prawników. Każdą ofertę zobaczysz tutaj, a o każdej dostaniesz maila.
              </EmptyState>
            ) : (
              <>
                <Chips value={sort} onChange={setSort} options={SORT_OPTIONS} label="Sortowanie ofert" />
                <div className="space-y-3">
                  {offers.map((offer) => (
                    <OfferCard
                      key={offer.id}
                      offer={offer}
                      state={offer.status === "OCZEKUJE" ? undefined : "zgaszona"}
                      onChoose={offer.status === "OCZEKUJE" ? () => setChoosing(offer) : undefined}
                    />
                  ))}
                </div>
                <p className="text-xs text-muted-foreground">
                  Zgłaszający nie widzą siebie nawzajem ani danych sprawy. Po wyborze pozostali dostaną wiadomość, że zlecenie jest
                  obsadzone.
                </p>
              </>
            )}
          </section>
        )}

        {order.status === "PRZYDZIELONE" && (
          <Card className="space-y-3.5">
            <h2 className="font-serif text-lg font-semibold">Wybrany zastępca</h2>
            {selectedOffer && <OfferCard offer={selectedOffer} state="wybrana" />}
            <InfoBox icon={Hourglass}>
              Czekamy, aż {order.zastepca?.nazwa} potwierdzi przyjęcie.
              {order.potwierdzenieDo && ` Jeśli nie zrobi tego do ${formatShort(order.potwierdzenieDo)}, wrócisz do pozostałych ofert jednym kliknięciem.`}
            </InfoBox>
            <div className="grid grid-cols-2 gap-2">
              <Button variant="outline" onClick={() => void act("remind", { action: "remind" })} loading={busy === "remind"} disabled={!!busy}>
                {busy !== "remind" && <Bell className="size-4" aria-hidden />}
                Przypomnij
              </Button>
              <Button variant="ghost" onClick={() => void act("unassign", { action: "unassign" })} loading={busy === "unassign"} disabled={!!busy}>
                Zmień zastępcę
              </Button>
            </div>
            {contact}
          </Card>
        )}

        {order.status === "POTWIERDZONE" && (
          <Card className="space-y-3.5">
            <h2 className="font-serif text-lg font-semibold">Zastępca</h2>
            {selectedOffer && <OfferCard offer={selectedOffer} state="wybrana" />}
            <InfoBox variant="success" icon={ShieldCheck}>
              {order.zastepca?.nazwa} potwierdził(a) przyjęcie{order.potwierdzonoAt ? ` ${formatShort(order.potwierdzonoAt)}` : ""}. Po
              czynności dostaniesz raport z przebiegiem i kolejnym terminem.
            </InfoBox>
            {order.naMiejscuAt && (
              <InfoBox icon={MapPinCheck}>Zastępca jest na miejscu od {formatShort(order.naMiejscuAt)}.</InfoBox>
            )}
            {contact}
          </Card>
        )}

        {(order.status === "WYKONANE" || (order.status === "ZAMKNIETE" && order.raport)) && order.raport && (
          <Card className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-serif text-lg font-semibold">Raport zastępcy</h2>
              {order.status === "WYKONANE" && !order.problemZgloszonoAt && (
                <span className="inline-flex items-center gap-1.5 text-[12.5px] font-semibold text-secondary">
                  <Clock className="size-3.5" aria-hidden />
                  Zamknięcie za: <Countdown to={autoCloseAt} />
                </span>
              )}
            </div>
            {order.zastepca && (
              <div className="flex items-center gap-3">
                <span
                  aria-hidden
                  className="grid size-10 shrink-0 place-items-center rounded-full text-[13px] font-bold text-white/90"
                  style={{ backgroundColor: order.zastepca.kolor }}
                >
                  {order.zastepca.inicjaly}
                </span>
                <div className="min-w-0">
                  <b className="block">{order.zastepca.nazwa}</b>
                  <span className="text-xs text-muted-foreground">
                    oznaczył(a) jako wykonane {order.raport.wykonanoAt ? formatShort(order.raport.wykonanoAt) : ""}
                  </span>
                </div>
              </div>
            )}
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
            <OrderFiles orderId={order.id} files={order.pliki.filter((f) => f.rodzaj === "RAPORT")} />

            {order.problemZgloszonoAt && (
              <InfoBox variant="warn">
                Zgłosiłeś problem {formatShort(order.problemZgloszonoAt)}: {order.problemOpis}. Opiekun się z Wami skontaktuje — zlecenie
                nie zamknie się automatycznie.
              </InfoBox>
            )}

            {(order.status === "WYKONANE" || order.ocena == null) && (
              <div className="space-y-3">
                <SectionLabel icon={Star} className="mt-0">
                  Oceń współpracę
                </SectionLabel>
                <StarRating value={rating} onChange={setRating} />
                <Field label="Komentarz (opcjonalnie)">
                  {(p) => (
                    <textarea
                      {...p}
                      rows={2}
                      maxLength={1000}
                      placeholder="Krótki komentarz, widoczny tylko dla prawników w module"
                      value={comment}
                      onChange={(e) => setComment(e.target.value)}
                      className="field min-h-20"
                    />
                  )}
                </Field>
                <div className="grid gap-2">
                  <Button
                    onClick={() => void act("complete", { action: "complete", ocena: rating || null, komentarz: comment.trim() || null })}
                    loading={busy === "complete"}
                    disabled={!!busy || (order.status === "ZAMKNIETE" && !rating)}
                  >
                    {busy !== "complete" && <CircleCheck className="size-4" aria-hidden />}
                    {order.status === "WYKONANE" ? "Potwierdzam wykonanie" : "Zapisz ocenę"}
                  </Button>
                  {order.status === "WYKONANE" && !order.problemZgloszonoAt && (
                    <Button variant="danger" onClick={() => setProblemOpen(true)} disabled={!!busy}>
                      Zgłoś problem
                    </Button>
                  )}
                </div>
              </div>
            )}
            {order.status === "ZAMKNIETE" && order.ocena != null && (
              <div className="flex flex-wrap items-center gap-3">
                <StarRating value={order.ocena} />
                {order.ocenaKomentarz && <span className="text-[13px] text-muted-foreground">„{order.ocenaKomentarz}”</span>}
              </div>
            )}
          </Card>
        )}

        {order.status === "ZAMKNIETE" && (
          <InfoBox variant="success" icon={CircleCheck}>
            Zlecenie zamknięte{order.zamknietoAt ? ` ${formatShort(order.zamknietoAt)}` : ""}
            {order.zamknietoAutomatycznie ? " automatycznie po 48 h" : ""}. Rozliczenie znajdziesz w „Rozliczeniach”.
          </InfoBox>
        )}
        {order.status === "WYGASLO" && <InfoBox variant="warn">Termin minął bez wybranego zastępcy. Zlecenie wygasło.</InfoBox>}
        {order.status === "ANULOWANE" && (
          <InfoBox variant="warn">
            Zlecenie anulowane{order.anulowanoAt ? ` ${formatShort(order.anulowanoAt)}` : ""}. Powód: {order.powodAnulowania}
          </InfoBox>
        )}

        <Card className="space-y-3.5">
          <h2 className="font-serif text-lg font-semibold">Podsumowanie</h2>
          <DefinitionList
            items={[
              ["Miejsce", [order.miejsce, order.wydzial].filter(Boolean).join(", ")],
              ["Termin", term],
              ["Czynność", [czynnoscLabel(order.czynnosc), ktoryTerminText(order.ktoryTermin)].filter(Boolean).join(", ")],
              ["Dziedzina", dziedzinaLabel(order.dziedzina)],
              ["Rola", rolaLabel(order.rolaZastepcy)],
              [
                "Wynagrodzenie",
                `${order.stawkaUzgodniona ? `${zl(order.stawkaUzgodniona)} netto (uzgodnione)` : order.stawka ? `${zl(order.stawka)} netto` : "czekam na propozycje"}${order.fakturaVat ? ", faktura VAT" : ""}`,
              ],
              ["Wybór", order.trybWyboru === "WYBIERAM" ? "wybieram sam" : "pierwszy, kto przyjmie"],
              ["Pilne", order.pilne ? `tak${order.pilnePunkty ? `, ${order.pilnePunkty} pkt` : ""}` : null],
              ["Kogo szukasz", KOGO.filter((k) => (k.value === "ADWOKAT" ? order.dlaAdwokatow : k.value === "RADCA" ? order.dlaRadcow : order.dlaAplikantow)).map((k) => k.short).join(", ")],
            ]}
          />
        </Card>

        <Card className="space-y-3.5">
          <h2 className="font-serif text-lg font-semibold">Przebieg</h2>
          <Timeline items={timeline(order)} />
        </Card>

        <ConfidentialSection
          orderId={order.id}
          numer={order.numer}
          data={order.poufne}
          files={order.pliki.filter((f) => f.rodzaj !== "RAPORT")}
          editable={confidentialEditable}
          note={
            order.zastepca && order.status !== "ANULOWANE"
              ? "Widzisz Ty i wybrany zastępca."
              : final
                ? "Widzisz tylko Ty."
                : "Widzisz tylko Ty. Odsłonimy je osobie, którą wybierzesz."
          }
          powerOfAttorney={isAplikant ? "Wzór upoważnienia dla aplikanta" : "Wzór pełnomocnictwa substytucyjnego"}
        />
      </div>

      <ActionSheet open={menuOpen} title="Zlecenie" actions={menuActions} onClose={() => setMenuOpen(false)} />

      <ConfirmSheet
        open={!!choosing}
        title={`Wybierasz: ${choosing?.osoba.nazwa ?? ""}`}
        confirmLabel="Wybieram"
        loading={busy === "select"}
        disabled={!!busy}
        onConfirm={async () => {
          if (!choosing) return
          const ok = await act("select", { action: "select", offerId: choosing.id })
          if (ok) setChoosing(null)
        }}
        onClose={() => setChoosing(null)}
      >
        {choosing && (
          <>
            <p className="mb-3 font-medium text-foreground">
              Stawka {zl(choosing.stawka)} netto{choosing.fakturaVat ? ", faktura VAT" : ""}.
            </p>
            <ul className="grid gap-2.5 text-[13.5px] text-foreground/80">
              <li className="flex gap-2.5">
                <Lock className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden />
                Odsłonimy sygnaturę, dane stron, Twoją instrukcję i pliki.
              </li>
              <li className="flex gap-2.5">
                <ShieldCheck className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden />
                Poprosimy o potwierdzenie przyjęcia{choosing.osoba.rola === "APLIKANT" ? "." : " substytucji."}
              </li>
              <li className="flex gap-2.5">
                <Send className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden />
                Pozostałe osoby dostaną wiadomość, że zlecenie jest obsadzone.
              </li>
              <li className="flex gap-2.5">
                <FileText className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden />
                {choosing.osoba.rola === "APLIKANT"
                  ? "Upoważnienie dla aplikanta wystawiasz sam. We wzorze są dane zlecenia."
                  : "Pełnomocnictwo substytucyjne wystawiasz sam. We wzorze są dane zlecenia."}
              </li>
            </ul>
          </>
        )}
      </ConfirmSheet>

      <ProblemSheet
        open={problemOpen}
        onClose={() => setProblemOpen(false)}
        value={problemText}
        onChange={setProblemText}
        busy={busy === "problem"}
        onSubmit={async () => {
          const ok = await act("problem", { action: "problem", opis: problemText.trim() })
          if (ok) {
            setProblemOpen(false)
            setProblemText("")
          }
        }}
      />

      <CancelSheet order={cancelTarget} onClose={() => setCancelTarget(null)} onDone={() => void invalidate()} />
    </Screen>
  )
}

function ProblemSheet({
  open,
  onClose,
  value,
  onChange,
  busy,
  onSubmit,
}: {
  open: boolean
  onClose: () => void
  value: string
  onChange: (value: string) => void
  busy: boolean
  onSubmit: () => void
}) {
  return (
    <Sheet open={open} title="Zgłoś problem z zastępstwem" onClose={onClose}>
      <div className="space-y-4">
        <p className="text-sm text-muted-foreground">
          Zgłoszenie trafi do opiekuna, a zlecenie nie zamknie się automatycznie. Zastępca dostanie informację.
        </p>
        <Field label="Co się stało? *">
          {(p) => (
            <textarea {...p} rows={4} maxLength={2000} value={value} onChange={(e) => onChange(e.target.value)} className="field min-h-28" />
          )}
        </Field>
        <div className="grid grid-cols-2 gap-2">
          <Button variant="outline" onClick={onClose} disabled={busy}>
            Wróć
          </Button>
          <Button variant="danger" onClick={onSubmit} loading={busy} disabled={busy || value.trim().length < 3}>
            Zgłoś problem
          </Button>
        </div>
      </div>
    </Sheet>
  )
}
