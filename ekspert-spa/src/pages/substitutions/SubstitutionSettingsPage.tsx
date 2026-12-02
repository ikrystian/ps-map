import { Check, Plus, ShieldCheck, X } from "lucide-react"
import { useState, type ReactNode } from "react"
import { Screen } from "@/components/Screen"
import { useToast } from "@/components/toast"
import { Button, Card, ErrorState, Field, ListSkeleton, PageHeader, Section, Toggle } from "@/components/ui"
import { api } from "@/lib/api"
import { CZYNNOSCI, DZIEDZINY } from "@shared/substitutions/constants"
import { searchAnyPlace } from "@shared/substitutions/places"
import { formatDay } from "@shared/substitutions/time"
import type { SettingsResponse } from "@shared/substitutions/types"
import { useSubstitutionAccess } from "./SubstitutionsLayout"
import { useInvalidateSubstitutions, useSettingsQuery } from "./queries"
import { SectionNav } from "./SectionNav"
import { InfoBox, PersonMeta, SubAvatar, ToggleChip } from "./ui"

type Settings = SettingsResponse["ustawienia"]

/** Wybór podzbioru słownika; „wszystkie zaznaczone” zapisujemy jako null (= bez ograniczeń). */
function toggleIn(list: string[] | null, all: readonly { value: string }[], value: string): string[] | null {
  const current = list ?? all.map((item) => item.value)
  const next = current.includes(value) ? current.filter((v) => v !== value) : [...current, value]
  return next.length === all.length ? null : next
}

export function SubstitutionSettingsPage() {
  const { data, error, isPending, refetch } = useSettingsQuery()
  const header = (
    <PageHeader title="Ustawienia zastępstw" subtitle="Decydujesz, jakie zlecenia do Ciebie trafiają" children={<SectionNav current="ustawienia" />} />
  )

  if (isPending) {
    return (
      <Screen header={header}>
        <ListSkeleton rows={4} label="Wczytywanie ustawień…" />
      </Screen>
    )
  }

  if (error || !data) {
    return (
      <Screen header={header}>
        <ErrorState error={error ?? new Error("Nie udało się wczytać ustawień.")} onRetry={() => void refetch()} />
      </Screen>
    )
  }

  return <SettingsForm initial={data} header={header} />
}

