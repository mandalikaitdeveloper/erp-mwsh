# Purchase Draft Standalone Page Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Memindahkan daftar PO berstatus DRAFT dari filter di `/purchase/po` ke halaman mandiri `/purchase/draft`, tanpa menduplikasi kode tabel/filter/kartu.

**Architecture:** `PurchaseOrderListPage` dan `usePurchaseOrderTableState` menerima satu prop `mode: "open" | "draft"`. Mode menentukan scope query (`open_only: true` vs `status: "DRAFT"`), teks halaman, dan apakah RM candidates card + tombol "Buat PO" + field filter Status dirender. Route baru `app/(application)/purchase/draft/index.tsx` mengunci `status: "DRAFT"` di `validateSearch`. Backend, shared schema, dan RBAC tidak disentuh.

**Tech Stack:** TanStack Start (file-based routing), TanStack Query, React 19, Vitest + React Testing Library, Bun.

**Spec:** `docs/superpowers/specs/2026-08-18-purchase-draft-page-design.md`

---

## File Structure

| File | Aksi | Tanggung jawab |
|------|------|----------------|
| `apps/web/src/features/purchase/po/use.po.ts` | Modify | Tambah tipe `PurchaseOrderListMode`; `usePurchaseOrderTableState` menerima `mode` dan menghasilkan `queryParams` sesuai scope; `PurchaseOrderTableState` mengekspos `mode` |
| `apps/web/src/features/purchase/po/components/po-filter-dialog.tsx` | Modify | Buang opsi `DRAFT` dari `STATUS_OPTIONS`; render field Status hanya saat `table.mode === "open"` |
| `apps/web/src/features/purchase/po/components/po-filters.tsx` | Modify | Teks scope mengikuti `table.mode` |
| `apps/web/src/features/purchase/po/components/index.tsx` | Modify | `PurchaseOrderListPage({ mode })`; konstanta `LIST_COPY`; render kondisional candidates card + tombol Buat PO |
| `apps/web/src/app/(application)/purchase/po/index.tsx` | Modify | Render `<PurchaseOrderListPage mode="open" />` |
| `apps/web/src/app/(application)/purchase/draft/index.tsx` | Create | Route baru, `validateSearch` mengunci `status: "DRAFT"` |
| `apps/web/src/components/layout/sidebar.config.ts` | Modify | Item sidebar "Purchase Draft" |
| `apps/web/src/test/purchase/po/use.po.test.tsx` | Modify | Test scope `queryParams` per mode |
| `apps/web/src/test/purchase/po/components/po-filters.test.tsx` | Modify | Test visibilitas field Status per mode + opsi DRAFT hilang |
| `apps/web/src/test/purchase/po/components/index.test.tsx` | Modify | Test render kondisional candidates card + tombol Buat PO |

Urutan task mengikuti arah layer: hooks → dialog → filters → page → route → sidebar. Setiap task punya test sendiri dan di-commit terpisah.

---

## Task 1: Tipe mode + scope query di table state

**Files:**
- Modify: `apps/web/src/features/purchase/po/use.po.ts:73-150`
- Test: `apps/web/src/test/purchase/po/use.po.test.tsx`

- [ ] **Step 1: Tulis test yang gagal**

Tambahkan blok berikut di akhir `apps/web/src/test/purchase/po/use.po.test.tsx` (setelah `describe("useActionPurchaseOrder", ...)` yang berakhir di baris 168):

