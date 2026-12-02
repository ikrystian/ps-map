import { ArrowLeft, Check, Loader2, Lock, Send, TriangleAlert, Zap } from "lucide-react"
import { useEffect, useRef, useState, type ReactNode } from "react"
import { useNavigate, useSearchParams } from "react-router-dom"
import { Screen } from "@/components/Screen"
import { useToast } from "@/components/toast"
import { Button, ButtonLink, Card, EmptyState, ErrorState, Field, ListSkeleton, PageHeader, Toggle, cn } from "@/components/ui"
import { ApiError, api } from "@/lib/api"
import { CZYNNOSCI, DZIEDZINY, FILE_RETENTION_DAYS, KTORY_TERMIN, MAX_TITLE_LENGTH, OFERTY_DO, ROLE_ZASTEPCY, URGENT_POINTS, type OfertyDoKey } from "@shared/substitutions/constants"
import { warsawDay } from "@shared/substitutions/time"
import type { FileDTO } from "@shared/substitutions/types"
import { useSubstitutionAccess } from "../SubstitutionsLayout"
import { SUBSTITUTIONS_PATH, useInvalidateSubstitutions, useOwnerOrderQuery, useTrustedQuery } from "../queries"
import { FileDropzone, OrderFiles } from "../Files"
import { InfoBox, SectionLabel, ToggleChip } from "../ui"
import { EMPTY_FORM, STEPS, fromOrder, isUnder24h, stepErrors, toPayload, type WizardForm } from "./form"
import { PlaceField } from "./PlaceField"
import { WizardSuccess, type PublishResult } from "./WizardSuccess"
import { WizardSummary } from "./WizardSummary"

/** Zlecenie opublikowane, ale nadal edytowalne (bez zmiany statusu). */
const EDITABLE_AFTER_PUBLISH = ["OPUBLIKOWANE", "ZAPYTANIE"]

const selectClass = "field"

