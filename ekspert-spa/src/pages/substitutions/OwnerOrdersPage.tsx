import { Archive, ArchiveRestore, FolderOpen, MoreHorizontal, Pencil, Plus, Trash2 } from "lucide-react"
import { useMemo, useState } from "react"
import { useNavigate } from "react-router-dom"
import { ActionSheet, ConfirmSheet, type SheetAction } from "@/components/Sheet"
import { Screen } from "@/components/Screen"
import { useToast } from "@/components/toast"
import { ButtonLink, Chips, EmptyState, ErrorState, IconButton, ListSkeleton, PageHeader, SearchInput, cn } from "@/components/ui"
import { api } from "@/lib/api"
import { formatOffersCount } from "@/lib/format"
import { useStickyState } from "@/lib/sticky"
import { FINAL_ORDER_STATUSES, foldText } from "@shared/substitutions/constants"
import { formatDay, formatTermin } from "@shared/substitutions/time"
import type { OwnerListItemDTO } from "@shared/substitutions/types"
import { CancelSheet, type CancelTarget } from "./CancelSheet"
import { SUBSTITUTIONS_PATH, useInvalidateSubstitutions, useOwnerOrdersQuery } from "./queries"
import { SectionNav } from "./SectionNav"
import { IdBadge, StatusPill, ToggleChip, UrgentPill } from "./ui"

const STATUS_FILTERS = [
  { value: "all", label: "Wszystkie" },
  { value: "SZKIC", label: "Szkice" },
  { value: "ZAPYTANIE", label: "Zapytanie" },
  { value: "OFERTY", label: "Są oferty" },
  { value: "OPUBLIKOWANE", label: "Czekają na oferty" },
  { value: "PRZYDZIELONE", label: "Czeka na potwierdzenie" },
  { value: "POTWIERDZONE", label: "Potwierdzone" },
  { value: "WYKONANE", label: "Do potwierdzenia wykonania" },
  { value: "ZAMKNIETE", label: "Zamknięte" },
  { value: "WYGASLO", label: "Wygasło" },
  { value: "ANULOWANE", label: "Anulowane" },
]

const EDITABLE = ["SZKIC", "ZAPYTANIE", "OPUBLIKOWANE"]
const CANCELLABLE = ["ZAPYTANIE", "OPUBLIKOWANE", "PRZYDZIELONE", "POTWIERDZONE"]

