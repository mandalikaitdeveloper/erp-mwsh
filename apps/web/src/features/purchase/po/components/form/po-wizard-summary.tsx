import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { incompleteKeyMessage } from "../../po-incomplete";
import type { PurchaseOrderFormValues } from "./po.form.schema";
import { WIZARD_STEPS, wizardStepForIncompleteKey, wizardStepForPath, type PurchaseOrderWizardStep } from "./po-wizard-steps";

export type WizardIssue = { path: string; message: string };

const stepLabel = (id: PurchaseOrderWizardStep): string => WIZARD_STEPS.find((step) => step.id === id)?.label ?? id;
const date = (value: string | null | undefined): string => (value ? new Date(value).toLocaleDateString("id-ID") : "-");

function Section({ step, onEdit, children }: { step: PurchaseOrderWizardStep; onEdit: (step: PurchaseOrderWizardStep) => void; children: ReactNode }) {
    return (
        <section aria-label={`Ringkasan ${stepLabel(step)}`} className="flex flex-col gap-2 rounded-md border border-border p-3">
            <div className="flex items-center justify-between">
                <h3 className="text-[10px] font-extrabold uppercase text-muted-foreground">{stepLabel(step)}</h3>
                <Button type="button" size="sm" variant="ghost" aria-label={`Ubah ${stepLabel(step)}`} onClick={() => onEdit(step)}>Ubah</Button>
            </div>
            {children}
        </section>
    );
}

/** Read-only summary of the current form values (step 4). It never edits: "Ubah" returns to the owning step. */
export function PoWizardSummary({ supplierLabel, warehouseLabel, values, rmLabels, totals, issues, serverMissing, onEditStep }: {
    supplierLabel: string;
    warehouseLabel: string;
    values: PurchaseOrderFormValues;
    rmLabels: Readonly<Record<string, string>>;
    totals: { total: string; supplierPayable: string; totalIdr: string | null };
    issues: readonly WizardIssue[];
    serverMissing: readonly string[];
    onEditStep: (step: PurchaseOrderWizardStep) => void;
}) {
    const problems = [
        ...issues.map((issue) => ({ key: `field:${issue.path}`, message: issue.message, step: wizardStepForPath(issue.path) })),
        ...[...new Set(serverMissing)].map((key) => ({ key: `gate:${key}`, message: incompleteKeyMessage(key), step: wizardStepForIncompleteKey(key) })),
    ];
    return (
        <div className="flex flex-col gap-4">
            {problems.length > 0 && (
                <ul aria-label="Yang perlu diperbaiki" className="flex flex-col gap-1 rounded-md border border-destructive/25 bg-destructive/10 px-3 py-2">
                    {problems.map((problem) => (
                        <li key={problem.key}>
                            <Button type="button" variant="link" size="sm" className="h-auto p-0 text-xs text-destructive" onClick={() => onEditStep(problem.step)}>{problem.message}</Button>
                        </li>
                    ))}
                </ul>
            )}
            <p className="text-xs text-muted-foreground">
                Ringkasan ini hanya menampilkan isian. Kelengkapan untuk terbit diperiksa di detail PO setelah draf disimpan.
            </p>
            <Section step="supplier" onEdit={onEditStep}>
                <dl className="grid grid-cols-1 gap-2 text-sm sm:grid-cols-2">
                    <div><dt className="text-xs text-muted-foreground">Supplier</dt><dd className="font-bold">{supplierLabel || "-"}</dd></div>
                    <div><dt className="text-xs text-muted-foreground">Gudang Tujuan</dt><dd className="font-bold">{warehouseLabel || "-"}</dd></div>
                    <div><dt className="text-xs text-muted-foreground">Tanggal PO</dt><dd>{date(values.po_date)}</dd></div>
                    <div><dt className="text-xs text-muted-foreground">Perkiraan Pengiriman</dt><dd>{date(values.expected_delivery_date)}</dd></div>
                    <div><dt className="text-xs text-muted-foreground">Mata Uang</dt><dd>{values.currency ?? "IDR"}</dd></div>
                </dl>
            </Section>
            <Section step="material" onEdit={onEditStep}>
                <ul className="flex flex-col gap-2">
                    {(values.items ?? []).map((item, index) => (
                        <li key={`${item.rm_slug}:${index}`} className="text-sm">
                            <span className="block font-bold">{rmLabels[item.rm_slug] ?? (item.rm_slug || "-")}</span>
                            <span className="text-xs text-muted-foreground">
                                Qty {item.ordered_qty} · Harga {item.unit_price}
                                {item.allocations.length > 0 && ` · ${item.allocations.map((a) => `WO #${a.work_order_id}`).join(", ")}`}
                            </span>
                        </li>
                    ))}
                </ul>
            </Section>
            <Section step="charges" onEdit={onEditStep}>
                <ul className="flex flex-col gap-1 text-sm">
                    {(values.charges ?? []).map((charge, index) => <li key={`${charge.label}:${index}`}>{charge.label || "Biaya"}: {charge.charge_type === "PERCENT" ? `${charge.percent_value}%` : charge.fixed_amount}</li>)}
                    {(values.payment_terms ?? []).map((term, index) => <li key={`term:${index}`}>Termin {term.percent_of_total}% · jatuh tempo {date(term.due_date)}</li>)}
                </ul>
                {values.notes && <p className="text-sm">{values.notes}</p>}
                <p className="text-sm font-bold">Total PO: {totals.total}{totals.totalIdr && ` ≈ ${totals.totalIdr}`}</p>
                <p className="text-sm">Terhutang ke supplier: {totals.supplierPayable}</p>
            </Section>
        </div>
    );
}