```tsx
describe("usePurchaseOrderTableState scope", () => {
    test("mode open scopes the query to open POs only", () => {
        const { result } = renderHook(
            () => usePurchaseOrderTableState({ mode: "open", searchValues: {}, onPatch: vi.fn() }),
            { wrapper },
        );
        expect(result.current.mode).toBe("open");
        expect(result.current.queryParams.open_only).toBe(true);
        expect(result.current.queryParams.status).toBeUndefined();
    });

    test("mode draft scopes the query to DRAFT and drops open_only", () => {
        const { result } = renderHook(
            () => usePurchaseOrderTableState({ mode: "draft", searchValues: {}, onPatch: vi.fn() }),
            { wrapper },
        );
        expect(result.current.mode).toBe("draft");
        expect(result.current.queryParams.status).toBe("DRAFT");
        expect(result.current.queryParams.open_only).toBeUndefined();
    });

    test("mode draft ignores a status supplied through the URL search", () => {
        const { result } = renderHook(
            () =>
                usePurchaseOrderTableState({
                    mode: "draft",
                    searchValues: { status: "ORDERED" },
                    onPatch: vi.fn(),
                }),
            { wrapper },
        );
        expect(result.current.queryParams.status).toBe("DRAFT");
    });
});
```

Tambahkan `usePurchaseOrderTableState` ke daftar import yang sudah ada di baris 34-40, sehingga menjadi:

```tsx
import {
    useActionPurchaseOrder,
    useFormPurchaseOrder,
    usePurchaseOpenByRm,
    usePurchaseOrder,
    usePurchaseOrderDetail,
    usePurchaseOrderTableState,
} from "@/features/purchase/po/use.po";
```

- [ ] **Step 2: Jalankan test, pastikan gagal**

Run: `bun run --cwd apps/web test src/test/purchase/po/use.po.test.tsx`
Expected: FAIL — TypeScript/runtime error karena `usePurchaseOrderTableState` belum menerima properti `mode` dan `result.current.mode` `undefined`.

- [ ] **Step 3: Tambah tipe mode dan field `mode` pada state**

Di `apps/web/src/features/purchase/po/use.po.ts`, tepat sebelum `export type PurchaseOrderTableState = {` (baris 73), sisipkan:

```ts
/** Scope halaman daftar PO. UI-only — bukan bagian wire contract. */
export type PurchaseOrderListMode = "open" | "draft";
```

Lalu di dalam `export type PurchaseOrderTableState = {`, tambahkan baris pertama:

```ts
    mode: PurchaseOrderListMode;
```

- [ ] **Step 4: Terima `mode` di hook dan bentuk `queryParams` sesuai scope**

Ganti signature `usePurchaseOrderTableState` (baris 104-108) menjadi:

```ts
export function usePurchaseOrderTableState(params: {
    mode: PurchaseOrderListMode;
    searchValues: Partial<QueryPurchaseOrderDTO>;
    onPatch: (next: Partial<QueryPurchaseOrderDTO>) => void;
}): PurchaseOrderTableState {
    const { mode, searchValues, onPatch } = params;
```

Tambahkan `mode,` sebagai properti pertama pada objek yang di-`return` (tepat sebelum `search: searchValues.search ?? "",` di baris 118):

```ts
    return {
        mode,
        search: searchValues.search ?? "",
```

Ganti blok `queryParams` (baris 141-148) menjadi:

```ts
        queryParams: {
            ...searchValues,
            page,
            take,
            // Scope halaman dipaksa di sini, bukan dari URL: mode draft selalu
            // status=DRAFT tanpa open_only, mode open selalu open_only tanpa
            // memaksa status (user masih bisa memilih RECEIVED/CANCELLED).
            ...(mode === "draft"
                ? { status: "DRAFT" as const, open_only: undefined }
                : { open_only: true }),
            sort_by: searchValues.sort_by ?? "po_date",
            sort_order: searchValues.sort_order ?? "desc",
        },
```

- [ ] **Step 5: Jalankan test, pastikan lulus**

Run: `bun run --cwd apps/web test src/test/purchase/po/use.po.test.tsx`
Expected: PASS — semua test di file itu hijau, termasuk 3 test baru.

- [ ] **Step 6: Commit**

```bash
git add apps/web/src/features/purchase/po/use.po.ts apps/web/src/test/purchase/po/use.po.test.tsx
git commit -m "feat(web): scope PO table state by list mode"
```

