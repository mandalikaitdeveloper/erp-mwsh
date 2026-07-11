import { Card, CardContent, CardHeader } from "@/components/ui/card"
import { ArrowDownRight, ArrowUpRight } from "lucide-react"
import { cn } from "@/lib/utils"

type Accent = "success" | "info" | "warning" | "gold"

// Token-driven accents — resolve correctly in both light and dark themes.
const ACCENT: Record<Accent, string> = {
  success: "bg-success/12 text-success ring-success/20",
  info: "bg-info/12 text-info ring-info/20",
  warning: "bg-warning/12 text-warning ring-warning/20",
  gold: "bg-gold/12 text-gold ring-gold/25",
}

export interface KpiCardProps {
  label: string
  value: string
  hint?: string
  delta?: string
  deltaUp?: boolean
  accent?: Accent
  icon: React.ComponentType<{ className?: string }>
  /** Marks the metric as not-yet-wired demo data (no live BE endpoint yet). */
  placeholder?: boolean
  /** Shows a skeleton in place of the value while live data is loading. */
  loading?: boolean
}

export function KpiCard({
  label,
  value,
  hint,
  delta,
  deltaUp = true,
  accent = "gold",
  icon: Icon,
  placeholder = false,
  loading = false,
}: KpiCardProps) {
  return (
    <Card
      className={cn(
        "group relative overflow-hidden shadow-card transition-all duration-300 hover:-translate-y-0.5 hover:shadow-elevated",
        placeholder && "border-dashed",
      )}
    >
      {/* Gold top hairline, revealed on hover */}
      <div className="absolute inset-x-0 top-0 h-px gold-rule opacity-0 transition-opacity duration-300 group-hover:opacity-100" />

      <CardHeader className="flex flex-row items-start justify-between pb-2">
        <div className={cn("grid size-11 place-items-center rounded-xl ring-1", ACCENT[accent])}>
          <Icon className="size-5" />
        </div>
        {placeholder ? (
          <span
            className="inline-flex items-center rounded-full border border-slate-200 bg-slate-50 px-2.5 py-0.5 text-[9px] font-black uppercase tracking-widest text-slate-400"
            title="Data contoh — endpoint backend belum tersedia"
          >
            Demo
          </span>
        ) : delta ? (
          <span
            className={cn(
              "inline-flex items-center gap-0.5 rounded-full px-2.5 py-0.5 text-[10px] font-black tabular-nums tracking-wide border",
              deltaUp
                ? "bg-success/12 text-success border-success/20"
                : "bg-destructive/12 text-destructive border-destructive/20",
            )}
          >
            {deltaUp ? (
              <ArrowUpRight className="size-3" />
            ) : (
              <ArrowDownRight className="size-3" />
            )}
            {delta}
          </span>
        ) : null}
      </CardHeader>
      <CardContent>
        <div className="mb-1 text-[9px] font-black uppercase tracking-[0.2em] text-slate-400">
          {label}
        </div>
        {loading ? (
          <div className="h-[30px] w-24 animate-pulse rounded-md bg-slate-100" />
        ) : (
          <div
            className={cn(
              "font-mono text-[30px] font-black leading-none tracking-tight",
              placeholder ? "text-slate-300" : "text-slate-800",
            )}
          >
            {value}
          </div>
        )}
        {hint ? <div className="mt-2 text-[10px] font-bold text-slate-500">{hint}</div> : null}
      </CardContent>
    </Card>
  )
}
