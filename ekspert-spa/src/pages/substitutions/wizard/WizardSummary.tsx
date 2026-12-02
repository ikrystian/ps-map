import { Clock, Lock, Send, TriangleAlert } from "lucide-react"
import type { ReactNode } from "react"
import { Card, cn } from "@/components/ui"
import { plural } from "@/lib/format"
import { zl } from "@shared/substitutions/client"
import {
  KOGO,
  URGENT_POINTS,
  czynnoscLabel,
  dziedzinaLabel,
  joinWithAnd,
  ktoryTerminText,
  ofertyDoLabel,
  rolaLabel,
  whoList,
} from "@shared/substitutions/constants"
import { formatTermin } from "@shared/substitutions/time"
import type { TrustedSubstituteDTO } from "@shared/substitutions/types"
import { DefinitionList, InfoBox, RemotePill } from "../ui"
import { isUnder24h, termDate, type WizardForm } from "./form"

function Block({
  step,
  title,
  locked,
  onEdit,
  items,
}: {
  step: number
  title: string
  locked?: boolean
  onEdit: (step: number) => void
  items: [string, ReactNode][]
}) {
  return (
    <Card className={cn("space-y-3", locked && "border-secondary/50")}>
      <div className="flex items-center gap-2">
        {locked && <Lock className="size-3.5 text-secondary" aria-hidden />}
        <h3 className="text-[11px] font-bold uppercase tracking-wider text-foreground/80">{title}</h3>
        <button type="button" onClick={() => onEdit(step)} className="ml-auto min-h-9 px-1 text-[13px] font-semibold text-primary">
          Zmień
        </button>
      </div>
      <DefinitionList items={items} />
    </Card>
  )
}

const missing = <span className="text-muted-foreground">nie podano</span>

/** Ostatni krok: podsumowanie z „Zmień” przy każdej sekcji, kogo powiadomimy i oświadczenie. */
export function WizardSummary({
  form,
  filesCount,
  trusted,
  points,
  editing,
  statement,
  onStatement,
  onEdit,
}: {
  form: WizardForm
  filesCount: number
  trusted: TrustedSubstituteDTO[]
  points: number
  editing: boolean
  statement: boolean
  onStatement: (value: boolean) => void
  onEdit: (step: number) => void
}) {
  const date = termDate(form)
  const asked = trusted.find((t) => t.id === form.zapytanieDoId)
  const direct = form.jakSzukamy === "zapytanie" && !editing
  const who = whoList(form)
  const amount = parseInt(form.stawka, 10)
  const remote = form.typMiejsca === "ZDALNIE"
  const where = remote ? "z całej Polski, którzy przyjmują rozprawy zdalne" : "z zasięgiem obejmującym to miejsce"
  const instruction = form.instrukcja.trim()

  return (
    <div className="space-y-3.5">
      <Block
        step={1}
        title="Czynność"
        onEdit={onEdit}
        items={[
          ["Tytuł", form.tytul],
          ["Rodzaj", [czynnoscLabel(form.czynnosc), dziedzinaLabel(form.dziedzina), ktoryTerminText(form.ktoryTermin)].filter(Boolean).join(" · ")],
          ["Zastępca jako", rolaLabel(form.rolaZastepcy)],
          ["Opis", form.opis.trim() || missing],
        ]}
      />
      <Block
        step={2}
        title="Miejsce i termin"
        onEdit={onEdit}
        items={[
          [
            "Miejsce",
            <span key="m" className="inline-flex flex-wrap items-center gap-1.5">
              {[form.miejsce, form.wydzial].filter((v) => v.trim()).join(", ")}
              {remote && <RemotePill />}
            </span>,
          ],
          ["Termin", form.terminDoUstalenia ? "do ustalenia z zastępcą" : date ? formatTermin(date, !!form.godzina, false) : missing],
          ["Oferty do", ofertyDoLabel(form.ofertyDoTryb)],
        ]}
      />
      <Block
        step={3}
        title="Kogo i za ile"
        onEdit={onEdit}
        items={[
          ["Kogo szukasz", who.map((r) => KOGO.find((k) => k.value === r)?.label).join(", ")],
          ["Jak szukamy", direct ? `najpierw zapytanie do: ${asked?.nazwa ?? "—"}, potem giełda` : "giełda, powiadomienie mailem"],
          [
            "Wynagrodzenie",
            `${form.stawkaTryb === "kwota" ? `${zl(amount)} netto` : "czekam na propozycje"}${form.fakturaVat ? ", faktura VAT" : ", bez faktury"}`,
          ],
          ["Wybór", form.trybWyboru === "WYBIERAM" ? "wybierasz sam spośród ofert" : "pierwszy, kto przyjmie Twoją stawkę"],
          ["Pilne", form.pilne ? `tak, ${URGENT_POINTS} punktów (zostanie ${points - URGENT_POINTS})` : ""],
        ]}
      />
      <Block
        step={4}
        title="Dane poufne dla wybranego"
        locked
        onEdit={onEdit}
        items={[
          ["Sygnatura", form.sygnatura.trim() || missing],
          ["Strony", form.strony.trim() || missing],
          ["Instrukcja", instruction ? (instruction.length > 90 ? `${instruction.slice(0, 90)}…` : instruction) : missing],
          ["Dokumenty", `${filesCount} ${plural(filesCount, "plik", "pliki", "plików")}`],
        ]}
      />

      {!editing && (
        <InfoBox icon={Send}>
          {direct
            ? `Po publikacji wyślemy zapytanie do: ${asked?.nazwa ?? "—"}. Ma 13 godzin na odpowiedź. Jeśli odmówi albo nie odpowie, zlecenie samo trafi na giełdę.`
            : `Po publikacji wyślemy maila do zweryfikowanych ${joinWithAnd(who.map((r) => KOGO.find((k) => k.value === r)!.genitivePlural))} ${where}${form.pilne ? ", a do wszystkich pasujących także SMS" : ""}.`}
        </InfoBox>
      )}
      {editing && <InfoBox>Po zapisaniu zmian zgłoszeni prawnicy dostaną informację, że zlecenie się zmieniło.</InfoBox>}
      {!instruction && (
        <InfoBox variant="warn" icon={TriangleAlert}>
          Nie ma instrukcji dla zastępcy. Możesz ją dodać po wyborze, ale wcześniej łatwiej się przygotować.
        </InfoBox>
      )}
      {isUnder24h(form) && (
        <InfoBox variant="warn" icon={Clock}>
          Do terminu zostało mniej niż 24 godziny.{form.pilne || editing ? "" : " Rozważ oznaczenie jako pilne (krok 3)."}
        </InfoBox>
      )}

      <label className="flex min-h-11 cursor-pointer items-start gap-3 pt-1 text-[14px]">
        <input type="checkbox" className="mt-0.5 size-5 shrink-0 accent-primary" checked={statement} onChange={(e) => onStatement(e.target.checked)} />
        <span>
          Opis dla wszystkich nie zawiera nazwisk stron, sygnatury ani innych danych, po których da się rozpoznać klienta.
          <small className="block text-xs text-muted-foreground">Wymagane. Tak chronimy tajemnicę zawodową.</small>
        </span>
      </label>
    </div>
  )
}