---

## Task 2: Filter dialog — buang opsi DRAFT, sembunyikan field Status di mode draft

**Files:**
- Modify: `apps/web/src/features/purchase/po/components/po-filter-dialog.tsx:22-30,128-143`
- Test: `apps/web/src/test/purchase/po/components/po-filters.test.tsx`

- [ ] **Step 1: Tulis test yang gagal**

Di `apps/web/src/test/purchase/po/components/po-filters.test.tsx`, tambahkan `mode: "open",` sebagai properti pertama di dalam objek yang dikembalikan `buildTable` (baris 53-54), sehingga menjadi:

```tsx
function buildTable(overrides: Partial<PurchaseOrderTableState> = {}): PurchaseOrderTableState {
    return {
        mode: "open",
        search: "",
```

Lalu tambahkan dua test baru sebelum `});` penutup `describe` di baris 152:

```tsx
    test("status options exclude DRAFT in open mode", () => {
        render(<PurchaseOrderFilters table={buildTable()} />, { wrapper });
        openFilterDialog();
        const statusSelect = screen.getByRole("combobox", { name: /semua status/i });
        const values = Array.from(statusSelect.querySelectorAll("option")).map((o) => o.value);
        expect(values).not.toContain("DRAFT");
        expect(values).toContain("ORDERED");
        expect(values).toContain("RECEIVED");
        expect(values).toContain("CANCELLED");
    });

    test("status field is not rendered at all in draft mode", () => {
        render(<PurchaseOrderFilters table={buildTable({ mode: "draft" })} />, { wrapper });
        openFilterDialog();
        expect(screen.queryByRole("combobox", { name: /semua status/i })).toBeNull();
    });
```

- [ ] **Step 2: Jalankan test, pastikan gagal**

Run: `bun run --cwd apps/web test src/test/purchase/po/components/po-filters.test.tsx`
Expected: FAIL — test "status options exclude DRAFT" gagal karena `values` masih berisi `"DRAFT"`; test "draft mode" gagal karena combobox status masih ditemukan.

- [ ] **Step 3: Buang DRAFT dari daftar opsi**

Di `apps/web/src/features/purchase/po/components/po-filter-dialog.tsx`, ganti baris 30:

```tsx
const STATUS_OPTIONS = PURCHASE_ORDER_STATUS.map((status) => ({ value: status, label: STATUS_LABELS[status] }));
```

menjadi:

```tsx
// DRAFT punya halamannya sendiri (/purchase/draft), jadi tidak lagi bisa
// dipilih dari filter halaman PO open.
const STATUS_OPTIONS = PURCHASE_ORDER_STATUS.filter((status) => status !== "DRAFT").map((status) => ({
    value: status,
    label: STATUS_LABELS[status],
}));
```

- [ ] **Step 4: Render field Status hanya di mode open**

Masih di file yang sama, bungkus blok field Status (baris 129-143) dengan kondisi mode. Ganti:

```tsx
                    <div className="flex flex-col gap-1.5">
                        <label className="uppercase text-[10px] font-extrabold text-muted-foreground">
                            Status
                        </label>
                        <SelectFilter
                            placeholder="Semua status"
                            className="h-9 text-xs font-bold w-full"
                            value={draft.status ?? null}
                            onChange={(val) =>
                                setDraft({ ...draft, status: val as PurchaseOrderTableState["status"] })
                            }
                            onReset={() => setDraft({ ...draft, status: undefined })}
                            options={STATUS_OPTIONS}
                        />
                    </div>
```

menjadi:

```tsx
                    {table.mode === "open" && (
                        <div className="flex flex-col gap-1.5">
                            <label className="uppercase text-[10px] font-extrabold text-muted-foreground">
                                Status
                            </label>
                            <SelectFilter
                                placeholder="Semua status"
                                className="h-9 text-xs font-bold w-full"
                                value={draft.status ?? null}
                                onChange={(val) =>
                                    setDraft({ ...draft, status: val as PurchaseOrderTableState["status"] })
                                }
                                onReset={() => setDraft({ ...draft, status: undefined })}
                                options={STATUS_OPTIONS}
                            />
                        </div>
                    )}
```

