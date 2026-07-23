# FG Issuance Import UI Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use `subagent-driven-development` (recommended) or `executing-plans` to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Mengubah Import Pengeluaran FG menjadi wizard empat tahap yang konsisten dengan Import Finished Goods, responsif, aksesibel, dan memiliki recovery lengkap tanpa mengubah kontrak backend.

**Architecture:** `IssuanceImport` menjadi state machine UI sederhana untuk tahap Upload, Preview, Proses, dan Selesai. Komponen upload, preview, dan status tetap terpisah; data preview dan status tetap berasal dari hook/service yang ada, sementara completed diteruskan ke parent agar tahap hasil eksplisit dan dapat dites.

**Tech Stack:** React 19, TanStack Router, TanStack Query, React Hook Form, Zod, shadcn UI, Tailwind CSS, Vitest, React Testing Library, Bun.

---

## File Structure

- Modify: `apps/web/src/features/inventory/fg/issuance/import/components/index.tsx`
  - Memiliki step state, header/navigation, step indicator, reset, dan orchestration antar-section.
- Modify: `apps/web/src/features/inventory/fg/issuance/import/components/upload-panel.tsx`
  - Memiliki drop zone, file picker aksesibel, validasi CSV, loading, dan upload error.
- Modify: `apps/web/src/features/inventory/fg/issuance/import/components/preview-table.tsx`
  - Memiliki badge summary, row status, sticky preview table, execute form, dan error alert.
- Modify: `apps/web/src/features/inventory/fg/issuance/import/components/progress-panel.tsx`
  - Memiliki loading/query error/progress/failed/unknown/completed result UI dan callback completion.
- Modify: `apps/web/src/test/inventory/fg/issuance/import/components/index.test.tsx`
  - Integration-style RTL coverage untuk seluruh wizard.
- Verify only: `apps/web/src/features/inventory/fg/issuance/import/use.import.ts`
  - Polling dan invalidasi query tetap menjadi sumber status; tidak diubah kecuali test membuktikan regresi kontrak yang nyata.
- Verify only: `apps/web/src/app/(application)/inventory/fg/issuance/import/index.tsx`
  - Route tetap tipis dan permission gate tidak berubah.

## Invariants

- Shared DTO diimpor langsung dari `@erp/shared`; tidak ada schema mirror baru.
- Request execute tetap `{ import_id, year, month, channel_code? }`.
- `channel_code: undefined` tetap mewakili seluruh channel; UI tidak boleh mengirim string kosong.
- Error field HTTP 400 ditangani `handleApiFormError`; non-field error tetap terlihat di section aktif.
- Completion tetap menginvalidasi query list dan rekap melalui `useFGIssuanceImportStatus`.
- Main content full-width, mobile-first, flat card, token colors, tanpa hardcoded hex.
- Jangan commit kecuali user meminta commit secara eksplisit.

### Task 1: Lock Wizard Contract With Failing Tests

**Required skill invocations before work:**

- `frontend-dev-flow` for module boundaries and frontend SOP.
- `frontend-ui-design` for the canonical FG Import wizard layout and responsive rules.
- `frontend-testing` for Vitest/RTL test structure.
- `test-driven-development` before editing production components.

**Files:**

- Modify: `apps/web/src/test/inventory/fg/issuance/import/components/index.test.tsx`
- Test: `apps/web/src/test/inventory/fg/issuance/import/components/index.test.tsx`

- [ ] **Step 1: Add a router navigation mock and stable hook defaults**

Add this mock before importing `IssuanceImport`:

```tsx
const navigate = vi.fn();

vi.mock("@tanstack/react-router", async (importOriginal) => {
    const actual = await importOriginal<typeof import("@tanstack/react-router")>();
    return {
        ...actual,
        useNavigate: () => navigate,
    };
});
```

Create a typed-enough helper inside the test file so every test starts from the same mutation/query state:

```tsx
function mockInitialHooks() {
    vi.mocked(hooks.useFormFGIssuanceImportUpload).mockReturnValue({
        mutate: vi.fn(),
        isPending: false,
        isError: false,
        error: null,
    } as never);
    vi.mocked(hooks.useFormFGIssuanceImportExecute).mockReturnValue({
        mutateAsync: vi.fn(),
        isPending: false,
        isError: false,
        error: null,
    } as never);
    vi.mocked(hooks.useFGIssuanceImportStatus).mockReturnValue({
        data: undefined,
        isLoading: false,
        isError: false,
        isFetching: false,
        error: null,
        refetch: vi.fn(),
    } as never);
}
```

