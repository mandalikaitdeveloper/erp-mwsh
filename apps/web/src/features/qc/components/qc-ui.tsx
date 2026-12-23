import type { ComponentProps, ComponentType, ReactNode } from "react";
import { AlertTriangle, Inbox, type LucideIcon } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Form as BaseForm } from "@/components/ui/form/main";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import type { QCTimelineEventDTO } from "@erp/shared/qc/incoming/incoming.schema";
import { INTERNAL_SJ_MARK, formatAuditTime, formatSjChange, qty } from "../qc-format";
import { AUDIT_EVENT, type QCTone } from "./qc-labels";

// reason: Form spreads ...rest to the native <form>, but FormProps omits standard form attributes.
// Every QC form sets noValidate, so the browser never shows its own validation bubbles.
const NoValidateForm = BaseForm as ComponentType<ComponentProps<typeof BaseForm> & { noValidate?: boolean }>;
export function QCForm(props: ComponentProps<typeof BaseForm>) {
  return <NoValidateForm {...props} noValidate />;
}

export function QCDialogHeader({ icon: Icon, title, description }: {
  icon: LucideIcon;
  title: string;
  /** Without it, the dialog shows its own `DialogDescription`. */
  description?: string | undefined;
}) {
  return (
    <DialogHeader className="flex flex-row items-center gap-3 pr-6 text-left">
      <div className="rounded-md bg-primary/10 p-2.5">
        <Icon className="size-5 text-primary" aria-hidden />
      </div>
      <div className="min-w-0">
        <DialogTitle className="break-words text-base font-bold text-foreground">{title}</DialogTitle>
        {description !== undefined && <DialogDescription className="text-[11px] text-muted-foreground">{description}</DialogDescription>}
      </div>
    </DialogHeader>
  );
}

// Root form error: API errors without a field (403, 404, 409, 5xx) stay visible in the dialog.
export function QCFormError({ message }: { message?: string }) {
  if (!message) return null;
  // A refused save without a field error focuses this message (DS-O04, use.focus-first-error.ts).
  return (
    <p role="alert" data-form-error tabIndex={-1} className="rounded-md border border-destructive/25 bg-destructive/10 px-3 py-2 text-xs text-destructive">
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

export function QCQty({ value, uom, className }: { value: number | null | undefined; uom?: string | null; className?: string }) {
  return <span className={cn("font-mono tabular-nums", className)}>{qty(value, uom)}</span>;
}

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

/** The muted mark beside an internal SJ number: "Nomor internal" (final-decision BR67). Every QC screen uses it. */
export function QCInternalSjBadge() {
  return <Badge variant="outline" className="text-muted-foreground">{INTERNAL_SJ_MARK}</Badge>;
}

/** An SJ text, such as "SJ SJ-01 · 22 Des 2026", with the badge "Nomor internal" when the number is internal (BR67, AC95). */
export function QCSjText({ text, internal, className }: { text: string; internal: boolean | undefined; className?: string }) {
  return (
    <span className={cn("inline-flex min-w-0 max-w-full flex-wrap items-center gap-1", className)}>
      {/* A 100-character number wraps inside its card and keeps its inner spaces (BR67, DS-L05). */}
      <span className="min-w-0 whitespace-pre-wrap break-all">{text}</span>
      {internal === true && <QCInternalSjBadge />}
    </span>
  );
}

/** The business events of a document. The event of an SJ replacement names the old and the new number (BR71, AC96). */
export function QCTimeline({ events }: { events: QCTimelineEventDTO[] }) {
  if (events.length === 0) return <p className="text-xs text-muted-foreground">Belum ada riwayat.</p>;
  return (
    <ol className="flex flex-col gap-2">
      {events.map((event) => (
        <li key={event.slug} className="flex flex-col gap-0.5 rounded-md border border-border px-3 py-2 sm:flex-row sm:items-center sm:justify-between">
          {/* A replacement keeps the inner spaces of both numbers, so "SJ  1" and "SJ 1" differ, and wraps inside the row (BR71). */}
          <span className={cn("min-w-0 text-sm font-semibold text-foreground", event.sj_change && "whitespace-pre-wrap break-all")}>
            {event.sj_change ? formatSjChange(event.sj_change) : AUDIT_EVENT[event.event_type]}
          </span>
          <span className="text-xs text-muted-foreground">
            {event.actor_email} · {formatAuditTime(event.created_at)}
          </span>
        </li>
      ))}
    </ol>
  );
}
