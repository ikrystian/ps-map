import { Download, FileText, Wallet } from "lucide-react"
import { useState } from "react"
import { Sheet } from "@/components/Sheet"
import { Screen } from "@/components/Screen"
import { useToast } from "@/components/toast"
import { Button, EmptyState, ErrorState, Field, ListSkeleton, PageHeader, Section, Segmented, cn } from "@/components/ui"
import { api, apiBlob } from "@/lib/api"
import { formatMonthYear, plural } from "@/lib/format"
import { saveFile } from "@/lib/native"
import { zl } from "@shared/substitutions/client"
import { INVOICE_STATUS_LABELS } from "@shared/substitutions/constants"
import { formatDay } from "@shared/substitutions/time"
import type { SettlementRowDTO, SettlementsResponse } from "@shared/substitutions/types"
import type { SubstitutionInvoiceStatus } from "@prisma/client"
import { useInvalidateSubstitutions, useSettlementsQuery } from "./queries"
import { SectionNav } from "./SectionNav"
import { Pill, StatTile } from "./ui"

type Tab = "wykonane" | "zlecone"

interface InvoiceData {
  rola: "zlecajacy" | "zastepca"
  dane: { nazwa: string; nip: string | null; adres: string; email: string | null }
}

const monthLabel = (month: string) => {
  const text = formatMonthYear(`${month}-15T12:00:00Z`)
  return text.charAt(0).toUpperCase() + text.slice(1)
}