Call `mockInitialHooks()` and `navigate.mockReset()` in `beforeEach`.

- [ ] **Step 2: Write failing tests for header, step indicator, and navigation**

Add these assertions to a new test:

```tsx
test("renders the four-step wizard and returns to the issuance list", () => {
    render(<IssuanceImport />);

    expect(screen.getByRole("heading", { name: "Import Pengeluaran FG" })).toBeTruthy();
    expect(screen.getByText("Upload")).toBeTruthy();
    expect(screen.getByText("Preview")).toBeTruthy();
    expect(screen.getByText("Proses")).toBeTruthy();
    expect(screen.getByText("Selesai")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Kembali" }));
    expect(navigate).toHaveBeenCalledWith({
        to: "/inventory/fg/issuance",
        search: { page: 1, take: 25, sortBy: "updated_at", sortOrder: "desc" },
    });
});
```

- [ ] **Step 3: Write failing tests for accessible upload and invalid file rejection**

Add tests that use semantic queries instead of `document.querySelector`:

```tsx
test("exposes an accessible CSV input", () => {
    render(<IssuanceImport />);

    const input = screen.getByLabelText("File CSV Pengeluaran FG");
    expect(input.getAttribute("accept")).toContain(".csv");
});

test("rejects a non-CSV file without requesting preview", () => {
    const mutate = vi.fn();
    vi.mocked(hooks.useFormFGIssuanceImportUpload).mockReturnValue({
        mutate,
        isPending: false,
        isError: false,
        error: null,
    } as never);

    render(<IssuanceImport />);
    fireEvent.change(screen.getByLabelText("File CSV Pengeluaran FG"), {
        target: { files: [new File(["x"], "issuance.xlsx", { type: "application/vnd.ms-excel" })] },
    });

    expect(mutate).not.toHaveBeenCalled();
    expect(screen.getByRole("alert").textContent).toContain("Unggah file CSV");
});
```

- [ ] **Step 4: Write a failing drag-and-drop transition test**

```tsx
test("opens preview when a CSV file is dropped", async () => {
    const mutate = vi.fn((_file, options) => options.onSuccess(previewResult));
    vi.mocked(hooks.useFormFGIssuanceImportUpload).mockReturnValue({
        mutate,
        isPending: false,
        isError: false,
        error: null,
    } as never);

    render(<IssuanceImport />);
    fireEvent.drop(screen.getByTestId("fg-issuance-import-dropzone"), {
        dataTransfer: {
            files: [new File(["CODE,QTY\nFG-001,10"], "issuance.csv", { type: "text/csv" })],
        },
    });

    await waitFor(() => expect(screen.getByText("1 Valid")).toBeTruthy());
    expect(screen.getByText("Preview").className).toContain("text-primary");
});
```

- [ ] **Step 5: Run the targeted test and verify RED**

Run from `apps/web`:

```bash
bunx vitest run src/test/inventory/fg/issuance/import/components/index.test.tsx
```

Expected: FAIL because the current page has no `Kembali` button, step indicator, accessible input label, drop zone test id, or summary badges.

### Task 2: Implement Wizard Shell And Upload Step

**Required skill invocations before work:**

- `frontend-dev-flow` for component placement and route boundaries.
- `frontend-ui-design` immediately before editing the shell and drop zone.
- `frontend-testing` while iterating on Task 1 tests.
- `test-driven-development` to preserve RED-GREEN order.

**Files:**

- Modify: `apps/web/src/features/inventory/fg/issuance/import/components/index.tsx`
- Modify: `apps/web/src/features/inventory/fg/issuance/import/components/upload-panel.tsx`
- Test: `apps/web/src/test/inventory/fg/issuance/import/components/index.test.tsx`

- [ ] **Step 1: Implement the explicit wizard step type and header**

In `components/index.tsx`, add:

```tsx
import { Check, ChevronLeft } from "lucide-react";
import { useNavigate } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

type Step = "upload" | "preview" | "execute" | "result";

const STEPS = [
    { id: "upload", label: "Upload" },
    { id: "preview", label: "Preview" },
    { id: "execute", label: "Proses" },
    { id: "result", label: "Selesai" },
] as const;
```

