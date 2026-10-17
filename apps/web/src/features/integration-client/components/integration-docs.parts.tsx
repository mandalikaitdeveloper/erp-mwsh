import { useRef, useState, type ReactNode } from "react";
import { Check, ChevronDown, Copy } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { cn } from "@/lib/utils";
import type { DocField, DocParam } from "../integration-docs.openapi";
import { PARAM_HINTS, type ErrorGuideRow } from "../integration-docs.content";

function CopyButton({ text, label, className }: { text: string; label: string; className?: string }) {
    const [copied, setCopied] = useState(false);
    const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
    const copy = async () => {
        try {
            await navigator.clipboard.writeText(text);
            setCopied(true);
            clearTimeout(timer.current);
            timer.current = setTimeout(() => setCopied(false), 1500);
        } catch {
            // Clipboard butuh konteks aman (HTTPS); teks tetap bisa diseleksi manual.
        }
    };
    return (
        <Button size="xs" variant="outline" className={cn("bg-card", className)} onClick={copy} aria-label={`Salin ${label}`}>
            {copied ? <Check className="size-3" /> : <Copy className="size-3" />} {copied ? "Tersalin" : "Salin"}
        </Button>
    );
}

export function CodeBlock({ code, label, tall = false }: { code: string; label: string; tall?: boolean }) {
    return (
        <div className="relative rounded-md border border-border bg-muted/50">
            <CopyButton text={code} label={label} className="absolute right-2 top-2 z-10" />
            <pre className={cn("overflow-auto p-4 pr-24 text-xs leading-relaxed text-foreground", tall && "max-h-96")}><code>{code}</code></pre>
        </div>
    );
}

export function CopyLine({ label, value }: { label: string; value: string }) {
    return (
        <div className="flex flex-col gap-1">
            <p className="text-[10px] font-extrabold uppercase text-muted-foreground">{label}</p>
            <div className="flex items-center gap-2 rounded-md border border-border bg-muted/50 px-3 py-2">
                <span className="min-w-0 flex-1 break-all font-mono text-sm font-bold text-foreground">{value}</span>
                <CopyButton text={value} label={label} />
            </div>
        </div>
    );
}

const cellBorder = "border-r border-border last:border-r-0";
const wrapCell = cn(cellBorder, "min-w-56 whitespace-normal text-sm text-muted-foreground");

function DocTable({ headers, children }: { headers: string[]; children: ReactNode }) {
    return (
        <div className="overflow-hidden rounded-md border border-border">
            <Table>
                <TableHeader>
                    <TableRow>{headers.map((h) => <TableHead key={h} className={cellBorder}>{h}</TableHead>)}</TableRow>
                </TableHeader>
                <TableBody>{children}</TableBody>
            </Table>
        </div>
    );
}

export function ParamTable({ params }: { params: DocParam[] }) {
    return (
        <DocTable headers={["Parameter", "Kegunaan", "Contoh", "Batas"]}>
            {params.map((param) => (
                <TableRow key={param.name}>
                    <TableCell className={cn(cellBorder, "font-mono text-sm font-bold text-foreground")}>
                        {param.name}
                        {param.in === "path" && <span className="ml-2 rounded-md border border-info/25 bg-info/10 px-1.5 py-0.5 font-sans text-[10px] font-bold text-info">path</span>}
                    </TableCell>
                    <TableCell className={wrapCell}>{PARAM_HINTS[param.name]?.use ?? param.description ?? "—"}</TableCell>
                    <TableCell className={cn(cellBorder, "font-mono text-muted-foreground")}>{PARAM_HINTS[param.name]?.example ?? "—"}</TableCell>
                    <TableCell className={cn(cellBorder, "text-muted-foreground")}>{param.constraints || "—"}</TableCell>
                </TableRow>
            ))}
        </DocTable>
    );
}

export function FieldTable({ fields }: { fields: DocField[] }) {
    return (
        <DocTable headers={["Field", "Tipe", "Keterangan"]}>
            {fields.map((field) => (
                <TableRow key={field.name}>
                    <TableCell className={cn(cellBorder, "font-mono text-sm font-bold text-foreground")}>{field.name}</TableCell>
                    <TableCell className={cn(cellBorder, "font-mono text-muted-foreground")}>{field.type}</TableCell>
                    <TableCell className={wrapCell}>
                        {field.description ?? "—"}
                        {field.enumValues && <span className="mt-1 block font-mono text-xs text-foreground">{field.enumValues.join(" · ")}</span>}
                    </TableCell>
                </TableRow>
            ))}
        </DocTable>
    );
}

export function ErrorTable({ rows }: { rows: ErrorGuideRow[] }) {
    return (
        <DocTable headers={["HTTP", "Artinya", "Yang harus dilakukan"]}>
            {rows.map((row) => (
                <TableRow key={row.statuses.join()}>
                    <TableCell className={cn(cellBorder, "font-mono text-sm font-bold text-foreground")}>{row.statuses.join(" / ")}</TableCell>
                    <TableCell className={wrapCell}>{row.meaning}</TableCell>
                    <TableCell className={wrapCell}>{row.action}</TableCell>
                </TableRow>
            ))}
        </DocTable>
    );
}

export function DocSection({ title, hint, children }: { title: string; hint?: string; children: ReactNode }) {
    return (
        <section className="flex flex-col gap-3">
            <div>
                <h3 className="text-sm font-bold text-foreground">{title}</h3>
                {hint && <p className="text-sm text-muted-foreground">{hint}</p>}
            </div>
            {children}
        </section>
    );
}

export function MoreDetail({ label, children }: { label: string; children: ReactNode }) {
    const [open, setOpen] = useState(false);
    return (
        <Collapsible open={open} onOpenChange={setOpen} className="flex flex-col gap-3">
            <CollapsibleTrigger asChild>
                <Button size="sm" variant="ghost" className="w-fit px-2 text-primary">
                    <ChevronDown className={cn("mr-1 size-4 transition-transform", open && "rotate-180")} /> {label}
                </Button>
            </CollapsibleTrigger>
            <CollapsibleContent>{children}</CollapsibleContent>
        </Collapsible>
    );
}

export function Bullets({ items }: { items: ReactNode[] }) {
    return (
        <ul className="flex flex-col gap-2">
            {items.map((item, index) => (
                <li key={index} className="flex gap-2 text-sm text-muted-foreground">
                    <span className="mt-2 size-1.5 shrink-0 rounded-full bg-primary" />
                    <span className="min-w-0">{item}</span>
                </li>
            ))}
        </ul>
    );
}

export const InlineCode = ({ children }: { children: ReactNode }) => (
    <code className="rounded bg-muted px-1 py-0.5 font-mono text-xs text-foreground">{children}</code>
);