Bentuk `FilterDraft` dan `applyFilters` sengaja tidak diubah — di mode draft `draft.status` tetap `undefined` dan `usePurchaseOrderTableState` menimpanya dengan `"DRAFT"`, jadi tipe tetap satu untuk kedua mode.

- [ ] **Step 5: Sesuaikan hitungan badge filter aktif**

Masih di file yang sama, ganti blok `activeCount` (baris 82-87) menjadi:

```tsx
    const activeCount = [
        table.mode === "open" ? table.status : undefined,
        table.supplierSlug,
        table.poMonth,
        table.poYear,
    ].filter((v) => v !== undefined && v !== null).length;
```

Tanpa ini, `status: "DRAFT"` yang selalu ada di mode draft akan membuat badge filter menampilkan "1" padahal user belum memfilter apa pun.

- [ ] **Step 6: Jalankan test, pastikan lulus**

Run: `bun run --cwd apps/web test src/test/purchase/po/components/po-filters.test.tsx`
Expected: PASS — 7 test hijau (5 lama + 2 baru).

- [ ] **Step 7: Commit**

```bash
git add apps/web/src/features/purchase/po/components/po-filter-dialog.tsx apps/web/src/test/purchase/po/components/po-filters.test.tsx
git commit -m "feat(web): drop DRAFT from PO status filter and hide it in draft mode"
```

---

## Task 3: Teks scope pada baris filter mengikuti mode

**Files:**
- Modify: `apps/web/src/features/purchase/po/components/po-filters.tsx:23-25`
- Test: `apps/web/src/test/purchase/po/components/po-filters.test.tsx`

- [ ] **Step 1: Tulis test yang gagal**

Tambahkan test berikut di `apps/web/src/test/purchase/po/components/po-filters.test.tsx`, sebelum `});` penutup `describe`:

```tsx
    test("scope label follows the list mode", () => {
        const { unmount } = render(<PurchaseOrderFilters table={buildTable()} />, { wrapper });
        expect(screen.getByText(/hanya po open/i)).toBeDefined();
        unmount();

        render(<PurchaseOrderFilters table={buildTable({ mode: "draft" })} />, { wrapper });
        expect(screen.getByText(/hanya draft/i)).toBeDefined();
        expect(screen.queryByText(/hanya po open/i)).toBeNull();
    });
```

- [ ] **Step 2: Jalankan test, pastikan gagal**

Run: `bun run --cwd apps/web test src/test/purchase/po/components/po-filters.test.tsx -t "scope label"`
Expected: FAIL — teks "Hanya draft" tidak ditemukan karena label masih hardcode "Hanya PO open".

- [ ] **Step 3: Buat label mengikuti mode**

Di `apps/web/src/features/purchase/po/components/po-filters.tsx`, ganti elemen `<p>` (baris 23-25):

```tsx
            <p className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">
                Hanya PO open (Ordered / Sebagian)
            </p>
```

menjadi:

```tsx
            <p className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">
                {table.mode === "draft" ? "Hanya draft" : "Hanya PO open (Ordered / Sebagian)"}
            </p>
```

Ganti juga `placeholder` dan `aria-label` input pencarian (baris 15 dan 18) agar tidak menyebut "Purchase Order" di halaman draft:

```tsx
                        placeholder={table.mode === "draft" ? "Cari draft / RM..." : "Cari nomor / RM..."}
                        value={table.search}
                        onChange={(e) => table.setSearch(e.target.value)}
                        aria-label={table.mode === "draft" ? "Cari Draft Purchase Order" : "Cari Purchase Order"}
```

- [ ] **Step 4: Jalankan test, pastikan lulus**

