import { useEffect, useMemo, useRef, useState } from "react";
import { useFieldArray, useForm, type FieldPath } from "react-hook-form";
import { useNavigate } from "@tanstack/react-router";
import { PackageMinus, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { DatePickerForm } from "@/components/ui/form/date-picker";
import { InputForm } from "@/components/ui/form/input";
import { SelectFilter, SelectForm } from "@/components/ui/form/select";
import { TextareaForm } from "@/components/ui/form/text.area";
import { usePermissions } from "@/features/auth/use.permissions";
import { PERMISSIONS } from "@/shared/permissions";
import { QCIssuePurpose, QCIssueType, type QCIssuePurposeDTO, type QCIssueTypeDTO } from "@erp/shared/enums";
import {
  QCIssueSourceConditionSchema,
  RequestQCIssueSchema,
  validateQCIssueRequest,
  type QCIssueSourceConditionDTO,
} from "@erp/shared/qc/issue/issue.schema";
import type { ResponseQCIncomingDTO } from "@erp/shared/qc/incoming/incoming.schema";
import { useIncomingDetail, useIncomingList } from "@/features/qc/incoming/use.incoming";
import type { IssueCreate } from "../use.issue";
import { buildIssueItems, issueLotAvailable, type IssueRow } from "../issue-forms";
import { applyQCIssues, optionalText, showQCApiError, todayInJakarta } from "@/features/qc/qc-form";
import { LeaveUnknownSave, useLeaveUnknownSave } from "@/features/qc/components/leave-unknown-save";
import { QCCommandNotice } from "@/features/qc/components/qc-command-notice";
import { useReturnFocusToPage } from "@/features/qc/incoming/use.return-focus";
import { useFocusFirstError } from "@/features/qc/use.focus-first-error";
import { useQCRefusal } from "@/features/qc/use.qc-command";
import { CONDITION_LABEL, ISSUE_PURPOSE, ISSUE_TYPE } from "@/features/qc/components/qc-labels";
import { QCDialogHeader, QCForm, QCFormError } from "@/features/qc/components/qc-ui";
import { qty, sjLabel } from "@/features/qc/qc-format";

type Values = {
  type: QCIssueTypeDTO;
  purpose: QCIssuePurposeDTO;
  purpose_detail: string;
  occurred_on: string;
  recipient_name: string;
  custodian_location: string;
  due_date: string;
  reason: string;
  notes: string;
  rows: IssueRow[];
};
type Lot = NonNullable<ResponseQCIncomingDTO["items"]>[number]["lots"][number] & { rmName: string; uom: string | null };

// Same picks as the create route; the API rechecks balances, allocations, and the count rule.
const IssueCheckSchema = RequestQCIssueSchema
  .pick({ type: true, purpose: true, purpose_detail: true, occurred_on: true, recipient_name: true, custodian_location: true, due_date: true, reason: true, notes: true, items: true })
  .required({ type: true, purpose: true, occurred_on: true, recipient_name: true, items: true })
  .superRefine(validateQCIssueRequest);

const TOP_FIELDS = ["type", "purpose", "purpose_detail", "occurred_on", "recipient_name", "custodian_location", "due_date", "reason", "notes"] as const;
const isTopField = (value: string): value is (typeof TOP_FIELDS)[number] => TOP_FIELDS.some((field) => field === value);

const pathMapper = (wireRows: readonly number[]) => (path: string): FieldPath<Values> | null => {
  if (isTopField(path)) return path;
  const match = /^items\.(\d+)(?:\.(\w+))?$/.exec(path);
  const row = match ? wireRows[Number(match[1])] : undefined;
  if (!match || row === undefined) return null;
  return match[2] === "source_condition" ? `rows.${row}.source_condition` : `rows.${row}.qty`;
};

const TYPE_OPTIONS = QCIssueType.map((value) => ({ value, label: ISSUE_TYPE[value] }));
const PURPOSE_OPTIONS = QCIssuePurpose.map((value) => ({ value, label: ISSUE_PURPOSE[value] }));
// Goods Issue takes GOOD or HOLD stock only; REJECT stays in QC custody.
const CONDITION_OPTIONS = QCIssueSourceConditionSchema.options.map((value) => ({ value, label: CONDITION_LABEL[value] }));

const blank = (): Values => ({
  type: "LOAN",
  purpose: "SAMPLING",
  purpose_detail: "",
  occurred_on: todayInJakarta(),
  recipient_name: "",
  custodian_location: "",
  due_date: "",
  reason: "",
  notes: "",
  rows: [],
});

// Goods Issue starts after the quantity count (spec A3): only counted lots are offered.
const countedLots = (incoming: ResponseQCIncomingDTO | undefined): Lot[] =>
  (incoming?.items ?? []).flatMap((item) => item.lots.filter((lot) => lot.counted_at !== null).map((lot) => ({ ...lot, rmName: item.item.name, uom: item.unit.name })));

// One row per counted lot. The row starts on the condition that has a free balance.
// It starts on HOLD when both conditions or neither condition has a free balance.
const startCondition = (lot: Lot): QCIssueSourceConditionDTO =>
  issueLotAvailable(lot, "GOOD") > 0 && issueLotAvailable(lot, "HOLD") <= 0 ? "GOOD" : "HOLD";

const lotRows = (lots: readonly Lot[]): IssueRow[] =>
  lots.map((lot) => ({ lot_slug: lot.slug, expected_lot_version: lot.version, source_condition: startCondition(lot), qty: null }));

type IssueDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  // Opened from an Incoming detail: the lots of that Incoming.
  incomingSlug?: string;
  create: IssueCreate;
};