export function SettlementsPage() {
  const toast = useToast()
  const invalidate = useInvalidateSubstitutions()
  const [month, setMonth] = useState<string | null>(null)
  const [tab, setTab] = useState<Tab>("wykonane")
  const [saving, setSaving] = useState<string | null>(null)
  const [invoice, setInvoice] = useState<{ row: SettlementRowDTO; data: InvoiceData | null } | null>(null)
  const { data, error, isPending, refetch } = useSettlementsQuery(month)

  const header = <PageHeader title="Rozliczenia" subtitle="Zestawienie do faktur" children={<SectionNav current="rozliczenia" />} />

  if (isPending) {
    return (
      <Screen header={header}>
        <ListSkeleton rows={4} label="Wczytywanie rozliczeń…" />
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

  const setStatus = async (row: SettlementRowDTO, status: SubstitutionInvoiceStatus) => {
    setSaving(row.id)
    try {
      await api(`/api/substitutions/${row.id}/actions`, { method: "POST", body: { action: "invoice", status } })
      void invalidate()
    } catch (e) {
      toast.error(e)
    } finally {
      setSaving(null)
    }
  }

  const showInvoiceData = async (row: SettlementRowDTO) => {
    setInvoice({ row, data: null })
    try {
      const result = await api<InvoiceData>(`/api/substitutions/${row.id}/invoice-data`)
      setInvoice({ row, data: result })
    } catch (e) {
      toast.error(e)
      setInvoice(null)
    }
  }

  const exportCsv = async (current: SettlementsResponse) => {
    try {
      const blob = await apiBlob(`/api/substitutions/settlements?miesiac=${current.miesiac}&format=csv&zakladka=${tab}`)
      await saveFile(blob, `rozliczenia-${current.miesiac}-${tab}.csv`)
    } catch (e) {
      toast.error(e)
    }
  }

  const rows = tab === "wykonane" ? data.wykonane : data.zlecone
  const total = rows.reduce((sum, r) => sum + r.stawka, 0)
  const monthName = formatMonthYear(`${data.miesiac}-15T12:00:00Z`)

  return (
    <Screen header={header}>
      <div className="space-y-5">
        <div className="grid grid-cols-2 gap-3">
          <StatTile label={`Wykonane: ${monthName}`} value={data.statystyki.wykonaneLiczba} unit={plural(data.statystyki.wykonaneLiczba, "zastępstwo", "zastępstwa", "zastępstw")} />
          <StatTile label="Do wystawienia faktury" value={data.statystyki.doWystawienia.toLocaleString("pl-PL")} unit="zł" />
          <StatTile label="Wystawione, czekam na wpłatę" value={data.statystyki.wystawione.toLocaleString("pl-PL")} unit="zł" />
          <StatTile label="Opłacone" value={data.statystyki.oplacone.toLocaleString("pl-PL")} unit="zł" />
        </div>

        <Segmented
          label="Rodzaj rozliczeń"
          value={tab}
          onChange={setTab}
          options={[
            { value: "wykonane", label: "Wykonane przeze mnie" },
            { value: "zlecone", label: "Zlecone przeze mnie" },
          ]}
        />

        <div className="grid grid-cols-[minmax(0,1fr)_auto] items-end gap-2.5">
          <Field label="Miesiąc">
            {(p) => (
              <select {...p} value={data.miesiac} onChange={(e) => setMonth(e.target.value)} className="field h-12">
                {data.miesiace.map((m) => (
                  <option key={m} value={m}>
                    {monthLabel(m)}
                  </option>
                ))}
              </select>
            )}
          </Field>
          <Button variant="outline" onClick={() => void exportCsv(data)} className="min-h-12">
            <Download className="size-4" aria-hidden />
            CSV
          </Button>
        </div>

        <p className="text-xs text-muted-foreground">Rozliczacie się bezpośrednio między sobą. Płatności nie przechodzą przez platformę.</p>

        <Section title={`Pozycje (${rows.length})`}>
          {rows.length === 0 ? (
            <EmptyState icon={Wallet} title={`Brak zamkniętych zleceń: ${monthName}`}>
              {tab === "wykonane"
                ? "Zastępstwa trafiają tutaj, gdy zlecający potwierdzi wykonanie (albo po 48 h od raportu)."
                : "Twoje zlecenia trafiają tutaj po zamknięciu."}
            </EmptyState>
          ) : (
            <>
              <ul className="space-y-2.5">
                {rows.map((row) => (
                  <li key={row.id} className="rounded-2xl border border-border/40 bg-card p-4 shadow-card">
                    <div className="flex items-start gap-3">
                      <div className="min-w-0 flex-1">
                        <p className="text-xs tabular-nums text-muted-foreground">{formatDay(row.data)}</p>
                        <h3 className="mt-0.5 break-words text-[15px] font-semibold leading-snug">{row.tytul}</h3>
                        <p className="text-xs text-muted-foreground">{[row.numer, row.miejsce].filter(Boolean).join(" · ")}</p>
                        <p className="mt-1.5 text-[13.5px]">{row.osoba}</p>
                      </div>
                      <div className="shrink-0 text-right">
                        <p className="font-semibold tabular-nums">{zl(row.stawka)}</p>
                        <p className="text-xs text-muted-foreground">netto</p>
                      </div>
                    </div>

                    <div className="mt-3 flex items-center gap-2 border-t border-border/40 pt-3">
                      {tab === "wykonane" ? (
                        <select
                          aria-label="Status faktury"
                          value={row.fakturaStatus}
                          onChange={(e) => void setStatus(row, e.target.value as SubstitutionInvoiceStatus)}
                          disabled={saving === row.id}
                          className="field h-11 min-w-0 flex-1 py-0 text-[14px]"
                        >
                          {(Object.keys(INVOICE_STATUS_LABELS) as SubstitutionInvoiceStatus[]).map((key) => (
                            <option key={key} value={key}>
                              {INVOICE_STATUS_LABELS[key].label}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <Pill className={cn("min-w-0 flex-1 justify-center py-1.5", INVOICE_STATUS_LABELS[row.fakturaStatus].className)}>
                          {INVOICE_STATUS_LABELS[row.fakturaStatus].ordererLabel}
                        </Pill>
                      )}
                      <button
                        type="button"
                        onClick={() => void showInvoiceData(row)}
                        aria-label="Dane do faktury"
                        className="grid size-11 shrink-0 place-items-center rounded-xl border border-border/60 text-muted-foreground active:bg-muted"
                      >
                        <FileText className="size-4" aria-hidden />
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
              <div className="mt-3 flex items-center justify-between rounded-2xl bg-muted/50 px-4 py-3 text-[14px] font-bold">
                <span>Razem: {monthName}</span>
                <span className="tabular-nums">{zl(total)}</span>
              </div>
            </>
          )}
        </Section>

        <p className="text-xs text-muted-foreground">Status faktury zmienia zastępca, a sumy liczymy z zamkniętych zleceń.</p>
      </div>

      <Sheet open={!!invoice} title="Dane do faktury" onClose={() => setInvoice(null)}>
        {invoice && (
          <div className="space-y-4">
            <p className="text-sm text-muted-foreground">
              {invoice.row.tytul} · {invoice.row.numer} · {zl(invoice.row.stawka)} netto
            </p>
            {invoice.data ? (
              <dl className="grid grid-cols-[96px_minmax(0,1fr)] gap-x-3 gap-y-2.5 text-[14px]">
                <dt className="text-muted-foreground">{invoice.data.rola === "zlecajacy" ? "Nabywca" : "Wystawca"}</dt>
                <dd className="break-words font-medium">{invoice.data.dane.nazwa}</dd>
                <dt className="text-muted-foreground">NIP</dt>
                <dd className="font-medium">{invoice.data.dane.nip || "—"}</dd>
                <dt className="text-muted-foreground">Adres</dt>
                <dd className="break-words font-medium">{invoice.data.dane.adres || "—"}</dd>
                <dt className="text-muted-foreground">E-mail</dt>
                <dd className="break-all font-medium">{invoice.data.dane.email || "—"}</dd>
              </dl>
            ) : (
              <p className="py-6 text-center text-sm text-muted-foreground">Wczytywanie danych…</p>
            )}
          </div>
        )}
      </Sheet>
    </Screen>
  )
}