Run: `bun run --cwd apps/web test src/test/purchase/po/components/po-filters.test.tsx`
Expected: PASS — 8 test hijau. Test lama "keeps search inline and hides the Open PO toggle" masih lulus karena `buildTable()` default `mode: "open"`.

- [ ] **Step 5: Commit**

```bash
git add apps/web/src/features/purchase/po/components/po-filters.tsx apps/web/src/test/purchase/po/components/po-filters.test.tsx
git commit -m "feat(web): scope PO filter labels by list mode"
```

---

## Task 4: `PurchaseOrderListPage` menerima prop `mode`

**Files:**
- Modify: `apps/web/src/features/purchase/po/components/index.tsx:26-38,56-97`
- Test: `apps/web/src/test/purchase/po/components/index.test.tsx`

- [ ] **Step 1: Tulis test yang gagal**

Di `apps/web/src/test/purchase/po/components/index.test.tsx`, ganti fungsi `renderList` (baris 52-59) supaya menerima mode:

```tsx
function renderList(mode: "open" | "draft" = "open") {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    return render(
        <QueryClientProvider client={qc}>
            <PurchaseOrderListPage mode={mode} />
        </QueryClientProvider>,
    );
}
```

Ganti test "renders the RM order candidates card above the PO list" (baris 86-93) menjadi versi mode-aware, lalu tambahkan dua test baru. Ganti blok itu dengan:

```tsx
    test("renders the RM order candidates card on the draft page", async () => {
        listMock.mockResolvedValue({ items: [], total: 0, page: 1, take: 25, query: {} });
        apiFetchMock.mockResolvedValueOnce([]);
        renderList("draft");

        expect(await screen.findByText(/RM Perlu Diorder Bulan Ini/i)).toBeDefined();
        expect(await screen.findByText(/Tidak ada RM yang perlu di-order/i)).toBeDefined();
    });

    test("hides the RM candidates card and create button on the open PO page", async () => {
        listMock.mockResolvedValue({ items: [], total: 0, page: 1, take: 25, query: {} });
        renderList("open");

        expect(await screen.findByText(/belum ada/i)).toBeDefined();
        expect(screen.queryByText(/RM Perlu Diorder Bulan Ini/i)).toBeNull();
        expect(screen.queryByRole("button", { name: /buat po/i })).toBeNull();
    });

    test("draft page uses its own heading and empty state", async () => {
        listMock.mockResolvedValue({ items: [], total: 0, page: 1, take: 25, query: {} });
        renderList("draft");

        expect(await screen.findByRole("heading", { name: /purchase draft/i })).toBeDefined();
        expect(screen.getByText(/belum ada draft/i)).toBeDefined();
        expect(screen.getByRole("button", { name: /buat po/i })).toBeDefined();
    });
```

Dua test lama yang mengharapkan tombol "Buat PO" di mode default harus dipindah ke mode draft. Ganti pemanggilan `renderList()` menjadi `renderList("draft")` di dalam test "keeps page controls visible when the PO list is empty" (baris 78) dan "shows the create action for users holding purchase:po:create" (baris 114). Pada test pertama, ganti juga ekspektasi heading di baris 81 menjadi:

```tsx
        expect(screen.getByRole("heading", { name: /purchase draft/i })).toBeDefined();
```

- [ ] **Step 2: Jalankan test, pastikan gagal**

Run: `bun run --cwd apps/web test src/test/purchase/po/components/index.test.tsx`
Expected: FAIL — `PurchaseOrderListPage` belum menerima prop `mode`, sehingga heading "Purchase Draft" dan penyembunyian candidates card tidak terjadi.

- [ ] **Step 3: Tambah konstanta copy per mode**

Di `apps/web/src/features/purchase/po/components/index.tsx`, tepat setelah blok re-export di baris 24 (`export { PurchaseOrderEditPage } from "./po-edit-lazy";`), sisipkan:

```tsx
const LIST_COPY = {
    open: {
        pageTitle: "Purchase Order",
        heading: "Purchase Order",
        subheading: "Kelola komitmen pembelian ke supplier.",
        emptyTitle: "Belum ada Purchase Order",
        emptyHint: "PO akan muncul di sini setelah draft di-order.",
    },
    draft: {
        pageTitle: "Purchase Draft",
        heading: "Purchase Draft",
        subheading: "Susun draft PO sebelum dikirim ke supplier.",
        emptyTitle: "Belum ada draft",
        emptyHint: "Buat draft PO baru atau sesuaikan filter.",
    },
} as const satisfies Record<PurchaseOrderListMode, {
    pageTitle: string;
    heading: string;
    subheading: string;
    emptyTitle: string;
    emptyHint: string;
}>;
```

Tambahkan `PurchaseOrderListMode` ke import tipe yang sudah ada di baris 18:

```tsx
import type { PurchaseOrderListMode, PurchaseOrderTableState } from "../use.po";
```

- [ ] **Step 4: Buat empty state menerima teks**

Ganti `PurchaseOrderEmptyState` (baris 26-38) menjadi:

```tsx
export function PurchaseOrderEmptyState({
    title = "Belum ada Purchase Order",
    hint = "Buat PO baru atau sesuaikan filter.",
}: {
    title?: string;
    hint?: string;
} = {}) {
    return (
        <div className="flex flex-col items-center justify-center gap-3 px-4 py-16 text-center">
            <div className="rounded-md bg-primary/10 p-3 ring-1 ring-primary/20">
                <FileText className="size-6 text-primary" aria-hidden />
            </div>
            <div className="space-y-1">
                <p className="text-sm font-bold text-foreground">{title}</p>
                <p className="text-xs text-muted-foreground">{hint}</p>
            </div>
        </div>
    );
}
```

- [ ] **Step 5: Terima `mode` di halaman dan pakai di seluruh render**

Ganti isi `PurchaseOrderListPage` (baris 56-97) — bagian dari deklarasi fungsi sampai penutup blok header — menjadi:

```tsx
export function PurchaseOrderListPage({ mode }: { mode: PurchaseOrderListMode }) {
    const copy = LIST_COPY[mode];
    usePageTitle(copy.pageTitle);
    const navigate = useNavigate();
    const searchValues = useSearch({ strict: false }) as QueryPurchaseOrderDTO;
    const table = usePurchaseOrderTableState({
        mode,
        searchValues,
        onPatch: (next) => {
            void navigate({ search: (current) => QueryPurchaseOrderSchema.parse({ ...current, ...next }) });
        },
    });
    const { data, meta, isLoading, isError, isFetching, refetch } = usePurchaseOrderQuery(table.queryParams);
    const { has } = usePermissions();
    const canCreate = has(PERMISSIONS.purchase.poCreate) && mode === "draft";
    const [createOpen, setCreateOpen] = useState(false);

    const rows = useMemo(() => (data ?? []) as ResponsePurchaseOrderListRowDTO[], [data]);
    const total = meta?.total ?? 0;

    return (
        <div className="flex w-full flex-col gap-5">
            <div className="flex flex-col gap-1 md:flex-row md:items-center md:justify-between">
                <div>
                    <h1 className="text-2xl font-bold tracking-tight bg-linear-to-r from-primary to-primary/60 bg-clip-text text-transparent uppercase">
                        {copy.heading}
                    </h1>
                    <p className="text-sm text-muted-foreground font-medium">
                        {copy.subheading}
                    </p>
                </div>
                {canCreate && (
                    <PurchaseOrderDrawerButton open={createOpen} onOpenChange={setCreateOpen}>
                        <Plus className="mr-1.5 h-4 w-4" aria-hidden />
                        Buat PO
                    </PurchaseOrderDrawerButton>
                )}
            </div>
```

