import { CircleCheck, FileText, Plus } from "lucide-react"
import { Button, Card, cn } from "@/components/ui"
import { formatShort } from "@shared/substitutions/time"
import { IdBadge, InfoBox, Timeline, UrgentPill, type TimelineItem } from "../ui"

export interface PublishResult {
  message: string
  id: string
  numer: string | null
  status: string
  pilne: boolean
  ofertyDo: string | null
  zapytanieWazneDo: string | null
}

/** Ekran po publikacji: co już się stało i co dalej. */
export function WizardSuccess({
  result,
  askedName,
  firstComes,
  onNew,
  onOpen,
}: {
  result: PublishResult
  askedName: string | null
  firstComes: boolean
  onNew: () => void
  onOpen: () => void
}) {
  const direct = result.status === "ZAPYTANIE"
  const steps: TimelineItem[] = direct
    ? [
        { state: "ok", title: `Zapytanie wysłane do: ${askedName ?? "wybranej osoby"}`, note: "przed chwilą" },
        { state: "teraz", title: "Czekamy na odpowiedź", note: result.zapytanieWazneDo ? `do ${formatShort(result.zapytanieWazneDo)}` : "do 13 godzin" },
        { state: "przyszle", title: "Jeśli odmówi: zlecenie na giełdzie", note: "powiadomimy pasujących prawników" },
        { state: "przyszle", title: "Zastępca potwierdza przyjęcie", note: "wtedy odsłonimy mu sygnaturę, strony i pliki" },
        { state: "przyszle", title: "Raport po czynności", note: "potwierdzasz go albo zamkniemy zlecenie po 48 h" },
      ]
    : [
        { state: "ok", title: "Opublikowane, powiadomienia wysłane", note: result.pilne ? "mail i SMS, przed chwilą" : "mail, przed chwilą" },
        {
          state: "teraz",
          title: firstComes ? "Czekamy, aż ktoś przyjmie" : "Zbierasz oferty",
          note: firstComes ? "pierwsza akceptacja bierze zlecenie" : result.ofertyDo ? `do: ${formatShort(result.ofertyDo)}` : null,
        },
        { state: "przyszle", title: firstComes ? "Zastępca przyjmuje zlecenie" : "Wybierasz zastępcę", note: "wtedy odsłonimy mu sygnaturę, strony i pliki" },
        { state: "przyszle", title: "Zastępca potwierdza przyjęcie" },
        { state: "przyszle", title: "Raport po czynności", note: "potwierdzasz go albo zamkniemy zlecenie po 48 h" },
      ]

  const text = direct
    ? `${askedName ?? "Wybrana osoba"} dostaje maila i powiadomienie w panelu. O odpowiedzi dowiesz się od razu.`
    : `Wysłaliśmy maila do pasujących prawników${result.pilne ? " i SMS do tych, którzy je włączyli (pobraliśmy punkty)" : ""}. ${
        firstComes
          ? "Gdy ktoś przyjmie zlecenie, od razu dostaniesz powiadomienie."
          : "Każdą ofertę zobaczysz w „Moich zleceniach”, a o każdej dostaniesz powiadomienie."
      }`

  return (
    <Card className={cn("px-5 py-8 text-center")}>
      <div className="mx-auto mb-4 grid size-16 place-items-center rounded-full bg-primary/15 text-primary">
        <CircleCheck className="size-8" aria-hidden />
      </div>
      <div className="mb-2.5 flex justify-center gap-1.5">
        <IdBadge numer={result.numer} />
        {result.pilne && <UrgentPill />}
      </div>
      <h2 className="font-serif text-2xl font-semibold">{direct ? "Zapytanie wysłane" : "Zlecenie opublikowane"}</h2>
      <p className="mx-auto mt-2 max-w-md text-sm text-muted-foreground">{text}</p>
      <div className="mx-auto mt-7 max-w-md text-left">
        <Timeline items={steps} />
      </div>
      <InfoBox icon={FileText} className="mx-auto mt-6 max-w-md text-left">
        Pełnomocnictwo substytucyjne (dla aplikanta: upoważnienie) wystawiasz sam po wyborze zastępcy. Wzór pobierzesz w szczegółach
        zlecenia.
      </InfoBox>
      <div className="mt-6 grid gap-2.5">
        <Button onClick={onOpen}>Przejdź do zlecenia</Button>
        <Button variant="outline" onClick={onNew}>
          <Plus className="size-4" aria-hidden />
          Dodaj kolejne zlecenie
        </Button>
      </div>
    </Card>
  )
}
