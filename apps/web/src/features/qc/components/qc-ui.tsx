import type { ComponentProps, ComponentType, ReactNode } from "react";
import { AlertTriangle, Inbox, type LucideIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Form as BaseForm } from "@/components/ui/form/main";
import { Skeleton } from "@/components/ui/skeleton";
import { cn, formatQuantity, formatWib } from "@/lib/utils";
import type { QCTimelineEventDTO } from "@erp/shared/qc/incoming/incoming.schema";
import { AUDIT_EVENT, type QCTone } from "./qc-labels";

// reason: Form spreads ...rest to the native <form>, but FormProps omits standard form attributes.
// Every QC form sets noValidate, so the browser never shows its own validation bubbles.
const NoValidateForm = BaseForm as ComponentType<ComponentProps<typeof BaseForm> & { noValidate?: boolean }>;
export function QCForm(props: ComponentProps<typeof BaseForm>) {
  return <NoValidateForm {...props} noValidate />;
}

export function QCDialogHeader({ icon: Icon, title, description }: { icon: LucideIcon; title: string; description: string }) {
  return (
    <DialogHeader className="flex flex-row items-center gap-3">
      <div className="rounded-md bg-primary/10 p-2.5">
        <Icon className="size-5 text-primary" aria-hidden />
      </div>
      <div>
        <DialogTitle className="text-base font-bold text-foreground">{title}</DialogTitle>
        <DialogDescription className="text-[11px] text-muted-foreground">{description}</DialogDescription>
      </div>
    </DialogHeader>
  );
}

// Root form error: API errors without a field (403, 404, 409, 5xx) stay visible in the dialog.
export function QCFormError({ message }: { message?: string }) {
  if (!message) return null;
  return (
    <p role="alert" className="rounded-md border border-destructive/25 bg-destructive/10 px-3 py-2 text-xs text-destructive">
      {message}
    </p>
  );
}

const TONE_CLASS: Record<QCTone, string> = {
  neutral: "border-border bg-muted text-muted-foreground",
  info: "border-info/25 bg-info/10 text-info",
  warning: "border-warning/25 bg-warning/10 text-warning",
  success: "border-success/25 bg-success/10 text-success",
  destructive: "border-destructive/25 bg-destructive/10 text-destructive",
};

export function QCStatusBadge({ label, tone }: { label: string; tone: QCTone }) {
  return (
    <span className={cn("inline-flex w-fit items-center rounded-full border px-2 py-0.5 text-[9px] font-black uppercase tracking-widest", TONE_CLASS[tone])}>
      {label}
    </span>
  );
}

export const qty = (value: number | null | undefined, uom?: string | null): string =>
  `${formatQuantity(value)}${uom ? ` ${uom}` : ""}`;

export function QCQty({ value, uom, className }: { value: number | null | undefined; uom?: string | null; className?: string }) {
  return <span className={cn("font-mono tabular-nums", className)}>{qty(value, uom)}</span>;
}

// Business dates (YYYY-MM-DD) show as calendar dates; they carry no time zone.
export const formatBusinessDate = (value: string | null | undefined): string => {
  if (!value) return "—";
  const [year, month, day] = value.split("-").map(Number);
  if (!year || !month || !day) return value;
  return new Intl.DateTimeFormat("id-ID", { day: "2-digit", month: "short", year: "numeric", timeZone: "UTC" })
    .format(new Date(Date.UTC(year, month - 1, day)));
};

// An empty SJ number or SJ date shows "-" until the receive fills it (BR2, AC5).
export const formatSjNumber = (value: string | null | undefined): string => value || "-";
export const formatSjDate = (value: string | null | undefined): string => (value ? formatBusinessDate(value) : "-");

// Audit times are server UTC; the UI shows Asia/Jakarta (contract §2).
export const formatAuditTime = (value: Date | null | undefined): string => (value ? formatWib(value) : "—");

export function QCStat({ label, value, uom, tone = "text-foreground", hint }: {
  label: string;
  value: number;
  uom?: string | null;
  tone?: string;
  hint?: string;
}) {
  return (
    <div className="rounded-md border border-border bg-card p-3">
      <p className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">{label}</p>
      <p className={cn("text-lg font-bold tabular-nums", tone)}>{qty(value, uom)}</p>
      {hint && <p className="text-[10px] text-muted-foreground">{hint}</p>}
    </div>
  );
}

export function QCField({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <p className="text-[10px] font-extrabold uppercase text-muted-foreground">{label}</p>
      <div className="break-words text-sm font-bold text-foreground">{children}</div>
    </div>
  );
}

export function QCPageHeader({ title, subtitle, actions }: { title: string; subtitle: string; actions?: ReactNode }) {
  return (
    <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-foreground">{title}</h1>
        <p className="text-sm text-muted-foreground">{subtitle}</p>
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  );
}

export function QCLoading() {
  return (
    <div className="flex flex-col gap-3" aria-busy="true" aria-label="Memuat data">
      <Skeleton className="h-24 w-full" />
      <Skeleton className="h-48 w-full" />
    </div>
  );
}

export function QCError({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div role="alert" className="flex flex-col items-center justify-center gap-3 rounded-md border border-destructive/25 bg-destructive/10 px-4 py-10 text-center">
      <AlertTriangle className="size-8 text-destructive" aria-hidden />
      <p className="text-sm font-semibold text-destructive">{message}</p>
      {onRetry && (
        <Button type="button" variant="outline" size="sm" onClick={onRetry}>
          Coba lagi
        </Button>
      )}
    </div>
  );
}

export function QCEmpty({ title, hint }: { title: string; hint?: string }) {
  return (
    <div className="flex flex-col items-center justify-center gap-3 px-4 py-12 text-center">
      <div className="rounded-md bg-primary/10 p-3 ring-1 ring-primary/20">
        <Inbox className="size-6 text-primary" aria-hidden />
      </div>
      <p className="text-sm font-bold text-foreground">{title}</p>
      {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}

export function QCTimeline({ events }: { events: QCTimelineEventDTO[] }) {
  if (events.length === 0) return <p className="text-xs text-muted-foreground">Belum ada riwayat.</p>;
  return (
    <ol className="flex flex-col gap-2">
      {events.map((event) => (
        <li key={event.slug} className="flex flex-col gap-0.5 rounded-md border border-border px-3 py-2 sm:flex-row sm:items-center sm:justify-between">
          <span className="text-sm font-semibold text-foreground">{AUDIT_EVENT[event.event_type]}</span>
          <span className="text-xs text-muted-foreground">
            {event.actor_email} · {formatAuditTime(event.created_at)}
          </span>
        </li>
      ))}
    </ol>
  );
}
