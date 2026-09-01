# Unify PO Draft/Candidates Month Filter Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make the "Month" filter on `/purchase/draft/{fragrance,import,local}` a single source of truth shared by the Candidates card's `MonthPicker` and the PO Draft list's `MonthPicker`, while keeping both pickers visually where they are today.

**Architecture:** `PurchaseOrderCandidatesCard` stops owning a local `useState({month, year})` and becomes a controlled component (`period` / `onPeriodChange` props). Its sole caller, `PurchaseOrderListPage`, feeds it the same `table.poMonth` / `table.poYear` / `table.setPoPeriod` already driving `PurchaseOrderFilters`'s picker (URL-synced via `usePurchaseOrderTableState`). No new state, no schema change — pure prop-drilling of an already-existing value.

**Tech Stack:** React 19, TanStack Query, TanStack Router (URL search params), Vitest + Testing Library, `@erp/shared` Zod contracts (unchanged).

---

## Global Constraints

- **Design spec:** `docs/superpowers/specs/2026-09-01-unify-po-draft-month-filter-design.md` — this plan implements it exactly.
- **SOP gates carried from the spec's SOP Compliance table (all N/A or satisfied by design, no action needed beyond what's below):**
  - F005 (no local schema mirror, BLOCKING) — N/A, no schema changes; both files keep importing `QueryPurchaseOrderDTO`/`QueryPurchaseRmCandidateDTO` from `@erp/shared` unchanged.
  - F007 (no `z.coerce.*`, BLOCKING) — N/A, no schema changes.
  - F001 (no `any`) — the new `period`/`onPeriodChange` props must use the exact `{ month: number; year: number } | undefined` / `(month: number, year: number) => void` shapes below, never `any`.
  - F003 (component ≤400 lines, advisory) — both touched files stay well under 400 lines after the change; no action needed.
  - FL1-FL3 (layer direction) — change is component→component prop-drilling only; no layer skipped.
- **Atomic commit:** `candidates-card.tsx` and `index.tsx` (its only caller) must be committed **together in Task 1's single commit**, not split across two commits. Committing `candidates-card.tsx`'s new required props without also updating `index.tsx` in the same commit breaks `apps/web` typecheck (`turbo run check`, pre-commit gate) because the existing call site (`<PurchaseOrderCandidatesCard category={category} />`) would no longer satisfy the new required props. This is the one case in this plan where two files must land in one commit rather than one-file-per-task.
- **No backend, shared-schema, or route changes** — this is FE-only.

---

## File Structure

- **Modify:** `apps/web/src/features/purchase/po/candidates/components/candidates-card.tsx` — remove internal `useState`; accept controlled `period`/`onPeriodChange` props.
- **Modify:** `apps/web/src/features/purchase/po/components/index.tsx` — `PurchaseOrderListPage` passes `table.poMonth`/`table.poYear`/`table.setPoPeriod` into `<PurchaseOrderCandidatesCard>`.
- **Modify (test):** `apps/web/src/test/purchase/po/candidates/components/candidates-card.test.tsx` — update existing tests for the new required props; add coverage for period-driven querying and `onPeriodChange` wiring.
- **Modify (test):** `apps/web/src/test/purchase/po/components/index.test.tsx` — add coverage that picking a month in the candidates card patches the same `po_month`/`po_year` used by the PO Draft filter, and that an active URL period is reflected in both pickers.

---

### Task 1: Unify the month filter between the Candidates card and the PO Draft list

**Files:**
- Modify: `apps/web/src/features/purchase/po/candidates/components/candidates-card.tsx`
- Modify: `apps/web/src/features/purchase/po/components/index.tsx:130-132`
- Test: `apps/web/src/test/purchase/po/candidates/components/candidates-card.test.tsx`
- Test: `apps/web/src/test/purchase/po/components/index.test.tsx`

**REQUIRED SKILL:** `frontend-ui-design`, `frontend-type-safety` (implementation steps); `frontend-testing` (test steps)

- [ ] **Step 1: Replace `candidates-card.test.tsx` with tests for the controlled component**

Replace the full contents of `apps/web/src/test/purchase/po/candidates/components/candidates-card.test.tsx` with:

