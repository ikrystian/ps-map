import { Coins, List, Monitor, Plus, SlidersHorizontal, Zap } from "lucide-react"
import { useDeferredValue, useMemo, useState } from "react"
import { Link } from "react-router-dom"
import { Sheet } from "@/components/Sheet"
import { Screen } from "@/components/Screen"
import { Button, ButtonLink, Card, EmptyState, ErrorState, Field, ListSkeleton, PageHeader, Section, SearchInput, Segmented, cn } from "@/components/ui"
import { formatOffersCount, plural } from "@/lib/format"
import { useStickyState } from "@/lib/sticky"
import { zl } from "@shared/substitutions/client"
import { CZYNNOSCI, SELECTION_MODE_LABELS, czynnoscLabel, dziedzinaLabel, foldText } from "@shared/substitutions/constants"
import { daysUntil, formatDay, formatTermin, formatWeekday } from "@shared/substitutions/time"
import type { DirectRequestDTO, MarketOrderDTO } from "@shared/substitutions/types"
import { DirectRequestCard, type RequestAnswer } from "./DirectRequestCard"
import { MarketOrderSheet } from "./MarketOrderSheet"
import { useSubstitutionAccess } from "./SubstitutionsLayout"
import { SectionNav } from "./SectionNav"
import { SUBSTITUTIONS_PATH, useMarketQuery } from "./queries"
import { Countdown, IdBadge, InfoBox, Pill, PlaceIcon, RemotePill, StatTile, ToggleChip, UrgentPill, WhoTags } from "./ui"

type ChipKey = "pasujace" | "zdalnie" | "pilne" | "stawka"
type SortKey = "termin" | "nowe"

const ALL = "all"

const orders = (n: number) => plural(n, "zlecenie", "zlecenia", "zleceń")