Use `step` as the rendering source of truth. Render the header and step indicator with the same active/completed semantics as `features/inventory/fg/import/components/index.tsx`, but keep the page mobile-safe:

```tsx
<div className="flex w-full flex-col gap-6 py-4">
    <div className="flex flex-wrap items-center gap-3 sm:gap-4">
        <Button
            variant="ghost"
            size="sm"
            onClick={() => navigate({
                to: "/inventory/fg/issuance",
                search: { page: 1, take: 25, sortBy: "updated_at", sortOrder: "desc" },
            })}
            className="rounded-md font-bold text-muted-foreground hover:bg-muted"
        >
            <ChevronLeft className="mr-1 h-4 w-4" /> Kembali
        </Button>
        <h1 className="bg-linear-to-r from-primary to-primary/60 bg-clip-text text-xl font-bold uppercase tracking-tight text-transparent md:text-2xl">
            Import Pengeluaran FG
        </h1>
    </div>
    <StepHeader current={step} />
    {step === "upload" && <UploadPanel onPreview={handlePreview} />}
</div>
```

Define `StepHeader` by mapping `STEPS`: active uses `bg-primary text-primary-foreground` and `text-primary`; completed uses `bg-emerald-500 text-white` plus `<Check />`; future uses `bg-muted text-muted-foreground`. Connector widths are `w-8 sm:w-12 md:w-24` so the four steps fit mobile screens.

- [ ] **Step 2: Implement upload validation and a reusable file selection path**

In `upload-panel.tsx`, replace the click-only implementation with local `isDragging` and `fileError` state. Both input change and drop must call one function:

```tsx
const selectFile = (file: File, input?: HTMLInputElement) => {
    setFileError(null);
    if (!file.name.toLowerCase().endsWith(".csv")) {
        setFileError("Format tidak didukung. Unggah file CSV.");
        if (input) input.value = "";
        return;
    }
    upload.mutate(file, {
        onSuccess: onPreview,
        onError: () => {
            if (input) input.value = "";
        },
    });
};
```

Render a labeled hidden input and drop zone:

```tsx
<Card
    data-testid="fg-issuance-import-dropzone"
    className={cn(
        "rounded-md border-2 border-dashed shadow-none transition-colors",
        isDragging ? "border-primary bg-primary/5" : "border-border bg-muted/20",
    )}
    onDragOver={(event) => { event.preventDefault(); setIsDragging(true); }}
    onDragLeave={(event) => { event.preventDefault(); setIsDragging(false); }}
    onDrop={(event) => {
        event.preventDefault();
        setIsDragging(false);
        const file = event.dataTransfer.files?.[0];
        if (file) selectFile(file);
    }}
>
    <CardContent className="flex flex-col items-center justify-center gap-6 px-4 py-16 text-center md:py-20">
        <div className={cn("rounded-full p-5", isDragging ? "bg-primary text-primary-foreground" : "bg-primary/10 text-primary")}>
            <Upload className="h-12 w-12" />
        </div>
        <div>
            <h2 className="text-xl font-bold uppercase tracking-tight text-foreground">
                {isDragging ? "Lepas file di sini" : "Upload data Pengeluaran FG"}
            </h2>
            <p className="mt-2 text-sm text-muted-foreground">Seret dan lepas file CSV, atau pilih file dari perangkat.</p>
        </div>
        <input
            ref={inputRef}
            id="fg-issuance-import-file"
            aria-label="File CSV Pengeluaran FG"
            type="file"
            accept=".csv,text/csv"
            className="sr-only"
            disabled={upload.isPending}
            onChange={(event) => {
                const file = event.target.files?.[0];
                if (file) selectFile(file, event.target);
            }}
        />
        <Button type="button" size="lg" className="font-black uppercase tracking-widest" disabled={upload.isPending} onClick={() => inputRef.current?.click()}>
            {upload.isPending
                ? <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                : <FileText className="mr-2 h-4 w-4" />}
            Pilih File
        </Button>
        <p className="text-[10px] font-bold uppercase tracking-widest text-muted-foreground">Format: CSV (Max 10MB)</p>
        {(fileError || upload.isError) && (
            <div role="alert" className="rounded-md border border-destructive/30 bg-destructive/5 p-3 text-xs text-destructive">
                {fileError || upload.error.message}
            </div>
        )}
    </CardContent>
</Card>
```

