import { Search } from "lucide-react"
import { useState } from "react"
import { Field, cn } from "@/components/ui"
import { TYPY_MIEJSCA, type TypMiejscaKey } from "@shared/substitutions/constants"
import { WOJEWODZTWA, findPlace, searchPlaces, type PlaceEntry } from "@shared/substitutions/places"
import { PlaceIcon } from "../ui"
import type { WizardForm } from "./form"

type Patch = (patch: Partial<WizardForm>) => void

/** Kafle „Gdzie odbywa się czynność”, nazwa z podpowiedziami, wydział i — gdy miejsca nie ma na liście — miejscowość. */
export function PlaceField({ form, update, disabled }: { form: WizardForm; update: Patch; disabled?: boolean }) {
  const [focused, setFocused] = useState(false)
  const typ = TYPY_MIEJSCA.find((t) => t.value === form.typMiejsca) ?? TYPY_MIEJSCA[0]
  const suggestions = focused ? searchPlaces(form.typMiejsca, form.miejsce) : []
  const known = form.miejsce.trim() ? findPlace(form.typMiejsca, form.miejsce) : undefined
  const needsCity = form.typMiejsca !== "ZDALNIE" && !!form.miejsce.trim() && !known

  const choose = (place: PlaceEntry) => {
    update({ miejsce: place.nazwa, miasto: place.miasto, wojewodztwo: place.wojewodztwo })
    setFocused(false)
  }

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-2.5">
        {TYPY_MIEJSCA.map((t) => {
          const active = form.typMiejsca === t.value
          return (
            <button
              key={t.value}
              type="button"
              disabled={disabled}
              aria-pressed={active}
              onClick={() => update({ typMiejsca: t.value as TypMiejscaKey, miejsce: "", miasto: "", wojewodztwo: "" })}
              className={cn(
                "rounded-xl border px-2 pb-3 pt-3.5 text-center transition-colors disabled:opacity-60",
                active ? "border-primary bg-primary/10" : "border-border/60 bg-card"
              )}
            >
              <PlaceIcon typ={t.value} className={cn("mx-auto mb-1.5", active ? "text-primary" : "text-muted-foreground")} />
              <b className="block text-[13px]">{t.label}</b>
              <small className="mt-0.5 block text-[11px] leading-tight text-muted-foreground">{t.hint}</small>
            </button>
          )
        })}
      </div>

      <div className="relative">
        <Field label={`${typ.fieldLabel} *`}>
          {(props) => (
            <div className="relative">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
              <input
                {...props}
                autoComplete="off"
                disabled={disabled}
                placeholder={form.typMiejsca === "SAD" ? "Zacznij pisać, np. Mokotów" : "Zacznij pisać nazwę"}
                value={form.miejsce}
                onFocus={() => setFocused(true)}
                onBlur={() => setTimeout(() => setFocused(false), 150)}
                onChange={(e) => update({ miejsce: e.target.value })}
                className="field pl-10"
              />
            </div>
          )}
        </Field>
        {focused && (
          <div className="absolute inset-x-0 top-[calc(100%+4px)] z-20 max-h-64 overflow-auto rounded-xl border border-border/60 bg-card p-1 shadow-xl">
            {suggestions.length > 0 ? (
              suggestions.map((place) => (
                <button
                  key={place.nazwa}
                  type="button"
                  onMouseDown={(e) => {
                    e.preventDefault()
                    choose(place)
                  }}
                  onTouchStart={(e) => {
                    e.preventDefault()
                    choose(place)
                  }}
                  className="block w-full rounded-lg px-3 py-2.5 text-left text-[13.5px] active:bg-muted"
                >
                  {place.nazwa}
                  <small className="block text-[11.5px] text-muted-foreground">{[place.adres, place.zrodlo].filter(Boolean).join(" · ")}</small>
                </button>
              ))
            ) : (
              <div className="px-3 py-2.5 text-[13px] text-muted-foreground">Brak na liście. Wpisz pełną nazwę i podaj miejscowość poniżej.</div>
            )}
          </div>
        )}
        {known?.adres && <p className="mt-2 text-xs text-muted-foreground">Adres: {known.adres}</p>}
      </div>

      <Field label="Wydział, sala">
        {(props) => (
          <input
            {...props}
            disabled={disabled}
            placeholder="Np. I Wydział Cywilny, sala 112"
            value={form.wydzial}
            onChange={(e) => update({ wydzial: e.target.value })}
            className="field"
          />
        )}
      </Field>

      {needsCity && (
        <>
          <Field label="Miejscowość *">
            {(props) => (
              <input
                {...props}
                disabled={disabled}
                placeholder="Np. Pruszków"
                value={form.miasto}
                onChange={(e) => update({ miasto: e.target.value })}
                className="field"
              />
            )}
          </Field>
          <Field label="Województwo">
            {(props) => (
              <select
                {...props}
                disabled={disabled}
                value={form.wojewodztwo}
                onChange={(e) => update({ wojewodztwo: e.target.value })}
                className="field"
              >
                <option value="">Wybierz województwo</option>
                {WOJEWODZTWA.map((w) => (
                  <option key={w} value={w}>
                    {w}
                  </option>
                ))}
              </select>
            )}
          </Field>
        </>
      )}
    </div>
  )
}
