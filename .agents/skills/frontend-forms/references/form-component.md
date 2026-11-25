# Frontend forms — the form component and the idempotency key

Moved from `SKILL.md` to keep the skill short. The rules it applies are listed in the skill;
this file holds the code. Rules: FF01–FF08, FS10, FT05, FU04.

## 4. The form component — `ChargeCategoryFormDialog`

Real code: `src/features/master/charge-category/components/charge-category-form-dialog.tsx`.
The dialog owns `open`. The form owns validation, field errors, and the pending state.

```tsx
interface Props {
    id: number | null;                    // null = create
    open: boolean;
    onOpenChange: (open: boolean) => void;
}

const EMPTY: ChargeCategoryFormValues = {
    name: "", treatment: "LANDED_COST", billed_by: "THIRD_PARTY",
    default_charge_type: "", default_percent_value: "", is_active: true,
};

export function ChargeCategoryFormDialog({ id, open, onOpenChange }: Props) {
    const isEdit = id !== null;
    const { chargeCategory } = useChargeCategory(undefined, id ?? undefined);   // detail via skipToken
    const { create, update } = useFormChargeCategory();
    const form = useForm<ChargeCategoryFormValues>({ resolver: zodResolver(ChargeCategoryFormSchema), defaultValues: EMPTY });

    useEffect(() => {
        if (!open) return;
        // While the edited row loads, show an empty form, not the previous row (allowed effect, FT05).
        form.reset(isEdit && chargeCategory ? toFormValues(chargeCategory) : EMPTY);
    }, [open, isEdit, chargeCategory, form]);

    const onSubmit = async (values: ChargeCategoryFormValues) => {
        const body = toChargeCategoryRequest(values);
        try {
            if (isEdit && id !== null) await update.mutateAsync({ id, body });
            else await create.mutateAsync(body);
            onOpenChange(false);                                   // close on success only
        } catch (error) {
            handleApiFormError(error, form.setError);              // FF06
        }
    };
    const pending = create.isPending || update.isPending;
    const detailLoading = isEdit && chargeCategory === undefined;

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent>
                <DialogHeader className="flex flex-row items-center gap-3">
                    <div className="rounded-md bg-primary/10 p-2.5"><Receipt className="size-5 text-primary" /></div>
                    <div>
                        <DialogTitle className="text-base font-bold text-foreground">{isEdit ? "Ubah Jenis Biaya" : "Tambah Jenis Biaya"}</DialogTitle>
                        <DialogDescription className="text-[11px] text-muted-foreground">Perlakuan akuntansi menentukan scope total PO.</DialogDescription>
                    </div>
                </DialogHeader>
                <Form methods={form} onSubmit={form.handleSubmit(onSubmit)} className="flex flex-col gap-4">
                    {/* *Form fields (form-hook.md) */}
                    <DialogFooter>
                        <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>Batal</Button>
                        <Button type="submit" variant="success" disabled={pending || detailLoading}>
                            {detailLoading ? "Memuat..." : pending ? "Menyimpan..." : isEdit ? "Simpan" : "Tambah"}
                        </Button>
                    </DialogFooter>
                </Form>
            </DialogContent>
        </Dialog>
    );
}
```

- The dialog header follows `docs/DESIGN.md` → Header dialog: icon tile, `DialogTitle`,
  `DialogDescription`. A dialog always has a title (FU05).
- Submit uses `variant="success"`; cancel uses `variant="outline"` (DESIGN.md → Form).
- The hook shows the success toast (`notificationAtom`) and invalidates the root key. The form
  does not toast success itself.
- `handleSubmit` runs the resolver first; an invalid form never calls `onSubmit`.
- The disabled button is UX only. The backend is the guard against a replayed request (FS10).
- `<Form>` does not set `noValidate` yet (known deviation in `docs/DESIGN.md`). Pass
  `noValidate` when a wrapper forwards `required`, `min`, or `max` to the `<input>`; the
  stock adjust dialog does this.

### Idempotency key (FS10)

Some shared request schemas carry `idempotency_key` (FG and RM stock adjust, FG reject, QC
incoming / issue / handover, purchase receipt, document attachments). The backend replays the
first result for a reused key. The real pattern is `useFormFGStockAdjust(open)` in
`features/inventory/fg/stock/use.stock.ts` with `FGStockAdjustDialog`:

| Moment | Key |
|---|---|
| Dialog opens (`open` false → true) | New `crypto.randomUUID()`, except while an outcome is uncertain (FS12): the pending key stays |
| Retry of the same payload after an error | Same key |
| Retry with a changed payload | New key (the hook compares the payload without the key) |
| Success | New key (`resetIdempotencyKey`) |
| Answer lost (FS12): network, abort, unreadable 2xx, session change after the send, a 5xx without a domain code or with `INTERNAL_SERVER_ERROR`, a 4xx without a body, any non-`ApiClientError` after the send | Same key; the payload freezes; the form is read-only until the outcome resolves |
| Dialog closed or unmounted while the outcome is uncertain | The close asks `Tutup tanpa memastikan status?`; "Tutup" drops the key. An unmount by a terminal read keeps the pending attempt in the page that stays mounted |
| A resend rejected with any code outside the command's post-replay list (429, 400, 401/403/404, generic 422, 409 `IDEMPOTENCY_CONFLICT`, 5xx) | Same key; still uncertain. 401/403/404 also remove "Kirim Ulang" (BR6) |

New write forms take the key from `@/hooks/use-command-key` and the states from `@/hooks/use-command-outcome`. The
reference is the tracking shipment sheet (`features/purchase/tracking/components/tracking-shipment-sheet.tsx`):
uncertain `Alert` at the top of the body with "Periksa Data", footer `[Batal] [Kirim Ulang]`
(`frontend-api-client/references/client.md` → Mutation outcome states, `docs/DESIGN.md` DS-M07).

```tsx
const { mutateAsync, isPending, idempotencyKey } = useFormFGStockAdjust(open);
const form = useForm<RequestAdjustFGStockDTO>({
    resolver: zodResolver(RequestAdjustFGStockSchema),
    defaultValues: { /* ... */ idempotency_key: idempotencyKey },
});

useEffect(() => {
    if (!open) form.reset();
    else if (idempotencyKey) form.setValue("idempotency_key", idempotencyKey);
}, [open, idempotencyKey, form]);
```

| Where the key lives | Retry of the same submit | Dialog reopened | Verdict |
|---|---|---|---|
| `@/hooks/use-command-key` + `@/hooks/use-command-outcome`, pending attempt held by the mounted parent while uncertain | Same key | New key, unless an outcome is uncertain (then the pending key) | **Use this** (FS12) |
| Hook state, reset on open and on success (`useFormFGStockAdjust`) | Same key | New key | Legacy; adopt FS12 when the dialog is touched |
| Created inside `mutationFn` for every call | New key on every click | New key | Defeats the backend check: a retry after a timeout applies twice |
| Created once per page | Same key | Same key | A second entry replays the first response |

- The key lives in the request body as `idempotency_key`, as the shared schema defines it.
- Never render the key and never put it in the URL.
- `crypto.randomUUID()` exists only in a secure context (HTTPS or `localhost`). A dev machine
  reached over `http://<LAN-IP>` throws. Use `localhost` or HTTPS.
- The form sends ids, quantities, and user text. It never sends a computed total as the value
  to save (FD09, FS09).