```tsx
/** @vitest-environment jsdom */
import { describe, test, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";

vi.mock("@/lib/api", () => ({ apiFetch: vi.fn() }));
vi.mock("@/features/auth/use.permissions", () => ({ usePermissions: () => ({ has: () => true }) }));

import { apiFetch } from "@/lib/api";
import { PurchaseOrderCandidatesCard } from "@/features/purchase/po/candidates/components/candidates-card";

const apiFetchMock = vi.mocked(apiFetch);

function wrapper({ children }: { children: ReactNode }) {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

beforeEach(() => {
    apiFetchMock.mockReset();
});

describe("PurchaseOrderCandidatesCard", () => {
    test("renders candidate rows", async () => {
        apiFetchMock.mockResolvedValueOnce([
            {
                rm_slug: "rm-a", rm_code: "RM-A", rm_name: "RM A", uom: "KG",
                month: 8, year: 2026, approved_qty: 120,
                supplier_slug: "supplier-local", supplier_name: "Supplier Local", source: "LOCAL",
            },
        ]);
        render(
            <PurchaseOrderCandidatesCard category="LOCAL" period={undefined} onPeriodChange={vi.fn()} />,
            { wrapper },
        );
        expect(await screen.findByText("RM A")).toBeDefined();
        // qty renders inline as "RM-A · 120 KG" in one text node, not an
        // isolated "120" — match the substring instead of an exact string.
        expect(screen.getByText(/120/)).toBeDefined();
    });

    test("renders empty state when there are no candidates", async () => {
        apiFetchMock.mockResolvedValueOnce([]);
        render(
            <PurchaseOrderCandidatesCard category="LOCAL" period={undefined} onPeriodChange={vi.fn()} />,
            { wrapper },
        );
        expect(await screen.findByText(/tidak ada rm/i)).toBeDefined();
    });

    test("renders error state with retry", async () => {
        apiFetchMock.mockRejectedValueOnce(new Error("network"));
        render(
            <PurchaseOrderCandidatesCard category="LOCAL" period={undefined} onPeriodChange={vi.fn()} />,
            { wrapper },
        );
        expect(await screen.findByRole("button", { name: /coba lagi/i })).toBeDefined();
    });

    test("queries with the given period instead of an internal current-month default", async () => {
        apiFetchMock.mockResolvedValueOnce([]);
        render(
            <PurchaseOrderCandidatesCard category="LOCAL" period={{ month: 3, year: 2025 }} onPeriodChange={vi.fn()} />,
            { wrapper },
        );
        await screen.findByText(/tidak ada rm/i);
        expect(apiFetchMock).toHaveBeenCalledWith(
            "/purchase/po/candidates/general/local",
            expect.objectContaining({ searchParams: { month: 3, year: 2025 } }),
        );
    });

    test("picking a month calls onPeriodChange instead of managing its own state", async () => {
        apiFetchMock.mockResolvedValue([]);
        const onPeriodChange = vi.fn();
        render(
            <PurchaseOrderCandidatesCard category="LOCAL" period={undefined} onPeriodChange={onPeriodChange} />,
            { wrapper },
        );
        const now = new Date();
        fireEvent.click(screen.getByRole("button", { name: /pilih bulan/i }));
        fireEvent.click(screen.getByRole("button", { name: /^agu$/i }));
        expect(onPeriodChange).toHaveBeenCalledWith(8, now.getFullYear());
    });
});
```

- [ ] **Step 2: Add two tests to `index.test.tsx` for the shared period**

In `apps/web/src/test/purchase/po/components/index.test.tsx`, insert the following two tests immediately after the existing `"embeds the matching Work Order candidate card on a category Draft page"` test (currently ending at line 110), keeping everything else in the file unchanged:

```tsx
    test("changing the month in the candidates card patches the shared po_month/po_year filter", async () => {
        listMock.mockResolvedValue({ items: [], total: 0, page: 1, take: 25, query: {} });
        renderList("draft", "LOCAL");
        await screen.findByText(/Kandidat RM Work Order/i);
        const now = new Date();

        const pickers = screen.getAllByRole("button", { name: /pilih bulan/i });
        fireEvent.click(pickers[0]);
        fireEvent.click(screen.getByRole("button", { name: /^agu$/i }));

        expect(patchSearchMock).toHaveBeenCalledWith({ po_month: 8, po_year: now.getFullYear(), page: 1 });
    });

    test("both month pickers show the same active period from the URL", async () => {
        listMock.mockResolvedValue({ items: [], total: 0, page: 1, take: 25, query: {} });
        routeSearch = { po_month: 8, po_year: 2026 };
        renderList("draft", "LOCAL");
        await screen.findByText(/Kandidat RM Work Order/i);

        expect(screen.getAllByRole("button", { name: /agustus 2026/i }).length).toBe(2);
    });
```

- [ ] **Step 3: Run both test files, confirm they fail**

Run:
```bash
cd apps/web && bun run test -- src/test/purchase/po/candidates/components/candidates-card.test.tsx src/test/purchase/po/components/index.test.tsx
```
Expected: FAIL — `candidates-card.test.tsx` fails a TypeScript prop-shape error (`period`/`onPeriodChange` don't exist on `PurchaseOrderCandidatesCard`'s current props) and/or the "queries with the given period" and "picking a month calls onPeriodChange" tests fail at runtime; `index.test.tsx`'s two new tests fail because the candidates card doesn't yet read from `table`.

- [ ] **Step 4: Implement the controlled component**

Replace the full contents of `apps/web/src/features/purchase/po/candidates/components/candidates-card.tsx` with:

```tsx
import { useQuery } from "@tanstack/react-query";
import { candidatesQueries } from "../candidates.queries";
import { RmCandidatesList } from "./candidates-list";
import { MonthPicker } from "@/components/ui/form/month-picker";
import { usePermissions } from "@/features/auth/use.permissions";
import { poPermission, type PurchaseOrderCategory } from "../../po-permissions";

const config: Record<PurchaseOrderCategory, {
    query: typeof candidatesQueries.fragrance;
}> = {
    FRAGRANCE: { query: candidatesQueries.fragrance },
    IMPORT: { query: candidatesQueries.generalImport },
    LOCAL: { query: candidatesQueries.generalLocal },
};

export function PurchaseOrderCandidatesCard({
    category,
    period,
    onPeriodChange,
}: {
    category: PurchaseOrderCategory;
    period: { month: number; year: number } | undefined;
    onPeriodChange: (month: number, year: number) => void;
}) {
    const item = config[category];
    const query = useQuery(item.query(period ?? {}));
    const readPermission = poPermission(category, "read");
    const { has } = usePermissions();

    if (!has(readPermission)) return null;

    return (
        <RmCandidatesList
            scope={category}
            title="Kandidat RM Work Order"
            subtitle="RM dengan Work Order disetujui pada periode terpilih yang dapat ditambahkan ke Draft kategori ini."
            headerAction={
                <MonthPicker
                    value={period}
                    onChange={(v) => onPeriodChange(v.month, v.year)}
                    placeholder="Pilih bulan"
                    className="w-40 shrink-0"
                />
            }
            data={query.data}
            isLoading={query.isLoading}
            isError={query.isError}
            refetch={query.refetch}
            readPerm={readPermission}
            createPerm={poPermission(category, "write")}
            detailPerm={readPermission}
        />
    );
}
```

- [ ] **Step 5: Wire `PurchaseOrderListPage` to pass the shared period**

In `apps/web/src/features/purchase/po/components/index.tsx`, replace lines 130-132:

```tsx
            {mode === "draft" && category !== undefined && (
                <PurchaseOrderCandidatesCard category={category} />
            )}
```

with:

```tsx
            {mode === "draft" && category !== undefined && (
                <PurchaseOrderCandidatesCard
                    category={category}
                    period={
                        table.poMonth !== undefined && table.poYear !== undefined
                            ? { month: table.poMonth, year: table.poYear }
                            : undefined
                    }
                    onPeriodChange={table.setPoPeriod}
                />
            )}
```

- [ ] **Step 6: Run both test files, confirm they pass**

Run:
```bash
cd apps/web && bun run test -- src/test/purchase/po/candidates/components/candidates-card.test.tsx src/test/purchase/po/components/index.test.tsx
```
Expected: PASS — all tests in both files green, including the two new tests added to each.

- [ ] **Step 7: Typecheck and commit**

Run:
```bash
cd apps/web && bun run check
```
Expected: PASS (no type errors — this confirms the atomic-commit constraint above is satisfied).

Then commit both source files and both test files together:
```bash
git add apps/web/src/features/purchase/po/candidates/components/candidates-card.tsx \
        apps/web/src/features/purchase/po/components/index.tsx \
        apps/web/src/test/purchase/po/candidates/components/candidates-card.test.tsx \
        apps/web/src/test/purchase/po/components/index.test.tsx
git commit -m "feat(purchase): unify PO draft candidates and list month filter"
```

---

## Self-Review

**Spec coverage:**
- "Keep both `MonthPicker` UI controls where they are" — satisfied: neither picker's location/JSX position changed, only `candidates-card.tsx`'s data source.
- "`PurchaseOrderCandidatesCard` props gain `period`/`onPeriodChange`; internal `useState` removed" — satisfied in Step 4.
- "`PurchaseOrderListPage` passes `period`/`onPeriodChange` from `table`" — satisfied in Step 5.
- "No change to `candidatesQueries`, `poQueries.list`, or any shared schema" — satisfied; neither file touched.
- "Default behavior: left unset by default" — satisfied; `period` starts `undefined` (routeSearch has no `po_month`/`po_year` until the user picks one), `item.query(period ?? {})` matches the backend's existing `now`-fallback, and the "queries with the given period" test proves the value (not just an internal default) drives the request.
- "Update `candidates-card.test.tsx` to exercise controlled props" — satisfied in Step 1.
- "Manual check: changing month in either picker updates both lists to the same period" — covered by the automated Step 2 tests (`patchSearchMock` assertion + both-pickers-show-same-label assertion), which is a stronger, regression-proof substitute for a manual check.

**Placeholder scan:** No TBD/TODO, no "add error handling" style steps, no repeat-by-reference — every step above has complete, runnable code.

**Type consistency:** `period: { month: number; year: number } | undefined` and `onPeriodChange: (month: number, year: number) => void` in `candidates-card.tsx` match `table.poMonth: number | undefined`, `table.poYear: number | undefined`, and `table.setPoPeriod: (month: number | null, year: number | null) => void` in `use.po.ts:86-88` — `setPoPeriod` is assignable to `onPeriodChange` because a function accepting `number | null` params is a valid substitute for one accepting `number` params (contravariance). `item.query(period ?? {})` matches `QueryPurchaseRmCandidateDTO = { month?: number; year?: number }` in `packages/shared/src/purchase/po/candidates.schema.ts:4-8`.