export function MarketPage() {
  const access = useSubstitutionAccess()
  const { data, error, isPending, refetch } = useMarketQuery()

  const [query, setQuery] = useStickyState("substitutions.market.query", "")
  const [chips, setChips] = useStickyState<ChipKey[]>("substitutions.market.chips", [])
  const [sort, setSort] = useStickyState<SortKey>("substitutions.market.sort", "termin")
  const [voivodeship, setVoivodeship] = useStickyState("substitutions.market.voivodeship", ALL)
  const [activity, setActivity] = useStickyState("substitutions.market.activity", ALL)
  const [within, setWithin] = useStickyState("substitutions.market.within", ALL)
  const [filtersOpen, setFiltersOpen] = useState(false)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  // Odpowiedzi na zapytania trzymamy lokalnie, jak w panelu: po odświeżeniu giełdy zapytanie znika z listy
  const [answered, setAnswered] = useState<{ request: DirectRequestDTO; answer: RequestAnswer }[]>([])
  const deferredQuery = useDeferredValue(query)

  const filtered = useMemo(() => {
    if (!data) return []
    const needle = foldText(deferredQuery.trim())
    const list = data.zlecenia.filter((z) => {
      if (needle) {
        const haystack = foldText(
          [z.tytul, z.miejsce, z.miasto, z.wydzial, czynnoscLabel(z.czynnosc), dziedzinaLabel(z.dziedzina)].filter(Boolean).join(" ")
        )
        if (!haystack.includes(needle)) return false
      }
      if (voivodeship !== ALL && z.wojewodztwo !== voivodeship) return false
      if (activity !== ALL && z.czynnosc !== activity) return false
      if (within !== ALL && !(z.termin && !z.terminDoUstalenia && daysUntil(z.termin) <= Number(within))) return false
      if (chips.includes("pasujace") && !z.pasuje) return false
      if (chips.includes("zdalnie") && z.typMiejsca !== "ZDALNIE") return false
      if (chips.includes("pilne") && !z.pilne) return false
      if (chips.includes("stawka") && !z.stawka) return false
      return true
    })
    return list.sort((a, b) => {
      if (sort === "nowe") return (b.opublikowanoAt ?? "").localeCompare(a.opublikowanoAt ?? "")
      if (a.pilne !== b.pilne) return a.pilne ? -1 : 1
      return (a.termin ?? "9999").localeCompare(b.termin ?? "9999")
    })
  }, [data, deferredQuery, voivodeship, activity, within, chips, sort])

  const toggleChip = (key: ChipKey) =>
    setChips(chips.includes(key) ? chips.filter((chip) => chip !== key) : [...chips, key])

  const header = (
    <PageHeader
      title="Giełda zastępstw"
      subtitle="Zlecenia od innych pełnomocników"
      children={<SectionNav current="market" />}
      action={
        access.mozeZlecac ? (
          <ButtonLink to={`${SUBSTITUTIONS_PATH}/dodaj`} size="sm" className="min-h-10">
            <Plus className="size-4" aria-hidden />
            Zlecenie
          </ButtonLink>
        ) : undefined
      }
    />
  )

  if (isPending) {
    return (
      <Screen header={header}>
        <ListSkeleton rows={4} label="Wczytywanie giełdy…" />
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

  const activities = CZYNNOSCI.filter((c) => data.zlecenia.some((z) => z.czynnosc === c.value))
  const pendingRequests = data.zapytania.filter((r) => !answered.some((a) => a.request.id === r.id))
  const stats = data.statystyki
  const selected = data.zlecenia.find((z) => z.id === selectedId) ?? null
  const filtersActive = voivodeship !== ALL || activity !== ALL || within !== ALL

  return (
    <Screen header={header} refreshable>
      <div className="space-y-5">
        {answered.map(({ request, answer }) => (
          <DirectRequestCard key={request.id} request={request} answer={answer} onAnswered={() => undefined} />
        ))}
        {pendingRequests.map((request) => (
          <DirectRequestCard
            key={request.id}
            request={request}
            onAnswered={(answer) => setAnswered((list) => [...list, { request, answer }])}
          />
        ))}

        {!access.mozePrzyjmowac && access.aplikantGotowyOd && (
          <InfoBox variant="warn">
            Jako aplikant zgłosisz się do zleceń od {formatDay(access.aplikantGotowyOd)} — po 6 miesiącach aplikacji. Zlecenia
            zobaczysz tylko wtedy, gdy zlecający dopuści aplikantów.
          </InfoBox>
        )}

        <div className="grid grid-cols-2 gap-3">
          <StatTile label="Pasujące do Twoich ustawień" value={stats.pasujace} unit={orders(stats.pasujace)} />
          <StatTile label="Na najbliższe 3 dni" value={stats.najblizsze3Dni} unit={orders(stats.najblizsze3Dni)} />
          <StatTile label="Zdalne, z całej Polski" value={stats.zdalne} unit={orders(stats.zdalne)} />
          <StatTile label="Twoje oferty czekają" value={stats.mojeOfertyOczekujace} />
        </div>

        <div className="space-y-3">
          <div className="flex items-center gap-2">
            <SearchInput
              value={query}
              onChange={setQuery}
              label="Szukaj zleceń"
              placeholder="Sąd, miasto, czynność…"
            />
            <button
              type="button"
              onClick={() => setFiltersOpen(true)}
              aria-label="Filtry"
              className={cn(
                "relative grid size-12 shrink-0 place-items-center rounded-xl border transition-colors active:bg-muted",
                filtersActive ? "border-primary bg-primary/10 text-primary" : "border-border/60 bg-card text-muted-foreground"
              )}
            >
              <SlidersHorizontal className="size-5" aria-hidden />
              {filtersActive && <span className="absolute right-2 top-2 size-2 rounded-full bg-primary" />}
            </button>
          </div>

          <div className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4 py-0.5">
            <ToggleChip active={chips.includes("pasujace")} onClick={() => toggleChip("pasujace")} icon={SlidersHorizontal}>
              Pasujące do mnie
            </ToggleChip>
            <ToggleChip active={chips.includes("zdalnie")} onClick={() => toggleChip("zdalnie")} icon={Monitor}>
              Zdalnie
            </ToggleChip>
            <ToggleChip active={chips.includes("pilne")} onClick={() => toggleChip("pilne")} icon={Zap}>
              Pilne
            </ToggleChip>
            <ToggleChip active={chips.includes("stawka")} onClick={() => toggleChip("stawka")} icon={Coins}>
              Z podaną stawką
            </ToggleChip>
          </div>

          <p className="text-xs text-muted-foreground">
            {data.ustawienia.opis}{" "}
            <Link to={`${SUBSTITUTIONS_PATH}/ustawienia`} className="font-medium text-primary hover:underline">
              Zmień
            </Link>
          </p>
          {!data.ustawienia.zapisane && (
            <InfoBox>
              Ustaw miasto, promień dojazdu i rodzaje czynności — wtedy powiadomimy Cię tylko o zleceniach, które Ci pasują.
            </InfoBox>
          )}
        </div>

        <Section
          title={`Zlecenia (${filtered.length})`}
          action={
            <Segmented
              label="Sortowanie"
              value={sort}
              onChange={setSort}
              options={[
                { value: "termin", label: "Termin" },
                { value: "nowe", label: "Najnowsze" },
              ]}
            />
          }
        >
          {filtered.length === 0 ? (
            <EmptyState icon={List} title="Brak zleceń dla tych filtrów">
              {data.zlecenia.length === 0
                ? "Na giełdzie nie ma teraz otwartych zleceń, które możesz przyjąć. Damy znać, gdy pojawi się pasujące."
                : "Zmień filtry albo wyłącz „Pasujące do mnie”."}
            </EmptyState>
          ) : (
            <ul className="space-y-3">
              {filtered.map((order) => (
                <li key={order.id}>
                  <MarketCard order={order} onOpen={() => setSelectedId(order.id)} />
                </li>
              ))}
            </ul>
          )}
        </Section>
      </div>

      <FiltersSheet
        open={filtersOpen}
        onClose={() => setFiltersOpen(false)}
        voivodeship={voivodeship}
        onVoivodeship={setVoivodeship}
        activity={activity}
        onActivity={setActivity}
        within={within}
        onWithin={setWithin}
        voivodeships={data.wojewodztwa}
        activities={activities}
        count={filtered.length}
      />

      <MarketOrderSheet order={selected} canTake={access.mozePrzyjmowac} onClose={() => setSelectedId(null)} />
    </Screen>
  )
}

function MarketCard({ order, onOpen }: { order: MarketOrderDTO; onOpen: () => void }) {
  const mine = order.mojaOferta?.status === "OCZEKUJE"
  const term = order.termin && !order.terminDoUstalenia
  const remote = order.typMiejsca === "ZDALNIE"

  return (
    <button
      type="button"
      onClick={onOpen}
      className="block w-full rounded-2xl border border-border/40 bg-card p-4 text-left shadow-card transition-colors active:bg-muted/60"
    >
      <div className="flex flex-wrap items-center gap-1.5">
        <IdBadge numer={order.numer} />
        {order.pilne && <UrgentPill />}
        {remote && <RemotePill />}
        {mine && (
          <Pill className="bg-primary text-primary-foreground">
            Twoja oferta
          </Pill>
        )}
      </div>

      <h3 className="mt-2.5 break-words text-[15px] font-semibold leading-snug">{order.tytul}</h3>

      <div className="mt-2.5 flex items-start gap-2.5">
        <PlaceIcon typ={order.typMiejsca} className="mt-0.5 text-muted-foreground" />
        <div className="min-w-0">
          <p className="font-medium">{order.miejsce}</p>
          <p className="text-xs text-muted-foreground">
            {[order.wydzial, remote ? "cała Polska" : order.wojewodztwo].filter(Boolean).join(" · ")}
          </p>
        </div>
      </div>

      <dl className="mt-3.5 grid grid-cols-2 gap-x-3 gap-y-3 text-sm">
        <div>
          <dt className="text-[11px] uppercase tracking-wider text-muted-foreground">Termin</dt>
          <dd className="mt-0.5 font-medium tabular-nums">
            {term ? formatTermin(order.termin, order.terminMaGodzine, false, { weekday: false }) : "Do ustalenia"}
          </dd>
          <dd className="text-xs text-muted-foreground">{term ? formatWeekday(order.termin!) : "termin do ustalenia"}</dd>
        </div>
        <div>
          <dt className="text-[11px] uppercase tracking-wider text-muted-foreground">Wynagrodzenie</dt>
          <dd className="mt-0.5 font-medium">{order.stawka ? `${zl(order.stawka)} netto` : "Czekam na propozycje"}</dd>
          <dd className="text-xs text-muted-foreground">{order.fakturaVat ? "faktura VAT" : "bez faktury"}</dd>
        </div>
        <div>
          <dt className="text-[11px] uppercase tracking-wider text-muted-foreground">Kogo szuka</dt>
          <dd className="mt-1">
            <WhoTags flags={order} />
          </dd>
        </div>
        <div>
          <dt className="text-[11px] uppercase tracking-wider text-muted-foreground">Oferty</dt>
          <dd className="mt-0.5">{formatOffersCount(order.liczbaOfert)}</dd>
          <dd className="text-xs text-muted-foreground">{SELECTION_MODE_LABELS[order.trybWyboru].short}</dd>
        </div>
      </dl>

      <div className="mt-4 flex items-center justify-between gap-3 border-t border-border/40 pt-3">
        {order.przyjmujeOferty ? (
          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-secondary">
            Oferty jeszcze: <Countdown to={order.ofertyDo} />
          </span>
        ) : (
          <span className="text-xs text-muted-foreground">nie przyjmuje ofert</span>
        )}
        <span className="shrink-0 text-sm font-semibold text-primary">
          {mine ? "Zobacz ofertę" : order.trybWyboru === "PIERWSZY" ? "Przyjmuję" : "Zgłoś się"}
        </span>
      </div>
    </button>
  )
}

function FiltersSheet(props: {
  open: boolean
  onClose: () => void
  voivodeship: string
  onVoivodeship: (value: string) => void
  activity: string
  onActivity: (value: string) => void
  within: string
  onWithin: (value: string) => void
  voivodeships: string[]
  activities: { value: string; label: string }[]
  count: number
}) {
  return (
    <Sheet open={props.open} title="Filtry" onClose={props.onClose}>
      <div className="space-y-4">
        <Field label="Województwo">
          {(p) => (
            <select {...p} value={props.voivodeship} onChange={(e) => props.onVoivodeship(e.target.value)} className="field">
              <option value={ALL}>Wszystkie województwa</option>
              {props.voivodeships.map((w) => (
                <option key={w} value={w}>
                  {w}
                </option>
              ))}
            </select>
          )}
        </Field>
        <Field label="Czynność">
          {(p) => (
            <select {...p} value={props.activity} onChange={(e) => props.onActivity(e.target.value)} className="field">
              <option value={ALL}>Wszystkie czynności</option>
              {props.activities.map((c) => (
                <option key={c.value} value={c.value}>
                  {c.label}
                </option>
              ))}
            </select>
          )}
        </Field>
        <Field label="Termin">
          {(p) => (
            <select {...p} value={props.within} onChange={(e) => props.onWithin(e.target.value)} className="field">
              <option value={ALL}>Dowolny termin</option>
              <option value="3">Najbliższe 3 dni</option>
              <option value="7">Najbliższy tydzień</option>
            </select>
          )}
        </Field>
        <Card flush className="p-3 text-xs text-muted-foreground">
          Zlecenia spełniające filtry: <b className="text-foreground">{props.count}</b>
        </Card>
        <div className="grid grid-cols-2 gap-2">
          <Button variant="outline" onClick={() => {
            props.onVoivodeship(ALL)
            props.onActivity(ALL)
            props.onWithin(ALL)
          }}>
            Wyczyść
          </Button>
          <Button onClick={props.onClose}>Pokaż zlecenia</Button>
        </div>
      </div>
    </Sheet>
  )
}