Perhatikan `useNavigate()` dan `useSearch({ strict: false })` tanpa `from` — komponen ini kini dipakai oleh dua route, sehingga route id tidak bisa lagi jadi literal tunggal.

- [ ] **Step 6: Render candidates card dan empty state sesuai mode**

Masih di fungsi yang sama, ganti baris `<RmOrderCandidatesCard />` (baris 93) menjadi:

```tsx
            {mode === "draft" && <RmOrderCandidatesCard />}
```

dan ganti `<PurchaseOrderEmptyState />` (baris 105) menjadi:

```tsx
                        <PurchaseOrderEmptyState title={copy.emptyTitle} hint={copy.emptyHint} />
```

- [ ] **Step 7: Jalankan test, pastikan lulus**

Run: `bun run --cwd apps/web test src/test/purchase/po/components/index.test.tsx`
Expected: PASS — 10 test hijau.

- [ ] **Step 8: Commit**

```bash
git add apps/web/src/features/purchase/po/components/index.tsx apps/web/src/test/purchase/po/components/index.test.tsx
git commit -m "feat(web): parameterize PO list page by mode"
```

---

## Task 5: Route `/purchase/draft` + sesuaikan route `/purchase/po`

**Files:**
- Create: `apps/web/src/app/(application)/purchase/draft/index.tsx`
- Modify: `apps/web/src/app/(application)/purchase/po/index.tsx:22`

- [ ] **Step 1: Sesuaikan route PO agar mengoper mode open**

Di `apps/web/src/app/(application)/purchase/po/index.tsx`, ganti baris 22:

```tsx
    component: PurchaseOrderListPage,
```

menjadi:

```tsx
    component: () => <PurchaseOrderListPage mode="open" />,
```

- [ ] **Step 2: Buat route draft**

Buat `apps/web/src/app/(application)/purchase/draft/index.tsx` dengan isi:

```tsx
import { createFileRoute } from "@tanstack/react-router";
import { QueryPurchaseOrderSchema } from "@erp/shared/purchase/po/po.schema";
import { poQueries } from "@/features/purchase/po/po.queries";
import { PurchaseOrderListPage } from "@/features/purchase/po/components";
import { requirePermission } from "@/features/auth/require-permission";
import { PERMISSIONS } from "@/shared/permissions";

export const Route = createFileRoute("/(application)/purchase/draft/")({
    validateSearch: (search) =>
        QueryPurchaseOrderSchema.parse({
            page: 1,
            take: 25,
            sort_by: "po_date",
            sort_order: "desc",
            ...search,
            // Scope halaman dipaksa terakhir: `?status=ORDERED` di URL tidak
            // bisa membuat halaman draft menampilkan PO non-draft.
            status: "DRAFT",
        }),
    loaderDeps: ({ search }) => ({ search }),
    beforeLoad: ({ context }) => requirePermission(context.store, PERMISSIONS.purchase.poRead),
    loader: ({ context, deps }) =>
        context.queryClient.ensureQueryData(poQueries.list(deps.search)),
    component: () => <PurchaseOrderListPage mode="draft" />,
});
```

- [ ] **Step 3: Regenerasi route tree dan typecheck**

Route tree (`apps/web/src/routeTree.gen.ts`) di-generate plugin TanStack Start saat dev server / build berjalan.

Run: `bun run --cwd apps/web build`
Expected: build sukses, dan `git status` menunjukkan `apps/web/src/routeTree.gen.ts` termodifikasi berisi entri `/(application)/purchase/draft/`.

Verifikasi: `rg -n "purchase/draft" apps/web/src/routeTree.gen.ts`
Expected: minimal satu baris cocok.

- [ ] **Step 4: Typecheck**

Run: `bun run --cwd apps/web typecheck`
Expected: keluar tanpa error.

- [ ] **Step 5: Commit**

```bash
git add apps/web/src/app/\(application\)/purchase/draft/index.tsx apps/web/src/app/\(application\)/purchase/po/index.tsx apps/web/src/routeTree.gen.ts
git commit -m "feat(web): add standalone Purchase Draft route"
```