- [ ] **Step 3: Wire upload success to the Preview step and reset stale state**

In `components/index.tsx`, use:

```tsx
const [step, setStep] = useState<Step>("upload");
const [preview, setPreview] = useState<ResponseFGIssuanceImportPreviewDTO | null>(null);
const [importId, setImportId] = useState<string | null>(null);

const handlePreview = (data: ResponseFGIssuanceImportPreviewDTO) => {
    setPreview(data);
    setImportId(null);
    setStep("preview");
};

const restart = () => {
    setPreview(null);
    setImportId(null);
    setStep("upload");
};
```

Render `<UploadPanel onPreview={handlePreview} />` only when `step === "upload"`.

- [ ] **Step 4: Run the targeted test and verify GREEN for Task 1 behavior**

Run:

```bash
bunx vitest run src/test/inventory/fg/issuance/import/components/index.test.tsx
```

Expected: all tests present at this point PASS. Preserve current preview/progress labels until their replacement tests are added in Tasks 3 and 4.

### Task 3: Upgrade Preview And Execute Form

**Required skill invocations before work:**

- `frontend-dev-flow` for shared DTO/form boundaries.
- `frontend-ui-design` immediately before styling badges, table, form, and mobile actions.
- `frontend-testing` for semantic assertions.
- `test-driven-development` before production edits.

**Files:**

- Modify: `apps/web/src/test/inventory/fg/issuance/import/components/index.test.tsx`
- Modify: `apps/web/src/features/inventory/fg/issuance/import/components/preview-table.tsx`
- Modify: `apps/web/src/features/inventory/fg/issuance/import/components/index.tsx`

- [ ] **Step 1: Write failing tests for summary badges and row status**

After moving to Preview, assert:

```tsx
expect(screen.getByText("1 Baris")).toBeTruthy();
expect(screen.getByText("1 Valid")).toBeTruthy();
expect(screen.queryByText("0 Invalid")).toBeNull();
expect(screen.getByLabelText("Baris valid")).toBeTruthy();
expect(screen.getByText("FG-001")).toBeTruthy();
expect(screen.getByText("10")).toBeTruthy();
expect(screen.getByLabelText("Periode")).toBeTruthy();
expect(screen.getByText("Channel")).toBeTruthy();
```

Add an invalid preview fixture and assert `1 Invalid`, `aria-label="Baris tidak valid"`, and each error message separately.

- [ ] **Step 2: Write a failing non-field execute error test**

```tsx
test("keeps preview open and shows a non-field execute error", async () => {
    const upload = vi.fn((_file, options) => options.onSuccess(previewResult));
    const execute = vi.fn().mockRejectedValue(new ApiClientError(409, "Import masih diproses"));
    vi.mocked(hooks.useFormFGIssuanceImportUpload).mockReturnValue({
        mutate: upload,
        isPending: false,
        isError: false,
        error: null,
    } as never);
    vi.mocked(hooks.useFormFGIssuanceImportExecute).mockReturnValue({
        mutateAsync: execute,
        isPending: false,
        isError: true,
        error: new ApiClientError(409, "Import masih diproses"),
    } as never);

    render(<IssuanceImport />);
    fireEvent.change(screen.getByLabelText("File CSV Pengeluaran FG"), {
        target: { files: [new File(["CODE,QTY\nFG-001,10"], "issuance.csv", { type: "text/csv" })] },
    });
    await screen.findByRole("button", { name: "Jalankan Import" });
    fireEvent.click(screen.getByRole("button", { name: "Jalankan Import" }));

    expect((await screen.findByRole("alert")).textContent).toContain("Import masih diproses");
    expect(screen.getByRole("button", { name: "Jalankan Import" })).toBeTruthy();
});
```

Import `ApiClientError` from `@/lib/api` in the test.

- [ ] **Step 3: Run targeted tests and verify RED**

Run:

```bash
bunx vitest run src/test/inventory/fg/issuance/import/components/index.test.tsx
```

Expected: FAIL on badge text and row status labels because current PreviewTable only renders a summary sentence and unlabelled rows.

