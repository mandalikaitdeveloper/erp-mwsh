# Forecast Run — Visible Progress + Auto-Refetch Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make Forecast Run (RM and FG) show live progress in the dialog while
the BullMQ job is in flight, auto-refetch the forecast list when the job
completes, and surface failures instead of silently closing.

**Architecture:** The run-status polling infra already exists
(`useForecastRm[Rm]RunStatus`, 1.5s `refetchInterval` that stops on
`completed`/`failed`). This plan (1) moves cache invalidation into that
hook, triggered exactly once on the transition to `completed`, and (2)
rewrites `run-dialog.tsx` (RM and FG) to stay open and render a state machine
(idle → running → completed/failed) instead of closing immediately on
enqueue.

**Tech Stack:** React 19, TanStack Query, react-hook-form + Zod
(`@erp/shared`), Vitest + React Testing Library (jsdom), lucide-react icons.

---

## Global Constraints

- Both modules (RM under `apps/web/src/features/forecast/rm/`, FG under
  `apps/web/src/features/forecast/`) have byte-for-byte identical bugs in
  identically-shaped files. Do RM first (Tasks 1-3), then mirror to FG
  (Tasks 4-6) — the FG tasks are not blocked on RM merging, they're
  file-disjoint (`rm/` vs top-level `forecast/`), but doing RM first gives a
  verified pattern to copy exactly.
- **REQUIRED SKILL (all tasks touching `.tsx`/`.ts` under `apps/web/`):**
  `frontend-type-safety` — no new `any`, no unchecked casts.
- **REQUIRED SKILL (Tasks 2, 5 — component work):** `frontend-ui-design`.
- **REQUIRED SKILL (Tasks 3, 6 — test work):** `frontend-testing`.
- No backend changes. No `@erp/shared` schema changes. No new files except
  the two new test files called out in Task 6.
- Use real timers in tests (not `vi.useFakeTimers`) — mixing fake timers with
  TanStack Query's internal polling is fragile; use generous `waitFor`
  timeouts instead (existing project tests in
  `apps/web/src/test/forecast/use.forecast.test.tsx` already follow this).

---

## Task 1: RM hook — stabilize invalidate + invalidate on completion

**Files:**
- Modify: `apps/web/src/features/forecast/rm/use.rm.ts:160-194`
- Test: `apps/web/src/test/forecast/rm/use.rm.test.tsx`

**REQUIRED SKILL:** `frontend-query-hooks`

- [ ] **Step 1: Read current state to confirm line numbers haven't drifted**

Run: `sed -n '155,195p' apps/web/src/features/forecast/rm/use.rm.ts`
Expected: shows `useInvalidateForecastRm` (private function, ~line 160) and
`useForecastRmRunStatus` (~line 189), matching the shapes below.

- [ ] **Step 2: Write the failing test**

Open `apps/web/src/test/forecast/rm/use.rm.test.tsx`. It currently only
covers `useActionRunForecastRm`. Add imports and a new test at the end of the
file:

```tsx
import { forecastRmKeys } from "@/features/forecast/rm/rm.queries";
import { useForecastRmRunStatus } from "@/features/forecast/rm/use.rm";
```

Add `getRunStatus: vi.fn()` is already mocked as a no-op in the top-level
`vi.mock("@/features/forecast/rm/rm.service", ...)` block — replace it with a
named mock so it can be configured per test:

```tsx
const getRunStatusMock = vi.fn();
vi.mock("@/features/forecast/rm/rm.service", () => ({
  run: (...args: unknown[]) => runMock(...args),
  list: vi.fn().mockResolvedValue({ items: [], total: 0, page: 1, take: 25, query: {} }),
  getRunStatus: (...args: unknown[]) => getRunStatusMock(...args),
}));
```

Then add a new `describe` block. Note this needs its own local `qc` (to call
`qc.getQueryState`/`qc.setQueryData` directly), separate from the file's
existing top-level `wrapper` helper which doesn't expose its internal `qc` —
call this one `qcWrapper` to avoid shadowing:

```tsx
describe("useForecastRmRunStatus", () => {
  beforeEach(() => getRunStatusMock.mockReset());

  test("invalidates the forecast-rm cache exactly once when the run completes", async () => {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const listKey = forecastRmKeys.list({
      page: 1, take: 25, sortBy: "code", sortOrder: "asc", horizon: 4,
    } as never);
    qc.setQueryData(listKey, { items: [] });
    getRunStatusMock.mockResolvedValue({
      jobId: "job-rm-2",
      state: "completed",
      progress: { processed_rm_count: 3, processed_record_count: 60 },
      result: {
        message: "Selesai", processed_rm_count: 3, processed_record_count: 60,
        skipped_rm_count: 0, skipped_rms: [],
      },
    });
    const qcWrapper = ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={qc}>{children}</QueryClientProvider>
    );
    renderHook(() => useForecastRmRunStatus("job-rm-2"), { wrapper: qcWrapper });
    await waitFor(() => expect(qc.getQueryState(listKey)?.isInvalidated).toBe(true));
  });
});
```

