# Integration Outlet Stock Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Tambah `GET /api/integration/v1/outlets/{code}/stock`: client integrasi mengirim code outlet dan menerima stok FG outlet itu saat ini.

**Architecture:** Kontrak baru di `@erp/shared/integration/outlet-stock`, scope baru `integration:outlet-stock:read`, dan modul BE `modules/integration/outlet-stock/` di bawah router Integration API yang sudah ada (auth API key, rate limit per client). Service membaca stok as-of bulan berjalan UTC dari `fg_stocks` dengan raw SQL dalam satu read transaction `RepeatableRead`. OpenAPI dan halaman dokumentasi admin di ERP web ikut diperbarui.

**Tech Stack:** Bun, Hono, Prisma 7 + PostgreSQL, Zod 4, bun test (api/shared), Vitest (web), TanStack Start + React 19 + shadcn.

**Spec:** `docs/superpowers/specs/2026-10-16-integration-outlet-stock-design.md` (spec review r6 APPROVED pada `8e59af27`).
**GitHub:** milestone "Integration API — Outlet Stock" (#2); issue BE #116, issue FE #117.

---

## Execution Context
- Execution mode: `1` (FULL EXECUTION; dipilih user 2026-10-16)
- Executor: `orchestrated-pipeline`
- Transport: `orca` (dipilih user; Orca run `run_d5d447066a59`, coordinator `term_ed92c33a-2ccf-4751-95ac-0b8e0739934c`)
- BE executor: `claude:opus` (diganti user 2026-10-16 setelah P1: "BE lanjutkan dengan Claude Opus, Codex untuk review saja"). P1 (Tasks 2–5) dikerjakan `codex:gpt-6-luna`. Worker Codex P2 BE (`ctx_7f31c39aa611`) dihentikan sebelum commit Task 6; file setengah jadi dibackup di scratchpad coordinator lalu dihapus dari tree.
- FE executor: `agy:default` (Orca agent id `antigravity`, model dari config AGY). User memilih "AGY + skip-permissions"; smoke test `orca` lulus tanpa prompt izin, jadi `--dangerously-skip-permissions` tidak dipakai. Flag itu tetap disetujui user hanya untuk fallback baris `cli` AGY.
- Reviewer: `codex:gpt-6-luna` (`codex exec -s read-only`; dikonfirmasi user)
- Review cap: 5 (dikonfirmasi user)
- Readiness: Antigravity via `orca` lulus (dispatch `ctx_96edf4ebcc2b`, 2026-10-16). Codex via `orca` gagal di `agent_readiness` karena prompt update 0.162.1 → 0.163.0 (dispatch `ctx_e3e31b99133e`); user meng-update Codex, lalu smoke test diulang sebelum P1.
- Base: `main` @ `787097ed`; branch `feature/outlet-stock-integration`; worktree `/Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/Stock_outlet_api`.
- Contract commit: `45f58bbe` (Task 5; Task 2 `4c8c4171`, Task 3 `66078fd5`, Task 4 `955b0bd6`).

## Test slots

Diisi coordinator saat readiness, sebelum P1.

| Owner | PostgreSQL | Redis db | Command scope | Handle / PID | Released |
|---|---|---|---|---|---|
| BE executor | `flamboyan_test` @ localhost:5432 (`apps/api/.env.test`, disalin dari checkout utama di Task 0) | 2 | `packages/shared` tests, `apps/api` tests | | |
| Coordinator (P4) | sama dengan BE, setelah BE settle | sama | root gate | | |

FE executor tidak memakai PostgreSQL/Redis.

## Global Constraints

- Semua wire schema di `packages/shared/src/integration/**`. File `*.schema.ts` di `apps/api` hanya `export * from "@erp/shared/..."` (R005/CS1). Setiap export `XSchema` punya `export type XDTO` (R005 checker). Helper yang bukan schema kontrak tidak boleh bernama `*Schema`.
- Dilarang `z.coerce.*` (R009/F007). Query number memakai `zQueryNumber`; tanggal respons memakai `zDate`.
- Tanpa `any`, `as any`, `Record<string, any>`, bare `Function` (R001/F001). Tipe baris raw SQL eksplisit.
- Hanya `*.service.ts` mengimpor `config/prisma` (D1). Modul integrasi tidak mengimpor `application/outlet/stock/stock.service.ts` (S1). `src/lib/**` tidak mengimpor `src/modules/**` (B1).
- Controller memakai `sendSuccess` (R004). Route `export default` (R006). Endpoint hanya GET: R002, R003, R007 N/A.
- Raw SQL: tagged template berparameter, `Prisma.join` untuk daftar id, tanpa `$queryRawUnsafe`.
- Status: 200; 400 `INVALID_INPUT` (sanitizer global); 401 `INTEGRATION_UNAUTHORIZED`; 403 `INTEGRATION_CLIENT_SUSPENDED` / `INTEGRATION_FORBIDDEN_SCOPE`; 404 `NOT_FOUND` ("Outlet tidak ditemukan"); 422 `VALIDATION_ERROR`; 429 `RATE_LIMIT_EXCEEDED` / `RATE_LIMIT_BLOCKED`.
- Urutan pemeriksaan: auth → rate limit (keduanya middleware induk di `integration.routes.ts`, tidak dapat diubah dari route) → `requireScope` → validasi param/query → outlet (404) → code FG (422). Request dengan query tidak valid tetap dihitung rate limit.
- Aturan data (spec §6.3): P = hari pertama bulan berjalan UTC; as-of = baris `fg_stocks` terbaru dengan `period_month <= P` per FG di `location_id = outlet.id`; FG `deleted_at IS NULL`; tanpa `fg_codes` hanya qty > 0 dengan keyset `fg_slug`; dengan `fg_codes` semua FG yang diminta dalam satu respons, `qty` default 0, `updated_at` null, `next_cursor` null; `fg_codes` bersama `take` atau `cursor` → 422 (U7).
- Pesan 422 code FG tidak dikenal: `details = [{ code: "custom", path: ["fg_codes"], message: "FG code tidak dikenal: <code1>, <code2>" }]`, urutan input.
- Lookup outlet, resolusi code FG, `items`, dan `last_updated_at` dibaca dalam satu `prisma.$transaction(async (tx) => …, { isolationLevel: RepeatableRead })` tanpa write (plan review r1 F1).
- Respons tidak berisi `id`, `fg_id`, `location_id`, `period_month`, `qty_before`, `updated_by`.
- FE: hanya shadcn `components/ui/` (DS-N01–N04), tanpa native control, light-only. Komponen ≤ 400 baris (F003 advisory).
- Testing policy: BE, shared, dan logika FE (parser) memakai TDD RED → GREEN. Halaman dokumentasi memakai verifikasi browser + screenshot.
- Teks dokumentasi, OpenAPI, UI, dan komentar mengikuti ASD-STE100 (`docs/conventions/writing-standard.md`): kalimat deskriptif ≤ 25 kata. Test OpenAPI memeriksa batas ini.
- Commit: Conventional Commits, akhiri dengan `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. Jangan `--no-verify`.

## Review Focus

1. `fg_codes` dengan urutan input berbeda dari urutan slug → satu respons berisi semua FG, urut slug (Task 6).
2. Baris stok bulan depan, baris lokasi lain (warehouse), dan FG terhapus tidak pernah masuk (Task 6).
3. Koreksi baris bulan lama saat bulan baru sudah punya baris → `qty`, `updated_at`, `last_updated_at` tidak berubah (Task 6).
4. Client yang hanya punya `integration:catalog:read` → 403 di endpoint stok; client stok-saja tetap ditolak di katalog (Task 6).
5. Halaman dokumentasi admin: endpoint katalog tampil seperti sebelumnya; endpoint stok menampilkan path param, field envelope, dan scope yang benar (Task 9–10).

## Ownership

| Owner | May write |
|---|---|
| Coordinator | `docs/product-context.md`, plan ini, `docs/superpowers/reviews/**` kecuali file security evidence |
| BE executor (Task 2–8) | `packages/shared/src/integration/**`, `apps/api/src/lib/integration-openapi.ts`, `apps/api/src/test/integration/openapi.test.ts`, `docs/integration/openapi.v1.json`, `docs/integration/README.md`, `apps/api/src/modules/integration/**`, `apps/api/src/test/integration/outlet-stock.routes.test.ts`, `docs/superpowers/reviews/2026-10-16-integration-outlet-stock-be-security-evidence.md`. Pengecualian Task 2 saja: satu baris di `apps/web/src/features/integration-client/integration-client.labels.ts` (lihat Task 2) |
| FE executor (Task 9–11) | `apps/web/src/features/integration-client/**`, `apps/web/src/test/integration-client/integration-docs.test.ts`, `docs/superpowers/reviews/2026-10-16-integration-outlet-stock-fe-security-evidence.md`, `docs/superpowers/reviews/assets/2026-10-16-integration-outlet-stock/**` |

---

## Phase 0 — Baseline

### Task 0: Baseline evidence

**Files:** tidak ada perubahan.

**REQUIRED SKILL:** `verification-before-completion`

**Verification:** semua perintah di bawah exit 0; hasil dicatat di Verification ledger.

- [ ] **Step 1: Pastikan env test ada di worktree**

Run: `ls apps/api/.env.test`
Expected: file ada. Bila tidak ada, salin dari checkout utama (`/Users/mandalika/Documents/Mandalika/ERP-FLAMBOYAN/apps/api/.env.test`), lalu periksa bahwa `DATABASE_URL` mengarah ke database test (`flamboyan_test`) sebelum runner apa pun. Bila target berbeda, stop.

- [ ] **Step 2: Baseline shared**

Run: `cd packages/shared && bun test src/integration`
Expected: PASS.

- [ ] **Step 3: Baseline api (integrasi)**

Run: `cd apps/api && NODE_ENV=test bun test --serial --timeout 60000 src/test/integration/`
Expected: PASS.

- [ ] **Step 4: Baseline web (dokumentasi integrasi)**

Run: `cd apps/web && bunx vitest run src/test/integration-client/`
Expected: PASS.

---

## Phase 1 — Database gate dan product context

### Task 1: Catat no-change database dan perbarui product context

**Owner:** coordinator.

**Files:**
- Modify: `docs/product-context.md:83-88`
- Modify: plan ini (Verification ledger)

**REQUIRED SKILL:** `backend-database` (inspeksi model, tanpa perubahan)

**Verification:** `grep -n "stok outlet saat ini" docs/product-context.md` → satu baris; `git diff --stat apps/api/prisma` → kosong.

- [ ] **Step 1: Catat inspeksi model**

Tulis di Verification ledger: `FGStock` (`fg_id`, `location_id`, `period_month`, `qty`, `updated_at`; index `[period_month, location_id, fg_id]`), `Outlet.code` unique, `FinishGood.code` unique. Tidak ada kolom, index, atau migration baru (spec §7.3).

- [ ] **Step 2: Perbarui product context**

Ganti blok Integration API v1 di `docs/product-context.md` dengan:

```markdown
- Integration API v1 (server-to-server, API key per client dengan scope) di
  `/api/integration/v1`: katalog finished goods dan outlet read-only (full dan
  incremental sync), stok outlet saat ini read-only per code outlet (scope
  `integration:outlet-stock:read`), serta admin client/key di
  `/api/app/integration-clients`. Kontrak consumer: `docs/integration/`. Stok
  berasal dari `fg_stocks` dan berubah hanya saat import atau adjust stok FG;
  stok ini tidak live. Capability ini tidak mencakup penerimaan transaksi
  penjualan, stok real-time, reservasi, HRIS, IP allowlist, atau webhook.
```

- [ ] **Step 3: Commit**

```bash
git add docs/product-context.md docs/superpowers/plans/2026-10-16-integration-outlet-stock.md
git commit -m "docs(product): add outlet stock to integration API capability

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

## Phase 2 — Shared contract gate (serial, BE executor)

### Task 2: Scope registry dan label scope

**Files:**
- Modify: `packages/shared/src/integration/scope.ts:4`
- Modify: `packages/shared/src/integration/scope.test.ts`
- Modify: `apps/web/src/features/integration-client/integration-client.labels.ts:5-7` (pengecualian ownership: tanpa label, typecheck `apps/web` gagal di pre-commit karena `Record<IntegrationScopeDTO, …>`)

**REQUIRED SKILL:** `backend-schema-dto`, `backend-type-safety`, `rbac-permissions`

**Verification:** `cd packages/shared && bun test src/integration/scope.test.ts` → PASS; `cd apps/web && bun run typecheck` → exit 0.

- [ ] **Step 1: Tulis test yang gagal**

Ganti isi `packages/shared/src/integration/scope.test.ts`:

```ts
import { expect, test } from "bun:test";
import { INTEGRATION_SCOPES, IntegrationScopeSchema, isIntegrationScope } from "./scope.js";

test("registry lists the catalog and outlet stock read scopes", () => {
  expect(INTEGRATION_SCOPES).toEqual(["integration:catalog:read", "integration:outlet-stock:read"]);
});

test("schema and guard reject unknown or user permission keys", () => {
  expect(IntegrationScopeSchema.safeParse("integration:catalog:read").success).toBe(true);
  expect(IntegrationScopeSchema.safeParse("integration:outlet-stock:read").success).toBe(true);
  expect(IntegrationScopeSchema.safeParse("system:integration:read").success).toBe(false);
  expect(IntegrationScopeSchema.safeParse("outlet:stock:read").success).toBe(false);
  expect(isIntegrationScope("integration:outlet-stock:read")).toBe(true);
  expect(isIntegrationScope("integration:sales:write")).toBe(false);
});
```

- [ ] **Step 2: Jalankan test, pastikan gagal**

Run: `cd packages/shared && bun test src/integration/scope.test.ts`
Expected: FAIL pada `toEqual` (registry hanya punya satu scope).

- [ ] **Step 3: Implementasi**

`packages/shared/src/integration/scope.ts` baris 4:

```ts
export const INTEGRATION_SCOPES = ["integration:catalog:read", "integration:outlet-stock:read"] as const;
```

`apps/web/src/features/integration-client/integration-client.labels.ts`:

```ts
export const INTEGRATION_SCOPE_LABELS: Record<IntegrationScopeDTO, { label: string; description: string }> = {
    "integration:catalog:read": { label: "Katalog (baca)", description: "Baca katalog finished goods dan outlet" },
    "integration:outlet-stock:read": { label: "Stok outlet (baca)", description: "Baca stok finished goods saat ini per outlet" },
};
```

- [ ] **Step 4: Jalankan test dan typecheck**

Run: `cd packages/shared && bun test src/integration/scope.test.ts && cd ../../apps/web && bun run typecheck`
Expected: PASS, exit 0.

- [ ] **Step 5: Commit**

```bash
git add packages/shared/src/integration/scope.ts packages/shared/src/integration/scope.test.ts apps/web/src/features/integration-client/integration-client.labels.ts
git commit -m "feat(shared): add integration outlet stock read scope

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

### Task 3: Helper daftar code bersama

**Files:**
- Modify: `packages/shared/src/integration/catalog/catalog.schema.ts:53-59`
- Modify: `packages/shared/src/integration/catalog/catalog.schema.test.ts`

**REQUIRED SKILL:** `backend-schema-dto`, `backend-type-safety`

**Verification:** `cd packages/shared && bun test src/integration/catalog && bun run check:conventions` → PASS, exit 0.

- [ ] **Step 1: Tulis test yang gagal**

Tambah di akhir `catalog.schema.test.ts`, dan tambah `integrationCodeList` ke import baris 2:

```ts
test("integrationCodeList names its field in every message (spec A14)", () => {
  const list = integrationCodeList("fg_codes");
  expect(list.parse(" A , B ")).toEqual(["A", "B"]);
  expect(list.safeParse("A,A").error?.issues[0]?.message).toBe("fg_codes tidak boleh duplikat");
  expect(list.safeParse(" , ").error?.issues[0]?.message).toBe("fg_codes minimal 1");
  expect(list.safeParse(Array.from({ length: 101 }, (_, i) => `C${i}`).join(",")).error?.issues[0]?.message).toBe("fg_codes maksimal 100");
  expect(list.safeParse("x".repeat(1901)).error?.issues[0]?.message).toBe("fg_codes maksimal 1900 karakter total");
});

test("catalog codes keeps its messages after the helper extraction", () => {
  expect(QueryIntegrationCatalogSchema.safeParse({ codes: "A,A" }).error?.issues[0]?.message).toBe("codes tidak boleh duplikat");
});
```

- [ ] **Step 2: Jalankan test, pastikan gagal**

Run: `cd packages/shared && bun test src/integration/catalog/catalog.schema.test.ts`
Expected: FAIL — `integrationCodeList` bukan export.

- [ ] **Step 3: Implementasi**

Di `catalog.schema.ts`, tambah helper sebelum `QueryIntegrationCatalogSchema`:

```ts
// Daftar code dipisah koma (1–100, unik), dipakai codes katalog dan fg_codes stok outlet.
// Total ≤ 1900 karakter: sanitizer global menolak query param > 2000 karakter dengan 400 tak terdokumentasi (review I1).
export const integrationCodeList = (field: string) =>
  z.string().max(1900, `${field} maksimal 1900 karakter total`)
    .transform((raw) => raw.split(",").map((code) => code.trim()).filter(Boolean))
    .pipe(z.array(z.string().max(100)).min(1, `${field} minimal 1`).max(100, `${field} maksimal 100`)
      .refine((codes) => new Set(codes).size === codes.length, `${field} tidak boleh duplikat`));
```

Ganti field `codes` di `QueryIntegrationCatalogSchema` (hapus dua baris komentar lama dan definisi inline):

```ts
  // Kebutuhan Ecommerce: ambil beberapa SKU sekaligus.
  codes: integrationCodeList("codes").optional(),
```

- [ ] **Step 4: Jalankan test dan checker**

Run: `cd packages/shared && bun test src/integration/catalog && bun run check:conventions`
Expected: PASS (semua test katalog lama tetap lulus), exit 0.

- [ ] **Step 5: Commit**

```bash
git add packages/shared/src/integration/catalog/catalog.schema.ts packages/shared/src/integration/catalog/catalog.schema.test.ts
git commit -m "refactor(shared): extract integration code list helper

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

### Task 4: Schema stok outlet

**Files:**
- Create: `packages/shared/src/integration/outlet-stock/outlet-stock.schema.ts`
- Create: `packages/shared/src/integration/outlet-stock/outlet-stock.schema.test.ts`

**REQUIRED SKILL:** `backend-schema-dto`, `backend-type-safety`

**Verification:** `cd packages/shared && bun test src/integration/outlet-stock && bun run check` → PASS, exit 0.

- [ ] **Step 1: Tulis test yang gagal**

`packages/shared/src/integration/outlet-stock/outlet-stock.schema.test.ts`:

```ts
import { expect, test } from "bun:test";
import { encodeIntegrationCatalogCursor } from "../catalog/catalog.schema.js";
import {
  ParamIntegrationOutletStockSchema, QueryIntegrationOutletStockSchema, ResponseIntegrationOutletStockSchema,
} from "./outlet-stock.schema.js";

const Q = QueryIntegrationOutletStockSchema;

test("outlet code is trimmed and limited to 1–50 characters", () => {
  expect(ParamIntegrationOutletStockSchema.parse({ code: " KMG " })).toEqual({ code: "KMG" });
  expect(ParamIntegrationOutletStockSchema.safeParse({ code: " " }).success).toBe(false);
  expect(ParamIntegrationOutletStockSchema.safeParse({ code: "x".repeat(51) }).success).toBe(false);
});

test("query without fg_codes accepts take 1–500 and a full cursor", () => {
  const cursor = encodeIntegrationCatalogCursor({ mode: "full", slug: "edp-rose-30ml" });
  expect(Q.parse({})).toEqual({});
  expect(Q.parse({ take: "2", cursor })).toEqual({ take: 2, cursor: { mode: "full", slug: "edp-rose-30ml" } });
  expect(Q.safeParse({ take: "0" }).success).toBe(false);
  expect(Q.safeParse({ take: "501" }).success).toBe(false);
});

test("incremental and broken cursors are rejected", () => {
  const inc = encodeIntegrationCatalogCursor({ mode: "incremental", updated_at: new Date(), slug: "a" });
  expect(Q.safeParse({ cursor: inc }).success).toBe(false);
  expect(Q.safeParse({ cursor: "not-a-cursor" }).success).toBe(false);
});

test("fg_codes is a trimmed unique list and rejects take or cursor (spec U7)", () => {
  expect(Q.parse({ fg_codes: "FG-002, FG-001" })).toEqual({ fg_codes: ["FG-002", "FG-001"] });
  expect(Q.safeParse({ fg_codes: "FG-001,FG-001" }).success).toBe(false);
  const withTake = Q.safeParse({ fg_codes: "FG-001", take: "10" });
  expect(withTake.error?.issues.map((issue) => issue.path.join("."))).toEqual(["take"]);
  const cursor = encodeIntegrationCatalogCursor({ mode: "full", slug: "a" });
  const withCursor = Q.safeParse({ fg_codes: "FG-001", cursor });
  expect(withCursor.error?.issues.map((issue) => issue.path.join("."))).toEqual(["cursor"]);
});

test("fg_codes total length: 1900 passes, 1901 fails with the field name", () => {
  // 20 item: 19 × 94 karakter + 1 item yang panjangnya diatur + 19 koma.
  const list = (total: number) => {
    const items = Array.from({ length: 20 }, (_, i) => String(i).padStart(2, "0").padEnd(94, "X"));
    items[19] = items[19]!.padEnd(94 + total - 1899, "X");
    return items.join(",");
  };
  expect(list(1900).length).toBe(1900);
  expect(Q.safeParse({ fg_codes: list(1900) }).success).toBe(true);
  expect(list(1901).length).toBe(1901);
  expect(Q.safeParse({ fg_codes: list(1901) }).error?.issues[0]?.message).toBe("fg_codes maksimal 1900 karakter total");
});

test("unknown query keys are rejected", () => {
  expect(Q.safeParse({ codes: "FG-001" }).success).toBe(false);
  expect(Q.safeParse({ period_month: "2026-10" }).success).toBe(false);
});

const response = {
  outlet: { slug: "outlet-kemang", code: "KMG", name: "Outlet Kemang", type: "RETAIL" },
  items: [
    { fg_slug: "tuberose-50ml", fg_code: "FG-001", fg_name: "Tuberose 50ml", qty: 12, updated_at: "2026-10-03T02:10:00.000Z" },
    { fg_slug: "vetiver-50ml", fg_code: "FG-002", fg_name: "Vetiver 50ml", qty: 0, updated_at: null },
  ],
  last_updated_at: "2026-10-03T02:10:00.000Z",
  next_cursor: null,
  server_time: "2026-10-16T08:00:00.000Z",
};

test("response is strict and excludes internal fields", () => {
  expect(ResponseIntegrationOutletStockSchema.safeParse(response).success).toBe(true);
  expect(ResponseIntegrationOutletStockSchema.safeParse({ ...response, period_month: "2026-10" }).success).toBe(false);
  expect(ResponseIntegrationOutletStockSchema.safeParse({ ...response, outlet: { ...response.outlet, id: "uuid" } }).success).toBe(false);
  const item = { ...response.items[0]!, fg_id: "uuid" };
  expect(ResponseIntegrationOutletStockSchema.safeParse({ ...response, items: [item] }).success).toBe(false);
  expect(ResponseIntegrationOutletStockSchema.safeParse({ ...response, items: [{ ...response.items[0]!, qty: 1.5 }] }).success).toBe(false);
});
```

- [ ] **Step 2: Jalankan test, pastikan gagal**

Run: `cd packages/shared && bun test src/integration/outlet-stock`
Expected: FAIL — modul `./outlet-stock.schema.js` tidak ada.

- [ ] **Step 3: Implementasi**

`packages/shared/src/integration/outlet-stock/outlet-stock.schema.ts`:

```ts
import { z } from "zod";
import { zDate, zQueryNumber } from "../../lib/boundary.js";
import { IntegrationCatalogCursorSchema, integrationCodeList } from "../catalog/catalog.schema.js";
import { ResponseIntegrationOutletSchema } from "../catalog/outlet/outlet.schema.js";

// Default take tanpa fg_codes. Dengan fg_codes, endpoint tidak memakai paging (spec U7).
export const INTEGRATION_OUTLET_STOCK_DEFAULT_TAKE = 100;

export const ParamIntegrationOutletStockSchema = z.object({
  code: z.string().trim().min(1, "code outlet wajib diisi").max(50, "code outlet maksimal 50 karakter"),
}).strict();
export type ParamIntegrationOutletStockDTO = z.infer<typeof ParamIntegrationOutletStockSchema>;

export const QueryIntegrationOutletStockSchema = z.object({
  fg_codes: integrationCodeList("fg_codes").optional(),
  take: zQueryNumber.pipe(z.number().int().min(1).max(500)).optional(),
  cursor: IntegrationCatalogCursorSchema.optional(),
}).strict().superRefine((query, ctx) => {
  if (query.cursor && query.cursor.mode !== "full") {
    ctx.addIssue({ code: "custom", path: ["cursor"], message: "cursor tidak valid untuk endpoint stok" });
  }
  if (query.fg_codes && query.take !== undefined) {
    ctx.addIssue({ code: "custom", path: ["take"], message: "take tidak boleh dipakai bersama fg_codes" });
  }
  if (query.fg_codes && query.cursor) {
    ctx.addIssue({ code: "custom", path: ["cursor"], message: "cursor tidak boleh dipakai bersama fg_codes" });
  }
});
export type QueryIntegrationOutletStockDTO = z.infer<typeof QueryIntegrationOutletStockSchema>;

// Identitas outlet di respons stok: subset katalog outlet, tanpa id (spec §6.2).
export const ResponseIntegrationOutletStockOutletSchema = ResponseIntegrationOutletSchema.pick({
  slug: true, code: true, name: true, type: true,
}).strict();
export type ResponseIntegrationOutletStockOutletDTO = z.infer<typeof ResponseIntegrationOutletStockOutletSchema>;

export const ResponseIntegrationOutletStockItemSchema = z.object({
  fg_slug: z.string(),
  fg_code: z.string(),
  fg_name: z.string(),
  qty: z.number().int(),
  // null = ERP tidak punya baris as-of untuk FG ini di outlet ini (hanya terjadi dengan fg_codes).
  updated_at: zDate.nullable(),
}).strict();
export type ResponseIntegrationOutletStockItemDTO = z.infer<typeof ResponseIntegrationOutletStockItemSchema>;

export const ResponseIntegrationOutletStockSchema = z.object({
  outlet: ResponseIntegrationOutletStockOutletSchema,
  items: z.array(ResponseIntegrationOutletStockItemSchema),
  last_updated_at: zDate.nullable(),
  next_cursor: z.string().nullable(),
  server_time: zDate,
}).strict();
export type ResponseIntegrationOutletStockDTO = z.infer<typeof ResponseIntegrationOutletStockSchema>;
```

- [ ] **Step 4: Jalankan test dan check**

Run: `cd packages/shared && bun test src/integration && bun run check`
Expected: PASS, exit 0 (R005: setiap `*Schema` punya `*DTO`).

- [ ] **Step 5: Commit**

```bash
git add packages/shared/src/integration/outlet-stock/
git commit -m "feat(shared): add integration outlet stock contract

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

### Task 5: OpenAPI untuk endpoint stok

**Files:**
- Modify: `apps/api/src/lib/integration-openapi.ts`
- Modify: `apps/api/src/test/integration/openapi.test.ts`
- Regenerate: `docs/integration/openapi.v1.json`

**REQUIRED SKILL:** `backend-schema-dto`, `backend-type-safety`

**Verification:** `cd apps/api && NODE_ENV=test bun test --timeout 60000 src/test/integration/openapi.test.ts` → PASS; `cd apps/api && bun run typecheck` → exit 0.

- [ ] **Step 1: Tulis test yang gagal**

Di `apps/api/src/test/integration/openapi.test.ts`:

1. Ganti judul dan ekspektasi path pada test kedua:

```ts
test("document is OpenAPI 3.1 with the catalog and outlet stock operations behind bearer auth", () => {
    const doc = buildIntegrationOpenApi();
    const params = doc.paths["/catalog/finished-goods"].get.parameters.map((param) => param.name);
    expect(params).toEqual(["updated_since", "cursor", "take", "codes", "search"]);
    expect(doc.openapi).toBe("3.1.0");
    expect(Object.keys(doc.paths).sort()).toEqual(["/catalog/finished-goods", "/catalog/outlets", "/outlets/{code}/stock"]);
    expect(doc.components.securitySchemes.apiKey).toMatchObject({ type: "http", scheme: "bearer" });
    expect(doc.security).toEqual([{ apiKey: [] }]);
});
```

2. Pada test deskripsi field, ganti daftar schema:

```ts
    for (const name of ["IntegrationFG", "IntegrationOutlet", "IntegrationOutletStockItem", "IntegrationOutletStockOutlet"]) {
```

3. Tambah test baru di akhir file:

```ts
test("outlet stock operation documents path code, fg_codes rules, 404, and the data envelope", () => {
    const doc = buildIntegrationOpenApi();
    const op = doc.paths["/outlets/{code}/stock"].get;
    expect(op.operationId).toBe("getOutletStock");
    expect(op.tags).toEqual(["outlet-stock"]);
    expect(op.parameters.map((param) => [param.name, param.in, param.required])).toEqual([
        ["code", "path", true], ["fg_codes", "query", false], ["take", "query", false], ["cursor", "query", false],
    ]);
    expect(Object.keys(op.responses)).toEqual(["200", "400", "401", "403", "404", "422", "429"]);
    expect(op.responses["404"].description).toContain("NOT_FOUND");
    type DataNode = { required?: string[]; properties: Record<string, { $ref?: string; items?: unknown }> };
    const data = op.responses["200"].content["application/json"].schema.properties.data as DataNode;
    expect(data.required).toEqual(["outlet", "items", "last_updated_at", "next_cursor", "server_time"]);
    expect(data.properties.items.items).toEqual({ $ref: "#/components/schemas/IntegrationOutletStockItem" });
    expect(data.properties.outlet.$ref).toBe("#/components/schemas/IntegrationOutletStockOutlet");
    const item = doc.components.schemas.IntegrationOutletStockItem as { additionalProperties?: boolean; properties?: Record<string, unknown> };
    expect(item.additionalProperties).toBe(false);
    expect(Object.keys(item.properties ?? {})).toEqual(["fg_slug", "fg_code", "fg_name", "qty", "updated_at"]);
    expect(JSON.stringify(doc.components.schemas.Error)).toContain("NOT_FOUND");
});

test("outlet code is documented as editable, not as a fixed value (spec A9)", () => {
    const outlet = buildIntegrationOpenApi().components.schemas.IntegrationOutlet as { properties?: Record<string, { description?: string }> };
    expect(outlet.properties?.code?.description).toContain("dapat mengubah");
});
```

- [ ] **Step 2: Jalankan test, pastikan gagal**

Run: `cd apps/api && NODE_ENV=test bun test --timeout 60000 src/test/integration/openapi.test.ts`
Expected: FAIL — path `/outlets/{code}/stock` tidak ada.

- [ ] **Step 3: Implementasi generator**

Di `apps/api/src/lib/integration-openapi.ts`:

a. Tambah import:

```ts
import {
    ResponseIntegrationOutletStockItemSchema, ResponseIntegrationOutletStockOutletSchema,
} from "@erp/shared/integration/outlet-stock/outlet-stock.schema";
```

b. Di `FIELD_DESCRIPTIONS`, ganti `code` milik `IntegrationOutlet` dan tambah dua entry:

```ts
    IntegrationOutlet: {
        ...COMMON_FIELDS,
        code: "Kode outlet. Admin ERP dapat mengubah nilai ini. Pakai slug sebagai kunci tetap.",
        type: "Tipe outlet.",
        phone: "Nomor telepon outlet. Null bila nomor tidak ada.",
        address: "Alamat outlet. Null bila alamat tidak ada.",
        latitude: "Koordinat lintang. Null bila koordinat tidak ada.",
        longitude: "Koordinat bujur. Null bila koordinat tidak ada.",
    },
    IntegrationOutletStockOutlet: {
        slug: "ID stabil outlet. Nilai tidak berubah bila nama atau code berubah.",
        code: "Code outlet saat ini.",
        name: "Nama outlet.",
        type: "Tipe outlet.",
    },
    IntegrationOutletStockItem: {
        fg_slug: "ID stabil finished goods. Nilai sama dengan slug di katalog finished goods.",
        fg_code: "Kode SKU finished goods. Nilai tidak berubah.",
        fg_name: "Nama finished goods.",
        qty: "Stok saat ini. Nilai 0 atau kurang berarti stok tidak tersedia.",
        updated_at: "Waktu tulis terakhir pada data stok yang menentukan qty. Null bila ERP tidak punya data stok FG ini di outlet ini.",
    },
```

c. Ganti blok `errorResponse` dan `operation` dengan versi yang memakai teks error bersama (urutan key respons katalog tetap `200, 400, 401, 403, 422, 429`):

```ts
const errorResponse = (description: string) => ({ description, content: { "application/json": { schema: ref("Error") } } });

const ERROR_400 = errorResponse("INVALID_INPUT. Satu query param lebih dari 2000 karakter atau berisi null byte. Sanitizer global menolak request sebelum validasi schema. Response tidak berisi details.");
const ERROR_401 = errorResponse("INTEGRATION_UNAUTHORIZED. Key tidak ada, salah format, tidak dikenal, sudah di-revoke, atau sudah kedaluwarsa.");
const ERROR_403 = errorResponse("INTEGRATION_CLIENT_SUSPENDED: admin menangguhkan client. INTEGRATION_FORBIDDEN_SCOPE: client tidak punya scope untuk endpoint ini.");
const ERROR_429 = { ...errorResponse("RATE_LIMIT_EXCEEDED: client atau IP melewati batas request. RATE_LIMIT_BLOCKED: ERP memblokir IP sementara karena IP terus melewati batas global. Tunggu sesuai header Retry-After (detik), lalu ulangi request."), headers: { "Retry-After": { schema: { type: "integer" } } } };

const successResponse = (data: JsonSchema) => ({
    description: "OK",
    content: {
        "application/json": {
            schema: {
                type: "object", additionalProperties: false, required: ["status", "data"],
                properties: { status: { const: "success" }, data },
            },
        },
    },
});

const operation = (operationId: string, summary: string, item: string) => ({
    operationId,
    summary,
    tags: ["catalog"],
    parameters: PARAMETERS,
    responses: {
        "200": successResponse(pageSchema(item)),
        "400": ERROR_400,
        "401": ERROR_401,
        "403": ERROR_403,
        "422": errorResponse("VALIDATION_ERROR. Query tidak valid. Lihat details untuk field yang salah."),
        "429": ERROR_429,
    },
});

const OUTLET_STOCK_PARAMETERS = [
    { name: "code", in: "path", required: true, description: "Code outlet. Ambil nilai terbaru dari katalog outlet. URL-encode karakter khusus.", schema: { type: "string", minLength: 1, maxLength: 50 } },
    { name: "fg_codes", in: "query", required: false, description: "Daftar code FG, dipisah koma. Isi 1–100 code yang unik. Panjang total maksimal 1900 karakter. ERP mengirim semua FG ini dalam satu response, termasuk FG dengan qty 0.", schema: { type: "string", maxLength: 1900 } },
    { name: "take", in: "query", required: false, description: "Jumlah item per halaman. Jangan kirim bersama fg_codes.", schema: { type: "integer", minimum: 1, maximum: 500, default: 100 } },
    { name: "cursor", in: "query", required: false, description: "Isi dengan next_cursor dari halaman sebelumnya. Jangan kirim bersama fg_codes.", schema: { type: "string" } },
];

const outletStockData = {
    type: "object", additionalProperties: false,
    required: ["outlet", "items", "last_updated_at", "next_cursor", "server_time"],
    description: "Stok saat ini di satu outlet. Tanpa fg_codes, ERP mengirim FG dengan qty lebih dari 0, urut fg_slug. Dengan fg_codes, ERP mengirim semua FG yang diminta dalam satu response.",
    properties: {
        outlet: { ...ref("IntegrationOutletStockOutlet"), description: "Outlet dari code di path." },
        items: { type: "array", items: ref("IntegrationOutletStockItem"), description: "Stok per finished goods, urut fg_slug." },
        last_updated_at: { type: ["string", "null"], format: "date-time", description: "Nilai updated_at terbesar dari semua data stok saat ini di outlet ini. Null bila outlet belum punya data stok." },
        next_cursor: { type: ["string", "null"], description: "Cursor untuk halaman berikutnya. Bila null, halaman ini adalah halaman terakhir. Nilai selalu null bila request memakai fg_codes." },
        server_time: { type: "string", format: "date-time", description: "Waktu server saat ERP memproses request." },
    },
};

const outletStockOperation = {
    operationId: "getOutletStock",
    summary: "Stok outlet saat ini",
    description: "Stok finished goods saat ini di satu outlet. Stok berubah saat admin ERP melakukan import stok FG atau adjust stok manual. Penjualan di outlet tidak mengubah stok ERP. Koreksi ke bulan lama tidak mengubah stok saat ini bila bulan yang lebih baru sudah punya data.",
    tags: ["outlet-stock"],
    parameters: OUTLET_STOCK_PARAMETERS,
    responses: {
        "200": successResponse(outletStockData),
        "400": ERROR_400,
        "401": ERROR_401,
        "403": ERROR_403,
        "404": errorResponse("NOT_FOUND. Code outlet tidak ada, atau ERP sudah menghapus outlet itu."),
        "422": errorResponse("VALIDATION_ERROR. Param atau query tidak valid, atau fg_codes berisi code yang tidak dikenal. Lihat details."),
        "429": ERROR_429,
    },
};
```

d. Di `buildIntegrationOpenApi`, tambah path dan schema, dan tambah `NOT_FOUND` ke daftar kode error:

```ts
    paths: {
        "/catalog/finished-goods": { get: operation("listCatalogFinishedGoods", "Katalog finished goods", "IntegrationFG") },
        "/catalog/outlets": { get: operation("listCatalogOutlets", "Katalog outlet", "IntegrationOutlet") },
        "/outlets/{code}/stock": { get: outletStockOperation },
    },
```

```ts
            IntegrationOutletStockOutlet: withFieldDescriptions("IntegrationOutletStockOutlet", toSchema(ResponseIntegrationOutletStockOutletSchema)),
            IntegrationOutletStockItem: withFieldDescriptions("IntegrationOutletStockItem", toSchema(ResponseIntegrationOutletStockItemSchema)),
```

```ts
                    code: { type: "string", description: "Kode error yang stabil: INVALID_INPUT, INTEGRATION_UNAUTHORIZED, INTEGRATION_CLIENT_SUSPENDED, INTEGRATION_FORBIDDEN_SCOPE, NOT_FOUND, VALIDATION_ERROR, RATE_LIMIT_EXCEEDED, RATE_LIMIT_BLOCKED." },
```

- [ ] **Step 4: Generate ulang dokumen dan jalankan test**

Run: `cd apps/api && bun run integration:openapi && NODE_ENV=test bun test --timeout 60000 src/test/integration/openapi.test.ts && bun run typecheck`
Expected: `integration-openapi: wrote .../docs/integration/openapi.v1.json`; semua test PASS (termasuk drift test dan batas 25 kata); typecheck exit 0.

- [ ] **Step 5: Commit (= Contract commit)**

```bash
git add apps/api/src/lib/integration-openapi.ts apps/api/src/test/integration/openapi.test.ts docs/integration/openapi.v1.json
git commit -m "feat(api): document outlet stock endpoint in integration OpenAPI

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

Coordinator mencatat SHA commit ini sebagai **Contract commit** di Execution Context. Setelah itu, track BE (Task 6–8) dan FE (Task 9–11) berjalan paralel dengan file yang disjoint.

---

## Phase 3A — Backend track (BE executor, satu test slot)

### Task 6: Service, controller, route, dan mount endpoint stok

**Files:**
- Create: `apps/api/src/modules/integration/outlet-stock/outlet-stock.schema.ts`
- Create: `apps/api/src/modules/integration/outlet-stock/outlet-stock.service.ts`
- Create: `apps/api/src/modules/integration/outlet-stock/outlet-stock.controller.ts`
- Create: `apps/api/src/modules/integration/outlet-stock/outlet-stock.route.ts`
- Modify: `apps/api/src/modules/integration/integration.routes.ts`
- Test: `apps/api/src/test/integration/outlet-stock.routes.test.ts`

**REQUIRED SKILL:** `backend-dev-flow`, `backend-service`, `backend-controller-routes`, `backend-testing`, `backend-type-safety`, `rbac-permissions`

**Verification:** `cd apps/api && NODE_ENV=test bun test --serial --timeout 60000 src/test/integration/` → PASS; `cd apps/api && bun run gate` → exit 0.

- [ ] **Step 1: Tulis test integration yang gagal**

`apps/api/src/test/integration/outlet-stock.routes.test.ts`:

```ts
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import app from "../../app.js";
import prisma from "../../config/prisma.js";
import { ResponseIntegrationOutletStockSchema } from "@erp/shared/integration/outlet-stock/outlet-stock.schema";
import { flushRedis } from "../setup.js";
import { cleanupIntegrationClients, createIntegrationClientWithKey } from "./integration.fixture.js";

const PREFIX = "itstk-";
// '#' wajib di-URL-encode: membuktikan code outlet dibaca dari path yang sudah di-decode.
const OUTLET_CODE = "ITSTK#1";
const now = new Date();
const month = (offset: number) => new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + offset, 1));
const at = (seconds: number) => new Date(Date.UTC(2026, 0, 1, 0, 0, seconds));
const OTHER_LOCATION = crypto.randomUUID(); // mis. UUID warehouse: location_id tanpa FK

let stockAuth: { Authorization: string } = { Authorization: "" };
let catalogAuth: { Authorization: string } = { Authorization: "" };
let outletId = "";
const fgId: Record<string, string> = {};

type StockBody = {
    data: {
        outlet: { slug: string; code: string; name: string; type: string };
        items: Array<{ fg_slug: string; fg_code: string; qty: number; updated_at: string | null }>;
        last_updated_at: string | null; next_cursor: string | null; server_time: string;
    };
    code?: string; details?: Array<{ path: string[]; message: string }>;
};
const path = (code: string, query = "") => `/api/integration/v1/outlets/${encodeURIComponent(code)}/stock${query ? `?${query}` : ""}`;
const get = async (query = "", code = OUTLET_CODE, headers = stockAuth): Promise<{ status: number; body: StockBody }> => {
    const res = await app.request(path(code, query), { headers });
    return { status: res.status, body: (await res.json()) as StockBody };
};

const cleanup = async () => {
    // fg_stocks ikut terhapus (onDelete: Cascade dari FinishGood).
    await prisma.finishGood.deleteMany({ where: { slug: { startsWith: PREFIX } } });
    await prisma.outlet.deleteMany({ where: { slug: { startsWith: PREFIX } } });
    await cleanupIntegrationClients();
};

const stock = (fg: string, period: Date, qty: number, updated_at: Date, location = outletId) =>
    prisma.fGStock.create({ data: { fg_id: fgId[fg]!, location_id: location, period_month: period, qty, updated_at } });

beforeAll(async () => {
    await cleanup();
    await flushRedis();
    stockAuth = (await createIntegrationClientWithKey({ code: "stock", scopes: ["integration:outlet-stock:read"] })).authHeader;
    catalogAuth = (await createIntegrationClientWithKey({ code: "stockcatalog" })).authHeader;
    outletId = (await prisma.outlet.create({ data: { code: OUTLET_CODE, slug: `${PREFIX}outlet`, name: "IT Stock Outlet" } })).id;
    await prisma.outlet.create({ data: { code: "ITSTK-DEL", slug: `${PREFIX}outlet-del`, name: "IT Stock Outlet deleted", deleted_at: at(1) } });
    for (const key of ["a", "b", "c", "d", "e", "f", "g", "h"]) {
        const fg = await prisma.finishGood.create({
            data: { code: `ITSTK-${key.toUpperCase()}`, slug: `${PREFIX}${key}`, name: `IT Stock ${key}`, deleted_at: key === "d" ? at(1) : null },
        });
        fgId[key] = fg.id;
    }
    await stock("a", month(0), 5, at(1));
    await stock("a", month(0), 100, at(40), OTHER_LOCATION); // lokasi lain dengan FG sama
    await stock("b", month(-1), 7, at(2));                    // bulan ini kosong → pakai bulan lalu
    await stock("c", month(0), 0, at(3));                     // qty 0
    await stock("d", month(0), 3, at(20));                    // FG terhapus
    await stock("e", month(1), 9, at(30));                    // bulan depan saja
    await stock("g", month(0), -2, at(4));                    // qty negatif
    await stock("h", month(-1), 4, at(9));                    // baris lama, bukan as-of
    await stock("h", month(0), 6, at(5));                     // as-of
    // f: tanpa data stok
});
beforeEach(flushRedis);
afterAll(cleanup);

describe("GET /outlets/{code}/stock — access", () => {
    test("missing key is 401; a catalog-only client is 403 INTEGRATION_FORBIDDEN_SCOPE", async () => {
        expect((await app.request(path(OUTLET_CODE))).status).toBe(401);
        const forbidden = await get("", OUTLET_CODE, catalogAuth);
        expect(forbidden.status).toBe(403);
        expect(forbidden.body.code).toBe("INTEGRATION_FORBIDDEN_SCOPE");
    });

    test("a stock-only client cannot read the catalog", async () => {
        const res = await app.request("/api/integration/v1/catalog/outlets", { headers: stockAuth });
        expect(res.status).toBe(403);
    });

    test("unknown and soft-deleted outlet codes are 404 NOT_FOUND", async () => {
        for (const code of ["ITSTK-NOPE", "ITSTK-DEL"]) {
            const res = await get("", code);
            expect(res.status).toBe(404);
            expect(res.body.code).toBe("NOT_FOUND");
        }
    });
});

describe("GET /outlets/{code}/stock — without fg_codes", () => {
    test("returns as-of qty > 0 only, sorted by fg_slug, in the strict contract", async () => {
        const res = await get();
        expect(res.status).toBe(200);
        expect(ResponseIntegrationOutletStockSchema.safeParse(res.body.data).success).toBe(true);
        expect(res.body.data.outlet).toEqual({ slug: `${PREFIX}outlet`, code: OUTLET_CODE, name: "IT Stock Outlet", type: "RETAIL" });
        expect(res.body.data.items.map((i) => [i.fg_slug, i.qty])).toEqual([[`${PREFIX}a`, 5], [`${PREFIX}b`, 7], [`${PREFIX}h`, 6]]);
        expect(res.body.data.next_cursor).toBeNull();
        expect(JSON.stringify(res.body.data)).not.toMatch(/period_month|location_id|"id"|fg_id/);
    });

    test("last_updated_at is the max updated_at of as-of rows of active FG in this outlet", async () => {
        // Kandidat: a at(1), b at(2), c at(3), g at(4), h at(5). Bukan: d (terhapus), e (bulan depan), h lama at(9), lokasi lain at(40).
        expect((await get()).body.data.last_updated_at).toBe(at(5).toISOString());
    });

    test("take=1 walks every item once and ends with next_cursor null", async () => {
        const seen: string[] = [];
        let cursor: string | null = null;
        do {
            const res: { status: number; body: StockBody } = await get(`take=1${cursor ? `&cursor=${cursor}` : ""}`);
            expect(res.status).toBe(200);
            expect(res.body.data.items.length).toBeLessThanOrEqual(1);
            seen.push(...res.body.data.items.map((i) => i.fg_slug));
            cursor = res.body.data.next_cursor;
        } while (cursor);
        expect(seen).toEqual([`${PREFIX}a`, `${PREFIX}b`, `${PREFIX}h`]);
    });

    test("an adjust between two pages changes last_updated_at on the next page", async () => {
        const first = await get("take=1");
        expect(first.body.data.last_updated_at).toBe(at(5).toISOString());
        const row = await prisma.fGStock.findFirstOrThrow({ where: { fg_id: fgId.a!, location_id: outletId, period_month: month(0) } });
        await prisma.fGStock.update({ where: { id: row.id }, data: { qty: 8, updated_at: at(50) } });
        const second = await get(`take=1&cursor=${first.body.data.next_cursor}`);
        expect(second.body.data.last_updated_at).toBe(at(50).toISOString());
        await prisma.fGStock.update({ where: { id: row.id }, data: { qty: 5, updated_at: at(1) } });
    });

    test("a correction to an older month does not change qty, updated_at or last_updated_at (spec A11)", async () => {
        const old = await prisma.fGStock.findFirstOrThrow({ where: { fg_id: fgId.h!, location_id: outletId, period_month: month(-1) } });
        await prisma.fGStock.update({ where: { id: old.id }, data: { qty: 40 } }); // @updatedAt = now()
        const res = await get("fg_codes=ITSTK-H");
        expect(res.body.data.items).toEqual([{ fg_slug: `${PREFIX}h`, fg_code: "ITSTK-H", fg_name: "IT Stock h", qty: 6, updated_at: at(5).toISOString() }]);
        expect(res.body.data.last_updated_at).toBe(at(5).toISOString());
        await prisma.fGStock.update({ where: { id: old.id }, data: { qty: 4, updated_at: at(9) } });
    });
});

describe("GET /outlets/{code}/stock — with fg_codes (spec U5/U7)", () => {
    test("returns every requested FG in one response, sorted by slug, with qty 0 and null updated_at when no data", async () => {
        const res = await get("fg_codes=ITSTK-H,ITSTK-F,ITSTK-C,ITSTK-G,ITSTK-A");
        expect(res.status).toBe(200);
        expect(ResponseIntegrationOutletStockSchema.safeParse(res.body.data).success).toBe(true);
        expect(res.body.data.items.map((i) => [i.fg_code, i.qty, i.updated_at])).toEqual([
            ["ITSTK-A", 5, at(1).toISOString()],
            ["ITSTK-C", 0, at(3).toISOString()],
            ["ITSTK-F", 0, null],
            ["ITSTK-G", -2, at(4).toISOString()],
            ["ITSTK-H", 6, at(5).toISOString()],
        ]);
        expect(res.body.data.next_cursor).toBeNull();
    });

    test("an FG with only a future-month row is returned with qty 0", async () => {
        const res = await get("fg_codes=ITSTK-E");
        expect(res.body.data.items.map((i) => [i.fg_code, i.qty, i.updated_at])).toEqual([["ITSTK-E", 0, null]]);
    });

    test("unknown or deleted FG codes are 422 and named in input order", async () => {
        const res = await get("fg_codes=ITSTK-Z,ITSTK-A,ITSTK-D,ITSTK-Y");
        expect(res.status).toBe(422);
        expect(res.body.code).toBe("VALIDATION_ERROR");
        expect(res.body.details).toEqual([{ code: "custom", path: ["fg_codes"], message: "FG code tidak dikenal: ITSTK-Z, ITSTK-D, ITSTK-Y" }]);
    });

    test("fg_codes with take or cursor is 422", async () => {
        expect((await get("fg_codes=ITSTK-A&take=10")).status).toBe(422);
        const cursor = (await get("take=1")).body.data.next_cursor;
        expect((await get(`fg_codes=ITSTK-A&cursor=${cursor}`)).status).toBe(422);
    });

    test("an unknown outlet is 404 before FG codes are checked", async () => {
        expect((await get("fg_codes=ITSTK-Z", "ITSTK-NOPE")).status).toBe(404);
    });
});
```

- [ ] **Step 2: Jalankan test, pastikan gagal**

Run: `cd apps/api && NODE_ENV=test bun test --serial --timeout 60000 src/test/integration/outlet-stock.routes.test.ts`
Expected: FAIL — route belum ada (404 untuk semua request yang mengharapkan 200/401/403).

- [ ] **Step 3: Re-export schema**

`apps/api/src/modules/integration/outlet-stock/outlet-stock.schema.ts`:

```ts
export * from "@erp/shared/integration/outlet-stock/outlet-stock.schema";
```

- [ ] **Step 4: Service**

`apps/api/src/modules/integration/outlet-stock/outlet-stock.service.ts`:

```ts
import { Prisma } from "@prisma/client";
import { encodeIntegrationCatalogCursor } from "@erp/shared/integration/catalog/catalog.schema";
import prisma from "../../../config/prisma.js";
import { NotFoundError, ValidationError } from "../../../lib/errors.js";
import {
    INTEGRATION_OUTLET_STOCK_DEFAULT_TAKE,
    type QueryIntegrationOutletStockDTO, type ResponseIntegrationOutletStockDTO, type ResponseIntegrationOutletStockItemDTO,
} from "./outlet-stock.schema.js";

type ItemRow = ResponseIntegrationOutletStockItemDTO;
type LastUpdatedRow = { last_updated_at: Date | null };

// "Saat ini" = hari pertama bulan berjalan UTC, sama dengan default view stok outlet (spec A5).
const currentPeriodMonth = (now: Date): Date => new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));

// Code FG tidak dikenal atau terhapus → 422 yang menyebut code dalam urutan input (spec §6.4).
const resolveFgIds = async (tx: Prisma.TransactionClient, codes: string[]): Promise<string[]> => {
    const rows = await tx.finishGood.findMany({ where: { code: { in: codes }, deleted_at: null }, select: { id: true, code: true } });
    const found = new Set(rows.map((row) => row.code));
    const missing = codes.filter((code) => !found.has(code));
    if (missing.length > 0) {
        throw new ValidationError("Validasi gagal", [
            { code: "custom", path: ["fg_codes"], message: `FG code tidak dikenal: ${missing.join(", ")}` },
        ]);
    }
    return rows.map((row) => row.id);
};

const itemsQuery = (outletId: string, period: Date, fgIds: string[] | null, query: QueryIntegrationOutletStockDTO, take: number): Prisma.Sql => {
    if (fgIds) {
        // Semua FG yang diminta dalam satu respons; tanpa baris as-of → qty 0, updated_at null (spec U5/U7).
        return Prisma.sql`
            WITH latest AS (
                SELECT DISTINCT ON (s.fg_id) s.fg_id, s.qty, s.updated_at
                FROM fg_stocks s
                WHERE s.location_id = ${outletId} AND s.period_month <= ${period} AND s.fg_id IN (${Prisma.join(fgIds)})
                ORDER BY s.fg_id, s.period_month DESC
            )
            SELECT f.slug AS fg_slug, f.code AS fg_code, f.name AS fg_name, COALESCE(l.qty, 0)::int AS qty, l.updated_at
            FROM finish_goods f
            LEFT JOIN latest l ON l.fg_id = f.id
            WHERE f.id IN (${Prisma.join(fgIds)})
            ORDER BY f.slug ASC
        `;
    }
    const after = query.cursor ? Prisma.sql`AND f.slug > ${query.cursor.slug}` : Prisma.empty;
    return Prisma.sql`
        WITH latest AS (
            SELECT DISTINCT ON (s.fg_id) s.fg_id, s.qty, s.updated_at
            FROM fg_stocks s
            WHERE s.location_id = ${outletId} AND s.period_month <= ${period}
            ORDER BY s.fg_id, s.period_month DESC
        )
        SELECT f.slug AS fg_slug, f.code AS fg_code, f.name AS fg_name, l.qty, l.updated_at
        FROM latest l
        JOIN finish_goods f ON f.id = l.fg_id AND f.deleted_at IS NULL
        WHERE l.qty > 0 ${after}
        ORDER BY f.slug ASC
        LIMIT ${take + 1}
    `;
};

export const getCurrentStock = async (code: string, query: QueryIntegrationOutletStockDTO): Promise<ResponseIntegrationOutletStockDTO> => {
    const serverTime = new Date();
    const period = currentPeriodMonth(serverTime);
    const take = query.take ?? INTEGRATION_OUTLET_STOCK_DEFAULT_TAKE;

    // Semua bacaan (outlet, FG, stok, last_updated_at) dalam satu snapshot RepeatableRead (spec §7.2, plan review r1 F1).
    // Transaction ini tidak menulis data; error 404/422 di dalamnya hanya mengakhiri transaction baca.
    const { outlet, fgIds, rows, lastUpdated } = await prisma.$transaction(async (tx) => {
        const outlet = await tx.outlet.findFirst({
            where: { code, deleted_at: null },
            select: { id: true, slug: true, code: true, name: true, type: true },
        });
        if (!outlet) throw new NotFoundError("Outlet tidak ditemukan");
        const fgIds = query.fg_codes ? await resolveFgIds(tx, query.fg_codes) : null;
        const rows = await tx.$queryRaw<ItemRow[]>(itemsQuery(outlet.id, period, fgIds, query, take));
        const lastUpdated = await tx.$queryRaw<LastUpdatedRow[]>`
            WITH latest AS (
                SELECT DISTINCT ON (s.fg_id) s.updated_at
                FROM fg_stocks s
                JOIN finish_goods f ON f.id = s.fg_id AND f.deleted_at IS NULL
                WHERE s.location_id = ${outlet.id} AND s.period_month <= ${period}
                ORDER BY s.fg_id, s.period_month DESC
            )
            SELECT MAX(updated_at) AS last_updated_at FROM latest
        `;
        return { outlet, fgIds, rows, lastUpdated };
    }, { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead });

    const items = fgIds ? rows : rows.slice(0, take);
    const last = items.at(-1);
    const next_cursor = !fgIds && rows.length > take && last
        ? encodeIntegrationCatalogCursor({ mode: "full", slug: last.fg_slug })
        : null;

    return {
        outlet: { slug: outlet.slug, code: outlet.code, name: outlet.name, type: outlet.type },
        items,
        last_updated_at: lastUpdated[0]?.last_updated_at ?? null,
        next_cursor,
        server_time: serverTime,
    };
};
```

- [ ] **Step 5: Controller**

`apps/api/src/modules/integration/outlet-stock/outlet-stock.controller.ts`:

```ts
import type { Context } from "hono";
import { sendSuccess } from "../../../lib/api.response.js";
import { getValidated } from "../../../lib/validator.js";
import * as outletStockService from "./outlet-stock.service.js";
import type { ParamIntegrationOutletStockDTO, QueryIntegrationOutletStockDTO } from "./outlet-stock.schema.js";

export const getHandler = async (c: Context) => {
    const { code } = getValidated<ParamIntegrationOutletStockDTO>(c, "param");
    const query = getValidated<QueryIntegrationOutletStockDTO>(c, "query");
    return sendSuccess(c, await outletStockService.getCurrentStock(code, query), 200);
};
```

- [ ] **Step 6: Route dan mount**

`apps/api/src/modules/integration/outlet-stock/outlet-stock.route.ts`:

```ts
import { Hono } from "hono";
import { validate } from "../../../lib/validator.js";
import { requireScope } from "../../../middleware/integration-scope.js";
import type { IntegrationClientContext } from "../../../types/index.js";
import { ParamIntegrationOutletStockSchema, QueryIntegrationOutletStockSchema } from "./outlet-stock.schema.js";
import { getHandler } from "./outlet-stock.controller.js";

const outletStockRoute = new Hono<{ Variables: { integrationClient: IntegrationClientContext } }>();

// Auth dan rate limit sudah jalan di router induk. Scope sebelum validasi: client tanpa scope tidak dapat menebak code outlet dari beda 404/403 (spec §6.4).
outletStockRoute.get(
    "/:code/stock",
    requireScope("integration:outlet-stock:read"),
    validate("param", ParamIntegrationOutletStockSchema),
    validate("query", QueryIntegrationOutletStockSchema),
    getHandler,
);

export default outletStockRoute;
```

Di `apps/api/src/modules/integration/integration.routes.ts`, tambah import dan mount setelah `catalogOutletRoute`:

```ts
import outletStockRoute from "./outlet-stock/outlet-stock.route.js";
```

```ts
integrationRoutes.route("/outlets", outletStockRoute);
```

- [ ] **Step 7: Jalankan test**

Run: `cd apps/api && NODE_ENV=test bun test --serial --timeout 60000 src/test/integration/`
Expected: semua PASS (test stok baru + katalog + auth + OpenAPI).

Bila test URL-encode (`ITSTK#1`) gagal karena param tidak di-decode, stop dan laporkan `failed` dengan output; jangan ubah kontrak.

- [ ] **Step 8: Periksa rencana query**

Run (database test; pakai `DATABASE_URL` test yang tervalidasi dari tabel Test slots, bukan `.env` development):

```bash
cd apps/api && DATABASE_URL="<URL test dari tabel Test slots>" NODE_ENV=test bun -e '
import prisma from "./src/config/prisma.ts";
console.log(await prisma.$queryRaw`SELECT current_database() AS db`);
console.log(await prisma.$queryRaw`EXPLAIN SELECT DISTINCT ON (s.fg_id) s.fg_id, s.qty, s.updated_at FROM fg_stocks s WHERE s.location_id = (SELECT id FROM outlets LIMIT 1) AND s.period_month <= date_trunc(${"month"}, now())::date ORDER BY s.fg_id, s.period_month DESC`);
await prisma.$disconnect();
'
```

Bila `current_database()` bukan database test di tabel Test slots, stop sebelum menjalankan `EXPLAIN`.
Expected: rencana memakai index `fg_stocks` (`[period_month, location_id, fg_id]`) atau scan kecil pada data test. Catat output di laporan. Bila rencana memakai seq scan pada tabel besar, stop dan laporkan; jangan tambah index tanpa keputusan user (spec §7.3).

- [ ] **Step 9: Gate dan commit**

Run: `cd apps/api && bun run gate`
Expected: exit 0 (conventions, arch, typecheck).

```bash
git add apps/api/src/modules/integration/outlet-stock/ apps/api/src/modules/integration/integration.routes.ts apps/api/src/test/integration/outlet-stock.routes.test.ts
git commit -m "feat(api): add integration outlet stock endpoint

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

### Task 7: README consumer

**Files:**
- Modify: `docs/integration/README.md` (bagian "Error", "Identitas record", baru "Stok outlet", "Belum tersedia di v1", "Contoh")

**REQUIRED SKILL:** N/A — dokumentasi; ikuti `docs/conventions/writing-standard.md`

**Verification:** `grep -n "## Stok outlet" docs/integration/README.md` → satu baris; `git diff --check` → bersih.

- [ ] **Step 1: Tambah baris 404 dan perbarui 422 di tabel Error**

Setelah baris `INTEGRATION_FORBIDDEN_SCOPE`:

```markdown
| 404 | `NOT_FOUND` | Code outlet tidak ada, atau ERP sudah menghapus outlet itu (endpoint stok outlet). |
```

Ganti baris 422:

```markdown
| 422 | `VALIDATION_ERROR` | Param atau query tidak valid, atau `fg_codes` berisi code FG yang tidak dikenal. Lihat `details`. |
```

- [ ] **Step 2: Koreksi identitas outlet**

Di bagian "Identitas record", ganti baris `code` dengan dua baris:

```markdown
- `code` finished goods adalah kode SKU. ERP tidak mengubah `code` finished goods.
- `code` outlet dapat diubah oleh admin ERP. Pakai `slug` outlet sebagai kunci tetap di sistem Anda.
```

- [ ] **Step 3: Tambah bagian "Stok outlet" sebelum "Belum tersedia di v1"**

```markdown
## Stok outlet

Endpoint (scope `integration:outlet-stock:read`):

- `GET /outlets/{code}/stock`: stok finished goods saat ini di satu outlet.

### Arti "stok saat ini"

- ERP mengubah stok hanya saat admin melakukan import stok FG atau adjust stok manual.
- Penjualan di outlet tidak mengubah stok ERP. Stok ini tidak live.
- Koreksi ke bulan lama tidak mengubah stok saat ini bila bulan yang lebih baru sudah punya data.
- Baca `last_updated_at` untuk menilai umur data stok outlet.

### Request

1. Ambil `code` outlet terbaru dari katalog outlet.
2. URL-encode `code` di path. Contoh: `OUT#1` menjadi `OUT%231`.
3. Untuk cek finished goods tertentu, kirim `fg_codes=FG-001,FG-002` (1–100 code unik, total maksimal 1900 karakter).
4. Untuk mengambil semua stok outlet, jangan kirim `fg_codes`. Ulangi request dengan `cursor=next_cursor` sampai `next_cursor` bernilai null.

Jangan kirim `take` atau `cursor` bersama `fg_codes`. ERP menolak kombinasi ini dengan 422.

### Response

- Tanpa `fg_codes`: ERP mengirim finished goods dengan `qty` lebih dari 0, urut `fg_slug`.
- Dengan `fg_codes`: ERP mengirim semua finished goods yang diminta dalam satu response, urut `fg_slug`.
- `qty` 0 atau kurang berarti stok tidak tersedia.
- `updated_at` null berarti ERP tidak punya data stok finished goods itu di outlet itu.
- Response tidak berisi periode atau bulan stok.

### Bila ERP mengirim 404

Admin ERP dapat mengubah `code` outlet. Bila Anda menerima 404, lakukan langkah ini:

1. Cari outlet di katalog outlet dengan `slug` yang Anda simpan.
2. Simpan `code` baru dari katalog.
3. Ulangi request stok dengan `code` baru.
```

- [ ] **Step 4: Perbarui "Belum tersedia di v1"**

Ganti isi bagian itu:

```markdown
Fitur ini belum tersedia: stok real-time, stok gudang, reservasi (reserve, commit, release), riwayat mutasi stok, koreksi stok lewat API, allowlist barang atau gudang per client, dan harga jual.
ERP saat ini menyimpan stok per bulan. Spec terpisah akan merancang stok real-time.
```

- [ ] **Step 5: Tambah contoh di bagian "Contoh"**

Setelah blok `curl` katalog:

```bash
curl -s -H "Authorization: Bearer $ERP_API_KEY" \
  "https://<host-erp>/api/integration/v1/outlets/KMG/stock?fg_codes=FG-001,FG-002"
```

- [ ] **Step 6: Commit**

```bash
git add docs/integration/README.md
git commit -m "docs(integration): document outlet stock endpoint for consumers

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

### Task 8: Gate BE — security review (checkpoint) dan code review

**Files:**
- Create: `docs/superpowers/reviews/2026-10-16-integration-outlet-stock-be-security-evidence.md`

**REQUIRED SKILL:** `backend-security-review`, `backend-code-review`, `rbac-permissions`, `verification-before-completion`

**Verification:** `cd packages/shared && bun run gate` → exit 0; `cd apps/api && bun run gate && NODE_ENV=test bun test --serial --timeout 60000 src/test/integration/` → exit 0.

- [ ] **Step 1: Jalankan gate track BE**

Run: `cd packages/shared && bun run gate && cd ../../apps/api && bun run gate && NODE_ENV=test bun test --serial --timeout 60000 src/test/integration/`
Expected: semua exit 0.

- [ ] **Step 2: Security review (checkpoint)**

Jalankan checklist `backend-security-review` pada `git diff 787097ed..HEAD -- packages/shared/src/integration apps/api/src`. Periksa minimal: scope guard sebelum lookup, raw SQL berparameter, tidak ada UUID/field internal di respons, pesan 404/422 tidak membocorkan data selain code yang dikirim client, rate limit tetap berlaku. Tulis setiap temuan dengan usulan fix ke file evidence, commit, lalu akhiri launch dengan `Outcome: checkpoint`. Jangan memperbaiki temuan di launch ini.

```bash
git add docs/superpowers/reviews/2026-10-16-integration-outlet-stock-be-security-evidence.md
git commit -m "docs(review): record outlet stock backend security evidence

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

- [ ] **Step 3: Continuation (setelah disposisi coordinator)**

Terapkan fix yang diterima (bila ada) dengan TDD. Jalankan ulang Step 1. Jalankan `backend-code-review` pada diff track BE. Laporkan `Outcome: succeeded`.

---

## Phase 3B — Frontend track (FE executor, paralel dengan 3A setelah Contract commit)

### Task 9: Parser OpenAPI membaca `in` param dan field envelope

**Files:**
- Modify: `apps/web/src/features/integration-client/integration-docs.openapi.ts`
- Modify: `apps/web/src/test/integration-client/integration-docs.test.ts`

**REQUIRED SKILL:** `frontend-testing`, `frontend-type-safety`, `frontend-schema-dto`

**Verification:** `cd apps/web && bunx vitest run src/test/integration-client/integration-docs.test.ts` → PASS; `cd apps/web && bun run typecheck` → exit 0.

- [ ] **Step 1: Tulis test yang gagal**

Di `integration-docs.test.ts`:

1. Ganti test pertama:

```ts
    test("lists the catalog and outlet stock endpoints under the documented server path and bearer format", () => {
        expect(integrationApiDoc.serverPath).toBe("/api/integration/v1");
        expect(integrationApiDoc.bearerFormat).toBe("erp_<prefix>_<secret>");
        expect(integrationApiDoc.endpoints.map((e) => [e.method, e.path, e.operationId, e.tag, e.itemSchema])).toEqual([
            ["GET", "/catalog/finished-goods", "listCatalogFinishedGoods", "catalog", "IntegrationFG"],
            ["GET", "/catalog/outlets", "listCatalogOutlets", "catalog", "IntegrationOutlet"],
            ["GET", "/outlets/{code}/stock", "getOutletStock", "outlet-stock", "IntegrationOutletStockItem"],
        ]);
    });
```

2. Pada test "query params keep spec order", tambah sesudah ekspektasi `take`:

```ts
        expect(fg.params.every((p) => p.in === "query")).toBe(true);
        expect(fg.envelopeFields).toEqual([]);
```

3. Tambah test baru di describe pertama:

```ts
    test("outlet stock endpoint keeps the path param, the 404 response, and its envelope fields", () => {
        const stock = integrationApiDoc.endpoints.find((e) => e.operationId === "getOutletStock")!;
        expect(stock.params.map((p) => [p.name, p.in, p.required])).toEqual([
            ["code", "path", true], ["fg_codes", "query", false], ["take", "query", false], ["cursor", "query", false],
        ]);
        expect(stock.responses.map((r) => r.status)).toEqual(["200", "400", "401", "403", "404", "422", "429"]);
        expect(stock.envelopeFields.map((f) => [f.name, f.type])).toEqual([
            ["outlet", "IntegrationOutletStockOutlet"],
            ["last_updated_at", "string (date-time) | null"],
        ]);
        expect(integrationApiDoc.schemas.IntegrationOutletStockItem!.map((f) => f.name)).toEqual(["fg_slug", "fg_code", "fg_name", "qty", "updated_at"]);
    });
```

4. Ganti test `sharedParamsOf`:

```ts
    test("identical catalog parameter lists are shown once; differing lists are not merged", async () => {
        const { sharedParamsOf } = await import("@/features/integration-client/integration-docs.openapi");
        const catalog = integrationApiDoc.endpoints.filter((e) => e.tag === "catalog");
        expect(sharedParamsOf(catalog)?.map((p) => p.name)).toEqual(["updated_since", "cursor", "take", "codes", "search"]);
        expect(sharedParamsOf(integrationApiDoc.endpoints)).toBeNull();
        const [fg, outlet] = catalog;
        expect(sharedParamsOf([fg!, { ...outlet!, params: outlet!.params.slice(1) }])).toBeNull();
    });
```

- [ ] **Step 2: Jalankan test, pastikan gagal**

Run: `cd apps/web && bunx vitest run src/test/integration-client/integration-docs.test.ts`
Expected: FAIL — daftar endpoint sekarang tiga (OpenAPI dari Contract commit), dan `in` serta `envelopeFields` belum ada. Catat output ini di laporan sebagai RED Task 9.

- [ ] **Step 3: Implementasi parser**

Di `integration-docs.openapi.ts`:

a. Di `OperationSchema`, ganti definisi `parameters`:

```ts
    parameters: z.array(z.object({
        name: z.string(), in: z.enum(["query", "path"]), required: z.boolean(), description: z.string().optional(), schema: NodeSchema,
    })),
```

b. Ganti tipe `DocParam` dan `DocEndpoint`:

```ts
export type DocParam = { name: string; in: "query" | "path"; type: string; required: boolean; description?: string; constraints: string };
export type DocResponse = { status: string; description: string };
export type DocEndpoint = {
    method: "GET"; path: string; operationId: string; summary: string; tag: string;
    params: DocParam[]; itemSchema: string; envelopeFields: DocField[]; responses: DocResponse[];
};
```

c. Tambah setelah `itemSchemaOf`:

```ts
// Field data selain halaman standar; katalog tidak punya, stok outlet punya outlet dan last_updated_at.
const PAGE_FIELDS = new Set(["items", "next_cursor", "server_time"]);
const envelopeFieldsOf = (operation: z.infer<typeof OperationSchema>): DocField[] => {
    const data = operation.responses["200"]?.content?.["application/json"].schema.properties?.data;
    return data ? fieldsOf(data).filter((field) => !PAGE_FIELDS.has(field.name)) : [];
};
```

d. Di `parseIntegrationOpenApi`, ganti pemetaan `params` dan tambah `envelopeFields`:

```ts
            params: get.parameters.map((param) => ({
                name: param.name, in: param.in, type: typeLabel(param.schema), required: param.required,
                description: param.description, constraints: constraintsOf(param.schema),
            })),
            itemSchema: itemSchemaOf(get),
            envelopeFields: envelopeFieldsOf(get),
```

- [ ] **Step 4: Jalankan test dan typecheck**

Run: `cd apps/web && bunx vitest run src/test/integration-client/integration-docs.test.ts && bun run typecheck`
Expected: test parser PASS. Test copy (`PARAM_HINTS`, `ENDPOINT_PURPOSE`, `ERROR_GUIDE`) masih FAIL sampai Task 10; typecheck exit 0.

- [ ] **Step 5: Commit**

```bash
git add apps/web/src/features/integration-client/integration-docs.openapi.ts apps/web/src/test/integration-client/integration-docs.test.ts
git commit -m "feat(web): parse path params and envelope fields in integration docs

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

### Task 10: Halaman dokumentasi menampilkan endpoint stok

**Files:**
- Modify: `apps/web/src/features/integration-client/integration-docs.content.ts`
- Modify: `apps/web/src/features/integration-client/components/integration-docs.tsx`
- Modify: `apps/web/src/features/integration-client/components/integration-docs.parts.tsx`
- Modify: `apps/web/src/features/integration-client/integration-docs.samples.ts`
- Evidence: `docs/superpowers/reviews/assets/2026-10-16-integration-outlet-stock/`

**REQUIRED SKILL:** `frontend-ui-design`, `frontend-type-safety`, `frontend-testing` (copy test), `webapp-testing` (screenshot)

**Verification:** `cd apps/web && bunx vitest run src/test/integration-client/ && bun run gate` → exit 0; screenshot di folder evidence.

- [ ] **Step 1: Copy dokumentasi**

`integration-docs.content.ts`:

```ts
export const ENDPOINT_PURPOSE: Record<string, string> = {
    listCatalogFinishedGoods: "Daftar produk jadi (finished goods): kode, nama, kategori, ukuran, status.",
    listCatalogOutlets: "Daftar outlet/toko: kode, nama, tipe, alamat, koordinat.",
    getOutletStock: "Stok finished goods saat ini di satu outlet. Isi fg_codes untuk cek produk tertentu.",
};

export const PARAM_HINTS: Record<string, { use: string; example: string }> = {
    take: { use: "Jumlah record per halaman.", example: "take=500" },
    cursor: { use: "Ambil halaman berikutnya. Isi dengan next_cursor dari response sebelumnya.", example: "cursor=JTdC..." },
    updated_since: { use: "Ambil record yang berubah sejak waktu ini saja (incremental sync).", example: "updated_since=2026-10-01T00:00:00Z" },
    codes: { use: "Ambil kode tertentu saja, dipisah koma.", example: "codes=FG-001,FG-002" },
    search: { use: "Cari berdasarkan kode atau nama.", example: "search=tuberose" },
    code: { use: "Code outlet di path URL. URL-encode karakter khusus.", example: "/outlets/KMG/stock" },
    fg_codes: { use: "Cek produk tertentu, dipisah koma. Semua produk yang diminta muncul, termasuk qty 0. Jangan kirim bersama take atau cursor.", example: "fg_codes=FG-001,FG-002" },
};
```

Di `ERROR_GUIDE`, ganti baris 400/422 dan tambah baris 404 sesudah baris 403:

```ts
    { statuses: ["404"], meaning: "Code outlet tidak ada, atau outlet sudah dihapus.", action: "Cari outlet di katalog dengan slug yang Anda simpan. Pakai code terbaru, lalu ulangi." },
    { statuses: ["400", "422"], meaning: "Parameter tidak valid, terlalu panjang, atau code FG tidak dikenal.", action: "Perbaiki parameter. Pada 422, details menunjukkan field yang salah." },
```

- [ ] **Step 2: Tanda path param di `ParamTable`**

Di `integration-docs.parts.tsx`, ganti sel nama di `ParamTable`:

```tsx
                    <TableCell className={cn(cellBorder, "font-mono text-sm font-bold text-foreground")}>
                        {param.name}
                        {param.in === "path" && <span className="ml-2 rounded-md border border-info/25 bg-info/10 px-1.5 py-0.5 font-sans text-[10px] font-bold text-info">path</span>}
                    </TableCell>
```

- [ ] **Step 3: Komponen dokumentasi**

Di `integration-docs.tsx`:

a. Ganti `TAG_SCOPE`:

```tsx
const TAG_SCOPE: Record<string, IntegrationScopeDTO> = {
    catalog: "integration:catalog:read",
    "outlet-stock": "integration:outlet-stock:read",
};
```

b. Tambah contoh response stok setelah `ENVELOPE_EXAMPLE`:

```tsx
const STOCK_ENVELOPE_EXAMPLE = `{
  "status": "success",
  "data": {
    "outlet": { "slug": "outlet-kemang", "code": "KMG", "name": "Outlet Kemang", "type": "RETAIL" },
    "items": [ { "fg_slug": "...", "fg_code": "FG-001", "fg_name": "...", "qty": 12, "updated_at": "2026-10-03T02:10:00.000Z" } ],
    "last_updated_at": "2026-10-03T02:10:00.000Z",
    "next_cursor": null,
    "server_time": "2026-10-16T08:00:00.000Z"
  }
}`;
```

c. Ganti `sharedParams` agar hanya menggabung parameter katalog:

```tsx
// Parameter katalog identik → tampil sekali; endpoint lain menampilkan parameternya sendiri.
const sharedParams = sharedParamsOf(doc.endpoints.filter((endpoint) => endpoint.tag === "catalog"));
```

d. Di tab "start", ganti `DocSection` "Tes koneksi":

```tsx
                        <DocSection title="Tes koneksi" hint="Jalankan perintah ini dari terminal server Anda. Response 200 berarti key benar. Perintah ini memanggil katalog; client tanpa scope katalog mendapat 403.">
                            <CodeBlock label="perintah tes" code={`curl -H "Authorization: Bearer $ERP_API_KEY" \\\n  "${baseUrl}${firstPath}?take=5"`} />
                            <CodeBlock label="perintah cek stok" code={`curl -H "Authorization: Bearer $ERP_API_KEY" \\\n  "${baseUrl}/outlets/<code-outlet>/stock?fg_codes=<code-fg>"`} />
                        </DocSection>
```

e. Di kartu endpoint, ganti isi `MoreDetail`:

```tsx
                                        <MoreDetail label={`Lihat field response (${(doc.schemas[endpoint.itemSchema]?.length ?? 0) + endpoint.envelopeFields.length})`}>
                                            <div className="flex flex-col gap-3">
                                                {!(sharedParams && endpoint.tag === "catalog") && <ParamTable params={endpoint.params} />}
                                                {endpoint.envelopeFields.length > 0 && <FieldTable fields={endpoint.envelopeFields} />}
                                                <FieldTable fields={doc.schemas[endpoint.itemSchema] ?? []} />
                                            </div>
                                        </MoreDetail>
```

f. Ganti hint `DocSection` "Parameter" dan `MoreDetail` bentuk response:

```tsx
                        {sharedParams && (
                            <DocSection title="Parameter katalog" hint="Semua opsional dan berlaku untuk kedua endpoint katalog di atas.">
                                <ParamTable params={sharedParams} />
                            </DocSection>
                        )}
                        <MoreDetail label="Lihat bentuk response katalog">
                            <CodeBlock label="bentuk response katalog" code={ENVELOPE_EXAMPLE} />
                        </MoreDetail>
                        <MoreDetail label="Lihat bentuk response stok outlet">
                            <CodeBlock label="bentuk response stok outlet" code={STOCK_ENVELOPE_EXAMPLE} />
                        </MoreDetail>
```

g. Di tab "sync", ganti paragraf pembuka:

```tsx
                        <p className="text-sm text-foreground">Sync menjaga katalog di database Anda sama dengan ERP. Jalankan tiga jadwal ini. Endpoint stok outlet bukan untuk sync: panggil endpoint itu saat Anda butuh stok terbaru.</p>
```

- [ ] **Step 4: Contoh curl**

Di `integration-docs.samples.ts`, di akhir string `code` sampel `curl` (setelah blok incremental sync), tambah:

```ts

# Stok outlet saat ini (scope integration:outlet-stock:read)
curl -s -H "Authorization: Bearer $ERP_API_KEY" \\
  "${baseUrl}/outlets/<code-outlet>/stock?fg_codes=FG-001,FG-002"
```

- [ ] **Step 5: Jalankan test dan gate**

Run: `cd apps/web && bunx vitest run src/test/integration-client/ && bun run gate`
Expected: semua PASS (copy test sekarang lulus), exit 0. Periksa `wc -l src/features/integration-client/components/integration-docs.tsx` ≤ 400.

- [ ] **Step 6: Verifikasi browser**

Jalankan web (`cd apps/web && bun run dev`) dengan API lokal. Buka `/integration-client/<code client>` sebagai user dengan `system:integration:read`. Simpan screenshot ke `docs/superpowers/reviews/assets/2026-10-16-integration-outlet-stock/`:
1. `form-scopes.png`: dialog edit/tambah client dengan checkbox "Stok outlet (baca)".
2. `docs-endpoints.png`: tab Endpoint dengan tiga endpoint; endpoint stok menampilkan pill "Stok outlet (baca)".
3. `docs-stock-fields.png`: detail endpoint stok terbuka (tanda `path` pada `code`, tabel field envelope, tabel item).
4. `docs-catalog-params.png`: bagian "Parameter katalog" tetap tampil satu kali.
5. `docs-start.png`: tab Mulai dengan dua perintah tes.

Bila API lokal tidak dapat dijalankan, laporkan sebagai gap di laporan (jangan klaim verifikasi browser).

- [ ] **Step 7: Commit**

```bash
git add apps/web/src/features/integration-client/ docs/superpowers/reviews/assets/2026-10-16-integration-outlet-stock/
git commit -m "feat(web): show outlet stock endpoint in integration docs page

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

### Task 11: Gate FE — security review (checkpoint) dan code review

**Files:**
- Create: `docs/superpowers/reviews/2026-10-16-integration-outlet-stock-fe-security-evidence.md`

**REQUIRED SKILL:** `frontend-security-review`, `frontend-code-review`, `verification-before-completion`

**Verification:** `cd apps/web && bun run gate` → exit 0.

- [ ] **Step 1: Gate track FE**

Run: `cd apps/web && bun run gate`
Expected: exit 0.

- [ ] **Step 2: Security review (checkpoint)**

Jalankan checklist `frontend-security-review` pada diff track FE. Periksa minimal: contoh kode tidak memuat key asli, tidak ada env `VITE_*` baru, tidak ada HTML mentah dari OpenAPI. Tulis temuan dan usulan fix ke file evidence, commit, akhiri launch dengan `Outcome: checkpoint`.

```bash
git add docs/superpowers/reviews/2026-10-16-integration-outlet-stock-fe-security-evidence.md
git commit -m "docs(review): record outlet stock frontend security evidence

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

- [ ] **Step 3: Continuation (setelah disposisi coordinator)**

Terapkan fix yang diterima (bila ada). Jalankan ulang Step 1. Jalankan `frontend-code-review` pada diff track FE. Laporkan `Outcome: succeeded`.

---

## Phase 4 — Integrasi dan penutupan (coordinator)

### Task 12: Whole-branch gate, review, PR

**Files:** plan ini (ledger), `docs/superpowers/reviews/2026-10-16-integration-outlet-stock-code-branch-review-r<n>.md`

**REQUIRED SKILL:** `requesting-code-review`, `verification-before-completion`, `finishing-a-development-branch`

**Verification:** perintah Step 1 exit 0; review whole-branch `APPROVED`; PR terbuka dan menutup #116 dan #117.

- [ ] **Step 1: Root gates**

Run (serial): `bun run check:workflow && bun run gate && bun run check:security && bun run check:parity && cd apps/api && NODE_ENV=test bun test --serial --timeout 60000 src/test/integration/`
Expected: semua exit 0.

- [ ] **Step 2: Whole-branch review loop**

Jalankan `references/review-loop.md` tahap `code-branch` pada `787097ed..HEAD`. Catat setiap ronde di ledger.

- [ ] **Step 3: Push dan PR**

```bash
git push -u origin feature/outlet-stock-integration
gh pr create --base main --milestone "Integration API — Outlet Stock" --title "feat(integration): outlet stock endpoint for Integration API v1" --body-file <body>
```

Body PR: ringkasan, `Closes #116`, `Closes #117`, verification ledger, risiko (stok tidak live, zona waktu UTC), dan baris `🤖 Generated with [Claude Code](https://claude.com/claude-code)`.

- [ ] **Step 4: Status CI**

Run: `gh pr checks <nomor PR>` satu kali. Catat hasil. Jangan klaim "Ready to merge" dari CI yang gagal karena billing.

---

## Dependency map

```
Task 0 (baseline) → Task 1 (product context, DB no-change)
  → Task 2 → Task 3 → Task 4 → Task 5   (contract gate, serial, BE executor)
      ├─ Task 6 → Task 7 → Task 8        (BE track)
      └─ Task 9 → Task 10 → Task 11      (FE track, paralel)
  → Task 12 (whole-branch, coordinator)
```

FE hanya menunggu Contract commit (Task 5). FE tidak butuh API berjalan untuk test; verifikasi browser Task 10 Step 6 butuh API lokal.

## SOP Compliance (dari spec §11–§12)

Backend: R005/CS1 (Task 4, re-export Task 6), R002/R003/R007 N/A (hanya GET; `$transaction` Task 6 hanya untuk snapshot baca), R004 (`sendSuccess` Task 6), R006 (`outlet-stock.route.ts`), D1 (hanya service mengimpor prisma), L/N/B1/C/S1 (struktur Task 6, gate arch), index tanpa perubahan (Task 1, EXPLAIN Task 6 Step 8), raw SQL berparameter (Task 6), status code (Global Constraints), R001 (tipe baris eksplisit), R009 (`zQueryNumber`, `zDate`), testing (Task 2–6), import/export N/A.

Frontend: F001 (tipe parser), F006/F002/F004 N/A, F003 advisory (cek ≤ 400 baris Task 10), F005 (scope dari `@erp/shared`, dokumentasi dari OpenAPI yang di-generate), F007 (tanpa coercion), FS1 (tetap di feature `integration-client`), FL1–FL3, FN1 (tanpa file baru di `src`).

## Addendum — perbaikan setelah PR #128 (2026-10-16)

Ditemukan saat user bertanya tentang dokumentasi, setelah semua review APPROVED. Disetujui user ("Tampilkan juga, lalu update milestones dan issues").

### Task 13: Aturan stok outlet di halaman dokumentasi (issue #129)

**Owner:** FE executor. **REQUIRED SKILL:** `frontend-ui-design`, `frontend-type-safety`. **Files:** `apps/web/src/features/integration-client/components/integration-docs.tsx`.
**Verification:** `cd apps/web && bun run gate` → exit 0; screenshot bila kredensial tersedia, selain itu gap dicatat.

Tambah di tab Endpoint, setelah daftar kartu endpoint dan sebelum bagian "Parameter katalog":

```tsx
                        <DocSection title="Aturan stok outlet" hint="Baca aturan ini sebelum memakai endpoint stok outlet.">
                            <Bullets items={[
                                <>Stok ini tidak live. ERP mengubah stok hanya saat admin melakukan import stok FG atau adjust stok manual. Penjualan di outlet tidak mengurangi stok ERP.</>,
                                <>Baca <InlineCode>last_updated_at</InlineCode> untuk menilai umur data stok outlet.</>,
                                <><InlineCode>qty</InlineCode> 0 atau kurang berarti stok tidak tersedia. <InlineCode>updated_at</InlineCode> null berarti ERP tidak punya data stok produk itu di outlet itu.</>,
                                <>Koreksi ke bulan lama tidak mengubah stok saat ini bila bulan yang lebih baru sudah punya data.</>,
                                <>Bila ERP mengirim 404, cari outlet di katalog dengan <InlineCode>slug</InlineCode> yang Anda simpan. Ambil <InlineCode>code</InlineCode> terbaru, lalu ulangi request.</>,
                            ]} />
                        </DocSection>
```

Commit: `feat(web): show outlet stock rules in integration docs page` (`Closes #129` di PR).

### Task 14: Script seed dan smoke lokal mencakup stok outlet (issue #130)

**Owner:** BE executor. **REQUIRED SKILL:** `backend-type-safety`, `backend-testing`. **Files:** `apps/api/scripts/seed-integration-client.ts`, `apps/api/scripts/integration-smoke.ts`, `docs/integration/README.md` (bagian "Uji lokal").
**Verification:** `cd apps/api && bun run gate` → exit 0; jalankan API lokal pada DB test (`DATABASE_URL=<test slot> NODE_ENV=test PORT=3999 bun src/server.ts`), `SEED_TARGET_DB=flamboyan_test bun run integration:seed-client it_smoke "IT smoke"`, lalu `ERP_API_KEY=<key> ERP_BASE_URL=http://localhost:3999 bun run integration:smoke` → semua baris `[OK]`, exit 0; hentikan server dan hapus client smoke sesudahnya.

1. Seed: `scopes: [...INTEGRATION_SCOPES]` (import dari `@erp/shared/integration/scope`).
2. Smoke: sebelum loop, ambil satu code outlet dari `/catalog/outlets?take=1`. Untuk path yang berisi `{code}`, ganti `{code}` dengan code itu (URL-encoded). Bila katalog outlet kosong, cetak `[SKIP]` untuk path itu. Label item memakai `slug` atau `fg_slug`.
3. README "Uji lokal": client hasil seed punya semua scope; smoke test juga memanggil endpoint stok outlet dengan code outlet pertama dari katalog.

Commit: `fix(api): cover outlet stock in integration seed and smoke scripts` (`Closes #130` di PR).

### Task 15: 503 + Retry-After saat pool penuh (issue #134, spec §13)

**Owner:** BE executor. **REQUIRED SKILL:** `backend-service`, `backend-controller-routes`, `backend-testing`, `backend-type-safety`.
**Files:** `apps/api/src/lib/errors.ts`, `apps/api/src/middleware/error.handler.ts`, `apps/api/src/lib/prisma-errors.ts`, `apps/api/src/modules/integration/outlet-stock/outlet-stock.service.ts`, `apps/api/src/lib/integration-openapi.ts`, `apps/api/src/test/integration/openapi.test.ts`, `docs/integration/openapi.v1.json` (generated), `docs/integration/README.md` (tabel Error), test baru/ubah di `apps/api/src/test/**`.
**Verification:** test baru RED → GREEN; `cd apps/api && bun run gate` → 0; `src/test/integration/` → pass; drift OpenAPI lulus.

1. `ServiceUnavailableError(message, code = "SERVICE_UNAVAILABLE", retryAfterSeconds?: number)` dengan field `readonly retryAfterSeconds?: number`.
2. `errorHandler`: pada cabang `AppError`, bila `err instanceof ServiceUnavailableError && err.retryAfterSeconds !== undefined`, set `c.header("Retry-After", String(err.retryAfterSeconds))` sebelum `c.json`.
3. `isPrismaTransactionStartTimeout(err: unknown): boolean` → `isPrismaError(err) && err.code === "P2028"`.
4. Service: bungkus `prisma.$transaction(...)` di `getCurrentStock`; bila `isPrismaTransactionStartTimeout(err)` → `throw new ServiceUnavailableError("ERP sedang sibuk. Ulangi request setelah waktu di header Retry-After.", "INTEGRATION_BUSY", 1)`; error lain dilempar ulang.
5. Test (TDD): unit helper (P2028 true; P2002 dan error biasa false); route test yang membuat `prisma.$transaction` menolak sekali dengan `new Prisma.PrismaClientKnownRequestError(…, { code: "P2028", clientVersion: Prisma.prismaVersion.client })` lewat `spyOn(prisma, "$transaction").mockRejectedValueOnce(...)` lalu `mockRestore()` → 503, `code` `INTEGRATION_BUSY`, header `Retry-After: 1`; error handler test untuk header (bila ada file test error handler, tambah di sana).
6. OpenAPI: respons `"503"` pada operasi stok: `errorResponse("INTEGRATION_BUSY. Koneksi database ERP sedang penuh. Tunggu sesuai header Retry-After (detik), lalu ulangi request.")` + `headers: { "Retry-After": { schema: { type: "integer" } } }`; tambah `INTEGRATION_BUSY` ke daftar kode error; `openapi.test.ts` mengharapkan respons `["200","400","401","403","404","422","429","503"]`. Generate ulang JSON.
7. README tabel Error: baris `| 503 | \`INTEGRATION_BUSY\` | Koneksi database ERP sedang penuh (endpoint stok outlet). Tunggu \`Retry-After\` detik, lalu ulangi request. |`.

Commit: `fix(api): return 503 with Retry-After when the DB pool is busy` (`Closes #134` di PR).

### Task 16: Baris 503 di halaman dokumentasi (issue #134)

**Owner:** FE executor, setelah Task 15. **REQUIRED SKILL:** `frontend-testing`, `frontend-type-safety`. **Files:** `apps/web/src/features/integration-client/integration-docs.content.ts`, `apps/web/src/test/integration-client/integration-docs.test.ts`.
**Verification:** `cd apps/web && bun run gate` → 0.

1. `ERROR_GUIDE`: tambah `{ statuses: ["503"], meaning: "ERP sedang sibuk karena koneksi database penuh.", action: "Tunggu sesuai header Retry-After (detik), lalu ulangi request." }` sesudah baris 429.
2. Test: daftar status endpoint stok menjadi `["200", "400", "401", "403", "404", "422", "429", "503"]`.

Commit: `feat(web): document 503 busy response in integration docs page`.

## Verification ledger

| Stage | Agent | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|
| Readiness | antigravity (orca) | 7b52940d → — | smoke `worker-start --agent antigravity` | succeeded | dispatch `ctx_96edf4ebcc2b` |
| Readiness | codex:gpt-6-luna (orca) | 7b52940d → — | smoke `worker-start --agent codex` | failed (`agent-update-prompt`), then succeeded after Codex 0.163.0 | dispatch `ctx_e3e31b99133e` (stopped), `ctx_39b6801ac9a6` |
| Task 0 | coordinator | 7b52940d | `cp` `.env.test` from main checkout; target `flamboyan_test`, Redis db 2 | 0 | — |
| Task 0 | coordinator | 7b52940d | `cd packages/shared && bun test src/integration` | 0 | 19 pass |
| Task 0 | coordinator | 7b52940d | `cd apps/api && DATABASE_URL=<test> NODE_ENV=test bun test --serial --timeout 60000 src/test/integration/` | 1 → 0 | first run: Prisma client not generated in worktree; after `bunx prisma generate` (no DB write): 35 pass |
| Task 0 | coordinator | 7b52940d | `cd apps/web && bunx vitest run src/test/integration-client/` | 0 | 27 pass |
| Task 1 | coordinator | 7b52940d | inspect `FGStock`, `Outlet`, `FinishGood` in `schema.prisma` | — | no model, index, or migration change (spec §7.3); `FGStock` index `[period_month, location_id, fg_id]`; `Outlet.code` and `FinishGood.code` unique |
| P1 (Tasks 2–5) | codex:gpt-6-luna (orca) | 3df92a33 → 45f58bbe | `worker-start --agent codex --model gpt-6-luna` | worker_done succeeded | dispatch `ctx_f0b28cad73c7`; worker report: RED→GREEN per task, hooks 0 |
| P1 verify | coordinator | 45f58bbe | shared `bun test src/integration` + `check:conventions`; api `openapi.test.ts`; web `typecheck` | 0 / 0 / 0 / 0 | 28 pass; 9 pass |
| P2 BE launch | codex:gpt-6-luna (orca) | 791fce13 → — | Tasks 6–8 | stopped by user decision | dispatch `ctx_7f31c39aa611`; process tree killed (codex 19395, gate 28867→30369); partial files backed up, removed |
| Readiness | claude:opus (orca) | 791fce13 → — | smoke `worker-start --agent claude --model opus` | succeeded | dispatch `ctx_2a77e51be3df` |
| P2 BE unit 1 | claude:opus (orca) | 791fce13 → ba6e1639 | Tasks 6–8 Step 2 | checkpoint (worker_done succeeded) | dispatch `ctx_f9db566cf918`; RED 10 fail → GREEN 13/13; integration 50 pass; shared gate 723 pass; api gate 0; commits c4250655, bfa92825, ba6e1639; plan deviation: test type `StockBody` gained `fg_name`/`code` (tsc TS2769) |
| BE security disposition | coordinator | ba6e1639 | `receiving-code-review` | — | S1 Low accepted as risk; S2/S3 Info no change; EXPLAIN (no index leads with `location_id`) → open item for user |
| P2 BE unit 2 | claude:opus (orca) | af5fa431 → b864af7d | Task 8 Step 3 | succeeded | dispatch `ctx_3fa47dfcc3ce`; gates 0 (shared 723, api arch 21 + tsc, integration 50, check:security); code review: no defect; test slot released |
| P2 FE unit 1 | agy:default (orca antigravity) | 791fce13 → 506171d0 | Tasks 9–11 Step 2 | checkpoint (worker_done succeeded) | dispatch `ctx_ff94323858ea`; web gate 0 (1311 tests); security 0 findings; browser verification gap (no credentials); commits 565ab1e4, d4e90701, 506171d0 |
| FE security disposition | coordinator | 506171d0 | `receiving-code-review` | — | 0 findings; browser verification → open item for user |
| P2 FE unit 2 | agy:default (orca antigravity) | 506171d0 → af5fa431 | Task 11 Step 3 | succeeded | dispatch `ctx_c6aac9cbdb33`; web gate 0; code review 0 findings |
| P3 code-fe r1 | codex:gpt-6-luna (`codex exec -s read-only`) | af5fa431 | review `787097ed..af5fa431 -- apps/web` | APPROVED | `docs/superpowers/reviews/2026-10-16-integration-outlet-stock-code-fe-review-r1.md` |
| P3 code-be r1 | codex:gpt-6-luna (`codex exec -s read-only`) | b864af7d | review `787097ed..b864af7d -- packages/shared apps/api docs/integration` | APPROVED | `docs/superpowers/reviews/2026-10-16-integration-outlet-stock-code-be-review-r1.md` (reviewer family = contract builder family; fresh read-only session) |
| P4 | coordinator | fc5ebdc6 | `bun run check:workflow` | 0 | 0 error |
| P4 | coordinator | fc5ebdc6 | `bun run check:security` | 0 | PASS (39 changed files, 2 scopes) |
| P4 | coordinator | fc5ebdc6 | `bun run check:parity` | 0 | 0 error, 0 warn |
| P4 | coordinator | fc5ebdc6 | `bun run gate` (root turbo) | 0 | 4/4 tasks; web 1311 pass; shared/api 0 fail |
| P4 | coordinator | fc5ebdc6 | `cd apps/api && DATABASE_URL=<test> bun run test` (full suite; CI unavailable because of billing) | 1 | 3375 pass, 2 fail: both in `forecast-growth.seed.test.ts` (`Seed refused … SEED_TARGET_DB`) = pre-existing issue #113; branch does not touch seed/forecast |
| P4 | coordinator | fc5ebdc6 | same file with `SEED_TARGET_DB=flamboyan_test` | 0 | 2 pass (confirms environment cause) |
| P4 code-branch r1 | codex:gpt-6-luna (`codex exec -s read-only`) | fc5ebdc6 | review `787097ed..fc5ebdc6` | APPROVED | `docs/superpowers/reviews/2026-10-16-integration-outlet-stock-code-branch-review-r1.md` |
| P5 | coordinator | 1b6bbc8c | `git push` + `gh pr create` | 0 | PR #128; CI jobs fail in 2 s on billing (not code) |
| Task 13 (#129) | agy:default (orca antigravity) | e1a67fc0 → 9a247d0f | add "Aturan stok outlet" | succeeded | dispatch `ctx_c3c2a55929f1`; web gate 0 (1311); 261 lines; browser gap (no credentials) |
| Task 14 (#130) | claude:opus (orca) | e1a67fc0 → 9698a5fb | seed all scopes; smoke `{code}`; README | succeeded | dispatch `ctx_1588624a7856`; api gate 0; runtime smoke on test DB: all [OK] |
| code-fix r1 | codex:gpt-6-luna (read-only) | 9698a5fb | review `e1a67fc0..9698a5fb` | REVISE | F1 accepted (`[SKIP]` only for empty catalog) |
| F1 fix | claude:opus (orca) | 867db55b → 70656a56 | smoke fails on outlet lookup error | succeeded | dispatch `ctx_cbb061becdd6`; api gate 0; full-scope key all [OK] exit 0; stock-only key `[FAIL] lookup … 403` exit 1; test clients deleted; stray key file outside git removed |
| code-fix r2 | codex:gpt-6-luna (read-only) | 70656a56 | review `e1a67fc0..70656a56` | APPROVED | `docs/superpowers/reviews/2026-10-16-integration-outlet-stock-code-fix-review-r2.md` |
| Frontend verify | coordinator | 9f42ae50 | `bun run test:logic` / `bun run test:ui` (apps/web) | 0 / 0 | 1311 pass / 1038 pass |
| Browser B01–B09 | coordinator (Playwright) | 9f42ae50 | read-only on dev DB, client `dev_pos`, seeded dev account | 9/9 PASS | `docs/superpowers/reviews/2026-10-16-integration-outlet-stock-browser-verification.md`, 10 screenshots |
| k6 #1 | coordinator | a0e273e7 | 1.224 M rows, 20 VU, 4 scenarios | thresholds partly failed | 151 × 500 on pool wait (P2028) → issue #134; index used; ≤10 VU p95 ≤ 149 ms |
| Task 15 (#134) | claude:opus (orca) | d8ba9467 → c5334f33 | 503 `INTEGRATION_BUSY` + Retry-After | succeeded | dispatch `ctx_04a508a553ce`; 87 tests pass; api gate 0 |
| Task 16 (#134) | agy:default (orca antigravity) | c5334f33 → 5ae0eb9c | 503 row in docs page | succeeded | dispatch `ctx_c18dc6e721d6`; web gate 0 |
| k6 #2 | coordinator | c5334f33 | same load | 0 × 500, 55 × 503 with Retry-After: 1 | evidence appended to perf-k6 report (f1c25d40) |
| code-503 r1 | codex:gpt-6-luna (read-only) | 5ae0eb9c | review `d8ba9467..5ae0eb9c` | REVISE | F1 accepted (P2028 also on commit expiry) |
| F1 fix | claude:opus (orca) | 5b90b16b → 1b15d9f7 | match only pool start timeout | succeeded | dispatch `ctx_739368deba7f`; 118 tests pass; api gate 0 |
| code-503 r2 | codex:gpt-6-luna (read-only) | 1b15d9f7 | review `d8ba9467..1b15d9f7` | APPROVED | `docs/superpowers/reviews/2026-10-16-integration-outlet-stock-code-503-review-r2.md` |