/** Kreator „Nowe zlecenie zastępstwa”: także wznowienie szkicu i edycja opublikowanego zlecenia. */
export function OrderWizardPage() {
  const access = useSubstitutionAccess()
  const navigate = useNavigate()
  const toast = useToast()
  const invalidate = useInvalidateSubstitutions()
  const [searchParams] = useSearchParams()
  const linkedId = searchParams.get("zlecenie")

  const linked = useOwnerOrderQuery(linkedId ?? undefined)
  const trustedQuery = useTrustedQuery()
  const trusted = trustedQuery.data ?? []

  const [orderId, setOrderId] = useState<string | null>(linkedId)
  const [status, setStatus] = useState<string | null>(null)
  const [numer, setNumer] = useState<string | null>(null)
  const [form, setForm] = useState<WizardForm>(EMPTY_FORM)
  const [files, setFiles] = useState<FileDTO[]>([])
  const [step, setStep] = useState(1)
  const [maxStep, setMaxStep] = useState(1)
  const [errors, setErrors] = useState<string[]>([])
  const [hydrated, setHydrated] = useState(!linkedId)
  const [saving, setSaving] = useState<"draft" | "next" | "publish" | null>(null)
  const [statement, setStatement] = useState(false)
  const [done, setDone] = useState<PublishResult | null>(null)
  const scrollRef = useRef<HTMLDivElement>(null)

  const editing = !!status && status !== "SZKIC"

  // Wznowienie szkicu albo edycja: wczytujemy raz, żeby nie nadpisać tego, co użytkownik już wpisał
  useEffect(() => {
    if (!linkedId || hydrated || !linked.data) return
    const { widok, zlecenie: order } = linked.data
    setHydrated(true)
    if (widok !== "owner") {
      toast.error(new Error("To nie jest Twoje zlecenie"))
      navigate(SUBSTITUTIONS_PATH, { replace: true })
      return
    }
    if (order.status !== "SZKIC" && !EDITABLE_AFTER_PUBLISH.includes(order.status)) {
      navigate(`${SUBSTITUTIONS_PATH}/moje/${order.id}`, { replace: true })
      return
    }
    setOrderId(order.id)
    setStatus(order.status)
    setNumer(order.numer)
    setForm(fromOrder(order))
    setFiles(order.pliki)
    if (order.status !== "SZKIC") setMaxStep(STEPS.length)
  }, [linkedId, linked.data, hydrated, navigate, toast])

  const update = (patch: Partial<WizardForm>) => setForm((current) => ({ ...current, ...patch }))

  const scrollTop = () => scrollRef.current?.scrollIntoView({ behavior: "smooth", block: "start" })

  /** Zapis szkicu: POST przy pierwszym razie, potem PATCH. Zwraca id zlecenia. */
  const save = async (): Promise<string> => {
    const payload = toPayload(form, { includePrivate: !editing })
    if (orderId) {
      await api(`/api/substitutions/${orderId}`, { method: "PATCH", body: payload })
      return orderId
    }
    const created = await api<{ id: string }>("/api/substitutions", { method: "POST", body: payload })
    setOrderId(created.id)
    setStatus("SZKIC")
    return created.id
  }

  const goTo = async (target: number) => {
    let next = target
    if (target > step) {
      for (let i = step; i < target; i++) {
        const errs = stepErrors(i, form)
        if (errs.length) {
          setErrors(errs)
          next = i
          break
        }
      }
    }
    if (next === step && target > step) return
    setErrors([])
    if (next > step && !editing) {
      setSaving("next")
      try {
        await save()
      } catch (e) {
        toast.error(e)
        setSaving(null)
        return
      }
      setSaving(null)
    }
    setStep(next)
    setMaxStep((m) => Math.max(m, next))
    scrollTop()
  }

  const saveDraft = async () => {
    setSaving("draft")
    try {
      await save()
      toast.success(editing ? "Zmiany zapisane." : "Szkic zapisany. Wrócisz do niego w „Moich zleceniach”.")
      void invalidate()
    } catch (e) {
      toast.error(e)
    } finally {
      setSaving(null)
    }
  }

  const publish = async () => {
    for (let i = 1; i <= 3; i++) {
      const errs = stepErrors(i, form)
      if (errs.length) {
        setErrors(errs)
        setStep(i)
        scrollTop()
        return
      }
    }
    if (!statement) {
      setErrors(["potwierdzenie pod podsumowaniem"])
      return
    }
    setErrors([])
    setSaving("publish")
    try {
      const id = await save()
      if (editing) {
        toast.success("Zmiany zapisane. Zgłoszeni prawnicy dostali informację.")
        void invalidate()
        navigate(`${SUBSTITUTIONS_PATH}/moje/${id}`, { replace: true })
        return
      }
      const result = await api<PublishResult>(`/api/substitutions/${id}/publish`, { method: "POST", body: { oswiadczenie: true } })
      toast.success(result.message)
      setDone(result)
      void invalidate()
      scrollTop()
    } catch (e) {
      if (e instanceof ApiError && Array.isArray(e.details) && e.details.length > 0) {
        const issues = e.details as { krok: number; pole: string }[]
        setStep(issues[0].krok)
        setErrors(issues.map((i) => i.pole))
        scrollTop()
      } else {
        toast.error(e)
      }
    } finally {
      setSaving(null)
    }
  }

  const startOver = () => {
    setDone(null)
    setOrderId(null)
    setStatus(null)
    setNumer(null)
    setForm(EMPTY_FORM)
    setFiles([])
    setStep(1)
    setMaxStep(1)
    setStatement(false)
    setErrors([])
    navigate(`${SUBSTITUTIONS_PATH}/dodaj`, { replace: true })
  }

  if (!access.mozeZlecac) {
    return (
      <Screen header={<PageHeader title="Nowe zlecenie" back={SUBSTITUTIONS_PATH} />}>
        <EmptyState icon={Lock} title="Tylko dla adwokatów i radców" action={<ButtonLink to={SUBSTITUTIONS_PATH} size="sm">Przejdź do giełdy</ButtonLink>}>
          Zlecenia dodają adwokaci i radcowie prawni. Jako aplikant możesz przyjmować zastępstwa na upoważnienie.
        </EmptyState>
      </Screen>
    )
  }

  const backPath = editing && orderId ? `${SUBSTITUTIONS_PATH}/moje/${orderId}` : `${SUBSTITUTIONS_PATH}/moje`
  const header = (
    <PageHeader
      title={editing ? `Edytuj zlecenie ${numer ?? ""}`.trim() : "Nowe zlecenie"}
      subtitle="Opisz czynność. Dane poufne zobaczy tylko wybrany zastępca"
      back={backPath}
    />
  )

  if (linkedId && !hydrated && linked.isPending) {
    return (
      <Screen header={header}>
        <ListSkeleton rows={4} label="Wczytywanie zlecenia…" />
      </Screen>
    )
  }

  if (linked.error && linkedId && !hydrated) {
    return (
      <Screen header={header}>
        <ErrorState error={linked.error} onRetry={() => void linked.refetch()} />
      </Screen>
    )
  }

  if (done && orderId) {
    return (
      <Screen header={<PageHeader title="Zlecenie" back={SUBSTITUTIONS_PATH} />}>
        <WizardSuccess
          result={done}
          askedName={trusted.find((t) => t.id === form.zapytanieDoId)?.nazwa ?? null}
          firstComes={form.trybWyboru === "PIERWSZY"}
          onNew={startOver}
          onOpen={() => navigate(`${SUBSTITUTIONS_PATH}/moje/${orderId}`)}
        />
      </Screen>
    )
  }

  const today = warsawDay(new Date())
  const lastStep = step === STEPS.length
  const directDisabled = trusted.length === 0
  const busy = !!saving

  const footer = (
    <div className="space-y-2.5">
      {errors.length > 0 && <p className="text-[13px] text-destructive">Uzupełnij: {errors.join(", ")}.</p>}
      <div className="flex gap-2.5">
        {step > 1 && (
          <Button variant="outline" onClick={() => goTo(step - 1)} disabled={busy} className="flex-1">
            <ArrowLeft className="size-4" aria-hidden />
            Wstecz
          </Button>
        )}
        {!lastStep ? (
          <Button onClick={() => goTo(step + 1)} loading={saving === "next"} disabled={busy} className="flex-[1.4]">
            Dalej
          </Button>
        ) : (
          <Button onClick={publish} loading={saving === "publish"} disabled={busy} className="flex-[1.4]">
            {saving !== "publish" && <Send className="size-4" aria-hidden />}
            {editing ? "Zapisz zmiany" : form.jakSzukamy === "zapytanie" ? "Wyślij zapytanie" : "Opublikuj"}
          </Button>
        )}
      </div>
    </div>
  )

  return (
    <Screen header={header} footer={footer}>
      <div ref={scrollRef} className="scroll-mt-4 space-y-5">
        <StepProgress step={step} maxStep={maxStep} />

        {editing && (
          <InfoBox>
            Zlecenie jest opublikowane. Zmiany zobaczą zgłoszeni prawnicy. „Pilne” i zapytanie do konkretnej osoby ustawia się tylko
            przed publikacją.
          </InfoBox>
        )}

        {step === 1 && (
          <div className="space-y-5">
            <Field label="Krótki tytuł *">
              {(p) => (
                <input
                  {...p}
                  maxLength={MAX_TITLE_LENGTH}
                  placeholder="Np. Rozprawa o zapłatę, pierwszy termin"
                  value={form.tytul}
                  onChange={(e) => update({ tytul: e.target.value })}
                  className="field"
                />
              )}
            </Field>

            <div className="space-y-2">
              <SectionLabel className="mt-0">Rodzaj czynności *</SectionLabel>
              <div className="flex flex-wrap gap-2">
                {CZYNNOSCI.map((c) => (
                  <ToggleChip key={c.value} active={form.czynnosc === c.value} onClick={() => update({ czynnosc: c.value })}>
                    {c.label}
                  </ToggleChip>
                ))}
              </div>
            </div>

            <Field label="Dziedzina">
              {(p) => (
                <select {...p} value={form.dziedzina} onChange={(e) => update({ dziedzina: e.target.value as WizardForm["dziedzina"] })} className={selectClass}>
                  {DZIEDZINY.map((d) => (
                    <option key={d.value} value={d.value}>
                      {d.label}
                    </option>
                  ))}
                </select>
              )}
            </Field>
            <Field label="Zastępca występuje jako">
              {(p) => (
                <select {...p} value={form.rolaZastepcy} onChange={(e) => update({ rolaZastepcy: e.target.value as WizardForm["rolaZastepcy"] })} className={selectClass}>
                  {ROLE_ZASTEPCY.map((r) => (
                    <option key={r.value} value={r.value}>
                      {r.label}
                    </option>
                  ))}
                </select>
              )}
            </Field>
            <Field label="Który termin">
              {(p) => (
                <select {...p} value={form.ktoryTermin} onChange={(e) => update({ ktoryTermin: e.target.value as WizardForm["ktoryTermin"] })} className={selectClass}>
                  {KTORY_TERMIN.map((k) => (
                    <option key={k.value} value={k.value}>
                      {k.label}
                    </option>
                  ))}
                </select>
              )}
            </Field>

            <Field label="Opis dla wszystkich" hint="Ten opis widzą wszyscy, którym pokażemy zlecenie. Dane, które mogą ujawnić klienta, wpiszesz w kroku 4.">
              {(p) => (
                <textarea
                  {...p}
                  rows={4}
                  maxLength={2000}
                  placeholder="Czego dotyczy sprawa i czego oczekujesz od zastępcy. Bez nazwisk stron i sygnatury."
                  value={form.opis}
                  onChange={(e) => update({ opis: e.target.value })}
                  className="field min-h-28"
                />
              )}
            </Field>
          </div>
        )}

        {step === 2 && (
          <div className="space-y-6">
            <div className="space-y-3">
              <SectionLabel className="mt-0">Gdzie odbywa się czynność *</SectionLabel>
              <PlaceField form={form} update={update} />
            </div>

            <div className="space-y-4">
              <SectionLabel className="mt-0">Termin</SectionLabel>
              <Toggle
                label="Termin do ustalenia z zastępcą"
                description="Np. przeglądanie akt albo kopie, które można zrobić w kilka dni. Oferty zbieramy wtedy przez tydzień."
                checked={form.terminDoUstalenia}
                onChange={(v) => update({ terminDoUstalenia: v })}
              />
              <div className="grid grid-cols-2 gap-3">
                <Field label={form.terminDoUstalenia ? "Data" : "Data *"}>
                  {(p) => (
                    <input
                      {...p}
                      type="date"
                      min={today}
                      disabled={form.terminDoUstalenia}
                      value={form.data}
                      onChange={(e) => update({ data: e.target.value })}
                      className="field"
                    />
                  )}
                </Field>
                <Field label="Godzina">
                  {(p) => (
                    <input
                      {...p}
                      type="time"
                      disabled={form.terminDoUstalenia}
                      value={form.godzina}
                      onChange={(e) => update({ godzina: e.target.value })}
                      className="field"
                    />
                  )}
                </Field>
              </div>
              <Field label="Oferty przyjmuję do">
                {(p) => (
                  <select {...p} value={form.ofertyDoTryb} onChange={(e) => update({ ofertyDoTryb: e.target.value as OfertyDoKey })} className={selectClass}>
                    {OFERTY_DO.map((o) => (
                      <option key={o.value} value={o.value}>
                        {o.label}
                      </option>
                    ))}
                  </select>
                )}
              </Field>
              {isUnder24h(form) && (
                <InfoBox variant="warn" icon={TriangleAlert}>
                  Do terminu zostało mniej niż 24 godziny. Dołącz od razu dokumenty i notatkę, żeby zastępca zdążył się przygotować.
                  Rozważ oznaczenie zlecenia jako pilne.
                </InfoBox>
              )}
            </div>
          </div>
        )}

        {step === 3 && (
          <div className="space-y-6">
            <div className="space-y-3">
              <SectionLabel className="mt-0">Kogo szukasz *</SectionLabel>
              <div className="flex flex-wrap gap-2">
                <ToggleChip active={form.dlaAdwokatow} onClick={() => update({ dlaAdwokatow: !form.dlaAdwokatow })}>
                  Adwokat
                </ToggleChip>
                <ToggleChip active={form.dlaRadcow} onClick={() => update({ dlaRadcow: !form.dlaRadcow })}>
                  Radca prawny
                </ToggleChip>
                <ToggleChip active={form.dlaAplikantow} onClick={() => update({ dlaAplikantow: !form.dlaAplikantow })}>
                  Aplikant, na moje upoważnienie
                </ToggleChip>
              </div>
              <InfoBox>
                Aplikant adwokacki lub radcowski nie zostaje substytutem. Może Cię zastąpić na Twoje upoważnienie po 6 miesiącach
                aplikacji, z wyjątkiem SN, NSA i TK.
              </InfoBox>
            </div>

            <div className="space-y-2.5">
              <SectionLabel className="mt-0">Jak szukamy</SectionLabel>
              <Choice
                checked={form.jakSzukamy === "gielda"}
                onSelect={() => update({ jakSzukamy: "gielda" })}
                disabled={editing}
                title="Na giełdzie"
                text="Zlecenie widzą pasujący adwokaci i radcowie. Dostają powiadomienie mailem."
              />
              <Choice
                checked={form.jakSzukamy === "zapytanie"}
                onSelect={() => update({ jakSzukamy: "zapytanie", zapytanieDoId: form.zapytanieDoId || trusted[0]?.id || "" })}
                disabled={editing || directDisabled}
                title="Najpierw zapytaj konkretną osobę"
                text={
                  directDisabled
                    ? "Opcja pojawi się po pierwszym zleceniu, które ktoś dla Ciebie wykonał."
                    : "Ma 13 godzin na odpowiedź. Jeśli odmówi albo nie odpowie, zlecenie samo trafi na giełdę."
                }
              >
                {form.jakSzukamy === "zapytanie" && !directDisabled && (
                  <select
                    value={form.zapytanieDoId}
                    onChange={(e) => update({ zapytanieDoId: e.target.value })}
                    disabled={editing}
                    className={cn(selectClass, "min-h-11")}
                    aria-label="Osoba do zapytania"
                  >
                    {trusted.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.nazwa} ({[t.miasto, `${t.wspolpraca} ${t.wspolpraca === 1 ? "zastępstwo" : "zastępstwa"}`].filter(Boolean).join(", ")})
                      </option>
                    ))}
                  </select>
                )}
              </Choice>
            </div>

            <div className="space-y-2.5">
              <SectionLabel className="mt-0">Wynagrodzenie i wybór</SectionLabel>
              <Choice
                checked={form.stawkaTryb === "kwota"}
                onSelect={() => update({ stawkaTryb: "kwota" })}
                title="Podaję stawkę"
                text="Zastępca widzi kwotę i może ją przyjąć jednym kliknięciem."
              >
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    inputMode="numeric"
                    placeholder="np. 250"
                    value={form.stawka}
                    onFocus={() => update({ stawkaTryb: "kwota" })}
                    onChange={(e) => update({ stawka: e.target.value.replace(/\D/g, ""), stawkaTryb: "kwota" })}
                    className="field h-11 max-w-[10rem] py-0"
                  />
                  <span className="whitespace-nowrap text-xs text-muted-foreground">zł netto</span>
                </div>
              </Choice>
              <Choice
                checked={form.stawkaTryb === "oferty"}
                onSelect={() => update({ stawkaTryb: "oferty" })}
                disabled={form.trybWyboru === "PIERWSZY" || form.jakSzukamy === "zapytanie"}
                title="Czekam na propozycje"
                text={
                  form.trybWyboru === "PIERWSZY" || form.jakSzukamy === "zapytanie"
                    ? "Przy trybie „pierwszy, kto przyjmie” i zapytaniu do konkretnej osoby podaj stawkę."
                    : "Każdy, kto się zgłasza, podaje swoją stawkę."
                }
              />
              <Toggle label="Wymagam faktury VAT" description="Zastępca zobaczy to przed zgłoszeniem." checked={form.fakturaVat} onChange={(v) => update({ fakturaVat: v })} />
            </div>

            <div className="space-y-2.5">
              <SectionLabel className="mt-0">Wybór zastępcy</SectionLabel>
              <Choice
                checked={form.trybWyboru === "WYBIERAM"}
                onSelect={() => update({ trybWyboru: "WYBIERAM" })}
                title="Wybieram sam spośród ofert"
                text="Porównujesz stawki, oceny i doświadczenie."
              />
              <Choice
                checked={form.trybWyboru === "PIERWSZY"}
                onSelect={() => update({ trybWyboru: "PIERWSZY", stawkaTryb: "kwota" })}
                title="Pierwszy, kto przyjmie"
                text="Na sprawy na jutro. Zlecenie bierze pierwsza osoba, która zaakceptuje Twoją stawkę."
              />
            </div>

            <Toggle
              label={
                <span className="inline-flex items-center gap-2">
                  Pilne
                  <span className="inline-flex items-center gap-1 rounded-full bg-destructive px-2 py-0.5 text-[11px] font-semibold text-white">
                    <Zap className="size-3" aria-hidden />
                    {URGENT_POINTS} pkt
                  </span>
                </span>
              }
              description={
                editing
                  ? "Oznaczenie „Pilne” ustawia się przed publikacją."
                  : `SMS do pasujących prawników i miejsce na górze listy. Masz ${access.punkty} punktów.`
              }
              checked={form.pilne}
              onChange={(v) => update({ pilne: v })}
              disabled={editing || (!form.pilne && access.punkty < URGENT_POINTS)}
            />
          </div>
        )}

        {step === 4 && (
          <div className="space-y-4">
            <SectionLabel className="mt-0" icon={Lock}>
              Tylko dla wybranego zastępcy
            </SectionLabel>
            <p className="text-[13.5px] text-muted-foreground">
              Wszystko w tym kroku jest opcjonalne. Możesz to uzupełnić także po wyborze zastępcy.
            </p>
            <Card className="space-y-4 border-secondary/40 bg-secondary/5">
              <Field label="Sygnatura akt">
                {(p) => (
                  <input {...p} maxLength={100} placeholder="Np. I C 1874/26" value={form.sygnatura} onChange={(e) => update({ sygnatura: e.target.value })} className="field" />
                )}
              </Field>
              <Field label="Strony">
                {(p) => (
                  <input
                    {...p}
                    maxLength={500}
                    placeholder="Np. powód (mój klient) Jan W., pozwany Alfa sp. z o.o."
                    value={form.strony}
                    onChange={(e) => update({ strony: e.target.value })}
                    className="field"
                  />
                )}
              </Field>
              <Field label="Instrukcja dla zastępcy">
                {(p) => (
                  <textarea
                    {...p}
                    rows={4}
                    maxLength={4000}
                    placeholder="Stanowisko, wnioski dowodowe, granice ugody, czego nie robić."
                    value={form.instrukcja}
                    onChange={(e) => update({ instrukcja: e.target.value })}
                    className="field min-h-28"
                  />
                )}
              </Field>
              <div>
                <p className="mb-1.5 text-sm font-medium">Dokumenty</p>
                <FileDropzone
                  ensureOrderId={async () => orderId ?? save()}
                  onUploaded={(file) => setFiles((list) => [...list, file])}
                  hint="PDF, DOCX, JPG do 20 MB. Pełnomocnictwo substytucyjne możesz dodać później."
                />
                {orderId && <OrderFiles orderId={orderId} files={files} canDelete onDeleted={(id) => setFiles((list) => list.filter((f) => f.id !== id))} />}
              </div>
              <InfoBox variant="lock" icon={Lock}>
                Odsłonimy to dopiero osobie, którą wybierzesz. Pliki znikają {FILE_RETENTION_DAYS} dni po zamknięciu zlecenia.
              </InfoBox>
            </Card>
          </div>
        )}

        {step === 5 && (
          <WizardSummary
            form={form}
            filesCount={files.length}
            trusted={trusted}
            points={access.punkty}
            editing={editing}
            statement={statement}
            onStatement={setStatement}
            onEdit={(n) => void goTo(n)}
          />
        )}

        {!editing && (
          <div className="flex justify-center pt-1">
            <button
              type="button"
              onClick={saveDraft}
              disabled={busy}
              className="inline-flex min-h-11 items-center gap-2 text-sm font-medium text-muted-foreground active:text-foreground disabled:opacity-60"
            >
              {saving === "draft" && <Loader2 className="size-4 animate-spin" aria-hidden />}
              Zapisz szkic i wróć później
            </button>
          </div>
        )}
      </div>
    </Screen>
  )
}