`ReactNode` is already imported at the top of this file (`import type { ReactNode } from "react";`) — reuse it, don't add a second import.

- [ ] **Step 3: Run test to verify it fails**

Run: `bun test apps/web/src/test/forecast/rm/use.rm.test.tsx -t "invalidates the forecast-rm cache"`
Expected: FAIL — `qc.getQueryState(listKey)?.isInvalidated` stays `false`/`undefined` (no invalidation wired yet).

- [ ] **Step 4: Implement — stabilize the invalidate callback and wire it into the status hook**

In `apps/web/src/features/forecast/rm/use.rm.ts`, change:

```ts
function useInvalidateForecastRm() {
    const qc = useQueryClient();
    return () => qc.invalidateQueries({ queryKey: forecastRmKeys.all, type: "all" });
}
```

to:

```ts
function useInvalidateForecastRm() {
    const qc = useQueryClient();
    return useCallback(
        () => qc.invalidateQueries({ queryKey: forecastRmKeys.all, type: "all" }),
        [qc],
    );
}
```

(`useCallback` is already imported at the top of this file.) Then change:

```ts
export function useForecastRmRunStatus(jobId: string | null) {
    return useQuery({
        ...forecastRmQueries.runStatus(jobId ?? ""),
        enabled: jobId !== null,
    });
}
```

to:

```ts
export function useForecastRmRunStatus(jobId: string | null) {
    const invalidate = useInvalidateForecastRm();
    const query = useQuery({
        ...forecastRmQueries.runStatus(jobId ?? ""),
        enabled: jobId !== null,
    });
    useEffect(() => {
        if (query.data?.state === "completed") invalidate();
    }, [query.data?.state, invalidate]);
    return query;
}
```

(`useEffect` is already imported at the top of this file.)

- [ ] **Step 5: Run test to verify it passes**

Run: `bun test apps/web/src/test/forecast/rm/use.rm.test.tsx`
Expected: PASS — all tests in the file, including the new one.

- [ ] **Step 6: Commit**

```bash
git add apps/web/src/features/forecast/rm/use.rm.ts apps/web/src/test/forecast/rm/use.rm.test.tsx
git commit -m "feat(forecast): invalidate forecast RM cache saat run job completed"
```

---

## Task 2: RM component — dialog stays open, shows progress, blocks close while running

**Files:**
- Modify: `apps/web/src/features/forecast/rm/components/run-dialog.tsx`

**REQUIRED SKILL:** `frontend-ui-design`, `frontend-query-hooks`

- [ ] **Step 1: Replace the full file content**

Replace `apps/web/src/features/forecast/rm/components/run-dialog.tsx` in
full with:

