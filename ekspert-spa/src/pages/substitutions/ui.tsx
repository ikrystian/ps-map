import { Building2, Clock, DoorOpen, Info, Landmark, Lock, Monitor, Repeat, Scale, Shield, ShieldCheck, Star, TriangleAlert, Zap, type LucideIcon } from "lucide-react"
import { useEffect, useState, type ReactNode } from "react"
import { reactionTime } from "@shared/substitutions/client"
import { KOGO, STATUS_LABELS, SUBSTITUTE_STATUS_LABELS, whoList, type WhoFlags } from "@shared/substitutions/constants"
import { formatRemaining } from "@shared/substitutions/time"
import type { PersonCardDTO } from "@shared/substitutions/types"
import type { SubstitutionStatus } from "@prisma/client"
import { cn } from "@/components/ui"
import { plural } from "@/lib/format"

/**
 * Drobne elementy zastępstw w układzie telefonu — wspólne dla giełdy, kreatora,
 * szczegółów zlecenia, przyjętych i rozliczeń. Kolory z tokenów SPA.
 */

/** Numer zlecenia w ciemnej plakietce: ZAS/2026/0149 */
export function IdBadge({ numer, className }: { numer: string | null; className?: string }) {
  return (
    <span className={cn("rounded-md bg-foreground px-2 py-0.5 font-mono text-[11px] font-bold tracking-wide text-background", className)}>
      {numer ?? "Szkic"}
    </span>
  )
}

export function Pill({ className, children }: { className?: string; children: ReactNode }) {
  return (
    <span className={cn("inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold", className)}>
      {children}
    </span>
  )
}

export function UrgentPill() {
  return (
    <Pill className="bg-destructive text-white">
      <Zap className="size-3" aria-hidden />
      Pilne
    </Pill>
  )
}

export function RemotePill() {
  return (
    <Pill className="bg-blue-500/15 text-blue-600 dark:text-blue-300">
      <Monitor className="size-3" aria-hidden />
      Zdalnie
    </Pill>
  )
}

export function StatusPill({
  status,
  liczbaOfert,
  perspective = "owner",
}: {
  status: SubstitutionStatus
  liczbaOfert?: number
  perspective?: "owner" | "substitute"
}) {
  const fromSubstitute = perspective === "substitute" ? SUBSTITUTE_STATUS_LABELS[status] : undefined
  const base = fromSubstitute ?? STATUS_LABELS[status]
  // Opublikowane z ofertami pokazujemy jak w panelu: „3 oferty” na złotym tle
  if (perspective === "owner" && status === "OPUBLIKOWANE" && liczbaOfert) {
    return (
      <Pill className="border border-secondary/40 bg-secondary/15 text-secondary">
        {liczbaOfert} {plural(liczbaOfert, "oferta", "oferty", "ofert")}
      </Pill>
    )
  }
  return <Pill className={base.className}>{base.label}</Pill>
}

export function SubAvatar({ inicjaly, kolor, size = "md" }: { inicjaly: string; kolor: string; size?: "sm" | "md" }) {
  return (
    <span
      aria-hidden
      className={cn(
        "grid shrink-0 place-items-center rounded-full font-bold text-white/90",
        size === "md" ? "size-11 text-[13px]" : "size-8 text-[11px]"
      )}
      style={{ backgroundColor: kolor }}
    >
      {inicjaly}
    </span>
  )
}

export function StatTile({ label, value, unit }: { label: string; value: number | string; unit?: string }) {
  return (
    <div className="rounded-2xl border border-border/40 bg-card p-3.5 shadow-card">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="mt-1 font-serif text-2xl font-semibold tabular-nums">
        {value}
        {unit && <span className="ml-1 font-sans text-sm font-normal text-muted-foreground">{unit}</span>}
      </p>
    </div>
  )
}

/** Przełącznik filtra, który można włączać niezależnie od innych (w odróżnieniu od `Chips`). */
export function ToggleChip({
  active,
  onClick,
  icon: Icon,
  children,
}: {
  active: boolean
  onClick: () => void
  icon?: LucideIcon
  children: ReactNode
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={cn(
        "inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-full border px-3.5 text-[13px] font-medium transition-colors active:opacity-70",
        active ? "border-transparent bg-primary-fill text-primary-foreground" : "border-border/60 bg-card text-muted-foreground"
      )}
    >
      {Icon && <Icon className="size-3.5" aria-hidden />}
      {children}
    </button>
  )
}

/** Odliczanie do daty, odświeżane co 20 s: „13 h 05 min”. */
export function Countdown({ to, className }: { to: string | null; className?: string }) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 20_000)
    return () => clearInterval(timer)
  }, [])
  if (!to) return null
  return <span className={cn("tabular-nums", className)}>{formatRemaining(new Date(to).getTime() - now)}</span>
}

const INFO_STYLES = {
  info: { box: "border-border/50 bg-muted/40", icon: "text-primary", Icon: Info },
  warn: { box: "border-warning/40 bg-warning/10", icon: "text-warning", Icon: TriangleAlert },
  lock: { box: "border-secondary/40 bg-secondary/10", icon: "text-secondary", Icon: Lock },
  success: { box: "border-primary/50 bg-primary/10", icon: "text-primary", Icon: ShieldCheck },
} as const