export function OwnerOrdersPage() {
  const navigate = useNavigate()
  const toast = useToast()
  const invalidate = useInvalidateSubstitutions()
  const { data: orders, error, isPending, refetch } = useOwnerOrdersQuery()

  const [query, setQuery] = useStickyState("substitutions.owner.query", "")
  const [status, setStatus] = useStickyState("substitutions.owner.status", "all")
  const [showArchived, setShowArchived] = useState(false)
  const [menuOrder, setMenuOrder] = useState<OwnerListItemDTO | null>(null)
  const [cancelTarget, setCancelTarget] = useState<CancelTarget | null>(null)
  const [draftToDelete, setDraftToDelete] = useState<OwnerListItemDTO | null>(null)
  const [deleting, setDeleting] = useState(false)

  const filtered = useMemo(() => {
    const needle = foldText(query.trim())
    return (orders ?? []).filter((o) => {
      if (!showArchived && o.zarchiwizowane) return false
      if (status === "OFERTY" && !(o.status === "OPUBLIKOWANE" && o.liczbaOfert > 0)) return false
      if (status === "OPUBLIKOWANE" && !(o.status === "OPUBLIKOWANE" && o.liczbaOfert === 0)) return false
      if (!["all", "OFERTY", "OPUBLIKOWANE"].includes(status) && o.status !== status) return false
      if (needle && !foldText([o.tytul, o.miejsce, o.zastepca, o.numer].filter(Boolean).join(" ")).includes(needle)) return false
      return true
    })
  }, [orders, query, status, showArchived])

  const open = (order: OwnerListItemDTO) =>
    navigate(order.status === "SZKIC" ? `${SUBSTITUTIONS_PATH}/dodaj?zlecenie=${order.id}` : `${SUBSTITUTIONS_PATH}/moje/${order.id}`)

  const archive = async (order: OwnerListItemDTO) => {
    try {
      const result = await api<{ message: string }>(`/api/substitutions/${order.id}/actions`, {
        method: "POST",
        body: { action: "archive", zarchiwizowane: !order.zarchiwizowane },
      })
      toast.success(result.message)
      void invalidate()
    } catch (e) {
      toast.error(e)
    }
  }

  const removeDraft = async (order: OwnerListItemDTO) => {
    setDeleting(true)
    try {
      const result = await api<{ message: string }>(`/api/substitutions/${order.id}`, { method: "DELETE" })
      toast.success(result.message)
      setDraftToDelete(null)
      void invalidate()
    } catch (e) {
      toast.error(e)
    } finally {
      setDeleting(false)
    }
  }

  const actionsFor = (order: OwnerListItemDTO): SheetAction[] => {
    const actions: SheetAction[] = []
    if (EDITABLE.includes(order.status)) {
      actions.push({
        label: order.status === "SZKIC" ? "Wznów szkic" : "Edytuj zlecenie",
        icon: Pencil,
        onSelect: () => navigate(`${SUBSTITUTIONS_PATH}/dodaj?zlecenie=${order.id}`),
      })
    }
    if (order.status === "SZKIC") {
      actions.push({ label: "Usuń szkic", icon: Trash2, danger: true, onSelect: () => setDraftToDelete(order) })
    }
    if (CANCELLABLE.includes(order.status)) {
      actions.push({
        label: "Anuluj zlecenie",
        hint: "Powiadomimy zgłoszonych i zastępcę",
        icon: Trash2,
        danger: true,
        onSelect: () => setCancelTarget({ id: order.id, numer: order.numer, hasSubstitute: !!order.zastepca }),
      })
    }
    if (FINAL_ORDER_STATUSES.includes(order.status)) {
      actions.push({
        label: order.zarchiwizowane ? "Przywróć z archiwum" : "Archiwizuj",
        icon: order.zarchiwizowane ? ArchiveRestore : Archive,
        onSelect: () => void archive(order),
      })
    }
    return actions
  }

  const header = (
    <PageHeader
      title="Moje zlecenia"
      subtitle="Zastępstwa, których szukasz"
      children={<SectionNav current="moje" />}
      action={
        <ButtonLink to={`${SUBSTITUTIONS_PATH}/dodaj`} size="sm" className="min-h-10">
          <Plus className="size-4" aria-hidden />
          Nowe
        </ButtonLink>
      }
    />
  )

  if (isPending) {
    return (
      <Screen header={header}>
        <ListSkeleton rows={4} label="Wczytywanie zleceń…" />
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

  const all = orders ?? []

  return (
    <Screen header={header}>
      <div className="space-y-4">
        <SearchInput value={query} onChange={setQuery} label="Szukaj zleceń" placeholder="Tytuł, sąd, zastępca…" />

        <Chips value={status} onChange={setStatus} options={STATUS_FILTERS} label="Status zlecenia" />

        <div className="flex items-center justify-between gap-3">
          <p className="text-[13px] text-muted-foreground">Zlecenia ({filtered.length})</p>
          <ToggleChip active={showArchived} onClick={() => setShowArchived((v) => !v)}>
            Zarchiwizowane
          </ToggleChip>
        </div>

        {filtered.length === 0 ? (
          <EmptyState
            icon={FolderOpen}
            title={all.length === 0 ? "Nie masz jeszcze zleceń" : "Brak zleceń dla tych filtrów"}
            action={
              all.length === 0 ? (
                <ButtonLink to={`${SUBSTITUTIONS_PATH}/dodaj`} size="sm">
                  Dodaj pierwsze zlecenie
                </ButtonLink>
              ) : undefined
            }
          >
            {all.length === 0 && "Opisz czynność, a powiadomimy pasujących adwokatów i radców prawnych."}
          </EmptyState>
        ) : (
          <ul className="space-y-3">
            {filtered.map((order) => (
              <li key={order.id}>
                <OwnerOrderCard
                  order={order}
                  onOpen={() => open(order)}
                  onMenu={() => setMenuOrder(order)}
                  hasMenu={actionsFor(order).length > 0}
                />
              </li>
            ))}
          </ul>
        )}
      </div>

      <ActionSheet open={!!menuOrder} title={menuOrder?.tytul || "Szkic bez tytułu"} actions={menuOrder ? actionsFor(menuOrder) : []} onClose={() => setMenuOrder(null)} />

      <ConfirmSheet
        open={!!draftToDelete}
        title="Usunąć szkic?"
        confirmLabel="Usuń szkic"
        danger
        loading={deleting}
        onConfirm={() => draftToDelete && removeDraft(draftToDelete)}
        onClose={() => setDraftToDelete(null)}
      >
        Szkicu nie da się przywrócić. Zlecenie nie zostało jeszcze opublikowane, więc nikt go nie zobaczył.
      </ConfirmSheet>

      <CancelSheet order={cancelTarget} onClose={() => setCancelTarget(null)} />
    </Screen>
  )
}

function OwnerOrderCard({
  order,
  onOpen,
  onMenu,
  hasMenu,
}: {
  order: OwnerListItemDTO
  onOpen: () => void
  onMenu: () => void
  hasMenu: boolean
}) {
  return (
    <div
      className={cn(
        "flex items-stretch overflow-hidden rounded-2xl border border-border/40 bg-card shadow-card",
        order.zarchiwizowane && "opacity-60"
      )}
    >
      <button type="button" onClick={onOpen} className="min-w-0 flex-1 p-4 text-left active:bg-muted/50">
        <div className="flex flex-wrap items-center gap-1.5">
          <IdBadge numer={order.numer} />
          {order.pilne && <UrgentPill />}
          {order.zarchiwizowane && <span className="text-xs text-muted-foreground">zarchiwizowane</span>}
        </div>
        <h3 className="mt-2 break-words text-[15px] font-semibold leading-snug">{order.tytul || "Szkic bez tytułu"}</h3>
        <div className="mt-2">
          <StatusPill status={order.status} liczbaOfert={order.ofertyOczekujace} />
        </div>
        <dl className="mt-3 grid grid-cols-2 gap-x-3 gap-y-2 text-[13px]">
          <div className="min-w-0">
            <dt className="text-[11px] uppercase tracking-wider text-muted-foreground">Miejsce</dt>
            <dd className="truncate">{order.miejsce ?? "—"}</dd>
          </div>
          <div className="min-w-0">
            <dt className="text-[11px] uppercase tracking-wider text-muted-foreground">Termin</dt>
            <dd className="tabular-nums">
              {order.termin || order.terminDoUstalenia
                ? formatTermin(order.termin, order.terminMaGodzine, order.terminDoUstalenia, { weekday: false })
                : "—"}
            </dd>
          </div>
          <div className="min-w-0">
            <dt className="text-[11px] uppercase tracking-wider text-muted-foreground">Zastępca</dt>
            <dd className="truncate">
              {order.zastepca ?? (order.zapytanieDo && order.status === "ZAPYTANIE" ? `pytamy: ${order.zapytanieDo}` : <span className="text-muted-foreground">brak</span>)}
            </dd>
          </div>
          <div className="min-w-0">
            <dt className="text-[11px] uppercase tracking-wider text-muted-foreground">Oferty</dt>
            <dd>
              {formatOffersCount(order.liczbaOfert)}
              <span className="block text-xs text-muted-foreground">utworzono {formatDay(order.createdAt)}</span>
            </dd>
          </div>
        </dl>
      </button>
      {hasMenu && (
        <IconButton label="Akcje zlecenia" onClick={onMenu} className="h-auto w-12 self-stretch rounded-none border-l border-border/40 text-muted-foreground">
          <MoreHorizontal className="size-5" aria-hidden />
        </IconButton>
      )}
    </div>
  )
}