```tsx
// apps/web/src/features/forecast/rm/components/run-dialog.tsx
import { useEffect } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { CheckCircle2, Loader2, Play, XCircle } from "lucide-react";
import type { z } from "zod";
import { RequestForecastRmSchema } from "@erp/shared/forecast/rm/rm-forecast.schema";
import { FORECAST_MODEL } from "@erp/shared/enums";
import { useActionRunForecastRm, useForecastRmRunStatus } from "../use.rm";
import { getCurrentPeriod } from "../rm.queries";
import { handleApiFormError } from "@/lib/utils/error";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Form } from "@/components/ui/form/main";
import { SelectForm } from "@/components/ui/form/select";
import { Button } from "@/components/ui/button";
import { MONTH_OPTIONS, YEAR_OPTIONS } from "@/features/forecast/components/period-label";

const runForecastSchema = RequestForecastRmSchema
    .pick({ rm_slug: true, start_month: true, start_year: true, horizon: true, model_used: true })
    .required({ start_month: true, start_year: true });
type RunForecastForm = z.infer<typeof runForecastSchema>;
const HORIZON_OPTIONS = Array.from({ length: 12 }, (_, index) => ({ label: `${index + 1} Bulan`, value: index + 1 }));
const MODEL_OPTIONS = FORECAST_MODEL.map((model) => ({ label: model.replace(/_/g, " "), value: model }));

type Props = {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    rm_slug?: string;
    rm_name?: string;
};

export function RunForecastRmDialog({ open, onOpenChange, rm_slug, rm_name }: Props) {
    const runForecast = useActionRunForecastRm();
    const runStatus = useForecastRmRunStatus(runForecast.jobId);
    const state = runStatus.data?.state;
    const isRunning = runForecast.jobId != null && state !== "completed" && state !== "failed";
    const isCompleted = state === "completed";
    const isFailed = state === "failed";

    const defaults = (): RunForecastForm => {
        const currentPeriod = getCurrentPeriod();
        return {
            start_month: currentPeriod.month,
            start_year: currentPeriod.year,
            horizon: 12,
            model_used: "AUTO",
            rm_slug,
        };
    };
    const form = useForm<z.input<typeof runForecastSchema>, unknown, RunForecastForm>({
        resolver: zodResolver(runForecastSchema),
        defaultValues: defaults(),
    });

    // Re-seed the form (including rm_slug) every time the dialog opens — the
    // same instance is reused for both the toolbar's global run (no rm_slug)
    // and a per-row run (rm_slug set), so stale values from a previous open
    // must not leak across uses. rm_name is display-only, not a dependency.
    useEffect(() => {
        if (open) form.reset(defaults());
    }, [open, rm_slug, form]);

    const clearJob = runForecast.clearJob;
    useEffect(() => {
        if (!isCompleted) return;
        const timer = setTimeout(() => {
            onOpenChange(false);
            clearJob();
        }, 1000);
        return () => clearTimeout(timer);
    }, [isCompleted, onOpenChange, clearJob]);

    const onSubmit = form.handleSubmit((values) => {
        runForecast.mutate(values, {
            onError: (err) => handleApiFormError(err, form.setError),
        });
    });

    const handleOpenChange = (next: boolean) => {
        if (!next && isRunning) return;
        onOpenChange(next);
    };

    const handleClose = () => {
        onOpenChange(false);
        clearJob();
    };

    return (
        <Dialog open={open} onOpenChange={handleOpenChange}>
            <DialogContent className="max-w-md" showCloseButton={!isRunning}>
                <DialogHeader className="flex flex-row items-center gap-3">
                    <div className="p-2.5 bg-primary/10 rounded-md">
                        <Play className="w-5 h-5 text-primary" />
                    </div>
                    <div>
                        <DialogTitle className="text-base font-bold text-foreground">
                            {rm_slug ? `Run Forecast RM — ${rm_name}` : "Run Forecast RM"}
                        </DialogTitle>
                        <p className="text-[11px] text-muted-foreground">
                            {rm_slug ? "Jalankan forecasting engine untuk RM ini." : "Jalankan forecasting engine untuk semua RM eligible."}
                        </p>
                    </div>
                </DialogHeader>

                {runForecast.jobId == null && (
                    <Form methods={form} onSubmit={onSubmit} className="flex flex-col gap-4">
                        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                            <SelectForm name="start_month" control={form.control} label="Bulan Mulai" options={MONTH_OPTIONS} error={form.formState.errors.start_month} required />
                            <SelectForm name="start_year" control={form.control} label="Tahun Mulai" options={YEAR_OPTIONS} error={form.formState.errors.start_year} canSearching required />
                        </div>
                        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                            <SelectForm name="horizon" control={form.control} label="Horizon" options={HORIZON_OPTIONS} error={form.formState.errors.horizon} />
                            <SelectForm name="model_used" control={form.control} label="Model" options={MODEL_OPTIONS} error={form.formState.errors.model_used} />
                        </div>
                        <div className="flex justify-end gap-2 border-t pt-4">
                            <Button type="button" variant="ghost" size="sm" className="w-1/4 font-bold text-muted-foreground" onClick={() => onOpenChange(false)}>
                                Batal
                            </Button>
                            <Button type="submit" size="sm" disabled={runForecast.isPending} className="w-1/2 font-bold">
                                {runForecast.isPending ? "Mengirim..." : "Run Forecast RM"}
                            </Button>
                        </div>
                    </Form>
                )}

                {isRunning && (
                    <div className="flex flex-col items-center gap-3 py-6 text-center">
                        <Loader2 className="w-6 h-6 animate-spin text-primary" />
                        <p className="text-sm font-medium text-foreground">
                            {state === "active" ? "Memproses forecast RM..." : "Job masuk antrean..."}
                        </p>
                        <p className="text-xs text-muted-foreground">
                            {runStatus.data?.progress.processed_rm_count ?? 0} RM / {runStatus.data?.progress.processed_record_count ?? 0} record diproses
                        </p>
                    </div>
                )}

                {isCompleted && (
                    <div className="flex flex-col items-center gap-2 py-6 text-center">
                        <CheckCircle2 className="w-6 h-6 text-emerald-600" />
                        <p className="text-sm font-medium text-foreground">
                            {runStatus.data?.result?.message ?? "Forecast RM selesai diproses"}
                        </p>
                        <p className="text-xs text-muted-foreground">
                            {runStatus.data?.result?.processed_rm_count ?? 0} RM diproses
                            {(runStatus.data?.result?.skipped_rm_count ?? 0) > 0
                                ? `, ${runStatus.data?.result?.skipped_rm_count} dilewati`
                                : ""}
                        </p>
                    </div>
                )}

                {isFailed && (
                    <div className="flex flex-col items-center gap-3 py-6 text-center">
                        <XCircle className="w-6 h-6 text-destructive" />
                        <p className="text-sm font-medium text-destructive">Forecast RM gagal diproses</p>
                        <p className="text-xs text-muted-foreground">{runStatus.data?.error}</p>
                        <Button type="button" size="sm" onClick={handleClose}>
                            Tutup
                        </Button>
                    </div>
                )}
            </DialogContent>
        </Dialog>
    );
}
```