export function InfoBox({
  variant = "info",
  icon,
  className,
  children,
}: {
  variant?: keyof typeof INFO_STYLES
  icon?: LucideIcon
  className?: string
  children: ReactNode
}) {
  const style = INFO_STYLES[variant]
  const Icon = icon ?? style.Icon
  return (
    <div className={cn("flex items-start gap-2.5 rounded-xl border px-3.5 py-3 text-[13px] leading-relaxed text-foreground/85", style.box, className)}>
      <Icon className={cn("mt-0.5 size-4 shrink-0", style.icon)} aria-hidden />
      <div className="min-w-0">{children}</div>
    </div>
  )
}

/** „Adw.”, „R. pr.”, „Apl.” — apl. z przerywaną ramką, bo działa na upoważnienie. */
export function WhoTags({ flags }: { flags: WhoFlags }) {
  return (
    <div className="flex flex-wrap gap-1">
      {whoList(flags).map((role) => (
        <span
          key={role}
          className={cn(
            "inline-flex h-[22px] items-center rounded-md border border-border/70 px-1.5 text-[11px] font-semibold text-foreground/80",
            role === "APLIKANT" && "border-dashed"
          )}
        >
          {KOGO.find((k) => k.value === role)?.short}
        </span>
      ))}
    </div>
  )
}

const PLACE_ICONS: Record<string, LucideIcon> = {
  SAD: Landmark,
  PROKURATURA: Scale,
  POLICJA: Shield,
  ZAKLAD_KARNY: DoorOpen,
  ORGAN: Building2,
  ZDALNIE: Monitor,
}

export function PlaceIcon({ typ, className }: { typ: string; className?: string }) {
  const Icon = PLACE_ICONS[typ] ?? Landmark
  return <Icon className={cn("size-4", className)} aria-hidden />
}

export function SectionLabel({ icon: Icon, children, className }: { icon?: LucideIcon; children: ReactNode; className?: string }) {
  return (
    <h3 className={cn("mb-2.5 mt-6 flex items-center gap-2 text-[11px] font-bold uppercase tracking-wider text-muted-foreground", className)}>
      {Icon && <Icon className="size-3.5" aria-hidden />}
      {children}
    </h3>
  )
}

/** Pary „etykieta – wartość” w jednej kolumnie: na telefonie etykieta nad wartością. */
export function DefinitionList({ items }: { items: [string, ReactNode][] }) {
  return (
    <dl className="grid grid-cols-[104px_minmax(0,1fr)] gap-x-3 gap-y-2.5 text-sm">
      {items
        .filter(([, value]) => value !== null && value !== undefined && value !== "")
        .map(([label, value]) => (
          <div key={label} className="contents">
            <dt className="text-muted-foreground">{label}</dt>
            <dd className="min-w-0 break-words font-medium text-foreground">{value}</dd>
          </div>
        ))}
    </dl>
  )
}

/** Karta prawnika: izba, liczba zastępstw, ocena, czas reakcji. */
export function PersonMeta({ osoba, compact }: { osoba: PersonCardDTO; compact?: boolean }) {
  const s = osoba.statystyki
  const reaction = reactionTime(s.czasOdpowiedziMin)
  return (
    <div className={cn("flex flex-wrap gap-x-3 gap-y-1 text-[12.5px] text-muted-foreground", compact && "text-xs")}>
      <span className="inline-flex items-center gap-1">
        <ShieldCheck className="size-3.5" aria-hidden />
        {osoba.izba || "prawnik"}
        {osoba.zweryfikowany && ", zweryfikowany"}
      </span>
      <span className="inline-flex items-center gap-1">
        <Repeat className="size-3.5" aria-hidden />
        {s.zastepstwa} {plural(s.zastepstwa, "zastępstwo", "zastępstwa", "zastępstw")}
      </span>
      {s.ocena != null ? (
        <span className="inline-flex items-center gap-1 text-secondary">
          <Star className="size-3.5 fill-current" aria-hidden />
          {s.ocena.toLocaleString("pl-PL")} ({s.ocen})
        </span>
      ) : (
        <span>bez ocen</span>
      )}
      {reaction && (
        <span className="inline-flex items-center gap-1">
          <Clock className="size-3.5" aria-hidden />
          {reaction}
        </span>
      )}
      {s.rezygnacjePozno > 0 && (
        <span className="text-warning">
          {s.rezygnacjePozno} {plural(s.rezygnacjePozno, "późna rezygnacja", "późne rezygnacje", "późnych rezygnacji")}
        </span>
      )}
    </div>
  )
}

export interface TimelineItem {
  state: "ok" | "teraz" | "przyszle"
  title: string
  note?: string | null
}

/** Oś czasu zlecenia: zaliczone kroki na turkusowo, bieżący ze złotą obwódką. */
export function Timeline({ items }: { items: TimelineItem[] }) {
  return (
    <ol className="relative">
      {items.map((item, index) => (
        <li
          key={`${item.title}-${index}`}
          className={cn("relative pb-4 pl-7 text-[13.5px] last:pb-0", item.state === "przyszle" && "text-muted-foreground")}
        >
          {index < items.length - 1 && (
            <span className={cn("absolute bottom-[-2px] left-[6px] top-4 w-0.5", item.state === "ok" ? "bg-primary" : "bg-border")} />
          )}
          <span
            className={cn(
              "absolute left-0 top-[3px] size-3.5 rounded-full border-2 bg-card",
              item.state === "ok" && "border-primary bg-primary",
              item.state === "teraz" && "border-secondary shadow-[0_0_0_4px] shadow-secondary/20",
              item.state === "przyszle" && "border-border"
            )}
          />
          {item.title}
          {item.note && <span className="block text-xs text-muted-foreground">{item.note}</span>}
        </li>
      ))}
    </ol>
  )
}