/** Formularz trzyma lokalny stan, więc zmiany nie są nadpisywane przy odświeżeniu danych z serwera. */
function SettingsForm({ initial, header }: { initial: SettingsResponse; header: ReactNode }) {
  const access = useSubstitutionAccess()
  const toast = useToast()
  const invalidate = useInvalidateSubstitutions()
  const [response, setResponse] = useState(initial)
  const [form, setForm] = useState<Settings>(initial.ustawienia)
  const [saving, setSaving] = useState(false)
  const [courtQuery, setCourtQuery] = useState("")
  const [addingCourt, setAddingCourt] = useState(false)
  const [rangeFrom, setRangeFrom] = useState("")
  const [rangeTo, setRangeTo] = useState("")

  const update = (patch: Partial<Settings>) => setForm((current) => ({ ...current, ...patch }))
  const courtSuggestions =
    courtQuery.trim().length >= 2 ? searchAnyPlace(courtQuery, 6).filter((place) => !form.sady.includes(place.nazwa)) : []

  const addRange = () => {
    if (!rangeFrom) {
      toast.error(new Error("Wybierz datę początkową."))
      return
    }
    const to = rangeTo || rangeFrom
    if (to < rangeFrom) {
      toast.error(new Error("Data końca jest wcześniejsza niż początek."))
      return
    }
    update({ niedostepnosc: [...form.niedostepnosc, { od: rangeFrom, do: to }].sort((a, b) => a.od.localeCompare(b.od)) })
    setRangeFrom("")
    setRangeTo("")
  }

  const save = async () => {
    if (form.czynnosci && form.czynnosci.length === 0) {
      toast.error(new Error("Zaznacz co najmniej jedną czynność."))
      return
    }
    if (form.dziedziny && form.dziedziny.length === 0) {
      toast.error(new Error("Zaznacz co najmniej jedną dziedzinę."))
      return
    }
    setSaving(true)
    try {
      const { zapisane: _zapisane, ...payload } = form
      const saved = await api<SettingsResponse>("/api/substitutions/settings", {
        method: "PUT",
        body: { ...payload, minStawka: form.minStawka || null },
      })
      setResponse(saved)
      setForm(saved.ustawienia)
      toast.success("Ustawienia zapisane.")
      void invalidate()
    } catch (e) {
      toast.error(e)
    } finally {
      setSaving(false)
    }
  }

  const card = response.karta

  return (
    <Screen
      header={header}
      footer={
        <Button className="w-full" onClick={() => void save()} loading={saving} disabled={saving}>
          {!saving && <Check className="size-4" aria-hidden />}
          Zapisz ustawienia
        </Button>
      }
    >
      <div className="space-y-6">
        <Card className="space-y-3.5">
          <Toggle
            label={<span className="text-[15px]">Przyjmuję zastępstwa</span>}
            description="Gdy wyłączysz, nie dostaniesz powiadomień, a Twoje konto nie pojawi się w zapytaniach. Własne zlecenia dodajesz dalej."
            checked={form.przyjmuje}
            onChange={(value) => update({ przyjmuje: value })}
          />
          <InfoBox variant="success" icon={ShieldCheck}>
            {response.weryfikacja}
          </InfoBox>
          {access.rola === "APLIKANT" && !access.mozePrzyjmowac && access.aplikantGotowyOd && (
            <InfoBox variant="warn">
              Zgłosisz się do zleceń od {formatDay(access.aplikantGotowyOd)}. Ustawienia możesz przygotować już teraz.
            </InfoBox>
          )}
        </Card>

        <Section title="Skąd zlecenia">
          <Card className="space-y-4">
            <Field label="Miasto">
              {(p) => (
                <input {...p} value={form.miasto} placeholder="Np. Warszawa" onChange={(e) => update({ miasto: e.target.value })} className="field" />
              )}
            </Field>

            <Field label={`Promień: ${form.promienKm} km`}>
              {(p) => (
                <input
                  {...p}
                  type="range"
                  min={5}
                  max={150}
                  step={5}
                  value={form.promienKm}
                  onChange={(e) => update({ promienKm: Number(e.target.value) })}
                  className="h-11 w-full accent-primary"
                />
              )}
            </Field>

            <div className="space-y-2">
              <span className="block text-sm font-medium">Albo konkretne sądy</span>
              <div className="flex flex-wrap gap-2">
                {form.sady.map((name) => (
                  <ToggleChip key={name} active icon={X} onClick={() => update({ sady: form.sady.filter((s) => s !== name) })}>
                    {name}
                  </ToggleChip>
                ))}
                {!addingCourt && (
                  <ToggleChip active={false} icon={Plus} onClick={() => setAddingCourt(true)}>
                    dodaj sąd
                  </ToggleChip>
                )}
              </div>
              {addingCourt && (
                <div className="space-y-2">
                  <input
                    autoFocus
                    aria-label="Szukaj sądu"
                    placeholder="Zacznij pisać, np. Mokotów albo Prokuratura Okręgowa"
                    value={courtQuery}
                    onChange={(e) => setCourtQuery(e.target.value)}
                    className="field"
                  />
                  {courtSuggestions.length > 0 && (
                    <ul className="overflow-hidden rounded-xl border border-border/60 bg-card">
                      {courtSuggestions.map((place) => (
                        <li key={place.nazwa} className="border-b border-border/30 last:border-b-0">
                          <button
                            type="button"
                            onClick={() => {
                              update({ sady: [...form.sady, place.nazwa] })
                              setCourtQuery("")
                              setAddingCourt(false)
                            }}
                            className="block min-h-11 w-full px-3.5 py-2 text-left text-[14px] active:bg-muted"
                          >
                            {place.nazwa}
                            <small className="block text-xs text-muted-foreground">{place.miasto}</small>
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                  <Button variant="ghost" size="sm" onClick={() => { setAddingCourt(false); setCourtQuery("") }}>
                    Anuluj
                  </Button>
                </div>
              )}
              <p className="text-xs text-muted-foreground">Zlecenia z wybranych sądów przyjdą niezależnie od promienia.</p>
            </div>

            <Toggle
              label="Zdalne z całej Polski"
              description="Rozprawy online, np. przed KIO albo w sądach z e-rozprawą."
              checked={form.zdalne}
              onChange={(value) => update({ zdalne: value })}
            />
          </Card>
        </Section>

        <Section title="Jakie zlecenia">
          <Card className="space-y-5">
            <div className="space-y-2">
              <span className="block text-sm font-medium">Czynności</span>
              <div className="flex flex-wrap gap-2">
                {CZYNNOSCI.map((item) => {
                  const active = !form.czynnosci || form.czynnosci.includes(item.value)
                  return (
                    <ToggleChip
                      key={item.value}
                      active={active}
                      icon={active ? Check : undefined}
                      onClick={() => update({ czynnosci: toggleIn(form.czynnosci, CZYNNOSCI, item.value) })}
                    >
                      {item.plural}
                    </ToggleChip>
                  )
                })}
              </div>
            </div>

            <div className="space-y-2">
              <span className="block text-sm font-medium">Dziedziny</span>
              <div className="flex flex-wrap gap-2">
                {DZIEDZINY.map((item) => {
                  const active = !form.dziedziny || form.dziedziny.includes(item.value)
                  return (
                    <ToggleChip
                      key={item.value}
                      active={active}
                      icon={active ? Check : undefined}
                      onClick={() => update({ dziedziny: toggleIn(form.dziedziny, DZIEDZINY, item.value) })}
                    >
                      {item.short}
                    </ToggleChip>
                  )
                })}
              </div>
            </div>

            <Field label="Minimalna stawka (zł netto)" hint="Zlecenia z niższą stawką nie przyjdą. „Czekam na propozycje” przychodzą zawsze.">
              {(p) => (
                <input
                  {...p}
                  type="number"
                  inputMode="numeric"
                  min={0}
                  step={10}
                  value={form.minStawka ?? ""}
                  placeholder="bez limitu"
                  onChange={(e) => update({ minStawka: e.target.value ? parseInt(e.target.value, 10) : null })}
                  className="field"
                />
              )}
            </Field>

            <div className="space-y-2.5">
              <span className="block text-sm font-medium">Nie przyjmuję w dniach</span>
              {form.niedostepnosc.length > 0 && (
                <div className="flex flex-wrap gap-2">
                  {form.niedostepnosc.map((range, index) => (
                    <ToggleChip
                      key={`${range.od}-${range.do}`}
                      active
                      icon={X}
                      onClick={() => update({ niedostepnosc: form.niedostepnosc.filter((_, i) => i !== index) })}
                    >
                      {range.od === range.do
                        ? formatDay(`${range.od}T12:00:00Z`)
                        : `${formatDay(`${range.od}T12:00:00Z`)} – ${formatDay(`${range.do}T12:00:00Z`)}`}
                    </ToggleChip>
                  ))}
                </div>
              )}
              <div className="grid grid-cols-2 gap-2.5">
                <Field label="Od">
                  {(p) => <input {...p} type="date" value={rangeFrom} onChange={(e) => setRangeFrom(e.target.value)} className="field" />}
                </Field>
                <Field label="Do">
                  {(p) => (
                    <input {...p} type="date" value={rangeTo} min={rangeFrom || undefined} onChange={(e) => setRangeTo(e.target.value)} className="field" />
                  )}
                </Field>
              </div>
              <Button variant="outline" className="w-full" onClick={addRange}>
                <Plus className="size-4" aria-hidden />
                Dodaj zakres
              </Button>
            </div>
          </Card>
        </Section>

        <Section title="Powiadomienia">
          <Card className="space-y-1 divide-y divide-border/30">
            <Toggle
              label="E-mail od razu"
              description="Każde nowe zlecenie, które pasuje do ustawień."
              checked={form.emailOdRazu}
              onChange={(value) => update({ emailOdRazu: value, zestawienieDzienne: value ? false : form.zestawienieDzienne })}
            />
            <Toggle
              label="Zestawienie raz dziennie"
              description="Jeden mail o 7:30 zamiast kilku w ciągu dnia."
              checked={form.zestawienieDzienne}
              onChange={(value) => update({ zestawienieDzienne: value, emailOdRazu: value ? false : form.emailOdRazu })}
            />
            <Toggle
              label="SMS przy pilnych"
              description={
                response.smsDostepny
                  ? "Na numer z profilu. W pakietach Premium i Biznes."
                  : "Dostępne w pakietach Premium i Biznes."
              }
              checked={form.smsPilne && response.smsDostepny}
              disabled={!response.smsDostepny}
              onChange={(value) => update({ smsPilne: value })}
            />
            <Toggle
              label="Przypomnienie dzień przed terminem"
              description="Mail i SMS o 18:00 z adresem i salą."
              checked={form.przypomnienie}
              onChange={(value) => update({ przypomnienie: value })}
            />
          </Card>
        </Section>

        <Section title="Twoja karta zastępcy">
          <Card className="space-y-3">
            <p className="text-xs text-muted-foreground">
              Tyle widzą zlecający przy Twojej ofercie. Oceny są widoczne tylko dla prawników w module zastępstw.
            </p>
            <div className="flex items-start gap-3">
              <SubAvatar inicjaly={card.inicjaly} kolor={card.kolor} />
              <div className="min-w-0">
                <b className="text-[15px]">{card.nazwa}</b>
                <div className="mt-1">
                  <PersonMeta osoba={card} />
                </div>
              </div>
            </div>
          </Card>
        </Section>
      </div>
    </Screen>
  )
}