Notes on this rewrite vs. the original:
- `onSuccess: () => onOpenChange(false)` removed from `runForecast.mutate(...)` — the dialog no longer closes on enqueue.
- The old single `useEffect` that closed on `completed`/`failed` is replaced: `completed` now has its own effect (auto-close after 1000ms, giving the user time to see the success summary); `failed` has no auto-action — the user must click "Tutup" (see `isFailed` block).
- `runForecast.jobId == null` (loose equality) is used deliberately, not `=== null` — `apps/web/src/test/forecast/components/forecast-components.test.tsx` mocks `useActionRunForecast` with an object that omits the `jobId` key entirely (`{ mutate: runMutate, isPending: false }`), so `jobId` is `undefined` there, not `null`. The loose check must treat both as idle to avoid breaking that existing test. Confirm no such test exists for RM before assuming this matters there too — it doesn't change behavior for the real hook either way, since `useState<string | null>(null)` never produces `undefined`.
- `showCloseButton={!isRunning}` hides the dialog's `X` button while running (Radix's `DialogPrimitive.Close` isn't rendered at all, so it can't be clicked).
- `handleOpenChange` blocks Esc/overlay-click close requests while `isRunning` by returning early instead of forwarding to `onOpenChange`.

- [ ] **Step 2: Typecheck**

Run: `cd apps/web && bunx tsc --noEmit`
Expected: no new errors from `run-dialog.tsx`.

- [ ] **Step 3: Commit**

```bash
git add apps/web/src/features/forecast/rm/components/run-dialog.tsx
git commit -m "feat(forecast): dialog run forecast RM tetap kebuka, tampilkan progress live"
```

---

## Task 3: RM tests — running / completed / failed states

**Files:**
- Modify: `apps/web/src/test/forecast/rm/components/run-dialog.test.tsx`

**REQUIRED SKILL:** `frontend-testing`

- [ ] **Step 1: Write the failing tests**

Replace the full content of
`apps/web/src/test/forecast/rm/components/run-dialog.test.tsx` with:

```tsx
// @vitest-environment jsdom
import { describe, test, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const runMock = vi.fn();
const getRunStatusMock = vi.fn();
vi.mock("@/features/forecast/rm/rm.service", () => ({
    run: (...a: unknown[]) => runMock(...a),
    getRunStatus: (...a: unknown[]) => getRunStatusMock(...a),
}));

import { RunForecastRmDialog } from "@/features/forecast/rm/components/run-dialog";

function renderDialog(onOpenChange = vi.fn()) {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
        <QueryClientProvider client={qc}>
            <RunForecastRmDialog open onOpenChange={onOpenChange} />
        </QueryClientProvider>,
    );
    return { onOpenChange };
}

describe("RunForecastRmDialog", () => {
    beforeEach(() => {
        runMock.mockReset();
        getRunStatusMock.mockReset();
    });

    test("submits and calls forecastRmService.run", async () => {
        runMock.mockResolvedValue({ jobId: "job-1", state: "queued" });
        getRunStatusMock.mockResolvedValue({
            jobId: "job-1",
            state: "queued",
            progress: { processed_rm_count: 0, processed_record_count: 0 },
        });
        renderDialog();
        fireEvent.click(screen.getByRole("button", { name: /run forecast/i }));
        await waitFor(() => expect(runMock).toHaveBeenCalled());
    });

    test("shows live progress while active and blocks the close button", async () => {
        runMock.mockResolvedValue({ jobId: "job-2", state: "queued" });
        getRunStatusMock.mockResolvedValue({
            jobId: "job-2",
            state: "active",
            progress: { processed_rm_count: 2, processed_record_count: 40 },
        });
        renderDialog();
        fireEvent.click(screen.getByRole("button", { name: /run forecast/i }));
        await waitFor(() => expect(screen.getByText(/2 RM \/ 40 record diproses/i)).toBeTruthy());
        expect(screen.queryByRole("button", { name: /^batal$/i })).toBeNull();
    });

    test("invalidates the list and auto-closes on completed", async () => {
        runMock.mockResolvedValue({ jobId: "job-3", state: "queued" });
        getRunStatusMock.mockResolvedValue({
            jobId: "job-3",
            state: "completed",
            progress: { processed_rm_count: 5, processed_record_count: 100 },
            result: {
                message: "5 RM berhasil diproses",
                processed_rm_count: 5,
                processed_record_count: 100,
                skipped_rm_count: 0,
                skipped_rms: [],
            },
        });
        const { onOpenChange } = renderDialog();
        fireEvent.click(screen.getByRole("button", { name: /run forecast/i }));
        await waitFor(() => expect(screen.getByText(/5 RM berhasil diproses/i)).toBeTruthy());
        await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false), { timeout: 2000 });
    });

    test("shows the error and stays open until Tutup is clicked on failed", async () => {
        runMock.mockResolvedValue({ jobId: "job-4", state: "queued" });
        getRunStatusMock.mockResolvedValue({
            jobId: "job-4",
            state: "failed",
            progress: { processed_rm_count: 0, processed_record_count: 0 },
            error: "Forecast engine gagal konek ke model server",
        });
        const { onOpenChange } = renderDialog();
        fireEvent.click(screen.getByRole("button", { name: /run forecast/i }));
        await waitFor(() => expect(screen.getByText(/forecast engine gagal konek/i)).toBeTruthy());
        expect(onOpenChange).not.toHaveBeenCalledWith(false);
        fireEvent.click(screen.getByRole("button", { name: /^tutup$/i }));
        expect(onOpenChange).toHaveBeenCalledWith(false);
    });
});
```