---

## Task 6: Item sidebar "Purchase Draft"

**Files:**
- Modify: `apps/web/src/components/layout/sidebar.config.ts:14,316-323`

- [ ] **Step 1: Tambah ikon ke import lucide**

Di `apps/web/src/components/layout/sidebar.config.ts`, tambahkan `FileEdit,` ke daftar import ikon `lucide-react` yang sudah ada (di dekat baris 14 tempat `ClipboardList` berada), menjaga urutan alfabet yang dipakai file itu.

- [ ] **Step 2: Tambah item sidebar**

Ganti blok `items` pada grup Purchase (baris 316-323):

```ts
        items: [
          {
            title: "Purchase Order",
            url: "/purchase/po",
            icon: ClipboardList,
            perm: PERMISSIONS.purchase.poRead,
          },
        ],
```

menjadi:

```ts
        items: [
          {
            title: "Purchase Order",
            url: "/purchase/po",
            icon: ClipboardList,
            perm: PERMISSIONS.purchase.poRead,
          },
          {
            title: "Purchase Draft",
            url: "/purchase/draft",
            icon: FileEdit,
            perm: PERMISSIONS.purchase.poRead,
          },
        ],
```

- [ ] **Step 3: Verifikasi tidak ada regresi tipe atau konvensi**

Run: `bun run --cwd apps/web typecheck`
Expected: keluar tanpa error.

- [ ] **Step 4: Commit**

```bash
git add apps/web/src/components/layout/sidebar.config.ts
git commit -m "feat(web): add Purchase Draft sidebar entry"
```

---

## Task 7: Gate menyeluruh

**Files:** tidak ada perubahan kode; hanya verifikasi.

- [ ] **Step 1: Jalankan seluruh test frontend**

Run: `bun run --cwd apps/web test`
Expected: seluruh suite PASS. Jika ada test purchase lain yang merender `PurchaseOrderListPage` tanpa prop `mode` atau membangun `PurchaseOrderTableState` tanpa field `mode`, perbaiki dengan menambahkan `mode="open"` / `mode: "open"` supaya perilakunya sama seperti sebelum perubahan.

- [ ] **Step 2: Jalankan gate frontend**

Run: `bun run --cwd apps/web gate`
Expected: `check:conventions`, `check:arch`, `typecheck`, dan test non-arch semuanya lulus.

- [ ] **Step 3: Verifikasi manual di dev server**

Run: `bun run --cwd apps/web dev`

Periksa di browser:
1. `/purchase/draft` — heading "Purchase Draft", RM candidates card tampil, tombol "Buat PO" tampil, dialog filter **tanpa** field Status, hanya baris berstatus Draft.
2. `/purchase/po` — heading "Purchase Order", **tanpa** RM candidates card dan **tanpa** tombol "Buat PO", dialog filter punya field Status tanpa opsi Draft.
3. `/purchase/draft?status=ORDERED` — tetap menampilkan draft saja.
4. Sidebar menampilkan dua item Purchase, keduanya menyorot dengan benar saat aktif.

Hentikan dev server setelah selesai.

- [ ] **Step 4: Commit sisa perubahan bila ada**

Jika Step 1 memaksa perbaikan test lain:

```bash
git add apps/web/src/test
git commit -m "test(web): align PO list tests with list mode prop"
```

Jika tidak ada perubahan, lewati langkah ini.

---

## Catatan penutup

- Backend, `packages/shared`, dan permission tidak disentuh sama sekali di seluruh plan ini — kalau sebuah task terasa perlu mengubahnya, berhenti dan tanyakan; itu tanda ada asumsi yang meleset dari spec.
- Bookmark lama `/purchase/po?status=DRAFT` tetap berfungsi di level API tapi tidak lagi bisa dibentuk dari UI. Tidak ada redirect yang dibuat; ini keputusan sadar (spec §7).