- [ ] **Step 4: Implement preview summary and table semantics**

In `preview-table.tsx`, import `AlertCircle`, `CheckCircle2`, `ArrowRight`, and `Badge`. Render summary badges in a wrapping row:

```tsx
<div className="flex flex-wrap items-center gap-2 sm:gap-3">
    <Badge variant="outline" className="rounded-full border-primary/20 bg-primary/5 px-3 py-1 text-[10px] font-black uppercase tracking-widest text-primary">
        {preview.total} Baris
    </Badge>
    <Badge variant="outline" className="rounded-full border-emerald-200 bg-emerald-50 px-3 py-1 text-[10px] font-black uppercase tracking-widest text-emerald-700">
        {preview.valid} Valid
    </Badge>
    {preview.invalid > 0 && (
        <Badge variant="outline" className="rounded-full border-red-200 bg-red-50 px-3 py-1 text-[10px] font-black uppercase tracking-widest text-red-700">
            {preview.invalid} Invalid
        </Badge>
    )}
</div>
```

Use a sticky table header with columns Status, Code, Qty, and Error. For each row:

```tsx
const hasError = row.errors.length > 0;

<tr className={cn("border-b border-border align-top last:border-0 hover:bg-muted/30", hasError && "bg-red-50/30")}>
    <td className="p-2">
        {hasError
            ? <AlertCircle aria-label="Baris tidak valid" className="h-4 w-4 text-red-500" />
            : <CheckCircle2 aria-label="Baris valid" className="h-4 w-4 text-emerald-500" />}
    </td>
    <td className="p-2 font-mono text-[10px] font-bold text-foreground">{row.code}</td>
    <td className="p-2 text-right font-mono text-xs text-muted-foreground">{row.qty}</td>
    <td className="p-2">
        {row.errors.map((message) => <p key={message} className="text-[10px] font-medium text-red-600">{message}</p>)}
    </td>
</tr>
```

- [ ] **Step 5: Keep the shared Form contract and make actions mobile-first**

Keep `Form`, `Controller`, `MonthPicker`, `SelectForm`, and `handleApiFormError`. Add `aria-label="Periode"` to the period field wrapper or label relationship accepted by the existing `MonthPicker` API. Use:

```tsx
<div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-[11rem_11rem_1fr] lg:items-end">
    <Controller
        control={form.control}
        name="month"
        render={({ field }) => (
            <div aria-label="Periode" className="w-full">
                <label className="mb-1.5 block text-[10px] font-extrabold uppercase text-muted-foreground">Periode</label>
                <MonthPicker
                    value={{ month: field.value, year: form.watch("year") }}
                    onChange={(value) => {
                        field.onChange(value.month);
                        form.setValue("year", value.year, { shouldValidate: true });
                    }}
                />
            </div>
        )}
    />
    <SelectForm
        control={form.control}
        name="channel_code"
        label="Channel"
        options={channels}
        error={form.formState.errors.channel_code}
    />
    <div className="flex flex-col-reverse gap-2 sm:col-span-2 sm:flex-row sm:justify-end lg:col-span-1">
        <Button type="button" variant="ghost" className="font-bold text-muted-foreground" disabled={execute.isPending} onClick={onChangeFile}>
            Ganti File
        </Button>
        <Button type="submit" className="font-black uppercase tracking-widest" disabled={preview.valid === 0 || execute.isPending}>
            {execute.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <ArrowRight className="mr-2 h-4 w-4" />}
            Jalankan Import
        </Button>
    </div>
</div>
```

Keep the existing `executeError` alert after the form. Do not move validation errors into the hook.

- [ ] **Step 6: Wire execute success to the Proses step**

In `components/index.tsx`:

```tsx
const handleExecuted = (nextImportId: string) => {
    setImportId(nextImportId);
    setStep("execute");
};
```

Render PreviewTable only for `step === "preview" && preview`, passing `handleExecuted` and `restart`.

- [ ] **Step 7: Run targeted tests and verify GREEN**

Run:

```bash
bunx vitest run src/test/inventory/fg/issuance/import/components/index.test.tsx
```

Expected: preview summary, invalid row, Ganti File, execute transition, and execute alert tests PASS.

### Task 4: Separate Process, Recovery, And Result States

**Required skill invocations before work:**