/** The page keeps it mounted, so the entries of an unknown save show again, read-only (DS-M07). */
export function IssueDialog({ open, onOpenChange, incomingSlug, create }: IssueDialogProps) {
  const navigate = useNavigate();
  const { has } = usePermissions();
  const { command, uncertain, check } = create;
  const busy = command.isSaving;
  const kept = command.attempt !== null;
  const wireRows = useRef<readonly number[]>([]);
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState<string | undefined>(incomingSlug);
  const candidates = useIncomingList({ search: search || undefined, take: 25 }, open && !incomingSlug);
  const incoming = useIncomingDetail(open ? selected : undefined);
  const lots = useMemo(() => countedLots(incoming.data), [incoming.data]);
  const form = useForm<Values>({ defaultValues: blank(), shouldFocusError: false });
  const returnFocus = useReturnFocusToPage(open);
  const leave = useLeaveUnknownSave(uncertain, () => onOpenChange(false));
  const rows = useFieldArray({ control: form.control, name: "rows" });
  const { errors } = form.formState;
  const [fields, focusFirstError] = useFocusFirstError<HTMLFieldSetElement>(uncertain || busy);
  const values = form.watch();

  useEffect(() => {
    if (!open || kept) return;
    setSelected(incomingSlug);
    setSearch("");
    // A cached Incoming gives its lots in the same render; the reset keeps them, or the field array stays empty.
    form.reset({ ...blank(), rows: lotRows(lots) });
  }, [open, incomingSlug, form]);

  // A new Incoming choice starts one row per counted lot.
  const lotKey = lots.map((lot) => lot.slug).join(",");
  useEffect(() => {
    if (open && !kept) form.setValue("rows", lotRows(lots));
  }, [lotKey, form]);

  useQCRefusal(create, (error) => {
    showQCApiError(error, form.setError, pathMapper(wireRows.current));
    focusFirstError();
    // The lot versions come from the Incoming detail.
    if (error.status === 409) void check();
  });

  const finish = async (sending: ReturnType<typeof command.resend>) => {
    const result = await sending.catch(() => null);
    if (!result?.sent) return;
    onOpenChange(false);
    if (has(PERMISSIONS.qc.issueRead)) void navigate({ to: "/qc/issue/$slug", params: { slug: result.response.slug } });
  };

  const incomingOptions = (candidates.data?.items ?? [])
    .filter((row) => row.status !== "CANCELLED" && row.status !== "AWAITING_RECEIPT")
    .map((row) => ({ value: row.slug, label: `${row.incoming_number} · ${sjLabel(row.delivery_note_number, row.delivery_note_number_internal)}`, description: row.supplier.name }));

  const submit = form.handleSubmit(async (input) => {
    const versions = new Map(lots.map((lot) => [lot.slug, lot.version]));
    const current = input.rows.map((row) => ({ ...row, expected_lot_version: versions.get(row.lot_slug) ?? row.expected_lot_version }));
    const built = buildIssueItems(current);
    const body = {
      type: input.type,
      purpose: input.purpose,
      purpose_detail: input.purpose === "OTHER" ? optionalText(input.purpose_detail) : undefined,
      occurred_on: input.occurred_on,
      recipient_name: input.recipient_name.trim(),
      custodian_location: optionalText(input.custodian_location),
      due_date: input.type === "LOAN" ? optionalText(input.due_date) : undefined,
      reason: optionalText(input.reason),
      notes: optionalText(input.notes),
      items: built.items,
    };
    const checked = IssueCheckSchema.safeParse(body);
    if (!checked.success) {
      applyQCIssues(checked.error.issues, form.setError, pathMapper(built.wireRows));
      focusFirstError();
      return;
    }
    wireRows.current = built.wireRows;
    await finish(command.submit(body));
  }, focusFirstError);

  return (
    <>
      <Dialog open={open} onOpenChange={(next) => { if (!next && !busy) leave.requestClose(); }}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-3xl" onCloseAutoFocus={returnFocus}>
          <QCDialogHeader
            icon={PackageMinus}
            title="Catat Pengeluaran QC"
            description="Pemakaian permanen atau pinjaman mengurangi saldo fisik QC. Sisa supplier PO tidak berubah."
          />
          <QCForm methods={form} onSubmit={submit} className="flex flex-col gap-4">
            <fieldset ref={fields} disabled={uncertain || busy} className="flex min-w-0 flex-col gap-4">
            {!incomingSlug && (
              <div className="flex flex-col gap-1.5">
                <span className="text-[10px] font-extrabold uppercase text-muted-foreground">Incoming</span>
                <SelectFilter
                  aria-label="Pilih Incoming"
                  value={selected ?? null}
                  options={incomingOptions}
                  placeholder="Pilih Incoming yang sudah dihitung"
                  canSearching
                  onSearchChange={setSearch}
                  searchMaxLength={100}
                  isLoading={candidates.isLoading}
                  className="h-9 w-full text-xs"
                  onChange={(value) => setSelected(String(value))}
                />
              </div>
            )}
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              <SelectForm name="type" control={form.control} label="Jenis" options={TYPE_OPTIONS} error={errors.type} />
              <SelectForm name="purpose" control={form.control} label="Tujuan" options={PURPOSE_OPTIONS} error={errors.purpose} />
              {values.purpose === "OTHER" && (
                <div className="md:col-span-2">
                  <InputForm name="purpose_detail" control={form.control} label="Detail tujuan" maxLength={500} />
                </div>
              )}
              <DatePickerForm name="occurred_on" control={form.control} label="Tanggal keluar" error={errors.occurred_on} />
              {values.type === "LOAN" && (
                <DatePickerForm name="due_date" control={form.control} label="Target tanggal kembali (opsional)" clearable error={errors.due_date} />
              )}
              <InputForm name="recipient_name" control={form.control} label="Penerima" maxLength={255} />
              <InputForm name="custodian_location" control={form.control} label="Lokasi penguasaan barang" maxLength={255} />
              {values.type === "CONSUMPTION" && (
                <div className="md:col-span-2">
                  <InputForm name="reason" control={form.control} label="Alasan pemakaian" maxLength={500} />
                </div>
              )}
            </div>
            <div className="flex flex-col gap-2">
              <p className="text-[10px] font-extrabold uppercase text-muted-foreground">Lot dan jumlah</p>
              {selected && incoming.isLoading && <p className="text-xs text-muted-foreground">Memuat lot…</p>}
              {selected && !incoming.isLoading && lots.length === 0 && (
                <p className="text-xs text-muted-foreground">Belum ada lot yang selesai dihitung pada Incoming ini.</p>
              )}
              {rows.fields.map((field, index) => {
                const lot = lots.find((entry) => entry.slug === field.lot_slug);
                if (!lot) return null;
                const condition = values.rows[index]?.source_condition ?? "HOLD";
                return (
                  <div key={field.id} className="grid grid-cols-1 gap-2 rounded-md border border-border p-3 md:grid-cols-[1fr_11rem_8rem_auto] md:items-end">
                    <div className="text-xs">
                      <p className="text-sm font-bold text-foreground">{lot.rmName} · <span className="font-mono">{lot.lot_code}</span></p>
                      <p className="text-muted-foreground">
                        {lot.quality_status === "HOLD" ? "HOLD" : CONDITION_LABEL.HOLD} {qty(lot.hold_qty)} · GOOD bebas {qty(lot.free_good_qty)} · ISSUE {qty(lot.reject_qty)} ·
                        tersedia {qty(issueLotAvailable(lot, condition), lot.uom)}
                      </p>
                    </div>
                    <SelectForm name={`rows.${index}.source_condition`} control={form.control} label="Kondisi" options={CONDITION_OPTIONS} error={errors.rows?.[index]?.source_condition} />
                    <InputForm name={`rows.${index}.qty`} control={form.control} type="number" step="0.01" min="0" blankNumberValue={null} label="Jumlah" />
                    <div className="flex gap-1">
                      <Button type="button" variant="ghost" size="icon" className="size-8" aria-label={`Tambah kondisi lain lot ${lot.lot_code}`}
                        onClick={() => rows.insert(index + 1, { lot_slug: lot.slug, expected_lot_version: lot.version, source_condition: condition === "HOLD" ? "GOOD" : "HOLD", qty: null })}>
                        <Plus className="size-4" aria-hidden />
                      </Button>
                      <Button type="button" variant="ghost" size="icon" className="size-8" aria-label={`Hapus baris lot ${lot.lot_code}`} onClick={() => rows.remove(index)}>
                        <Trash2 className="size-4" aria-hidden />
                      </Button>
                    </div>
                  </div>
                );
              })}
            </div>
            <TextareaForm name="notes" control={form.control} label="Catatan" maxLength={2000} error={errors.notes} />
            </fieldset>
            <QCFormError message={errors.root?.message} />
            {/* Beside the buttons: the form can be longer than the screen. */}
            {uncertain && <QCCommandNotice command={command} subject="pengeluaran" onCheck={() => void check()} />}
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" size="sm" disabled={busy} onClick={leave.requestClose}>
                {uncertain ? "Tutup" : "Batal"}
              </Button>
              {uncertain ? command.canResend && <Button type="button" size="sm" disabled={busy} onClick={() => void finish(command.resend())}>Kirim Ulang</Button> : (
                <Button type="submit" size="sm" disabled={busy || rows.fields.length === 0}>
                  {busy ? "Menyimpan..." : "Posting Pengeluaran"}
                </Button>
              )}
            </div>
          </QCForm>
        </DialogContent>
      </Dialog>
      <LeaveUnknownSave {...leave.question} />
    </>
  );
}

type IssueCreateNoticeProps = { create: IssueCreate; onOpen: () => void };

/** The unknown result on the page while the dialog is closed (DS-M07). */
export function IssueCreateNotice({ create, onOpen }: IssueCreateNoticeProps) {
  return <QCCommandNotice command={create.command} subject="pengeluaran" onCheck={() => void create.check()} open={{ label: "Lihat Pengeluaran", onClick: onOpen }} />;
}