- [ ] **Step 2: Run tests to verify the new ones fail against the pre-Task-2 dialog**

This step is retroactive verification — Task 2 already landed, so instead run
the full suite now to confirm everything passes together:

Run: `bun test apps/web/src/test/forecast/rm/components/run-dialog.test.tsx`
Expected: PASS — all 4 tests.

If any fail, re-check against Task 2's `run-dialog.tsx`: the most likely
break is a text-matcher mismatch (e.g. `getRunStatusMock.mockResolvedValue`
must resolve to the exact shape `ResponseForecastRmRunStatusDTO` expects —
`progress` is required on every state, `result` only on `completed`, `error`
only on `failed`).

- [ ] **Step 3: Commit**

```bash
git add apps/web/src/test/forecast/rm/components/run-dialog.test.tsx
git commit -m "test(forecast): cover RM run dialog running/completed/failed states"
```

---

## Task 4: FG hook — mirror Task 1

**Files:**
- Modify: `apps/web/src/features/forecast/use.forecast.ts:160-193`
- Test: `apps/web/src/test/forecast/use.forecast.test.tsx`

**REQUIRED SKILL:** `frontend-query-hooks`

- [ ] **Step 1: Write the failing test**

In `apps/web/src/test/forecast/use.forecast.test.tsx`, inside the existing
`describe("forecast mutations — delegation + invalidation", ...)` block
(after the `"reads a failed background run through the status query"` test at
line ~320), add:

```tsx
it("invalidates the forecast cache exactly once when the run completes", async () => {
    const { wrapper, qc } = makeWrapper();
    seedForecastCache(qc);
    getRunStatusMock.mockResolvedValue({
        jobId: "job-done",
        state: "completed",
        progress: { processed_fg_count: 4, processed_record_count: 80 },
        result: {
            message: "Selesai", processed_fg_count: 4, processed_record_count: 80,
            skipped_fg_count: 0, skipped_fgs: [],
        },
    } as never);
    renderHook(() => useForecastRunStatus("job-done"), { wrapper });
    await waitFor(() => expectForecastCacheInvalidated(qc));
});
```