- `frontend-dev-flow` for hook/component ownership.
- `frontend-ui-design` immediately before process/result card changes.
- `frontend-query-hooks` before touching any behavior around `useFGIssuanceImportStatus`; preserve invalidation ownership.
- `frontend-testing` for polling state tests.
- `test-driven-development` before production edits.

**Files:**

- Modify: `apps/web/src/test/inventory/fg/issuance/import/components/index.test.tsx`
- Modify: `apps/web/src/features/inventory/fg/issuance/import/components/progress-panel.tsx`
- Modify: `apps/web/src/features/inventory/fg/issuance/import/components/index.tsx`
- Verify only: `apps/web/src/features/inventory/fg/issuance/import/use.import.ts`

- [ ] **Step 1: Write failing tests for process, recovery, and explicit result step**

Retain and tighten the existing loading/error/unknown tests. Add failed and completed tests:

```tsx
test("shows a failed job reason and allows restart", async () => {
    vi.mocked(hooks.useFormFGIssuanceImportUpload).mockReturnValue({
        mutate: vi.fn((_file, options) => options.onSuccess(previewResult)),
        isPending: false,
        isError: false,
        error: null,
    } as never);
    vi.mocked(hooks.useFormFGIssuanceImportExecute).mockReturnValue({
        mutateAsync: vi.fn().mockResolvedValue({ import_id: previewResult.import_id, jobId: "job-1", state: "queued" }),
        isPending: false,
        isError: false,
        error: null,
    } as never);
    const view = render(<IssuanceImport />);
    await enterExecuteStep();
    vi.mocked(hooks.useFGIssuanceImportStatus).mockReturnValue({
        data: { import_id: previewResult.import_id, state: "failed", progress: 65, failedReason: "Worker berhenti" },
        isLoading: false,
        isError: false,
        isFetching: false,
        error: null,
        refetch: vi.fn(),
    } as never);
    view.rerender(<IssuanceImport />);

    expect(await screen.findByText("Worker berhenti")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Mulai Import Baru" }));
    expect(screen.getByLabelText("File CSV Pengeluaran FG")).toBeTruthy();
});
```

Implement `enterExecuteStep()` in the test file with the complete upload and execute sequence:

```tsx
async function enterExecuteStep() {
    fireEvent.change(screen.getByLabelText("File CSV Pengeluaran FG"), {
        target: { files: [new File(["CODE,QTY\nFG-001,10"], "issuance.csv", { type: "text/csv" })] },
    });
    fireEvent.click(await screen.findByRole("button", { name: "Jalankan Import" }));
    await waitFor(() => expect(screen.getByText("Proses").className).toContain("text-primary"));
}
```

For completion, use a complete test with the terminal response:

```tsx
test("moves to result and renders all completion warnings", async () => {
    vi.mocked(hooks.useFormFGIssuanceImportUpload).mockReturnValue({
        mutate: vi.fn((_file, options) => options.onSuccess(previewResult)),
        isPending: false,
        isError: false,
        error: null,
    } as never);
    vi.mocked(hooks.useFormFGIssuanceImportExecute).mockReturnValue({
        mutateAsync: vi.fn().mockResolvedValue({ import_id: previewResult.import_id, jobId: "job-1", state: "queued" }),
        isPending: false,
        isError: false,
        error: null,
    } as never);
    const view = render(<IssuanceImport />);
    await enterExecuteStep();
    vi.mocked(hooks.useFGIssuanceImportStatus).mockReturnValue({
        data: {
            import_id: previewResult.import_id,
            state: "completed",
            progress: 100,
            result: {
                import_id: previewResult.import_id,
                year: 2026,
                month: 7,
                channel_code: "ALL",
                total: 3,
                applied: 1,
                skipped: 2,
                warnings: ["Peringatan pertama", "Peringatan kedua"],
            },
        },
        isLoading: false,
        isError: false,
        isFetching: false,
        error: null,
        refetch: vi.fn(),
    } as never);
    view.rerender(<IssuanceImport />);

    await waitFor(() => expect(screen.getByText("Selesai").className).toContain("text-primary"));
    expect(screen.getByText("1")).toBeTruthy();
    expect(screen.getByText("Diterapkan")).toBeTruthy();
    expect(screen.getByText("2")).toBeTruthy();
    expect(screen.getByText("Dilewati")).toBeTruthy();
    expect(screen.getByText("Peringatan pertama")).toBeTruthy();
    expect(screen.getByText("Peringatan kedua")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Mulai Import Baru" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Kembali ke Pengeluaran FG" })).toBeTruthy();
});
```