/** Pasek kroków: numer i nazwa bieżącego kroku; wypełnione są kroki już osiągnięte (jak w panelu WWW). */
function StepProgress({ step, maxStep }: { step: number; maxStep: number }) {
  return (
    <div>
      <div className="mb-2 flex items-baseline justify-between text-[11.5px] font-bold uppercase tracking-wider text-muted-foreground">
        <span>
          Krok <b className="text-primary">{step}</b> z {STEPS.length}
        </span>
        <span className="normal-case tracking-normal text-foreground/80">{STEPS[step - 1]}</span>
      </div>
      <div className="flex gap-1.5">
        {STEPS.map((name, index) => (
          <span
            key={name}
            className={cn(
              "h-1 flex-1 rounded-full transition-colors",
              index + 1 <= maxStep ? "bg-primary" : "bg-border"
            )}
          />
        ))}
      </div>
    </div>
  )
}

/** Wybór jednej z kart: cała karta jest przyciskiem, a pod zaznaczoną można wpisać dodatek. */
function Choice({
  checked,
  onSelect,
  title,
  text,
  disabled,
  children,
}: {
  checked: boolean
  onSelect: () => void
  title: string
  text: string
  disabled?: boolean
  children?: ReactNode
}) {
  return (
    <div
      role="radio"
      aria-checked={checked}
      aria-disabled={disabled}
      tabIndex={disabled ? -1 : 0}
      onClick={() => !disabled && onSelect()}
      onKeyDown={(e) => (e.key === " " || e.key === "Enter") && !disabled && onSelect()}
      className={cn(
        "flex cursor-pointer items-start gap-3 rounded-xl border p-3.5 transition-colors",
        checked ? "border-primary bg-primary/10" : "border-border/60 bg-card",
        disabled && "cursor-not-allowed opacity-50"
      )}
    >
      <span className={cn("mt-1 grid size-4 flex-none place-items-center rounded-full border", checked ? "border-primary" : "border-muted-foreground/60")}>
        {checked && <span className="size-2 rounded-full bg-primary" />}
      </span>
      <div className="min-w-0 flex-1">
        <b className="block text-[14px]">{title}</b>
        <span className="text-[12.5px] text-muted-foreground">{text}</span>
        {children && (
          <div className="mt-2.5" onClick={(e) => e.stopPropagation()}>
            {children}
          </div>
        )}
      </div>
      {checked && !children && <Check className="mt-0.5 size-4 flex-none text-primary" aria-hidden />}
    </div>
  )
}