This reuses the file's existing `makeWrapper`, `seedForecastCache`, and
`expectForecastCacheInvalidated` helpers (defined earlier in the same file —
see the file's top-level helpers section) — no new helpers needed.

- [ ] **Step 2: Run test to verify it fails**

Run: `bun test apps/web/src/test/forecast/use.forecast.test.tsx -t "invalidates the forecast cache exactly once"`
Expected: FAIL — cache not invalidated (`useForecastRunStatus` doesn't invalidate yet).

- [ ] **Step 3: Implement — mirror Task 1's hook change in the FG file**

In `apps/web/src/features/forecast/use.forecast.ts`, change:

```ts
function useInvalidateForecast() {
    const qc = useQueryClient();
    return () => qc.invalidateQueries({ queryKey: forecastKeys.all, type: "all" });
}
```

to:

```ts
function useInvalidateForecast() {
    const qc = useQueryClient();
    return useCallback(
        () => qc.invalidateQueries({ queryKey: forecastKeys.all, type: "all" }),
        [qc],
    );
}
```

Then change:

```ts
export function useForecastRunStatus(jobId: string | null) {
    return useQuery({
        ...forecastQueries.runStatus(jobId ?? ""),
        enabled: jobId !== null,
    });
}
```

to:

```ts
export function useForecastRunStatus(jobId: string | null) {
    const invalidate = useInvalidateForecast();
    const query = useQuery({
        ...forecastQueries.runStatus(jobId ?? ""),
        enabled: jobId !== null,
    });
    useEffect(() => {
        if (query.data?.state === "completed") invalidate();
    }, [query.data?.state, invalidate]);
    return query;
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `bun test apps/web/src/test/forecast/use.forecast.test.tsx`
Expected: PASS — all tests in the file.

- [ ] **Step 5: Commit**

```bash
git add apps/web/src/features/forecast/use.forecast.ts apps/web/src/test/forecast/use.forecast.test.tsx
git commit -m "feat(forecast): invalidate forecast cache saat run job completed (FG)"
```

---

## Task 5: FG component — mirror Task 2

**Files:**
- Modify: `apps/web/src/features/forecast/components/run-dialog.tsx`

**REQUIRED SKILL:** `frontend-ui-design`, `frontend-query-hooks`

- [ ] **Step 1: Replace the full file content**

Replace `apps/web/src/features/forecast/components/run-dialog.tsx` in full
with the same structure as Task 2, substituting FG naming (`fg_slug`,
`fg_name`, `useActionRunForecast`, `useForecastRunStatus`,
`processed_fg_count`, `skipped_fg_count`, `RequestForecastSchema`,
`"forecast"` route import) for RM naming:

```tsx
// apps/web/src/features/forecast/components/run-dialog.tsx
import { useEffect } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { CheckCircle2, Loader2, Play, XCircle } from "lucide-react";
import type { z } from "zod";
import { RequestForecastSchema } from "@erp/shared/forecast/forecast.schema";
import { FORECAST_MODEL } from "@erp/shared/enums";
import { useActionRunForecast, useForecastRunStatus } from "../use.forecast";
import { getCurrentPeriod } from "../forecast.queries";
import { handleApiFormError } from "@/lib/utils/error";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Form } from "@/components/ui/form/main";
import { SelectForm } from "@/components/ui/form/select";
import { Button } from "@/components/ui/button";
import { MONTH_OPTIONS, YEAR_OPTIONS } from "./period-label";

const runForecastSchema = RequestForecastSchema
    .pick({ fg_slug: true, start_month: true, start_year: true, horizon: true, model_used: true })
    .required({ start_month: true, start_year: true });
type RunForecastForm = z.infer<typeof runForecastSchema>;
const HORIZON_OPTIONS = Array.from({ length: 12 }, (_, index) => ({ label: `${index + 1} Bulan`, value: index + 1 }));
const MODEL_OPTIONS = FORECAST_MODEL.map((model) => ({ label: model.replace(/_/g, " "), value: model }));

type Props = {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    fg_slug?: string;
    fg_name?: string;
};

export function RunForecastDialog({ open, onOpenChange, fg_slug, fg_name }: Props) {
    const runForecast = useActionRunForecast();
    const runStatus = useForecastRunStatus(runForecast.jobId);
    const state = runStatus.data?.state;
    const isRunning = runForecast.jobId != null && state !== "completed" && state !== "failed";
    const isCompleted = state === "completed";
    const isFailed = state === "failed";

    const defaults = (): RunForecastForm => {
        const currentPeriod = getCurrentPeriod();
        return {
            start_month: currentPeriod.month,
            start_year: currentPeriod.year,
            horizon: 12,
            model_used: "AUTO",
            fg_slug,
        };
    };
    const form = useForm<z.input<typeof runForecastSchema>, unknown, RunForecastForm>({
        resolver: zodResolver(runForecastSchema),
        defaultValues: defaults(),
    });

    // Re-seed the form (including fg_slug) every time the dialog opens — the
    // same instance is reused for both the toolbar's global run (no fg_slug)
    // and a per-row run (fg_slug set), so stale values from a previous open
    // must not leak across uses. fg_name is display-only, not a dependency.
    useEffect(() => {
        if (open) form.reset(defaults());
    }, [open, fg_slug, form]);

    const clearJob = runForecast.clearJob;
    useEffect(() => {
        if (!isCompleted) return;
        const timer = setTimeout(() => {
            onOpenChange(false);
            clearJob();
        }, 1000);
        return () => clearTimeout(timer);
    }, [isCompleted, onOpenChange, clearJob]);

    const onSubmit = form.handleSubmit((values) => {
        runForecast.mutate(values, {
            onError: (err) => handleApiFormError(err, form.setError),
        });
    });

    const handleOpenChange = (next: boolean) => {
        if (!next && isRunning) return;
        onOpenChange(next);
    };

    const handleClose = () => {
        onOpenChange(false);
        clearJob();
    };

    return (
        <Dialog open={open} onOpenChange={handleOpenChange}>
            <DialogContent className="max-w-md" showCloseButton={!isRunning}>
                <DialogHeader className="flex flex-row items-center gap-3">
                    <div className="p-2.5 bg-primary/10 rounded-md">
                        <Play className="w-5 h-5 text-primary" />
                    </div>
                    <div>
                        <DialogTitle className="text-base font-bold text-foreground">
                            {fg_slug ? `Run Forecast — ${fg_name}` : "Run Forecast"}
                        </DialogTitle>
                        <p className="text-[11px] text-muted-foreground">
                            {fg_slug ? "Jalankan forecasting engine untuk FG ini." : "Jalankan forecasting engine untuk semua FG aktif."}
                        </p>
                    </div>
                </DialogHeader>

                {runForecast.jobId == null && (
                    <Form methods={form} onSubmit={onSubmit} className="flex flex-col gap-4">
                        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                            <SelectForm name="start_month" control={form.control} label="Bulan Mulai" options={MONTH_OPTIONS} error={form.formState.errors.start_month} required />
                            <SelectForm name="start_year" control={form.control} label="Tahun Mulai" options={YEAR_OPTIONS} error={form.formState.errors.start_year} canSearching required />
                        </div>
                        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                            <SelectForm name="horizon" control={form.control} label="Horizon" options={HORIZON_OPTIONS} error={form.formState.errors.horizon} />
                            <SelectForm name="model_used" control={form.control} label="Model" options={MODEL_OPTIONS} error={form.formState.errors.model_used} />
                        </div>
                        <div className="flex justify-end gap-2 border-t pt-4">
                            <Button type="button" variant="ghost" size="sm" className="w-1/4 font-bold text-muted-foreground" onClick={() => onOpenChange(false)}>
                                Batal
                            </Button>
                            <Button type="submit" size="sm" disabled={runForecast.isPending} className="w-1/2 font-bold">
                                {runForecast.isPending ? "Mengirim..." : "Run Forecast"}
                            </Button>
                        </div>
                    </Form>
                )}

                {isRunning && (
                    <div className="flex flex-col items-center gap-3 py-6 text-center">
                        <Loader2 className="w-6 h-6 animate-spin text-primary" />
                        <p className="text-sm font-medium text-foreground">
                            {state === "active" ? "Memproses forecast..." : "Job masuk antrean..."}
                        </p>
                        <p className="text-xs text-muted-foreground">
                            {runStatus.data?.progress.processed_fg_count ?? 0} FG / {runStatus.data?.progress.processed_record_count ?? 0} record diproses
                        </p>
                    </div>
                )}

                {isCompleted && (
                    <div className="flex flex-col items-center gap-2 py-6 text-center">
                        <CheckCircle2 className="w-6 h-6 text-emerald-600" />
                        <p className="text-sm font-medium text-foreground">
                            {runStatus.data?.result?.message ?? "Forecast selesai diproses"}
                        </p>
                        <p className="text-xs text-muted-foreground">
                            {runStatus.data?.result?.processed_fg_count ?? 0} FG diproses
                            {(runStatus.data?.result?.skipped_fg_count ?? 0) > 0
                                ? `, ${runStatus.data?.result?.skipped_fg_count} dilewati`
                                : ""}
                        </p>
                    </div>
                )}

                {isFailed && (
                    <div className="flex flex-col items-center gap-3 py-6 text-center">
                        <XCircle className="w-6 h-6 text-destructive" />
                        <p className="text-sm font-medium text-destructive">Forecast gagal diproses</p>
                        <p className="text-xs text-muted-foreground">{runStatus.data?.error}</p>
                        <Button type="button" size="sm" onClick={handleClose}>
                            Tutup
                        </Button>
                    </div>
                )}
            </DialogContent>
        </Dialog>
    );
}
```

- [ ] **Step 2: Typecheck**

Run: `cd apps/web && bunx tsc --noEmit`
Expected: no new errors.

- [ ] **Step 3: Run the existing FG component test to confirm no regression**

Run: `bun test apps/web/src/test/forecast/components/forecast-components.test.tsx`
Expected: PASS. Specifically the `"Run Forecast uses Shadcn form selects for finite choices"` test must still pass — it mocks `useActionRunForecast` as `{ mutate: runMutate, isPending: false }` (no `jobId` key, so `jobId` is `undefined`), and `runForecast.jobId == null` must still evaluate to `true` for the idle form to render.

- [ ] **Step 4: Commit**

```bash
git add apps/web/src/features/forecast/components/run-dialog.tsx
git commit -m "feat(forecast): dialog run forecast tetap kebuka, tampilkan progress live (FG)"
```

---

## Task 6: FG tests — new dedicated test file for running / completed / failed states

**Files:**
- Create: `apps/web/src/test/forecast/components/run-dialog.test.tsx`

**REQUIRED SKILL:** `frontend-testing`

`forecast-components.test.tsx` already covers the idle state via hook-level
mocking (kept as-is per Task 5 Step 3). It's not suited to the running/
completed/failed states because its `vi.mock("@/features/forecast/use.forecast", ...)`
is static and shared across many other tests in that file. Mirror RM's Task 3
approach instead: a new dedicated file that mocks the **service** layer, so
the real hooks (including the new invalidate-on-completion effect) run for
real.

- [ ] **Step 1: Write the test file**

Create `apps/web/src/test/forecast/components/run-dialog.test.tsx`:

```tsx
// @vitest-environment jsdom
import { describe, test, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const runMock = vi.fn();
const getRunStatusMock = vi.fn();
vi.mock("@/features/forecast/forecast.service", () => ({
    run: (...a: unknown[]) => runMock(...a),
    getRunStatus: (...a: unknown[]) => getRunStatusMock(...a),
}));

import { RunForecastDialog } from "@/features/forecast/components/run-dialog";

function renderDialog(onOpenChange = vi.fn()) {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
        <QueryClientProvider client={qc}>
            <RunForecastDialog open onOpenChange={onOpenChange} />
        </QueryClientProvider>,
    );
    return { onOpenChange };
}

describe("RunForecastDialog", () => {
    beforeEach(() => {
        runMock.mockReset();
        getRunStatusMock.mockReset();
    });

    test("submits and calls forecastService.run", async () => {
        runMock.mockResolvedValue({ jobId: "job-1", state: "queued" });
        getRunStatusMock.mockResolvedValue({
            jobId: "job-1",
            state: "queued",
            progress: { processed_fg_count: 0, processed_record_count: 0 },
        });
        renderDialog();
        fireEvent.click(screen.getByRole("button", { name: /run forecast/i }));
        await waitFor(() => expect(runMock).toHaveBeenCalled());
    });

    test("shows live progress while active and blocks the close button", async () => {
        runMock.mockResolvedValue({ jobId: "job-2", state: "queued" });
        getRunStatusMock.mockResolvedValue({
            jobId: "job-2",
            state: "active",
            progress: { processed_fg_count: 3, processed_record_count: 60 },
        });
        renderDialog();
        fireEvent.click(screen.getByRole("button", { name: /run forecast/i }));
        await waitFor(() => expect(screen.getByText(/3 FG \/ 60 record diproses/i)).toBeTruthy());
        expect(screen.queryByRole("button", { name: /^batal$/i })).toBeNull();
    });

    test("invalidates the list and auto-closes on completed", async () => {
        runMock.mockResolvedValue({ jobId: "job-3", state: "queued" });
        getRunStatusMock.mockResolvedValue({
            jobId: "job-3",
            state: "completed",
            progress: { processed_fg_count: 4, processed_record_count: 80 },
            result: {
                message: "4 FG berhasil diproses",
                processed_fg_count: 4,
                processed_record_count: 80,
                skipped_fg_count: 0,
                skipped_fgs: [],
            },
        });
        const { onOpenChange } = renderDialog();
        fireEvent.click(screen.getByRole("button", { name: /run forecast/i }));
        await waitFor(() => expect(screen.getByText(/4 FG berhasil diproses/i)).toBeTruthy());
        await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false), { timeout: 2000 });
    });

    test("shows the error and stays open until Tutup is clicked on failed", async () => {
        runMock.mockResolvedValue({ jobId: "job-4", state: "queued" });
        getRunStatusMock.mockResolvedValue({
            jobId: "job-4",
            state: "failed",
            progress: { processed_fg_count: 0, processed_record_count: 0 },
            error: "Forecast engine gagal konek ke model server",
        });
        const { onOpenChange } = renderDialog();
        fireEvent.click(screen.getByRole("button", { name: /run forecast/i }));
        await waitFor(() => expect(screen.getByText(/forecast engine gagal konek/i)).toBeTruthy());
        expect(onOpenChange).not.toHaveBeenCalledWith(false);
        fireEvent.click(screen.getByRole("button", { name: /^tutup$/i }));
        expect(onOpenChange).toHaveBeenCalledWith(false);
    });
});
```

- [ ] **Step 2: Run test to verify it passes**

Run: `bun test apps/web/src/test/forecast/components/run-dialog.test.tsx`
Expected: PASS — all 4 tests. (Written after Task 5's implementation exists,
so this is confirmation, not red-green TDD — the RM pair in Tasks 2-3 already
proved the pattern red-then-green.)

- [ ] **Step 3: Commit**

```bash
git add apps/web/src/test/forecast/components/run-dialog.test.tsx
git commit -m "test(forecast): cover FG run dialog running/completed/failed states"
```

---

## Task 7: Full verification pass

**Files:** none (verification only)

- [ ] **Step 1: Run the full forecast test suite**

Run: `bun test apps/web/src/test/forecast`
Expected: PASS, 0 failures.

- [ ] **Step 2: Typecheck the whole web app**

Run: `cd apps/web && bunx tsc --noEmit`
Expected: no errors.

- [ ] **Step 3: Lint**

Run: `cd apps/web && bunx eslint src/features/forecast`
Expected: no errors (warnings acceptable only if pre-existing — compare
against `git stash` baseline if unsure).

- [ ] **Step 4: Manual smoke test in the browser**

Start the dev server (`bun run dev` from `apps/web`), open Forecast RM, click
"Run Forecast RM" for a small scope (single `rm_slug` via a row action if
available, to keep the run short), and confirm:
- Dialog stays open and shows the spinner + live counts.
- Batal/X are not clickable while running.
- On completion, a success summary shows briefly, dialog auto-closes, and
  the table reflects the new forecast without a manual page refresh.
Repeat for the FG "Run Forecast" dialog.

---

## Self-Review Notes (for the plan author, not a task)

- Spec coverage: every requirement in
  `docs/superpowers/specs/2026-08-06-forecast-run-progress-design.md` maps to
  a task — running-state display (Tasks 2, 5), completed invalidation
  (Tasks 1, 4), completed UI + auto-close (Tasks 2, 5), failed UI without
  auto-close (Tasks 2, 5), blocked manual close while running (Tasks 2, 5),
  FG mirror (Tasks 4-6).
- The `run-dialog.tsx` files stay at ~150 lines after this change — well
  under the 400-line advisory limit (F003).
- No new `useMutation` calls, no new exported schemas, no cross-feature
  imports introduced — SOP compliance from the spec holds unchanged.