- [ ] **Step 2: Run targeted tests and verify RED**

Run:

```bash
bunx vitest run src/test/inventory/fg/issuance/import/components/index.test.tsx
```

Expected: FAIL because completed is currently rendered inside ProgressPanel and the parent step never changes to `result`.

- [ ] **Step 3: Add a completion callback without moving query ownership**

Change ProgressPanel props to:

```tsx
interface Props {
    importId: string;
    phase: "execute" | "result";
    onCompleted: () => void;
    onRestart: () => void;
    onBack: () => void;
}
```

Use an effect that only signals parent state:

```tsx
useEffect(() => {
    if (status.data?.state === "completed") onCompleted();
}, [onCompleted, status.data?.state]);
```

Do not duplicate query invalidation here. `useFGIssuanceImportStatus` remains its owner.

- [ ] **Step 4: Implement distinct process and result presentations**

For `phase === "execute"`:

- Loading: centered loader and `Memuat status import...`.
- Query error: destructive card, error message, `Coba Lagi` calling `status.refetch()`.
- Active/waiting/delayed: centered process card, actual `data.progress`, Progress component, state text, and `Mohon jangan tutup halaman ini.`
- Failed: destructive status card with `failedReason` and `Mulai Import Baru`.
- Unknown or no data: amber status card with restart action.

For `phase === "result" && data?.state === "completed"`, render:

```tsx
<Card className="overflow-hidden rounded-md border-border shadow-none">
    <CardHeader className="pt-10 text-center">
        <div className="mx-auto mb-6 w-fit rounded-full border border-emerald-100 bg-emerald-50 p-5">
            <CheckCircle2 className="h-12 w-12 text-emerald-600" />
        </div>
        <h2 className="text-2xl font-bold uppercase tracking-tight text-foreground">Import Selesai</h2>
        <p className="mt-1 text-sm font-medium text-muted-foreground">Data Pengeluaran FG telah selesai diproses.</p>
    </CardHeader>
    <CardContent className="space-y-6 py-8">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="rounded-md border border-emerald-100 bg-emerald-50 p-5 text-center text-emerald-700">
                <p className="mb-2 text-[10px] font-black uppercase tracking-widest">Diterapkan</p>
                <p className="font-mono text-3xl font-black">{data.result?.applied ?? 0}</p>
            </div>
            <div className="rounded-md border border-amber-100 bg-amber-50 p-5 text-center text-amber-700">
                <p className="mb-2 text-[10px] font-black uppercase tracking-widest">Dilewati</p>
                <p className="font-mono text-3xl font-black">{data.result?.skipped ?? 0}</p>
            </div>
        </div>
        {(data.result?.warnings.length ?? 0) > 0 && (
            <div className="rounded-md border border-amber-200 bg-amber-50 p-5">
                <div className="mb-3 flex items-center gap-2 text-amber-900">
                    <AlertTriangle className="h-4 w-4" />
                    <h3 className="text-[11px] font-black uppercase tracking-widest">
                        Peringatan ({data.result?.warnings.length})
                    </h3>
                </div>
                <ul className="max-h-40 list-disc space-y-1 overflow-auto pl-5 text-xs font-medium text-amber-800">
                    {data.result?.warnings.map((warning, index) => (
                        <li key={`${index}-${warning}`}>{warning}</li>
                    ))}
                </ul>
            </div>
        )}
    </CardContent>
    <CardFooter className="flex flex-col-reverse gap-2 border-t border-border bg-muted/30 px-6 py-6 sm:flex-row sm:justify-center">
        <Button variant="outline" className="font-bold" onClick={onRestart}>Mulai Import Baru</Button>
        <Button className="font-bold" onClick={onBack}>Kembali ke Pengeluaran FG</Button>
    </CardFooter>
</Card>
```

- [ ] **Step 5: Make parent callbacks stable and wire result transition**

In `components/index.tsx`, use `useCallback` because ProgressPanel's effect depends on `onCompleted`:

```tsx
const handleCompleted = useCallback(() => setStep("result"), []);
const restart = useCallback(() => {
    setPreview(null);
    setImportId(null);
    setStep("upload");
}, []);
const backToIssuance = useCallback(() => {
    navigate({
        to: "/inventory/fg/issuance",
        search: { page: 1, take: 25, sortBy: "updated_at", sortOrder: "desc" },
    });
}, [navigate]);
```

Render ProgressPanel for both `execute` and `result` while preserving `importId`:

```tsx
{importId && (step === "execute" || step === "result") && (
    <ProgressPanel
        importId={importId}
        phase={step}
        onCompleted={handleCompleted}
        onRestart={restart}
        onBack={backToIssuance}
    />
)}
```

- [ ] **Step 6: Run targeted tests and verify GREEN**

Run:

```bash
bunx vitest run src/test/inventory/fg/issuance/import/components/index.test.tsx
```

Expected: all wizard component tests PASS, including loading, retry, failed, unknown, completion, warnings, restart, and navigation.

### Task 5: Regression Verification And Frontend Gate

**Required skill invocations before work:**

- `frontend-dev-flow` for the final SOP checklist.
- `frontend-ui-design` for a final token/responsive/a11y inspection.
- `frontend-testing` before running or interpreting the test suite.
- `frontend-code-review` for an independent frontend-focused review.
- `verification-before-completion` before any claim that the work is complete or passing.

**Files:**

- Verify: `apps/web/src/features/inventory/fg/issuance/import/components/index.tsx`
- Verify: `apps/web/src/features/inventory/fg/issuance/import/components/upload-panel.tsx`
- Verify: `apps/web/src/features/inventory/fg/issuance/import/components/preview-table.tsx`
- Verify: `apps/web/src/features/inventory/fg/issuance/import/components/progress-panel.tsx`
- Verify: `apps/web/src/test/inventory/fg/issuance/import/components/index.test.tsx`
- Verify: `apps/web/src/test/inventory/fg/issuance/import/use.import.test.tsx`

- [ ] **Step 1: Run targeted component and hook tests**

Run from `apps/web`:

```bash
bunx vitest run src/test/inventory/fg/issuance/import/components/index.test.tsx src/test/inventory/fg/issuance/import/use.import.test.tsx
```

Expected: both files PASS; hook completion test still proves list and rekap invalidation exactly once.

- [ ] **Step 2: Run frontend conventions and architecture checks**

Run:

```bash
bun run check:conventions
bun run check:arch
```

Expected: both commands exit 0 with no new errors or warnings from changed files.

- [ ] **Step 3: Run TypeScript typecheck**

Run:

```bash
bun run typecheck
```

Expected: exit 0 with no TypeScript errors, especially around `useNavigate`, ProgressPanel props, DTO fixtures, and React event types.

- [ ] **Step 4: Run the complete frontend test suite**

Run:

```bash
bun run test
```

Expected: all frontend tests PASS with no unhandled errors.

- [ ] **Step 5: Run the frontend production build**

Run:

```bash
bun run build
```

Expected: Vite production build succeeds.

- [ ] **Step 6: Check patch hygiene**

Run from repository root:

```bash
git diff --check
git status --short
```

Expected: `git diff --check` exits 0. `git status --short` lists only intended edits plus any pre-existing unrelated user changes; do not revert unrelated changes.

- [ ] **Step 7: Perform final frontend review**

Invoke `frontend-code-review` and inspect:

- Step indicator remains readable at 320px width.
- Header and action rows wrap instead of overflowing.
- Input has an accessible label and all alerts use `role="alert"`.
- Focusable controls are real Button/input elements.
- No hardcoded hex, inline style, custom radius, heavy shadow, or `max-w-*` page wrapper was introduced.
- No global error is emitted twice; component owns visible local errors and action hook owns global mutation error only if already configured.
- Completed invalidation remains owned by `useFGIssuanceImportStatus`.

Expected: no critical/high findings. Fix findings through a new RED-GREEN cycle and rerun affected verification commands.

## Execution Notes

- Execute tasks in order. Task 1 must be RED before Task 2 production edits.
- Do not replace shared forms with raw `<form>`.
- Do not create a local schema re-export.
- Do not add an import mode not present in the shared contract.
- Do not modify backend files for this UI task.
- Do not commit automatically; user approval is required for commit operations in this workspace.
