# Internal Integration API (Fondasi + Pilot Katalog) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Membuka jalur API server-to-server `/api/integration/v1/*` berbasis API key per client (POS/Ecommerce), dengan pilot katalog FG + outlet dan halaman admin pengelolaan client/key.

**Architecture:** Client integrasi punya tabel, scope registry, middleware, dan namespace route sendiri — terisolasi dari user PASETO (`/api/app/*`). Key opaque `erp_<prefix>_<secret>` disimpan sebagai SHA-256, di-cache di Redis 60 s dengan invalidasi eksplisit. Kontrak di `@erp/shared` (Zod), OpenAPI 3.1 di-generate dari Zod untuk consumer Go.

**Tech Stack:** Bun, Hono, Prisma 7 + PostgreSQL, ioredis, Zod 4, TanStack Start/Query, React 19, shadcn, bun test (api/shared), Vitest (web).

**Spec:** `docs/superpowers/specs/2026-10-15-internal-integration-api-design.md` (termasuk §17 Amandemen dan §18 Revisi review Codex).

**Revisi R3:** `server_time` di envelope katalog dan protokol watermark (R3-F1).

**Revisi R2:** review Codex ronde 2 (`docs/superpowers/reviews/2026-10-15-internal-integration-api-plan-codex-review.md`): registry key Redis + limiter global hanya dilewati key terverifikasi aktif (R2-F1/F3/F4); full sync keyset by slug (R2-F2).

**Revisi:** plan direvisi setelah review Codex (`docs/superpowers/reviews/2026-10-15-internal-integration-api-plan-codex-review.md`): F1 (digantikan R2: registry key), F2 generation counter, F3 replay window, F4 rekonsiliasi full sync, F5 error form; filter `codes`/`search` dari kebutuhan Ecommerce.

## Execution Context
- Execution mode: `FULL EXECUTION` (dipilih user: `1`, 2026-10-15)
- Executor: Claude (sesi ini, inline via `executing-plans`)
- Base: `main` @ `f855e6f1`; branch `feature/internal-integration-api` (spec commit `07ac5c56`).
- Working directory: repo root `/Users/mandalika/Documents/Mandalika/ERP-FLAMBOYAN`.
- Contract commit: `066a7ebc` (database gate `cb8130ba`, scope/permission `7b82e4c2`, client schema `09e60768`).
- Test slot (PostgreSQL `flamboyan_test` + Redis DB dari `apps/api/.env.test`): owner = controller; dicatat sebelum runner pertama BE (Task 1) dan dilepas setelah Task 9 selesai. Hanya satu runner BE pada satu waktu.

## Global Constraints

- Semua wire schema di `packages/shared/src/integration/**`; file `*.schema.ts` di `apps/api` hanya `export * from "@erp/shared/..."` (R005/CS1). Setiap ekspor `XSchema` punya `XDTO` (R005). Tanpa `RequestCreate*`/`RequestUpdate*`.
- Dilarang `z.coerce.*` (R009/F007). Query number pakai `zQueryNumber`; tanggal response `zDate`; tanggal request `z.iso.datetime({ offset: true })`.
- Tanpa `any`, `as any`, `Record<string, any>`, bare `Function` (R001/F001). Return type exported function tanpa `unknown` (R008/F006).
- Hanya `*.service.ts` yang mengimpor `config/prisma` (D1). Middleware memanggil service; `src/lib/**` tidak mengimpor `src/modules/**` (B1).
- Controller pakai `sendSuccess`, bukan `c.json` (R004); setiap POST/PUT admin memanggil `logActivity` (R002); route `export default` (R006).
- ≥2 mutasi DB dalam satu fungsi → `prisma.$transaction` (R003); mutasi tunggal → try/catch P2002/P2025 via `lib/prisma-errors.ts` (R007).
- Status: 200 read, 201 create, 422 validasi (default `validate()`), 400 duplikat `code`, 401 `INTEGRATION_UNAUTHORIZED` (pesan `"Invalid API key"`), 403 `INTEGRATION_CLIENT_SUSPENDED` / `INTEGRATION_FORBIDDEN_SCOPE` / `FORBIDDEN`, 404, 409 `INTEGRATION_KEY_LIMIT` / `INTEGRATION_KEY_REVOKED`, 429 `RATE_LIMIT_EXCEEDED` + `Retry-After`.
- Format key: `erp_<prefix 8 [a-z0-9]>_<secret 43 base64url>`; DB menyimpan `key_prefix` + `sha256(secret)` hex. Plaintext hanya di response create key; hash tidak pernah keluar di response/log/activity log.
- Maks 2 key aktif per client (`MAX_ACTIVE_INTEGRATION_KEYS = 2`). Registry Redis `integration:auth-registry:<gen>` (semua key belum di-revoke, penanda `__built`, `MULTI` atomik, TTL 60 s) dibangun dari DB per generasi; key yang tidak ada di registry ditolak tanpa query DB. **Buat key**, revoke, suspend/activate, dan update client menjalankan `INCR integration:auth-gen` **setelah** commit DB (spec §6.1–§6.2).
- Rate limit: global IP limiter dilewati (opsi `skip`, dievaluasi **sebelum** block check) hanya untuk key terverifikasi milik client `ACTIVE` yang belum expired; key palsu, key client suspended, dan request tanpa key tetap dihitung per IP. Setelah auth: namespace `integration`, identitas `client:<code>`, `INTEGRATION_RATE_LIMIT_PER_MIN` default 600, tanpa temporary block. Tidak ada bucket kegagalan auth (spec §6.3, §19).
- Kontrak sinkronisasi (spec §7.5–§7.6): watermark = `server_time` halaman pertama run − 5 menit (bukan `max(updated_at)`); transaksi yang menulis `finish_goods`/`outlets` ber-timeout < 5 menit; full sync + rekonsiliasi ≤ 24 jam untuk purge, hanya setelah run lengkap tanpa filter `codes`/`search`.
- Error form FE: bila `handleApiFormError` mengembalikan `false`, set error `root` dengan pesan server (F5); `expires_at` → `expires_on`.
- Scope registry: `INTEGRATION_SCOPES = ["integration:catalog:read"]`. Permission user: `system:integration:read`, `system:integration:manage`.
- Katalog: response = `.pick()` dari `ResponseFGSchema`/`ResponseOutletSchema` + `.strict()`; tanpa `id`, `updated_by`, `forecast_*`, `supplies`. Kedua mode `{ items, next_cursor, server_time }` dengan keyset: full (tanpa `updated_since`) `ORDER BY slug`, record aktif; incremental `ORDER BY updated_at, slug`, termasuk tombstone. Tidak ada `page`/`total`.
- FE: route `/integration-client`, feature `apps/web/src/features/integration-client/` (parity dengan BE `application/integration-client`). Hanya shadcn `components/ui/` (DS-N01–N04), tanpa native control; light-only.
- Testing policy `docs/conventions/testing-policy.md`: BE + shared + FE service/hooks TDD (RED → GREEN); UI via verifikasi browser + screenshot.
- Commit: Conventional Commits, akhiri dengan `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. Jangan `--no-verify`.

## Review Focus

1. Dua admin menekan "Buat API Key" bersamaan saat client sudah punya 1 key aktif → tepat satu berhasil, satu `409` (Task 8, test paralel).
2. FG/outlet di-update di tengah paging incremental → tidak ada record yang terlewat (record muncul ulang di halaman akhir) (Task 7).
3. Request auth yang sedang berjalan menulis registry generasi lama setelah admin revoke → request berikutnya tetap ditolak (Task 6 test generation; Task 8 lintas admin → katalog).
4. Key dengan `expires_at` lewat saat registry masih hangat → ditolak berdasarkan waktu request, bukan waktu cache (Task 6).
5. Client di DB menyimpan scope yang sudah tidak ada di registry → admin list/detail tetap 200 (scope tak dikenal disaring), bukan 500 (Task 8).
6. Admin membuat client dengan kode duplikat / key ketiga / server error → form menampilkan pesan, bukan diam (Task 12 helper test + Task 13 browser).

---

## Phase 0 — Baseline

### Task 0: Baseline evidence

**REQUIRED SKILL:** `verification-before-completion`

**Files:** tidak ada perubahan.

- [ ] **Step 1: Catat versi runtime**

Run: `bun --version && cat .bun-version 2>/dev/null; cat package.json | grep -n packageManager`
Expected: versi Bun sesuai deklarasi repo.

- [ ] **Step 2: Baseline shared + web logic + api gate (tanpa DB)**

Run: `cd packages/shared && bun test && cd ../../apps/web && bun run gate && cd ../api && bun run gate`
Expected: semua PASS. Gagal → STOP, laporkan (baseline gagal bukan akibat perubahan ini).

- [ ] **Step 3: Baseline suite API yang relevan (DB/Redis test slot)**

Catat test slot di bagian Execution Context, lalu:
Run: `cd apps/api && NODE_ENV=test bun test --serial --timeout 60000 src/test/middleware src/test/outlet src/test/inventory/fg`
Expected: PASS. Catat hasil di ledger (akhir dokumen).

---

## Phase 1 — Database gate

### Task 1: Prisma model, enum, index, migration, reset test DB

**REQUIRED SKILL:** `backend-database`, `backend-type-safety`

**Files:**
- Modify: `apps/api/prisma/schema.prisma` (tambah enum + 2 model; index di `FinishGood` dan `Outlet`)
- Create: `apps/api/prisma/migrations/<timestamp>_integration_clients/migration.sql` (di-generate)
- Modify: `packages/shared/src/enums.ts` (enum parity — wajib di commit yang sama karena pre-commit `parity`)
- Modify: `apps/api/src/test/setup.ts` (`resetDatabase`)

**Interfaces:**
- Produces: Prisma `IntegrationClient`, `IntegrationApiKey`, enum `IntegrationClientStatus { ACTIVE SUSPENDED }`; shared `INTEGRATION_CLIENT_STATUS`, `IntegrationClientStatusEnumSchema`, `IntegrationClientStatusDTO`.

- [ ] **Step 1: Tambah enum dan model ke `schema.prisma`**

Tambahkan di akhir file:

```prisma
enum IntegrationClientStatus {
  ACTIVE
  SUSPENDED
}

model IntegrationClient {
  id          String                  @id @default(uuid())
  code        String                  @unique @db.VarChar(40)
  name        String                  @db.VarChar(100)
  domain      String?                 @db.VarChar(255)
  description String?
  scopes      String[]
  status      IntegrationClientStatus @default(ACTIVE)
  created_by  String                  @db.VarChar(100)
  updated_by  String?                 @db.VarChar(100)
  created_at  DateTime                @default(now())
  updated_at  DateTime                @updatedAt

  api_keys IntegrationApiKey[]

  @@index([status, name])
  @@index([updated_at])
  @@map("integration_clients")
}

model IntegrationApiKey {
  id           String    @id @default(uuid())
  client_id    String
  key_prefix   String    @unique @db.VarChar(16)
  key_hash     String    @unique @db.Char(64)
  label        String    @db.VarChar(100)
  expires_at   DateTime?
  revoked_at   DateTime?
  revoked_by   String?   @db.VarChar(100)
  last_used_at DateTime?
  last_used_ip String?   @db.VarChar(64)
  created_by   String    @db.VarChar(100)
  created_at   DateTime  @default(now())

  client IntegrationClient @relation(fields: [client_id], references: [id], onDelete: Restrict)

  @@index([client_id, revoked_at])
  @@map("integration_api_keys")
}
```

Di `model FinishGood`, tambahkan baris index setelah `@@index([updated_at])`:

```prisma
  @@index([updated_at, slug])
```

Di `model Outlet`, tambahkan setelah `@@index([updated_at])`:

```prisma
  @@index([updated_at, slug])
```

- [ ] **Step 2: Tambah enum shared (parity)**

Di `packages/shared/src/enums.ts`, tambahkan di bagian konstanta (dekat `OUTLET_TYPE`, baris ~19):

```ts
export const INTEGRATION_CLIENT_STATUS = ["ACTIVE", "SUSPENDED"] as const;
```

Di bagian schema (dekat `OutletTypeEnumSchema`, baris ~105):

```ts
export const IntegrationClientStatusEnumSchema = z.enum(INTEGRATION_CLIENT_STATUS);
```

Di bagian type (dekat `OutletTypeDTO`, baris ~144):

```ts
export type IntegrationClientStatusDTO = z.infer<typeof IntegrationClientStatusEnumSchema>;
```

- [ ] **Step 3: Validasi schema dan buat migration terhadap test DB**

Run:
```bash
cd apps/api && bunx prisma validate && scripts/prisma-test-target.sh migrate dev --create-only --name integration_clients
```
Expected: file baru `prisma/migrations/<timestamp>_integration_clients/migration.sql` berisi `CREATE TYPE "IntegrationClientStatus"`, `CREATE TABLE "integration_clients"`, `CREATE TABLE "integration_api_keys"`, index unik `code`/`key_prefix`/`key_hash`, `integration_api_keys_client_id_revoked_at_idx`, `finish_goods_updated_at_slug_idx`, `outlets_updated_at_slug_idx`, FK `ON DELETE RESTRICT`. Tidak ada `DROP`. Jika ada statement lain (drift), STOP dan laporkan.

- [ ] **Step 4: Terapkan migration ke test DB dan generate client**

Run:
```bash
cd apps/api && scripts/prisma-test-target.sh migrate deploy && bunx prisma generate
```
Expected: `1 migration applied` (atau "All migrations have been successfully applied"), client ter-generate.

- [ ] **Step 5: Bersihkan tabel integrasi di `resetDatabase`**

Di `apps/api/src/test/setup.ts`, tepat sebelum `await prisma.loggingActivity.deleteMany();`, tambahkan:

```ts
  await prisma.integrationApiKey.deleteMany();
  await prisma.integrationClient.deleteMany();
```

- [ ] **Step 6: Verifikasi**

Run: `bun run scripts/check-parity.ts && cd apps/api && bun run typecheck && NODE_ENV=test bun test --serial --timeout 60000 src/test/test-environment.test.ts`
Expected: parity 0 error; typecheck PASS; test PASS (reset berjalan dengan tabel baru).

- [ ] **Step 7: Commit**

```bash
git add apps/api/prisma/schema.prisma apps/api/prisma/migrations packages/shared/src/enums.ts apps/api/src/test/setup.ts
git commit -m "feat(api): add integration client and api key tables

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

## Phase 2 — Shared contract gate (serial, satu owner)

### Task 2: Scope registry + permission user

**REQUIRED SKILL:** `backend-schema-dto`, `frontend-schema-dto`, `rbac-permissions`, `backend-type-safety`

**Files:**
- Create: `packages/shared/src/integration/scope.ts`
- Create: `packages/shared/src/integration/scope.test.ts`
- Modify: `packages/shared/src/rbac/permissions.ts` (`CATALOG.system`)
- Modify: `packages/shared/src/rbac/permissions.test.ts`

**Interfaces:**
- Produces: `INTEGRATION_SCOPES`, `IntegrationScopeSchema`, `IntegrationScopeDTO`, `isIntegrationScope(value: string): value is IntegrationScopeDTO`; `PERMISSIONS.system.integrationRead = "system:integration:read"`, `PERMISSIONS.system.integrationManage = "system:integration:manage"`.

- [ ] **Step 1: Tulis test yang gagal**

`packages/shared/src/integration/scope.test.ts`:

```ts
import { expect, test } from "bun:test";
import { INTEGRATION_SCOPES, IntegrationScopeSchema, isIntegrationScope } from "./scope.js";

test("registry starts with the catalog read scope only", () => {
  expect(INTEGRATION_SCOPES).toEqual(["integration:catalog:read"]);
});

test("schema and guard reject unknown or user permission keys", () => {
  expect(IntegrationScopeSchema.safeParse("integration:catalog:read").success).toBe(true);
  expect(IntegrationScopeSchema.safeParse("system:integration:read").success).toBe(false);
  expect(isIntegrationScope("integration:catalog:read")).toBe(true);
  expect(isIntegrationScope("integration:sales:write")).toBe(false);
});
```

Tambahkan di `packages/shared/src/rbac/permissions.test.ts`:

```ts
test("system exposes integration client permissions", () => {
  expect(PERMISSIONS.system.integrationRead).toBe("system:integration:read");
  expect(PERMISSIONS.system.integrationManage).toBe("system:integration:manage");
  expect(isValidPermissionKey("system:integration:manage")).toBe(true);
});
```

- [ ] **Step 2: Jalankan, pastikan gagal**

Run: `cd packages/shared && bun test src/integration/scope.test.ts src/rbac/permissions.test.ts`
Expected: FAIL (`Cannot find module './scope.js'`, `integrationRead` undefined).

- [ ] **Step 3: Implementasi**

`packages/shared/src/integration/scope.ts`:

```ts
import { z } from "zod";

// Scope client integrasi — registry terpisah dari PermissionKey user (spec D7).
export const INTEGRATION_SCOPES = ["integration:catalog:read"] as const;

export const IntegrationScopeSchema = z.enum(INTEGRATION_SCOPES);
export type IntegrationScopeDTO = z.infer<typeof IntegrationScopeSchema>;

export const isIntegrationScope = (value: string): value is IntegrationScopeDTO =>
  IntegrationScopeSchema.safeParse(value).success;
```

Di `packages/shared/src/rbac/permissions.ts`, dalam `CATALOG.system` setelah `accountAssign`:

```ts
    integrationRead: { key: "system:integration:read", description: "Lihat client & API key integrasi" },
    integrationManage: { key: "system:integration:manage", description: "Kelola client & API key integrasi" },
```

- [ ] **Step 4: Jalankan, pastikan lulus**

Run: `cd packages/shared && bun test src/integration/scope.test.ts src/rbac/permissions.test.ts && bun run check`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add packages/shared/src/integration/scope.ts packages/shared/src/integration/scope.test.ts packages/shared/src/rbac/permissions.ts packages/shared/src/rbac/permissions.test.ts
git commit -m "feat(shared): add integration scope registry and admin permissions

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

### Task 3: Schema admin client & API key

**REQUIRED SKILL:** `backend-schema-dto`, `frontend-schema-dto`, `backend-type-safety`

**Files:**
- Create: `packages/shared/src/integration/client/client.schema.ts`
- Create: `packages/shared/src/integration/client/client.schema.test.ts`

**Interfaces:**
- Consumes: `IntegrationScopeSchema` (Task 2), `IntegrationClientStatusEnumSchema` (Task 1).
- Produces: `INTEGRATION_CLIENT_CODE_REGEX`, `MAX_ACTIVE_INTEGRATION_KEYS = 2`, `INTEGRATION_API_KEY_STATUS`, `RequestIntegrationClientSchema`/`DTO`, `QueryIntegrationClientSchema`/`DTO`, `ParamIntegrationClientSchema`/`DTO`, `ResponseIntegrationClientSchema`/`DTO`, `RequestIntegrationApiKeySchema`/`DTO`, `ParamIntegrationApiKeySchema`/`DTO`, `ResponseIntegrationApiKeySchema`/`DTO`, `ResponseIntegrationApiKeyCreatedSchema`/`DTO`, `IntegrationApiKeyStatusSchema`/`DTO`.

- [ ] **Step 1: Tulis test yang gagal**

`packages/shared/src/integration/client/client.schema.test.ts`:

```ts
import { expect, test } from "bun:test";
import {
  ParamIntegrationApiKeySchema,
  QueryIntegrationClientSchema,
  RequestIntegrationApiKeySchema,
  RequestIntegrationClientSchema,
  ResponseIntegrationApiKeyCreatedSchema,
  ResponseIntegrationClientSchema,
} from "./client.schema.js";

const validClient = { code: "pos_main", name: "POS Utama", scopes: ["integration:catalog:read"] };

test("client code is lowercase snake and immutable-safe", () => {
  expect(RequestIntegrationClientSchema.safeParse(validClient).success).toBe(true);
  for (const code of ["POS", "pos-main", "p", "pos main", ""]) {
    expect(RequestIntegrationClientSchema.safeParse({ ...validClient, code }).success).toBe(false);
  }
});

test("scopes must be non-empty, known, and unique", () => {
  expect(RequestIntegrationClientSchema.safeParse({ ...validClient, scopes: [] }).success).toBe(false);
  expect(RequestIntegrationClientSchema.safeParse({ ...validClient, scopes: ["system:integration:read"] }).success).toBe(false);
  expect(RequestIntegrationClientSchema.safeParse({ ...validClient, scopes: ["integration:catalog:read", "integration:catalog:read"] }).success).toBe(false);
});

test("update body is the partial request without code", () => {
  const update = RequestIntegrationClientSchema.omit({ code: true }).partial();
  expect(update.safeParse({ name: "POS Baru" }).success).toBe(true);
  expect(update.parse({ code: "hijack", name: "X1" })).not.toHaveProperty("code");
});

test("query numbers come from URL strings without coercion", () => {
  expect(QueryIntegrationClientSchema.parse({ page: "2", take: "10", status: "ACTIVE" })).toMatchObject({ page: 2, take: 10, status: "ACTIVE" });
  expect(QueryIntegrationClientSchema.safeParse({ take: "1000" }).success).toBe(false);
});

test("api key expiry must be a future ISO date-time or null", () => {
  expect(RequestIntegrationApiKeySchema.safeParse({ label: "prod", expires_at: null }).success).toBe(true);
  expect(RequestIntegrationApiKeySchema.safeParse({ label: "prod", expires_at: new Date(Date.now() + 86_400_000).toISOString() }).success).toBe(true);
  expect(RequestIntegrationApiKeySchema.safeParse({ label: "prod", expires_at: "2000-01-01T00:00:00Z" }).success).toBe(false);
  expect(RequestIntegrationApiKeySchema.safeParse({ label: "prod", expires_at: "besok" }).success).toBe(false);
  expect(RequestIntegrationApiKeySchema.safeParse({ label: "" }).success).toBe(false);
});

test("key param prefix is exactly 8 lowercase alphanumerics", () => {
  expect(ParamIntegrationApiKeySchema.safeParse({ code: "pos", prefix: "k7f3a9c2" }).success).toBe(true);
  expect(ParamIntegrationApiKeySchema.safeParse({ code: "pos", prefix: "K7F3A9C2" }).success).toBe(false);
});

const key = {
  key_prefix: "k7f3a9c2", label: "prod", status: "ACTIVE", expires_at: null, revoked_at: null, revoked_by: null,
  last_used_at: null, last_used_ip: null, created_by: "admin@test.local", created_at: "2026-10-15T00:00:00.000Z",
};

test("responses are strict: hashes never pass", () => {
  const client = {
    code: "pos", name: "POS", domain: null, description: null, scopes: ["integration:catalog:read"], status: "ACTIVE",
    active_key_count: 1, last_used_at: null, created_by: "a@test.local", updated_by: null,
    created_at: "2026-10-15T00:00:00.000Z", updated_at: "2026-10-15T00:00:00.000Z", api_keys: [key],
  };
  expect(ResponseIntegrationClientSchema.safeParse(client).success).toBe(true);
  expect(ResponseIntegrationClientSchema.safeParse({ ...client, api_keys: [{ ...key, key_hash: "x" }] }).success).toBe(false);
  expect(ResponseIntegrationApiKeyCreatedSchema.safeParse({ ...key, api_key: "erp_k7f3a9c2_x" }).success).toBe(true);
  expect(ResponseIntegrationApiKeyCreatedSchema.safeParse({ ...key, api_key: "erp_x", key_hash: "x" }).success).toBe(false);
});
```

- [ ] **Step 2: Jalankan, pastikan gagal**

Run: `cd packages/shared && bun test src/integration/client/client.schema.test.ts`
Expected: FAIL (`Cannot find module './client.schema.js'`).

- [ ] **Step 3: Implementasi**

`packages/shared/src/integration/client/client.schema.ts`:

```ts
import { z } from "zod";
import { zDate, zQueryNumber } from "../../lib/boundary.js";
import { IntegrationClientStatusEnumSchema } from "../../enums.js";
import { IntegrationScopeSchema } from "../scope.js";

export const INTEGRATION_CLIENT_CODE_REGEX = /^[a-z0-9_]+$/;
export const MAX_ACTIVE_INTEGRATION_KEYS = 2;
export const INTEGRATION_API_KEY_STATUS = ["ACTIVE", "EXPIRED", "REVOKED"] as const;

const ClientCodeSchema = z.string().trim().min(2, "Kode minimal 2 karakter").max(40, "Kode maksimal 40 karakter")
  .regex(INTEGRATION_CLIENT_CODE_REGEX, "Kode hanya huruf kecil, angka, dan underscore");

export const RequestIntegrationClientSchema = z.object({
  code: ClientCodeSchema,
  name: z.string().trim().min(2, "Nama minimal 2 karakter").max(100, "Nama maksimal 100 karakter"),
  // Label identitas saja — bukan kontrol akses (spec D6).
  domain: z.string().trim().max(255, "Domain maksimal 255 karakter").nullable().optional(),
  description: z.string().trim().max(500, "Deskripsi maksimal 500 karakter").nullable().optional(),
  scopes: z.array(IntegrationScopeSchema).min(1, "Pilih minimal 1 scope")
    .refine((scopes) => new Set(scopes).size === scopes.length, "Scope tidak boleh duplikat"),
});
export type RequestIntegrationClientDTO = z.input<typeof RequestIntegrationClientSchema>;

export const QueryIntegrationClientSchema = z.object({
  search: z.string().trim().max(100).optional(),
  status: IntegrationClientStatusEnumSchema.optional(),
  page: zQueryNumber.pipe(z.number().int().min(1)).default(1).optional(),
  take: zQueryNumber.pipe(z.number().int().min(1).max(100)).default(25).optional(),
});
export type QueryIntegrationClientDTO = z.infer<typeof QueryIntegrationClientSchema>;

export const ParamIntegrationClientSchema = z.object({ code: ClientCodeSchema });
export type ParamIntegrationClientDTO = z.infer<typeof ParamIntegrationClientSchema>;

export const ParamIntegrationApiKeySchema = ParamIntegrationClientSchema.extend({
  prefix: z.string().regex(/^[a-z0-9]{8}$/, "Prefix key tidak valid"),
});
export type ParamIntegrationApiKeyDTO = z.infer<typeof ParamIntegrationApiKeySchema>;

export const RequestIntegrationApiKeySchema = z.object({
  label: z.string().trim().min(1, "Label wajib diisi").max(100, "Label maksimal 100 karakter"),
  expires_at: z.iso.datetime({ offset: true, message: "Tanggal kedaluwarsa tidak valid" })
    .refine((value) => Date.parse(value) > Date.now(), "Tanggal kedaluwarsa harus di masa depan")
    .nullable().optional(),
});
export type RequestIntegrationApiKeyDTO = z.input<typeof RequestIntegrationApiKeySchema>;

export const IntegrationApiKeyStatusSchema = z.enum(INTEGRATION_API_KEY_STATUS);
export type IntegrationApiKeyStatusDTO = z.infer<typeof IntegrationApiKeyStatusSchema>;

export const ResponseIntegrationApiKeySchema = z.object({
  key_prefix: z.string(),
  label: z.string(),
  status: IntegrationApiKeyStatusSchema,
  expires_at: zDate.nullable(),
  revoked_at: zDate.nullable(),
  revoked_by: z.string().nullable(),
  last_used_at: zDate.nullable(),
  last_used_ip: z.string().nullable(),
  created_by: z.string(),
  created_at: zDate,
}).strict();
export type ResponseIntegrationApiKeyDTO = z.infer<typeof ResponseIntegrationApiKeySchema>;

// Satu-satunya response yang membawa plaintext key — hanya dari POST /:code/keys.
export const ResponseIntegrationApiKeyCreatedSchema = ResponseIntegrationApiKeySchema.extend({
  api_key: z.string(),
}).strict();
export type ResponseIntegrationApiKeyCreatedDTO = z.infer<typeof ResponseIntegrationApiKeyCreatedSchema>;

export const ResponseIntegrationClientSchema = z.object({
  code: z.string(),
  name: z.string(),
  domain: z.string().nullable(),
  description: z.string().nullable(),
  scopes: z.array(IntegrationScopeSchema),
  status: IntegrationClientStatusEnumSchema,
  active_key_count: z.number().int().nonnegative(),
  last_used_at: zDate.nullable(),
  created_by: z.string(),
  updated_by: z.string().nullable(),
  created_at: zDate,
  updated_at: zDate,
  api_keys: z.array(ResponseIntegrationApiKeySchema),
}).strict();
export type ResponseIntegrationClientDTO = z.infer<typeof ResponseIntegrationClientSchema>;
```

- [ ] **Step 4: Jalankan, pastikan lulus**

Run: `cd packages/shared && bun test src/integration/client/client.schema.test.ts && bun run check`
Expected: PASS (R005/R009 bersih).

- [ ] **Step 5: Commit**

```bash
git add packages/shared/src/integration/client
git commit -m "feat(shared): add integration client and api key contracts

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

### Task 4: Schema katalog (query, cursor, FG, outlet, envelope)

**REQUIRED SKILL:** `backend-schema-dto`, `backend-type-safety`

**Files:**
- Create: `packages/shared/src/integration/catalog/catalog.schema.ts`
- Create: `packages/shared/src/integration/catalog/fg/fg.schema.ts`
- Create: `packages/shared/src/integration/catalog/outlet/outlet.schema.ts`
- Create: `packages/shared/src/integration/catalog/catalog.schema.test.ts`

**Interfaces:**
- Consumes: `ResponseFGSchema` (`inventory/fg/fg.schema.ts`), `ResponseOutletSchema` (`outlet/outlet.schema.ts`).
- Produces: `QueryIntegrationCatalogSchema`/`DTO` (output: `{ updated_since?: Date; cursor?: IntegrationCatalogCursorDTO; take: number; codes?: string[]; search?: string }`), `IntegrationCatalogCursorSchema`/`DTO` (= `IntegrationCatalogFullCursor | IntegrationCatalogIncrementalCursor`, yaitu `{ mode: "full"; slug }` atau `{ mode: "incremental"; updated_at: Date; slug }`), `encodeIntegrationCatalogCursor(cursor)`, type `IntegrationCatalogPage<T> = { items: T[]; next_cursor: string | null; server_time: Date }`, `integrationCatalogPageOf(item)`, `ResponseIntegrationFGSchema`/`DTO`, `ResponseIntegrationOutletSchema`/`DTO`.

- [ ] **Step 1: Tulis test yang gagal**

`packages/shared/src/integration/catalog/catalog.schema.test.ts`:

```ts
import { expect, test } from "bun:test";
import { QueryIntegrationCatalogSchema, encodeIntegrationCatalogCursor, integrationCatalogPageOf } from "./catalog.schema.js";
import { ResponseIntegrationFGSchema } from "./fg/fg.schema.js";
import { ResponseIntegrationOutletSchema } from "./outlet/outlet.schema.js";

test("take defaults to 100 and is capped at 500", () => {
  expect(QueryIntegrationCatalogSchema.parse({})).toEqual({ take: 100 });
  expect(QueryIntegrationCatalogSchema.parse({ take: "500" })).toEqual({ take: 500 });
  expect(QueryIntegrationCatalogSchema.safeParse({ take: "501" }).success).toBe(false);
});

test("full cursor round-trips without updated_since", () => {
  const cursor = encodeIntegrationCatalogCursor({ mode: "full", slug: "edp-rose-30ml" });
  expect(cursor).toMatch(/^[A-Za-z0-9_-]+$/);
  expect(QueryIntegrationCatalogSchema.parse({ cursor }).cursor).toEqual({ mode: "full", slug: "edp-rose-30ml" });
});

test("incremental cursor round-trips with updated_since", () => {
  const cursor = encodeIntegrationCatalogCursor({ mode: "incremental", updated_at: new Date("2026-10-15T01:02:03.456Z"), slug: "edp-rose-30ml" });
  const parsed = QueryIntegrationCatalogSchema.parse({ updated_since: "2026-10-01T00:00:00+07:00", cursor });
  expect(parsed.updated_since?.toISOString()).toBe("2026-09-30T17:00:00.000Z");
  expect(parsed.cursor).toEqual({ mode: "incremental", updated_at: new Date("2026-10-15T01:02:03.456Z"), slug: "edp-rose-30ml" });
});

test("codes is a unique comma list (1–100) and search is trimmed", () => {
  expect(QueryIntegrationCatalogSchema.parse({ codes: "FG-001, FG-002", search: " rose " })).toEqual({ codes: ["FG-001", "FG-002"], search: "rose", take: 100 });
  expect(QueryIntegrationCatalogSchema.safeParse({ codes: "FG-001,FG-001" }).success).toBe(false);
  expect(QueryIntegrationCatalogSchema.safeParse({ codes: " , " }).success).toBe(false);
  expect(QueryIntegrationCatalogSchema.safeParse({ codes: Array.from({ length: 101 }, (_, i) => `C${i}`).join(",") }).success).toBe(false);
});

test("cursor mode must match the sync mode; tampered cursors, page and unknown params are rejected", () => {
  const full = encodeIntegrationCatalogCursor({ mode: "full", slug: "a" });
  const inc = encodeIntegrationCatalogCursor({ mode: "incremental", updated_at: new Date(), slug: "a" });
  expect(QueryIntegrationCatalogSchema.safeParse({ updated_since: "2026-10-01T00:00:00Z", cursor: full }).success).toBe(false);
  expect(QueryIntegrationCatalogSchema.safeParse({ cursor: inc }).success).toBe(false);
  expect(QueryIntegrationCatalogSchema.safeParse({ cursor: "not-a-cursor" }).success).toBe(false);
  expect(QueryIntegrationCatalogSchema.safeParse({ page: "2" }).success).toBe(false);
  expect(QueryIntegrationCatalogSchema.safeParse({ updated_since: "kemarin" }).success).toBe(false);
  expect(QueryIntegrationCatalogSchema.safeParse({ updated_sinse: "2026-10-01T00:00:00Z" }).success).toBe(false);
});

const fg = {
  slug: "edp-rose-30ml", code: "FG-001", name: "EDP Rose", gender: "WOMEN", status: "ACTIVE", size: 30,
  category: "EDP", unit: "PCS", description: null, is_others: false,
  created_at: "2026-10-15T00:00:00.000Z", updated_at: "2026-10-15T00:00:00.000Z", deleted_at: null,
};

test("FG item is strict and excludes internal fields", () => {
  expect(ResponseIntegrationFGSchema.safeParse(fg).success).toBe(true);
  for (const extra of [{ id: "uuid" }, { updated_by: "a" }, { forecast_param: null }, { forecast_group: null }]) {
    expect(ResponseIntegrationFGSchema.safeParse({ ...fg, ...extra }).success).toBe(false);
  }
});

test("outlet item is strict and excludes supplies", () => {
  const outlet = {
    slug: "kemang", code: "OUT-01", name: "Kemang", type: "RETAIL", phone: null, address: null,
    latitude: -6.26, longitude: 106.81, created_at: "2026-10-15T00:00:00.000Z", updated_at: "2026-10-15T00:00:00.000Z", deleted_at: null,
  };
  expect(ResponseIntegrationOutletSchema.safeParse(outlet).success).toBe(true);
  expect(ResponseIntegrationOutletSchema.safeParse({ ...outlet, supplies: [] }).success).toBe(false);
});

test("page envelope is exactly { items, next_cursor, server_time }", () => {
  const page = integrationCatalogPageOf(ResponseIntegrationFGSchema);
  const server_time = "2026-10-15T00:00:00.000Z";
  expect(page.safeParse({ items: [fg], next_cursor: null, server_time }).success).toBe(true);
  expect(page.safeParse({ items: [fg], next_cursor: "abc", server_time }).success).toBe(true);
  expect(page.safeParse({ items: [fg], next_cursor: null }).success).toBe(false);
  expect(page.safeParse({ items: [fg], next_cursor: null, server_time, total: 1 }).success).toBe(false);
});
```

- [ ] **Step 2: Jalankan, pastikan gagal**

Run: `cd packages/shared && bun test src/integration/catalog/catalog.schema.test.ts`
Expected: FAIL (module not found).

- [ ] **Step 3: Implementasi**

`packages/shared/src/integration/catalog/catalog.schema.ts`:

```ts
import { z } from "zod";
import { zDate, zQueryNumber } from "../../lib/boundary.js";

// Keyset untuk kedua mode (spec D10/§19): full by slug, incremental by (updated_at, slug).
export type IntegrationCatalogFullCursor = { mode: "full"; slug: string };
export type IntegrationCatalogIncrementalCursor = { mode: "incremental"; updated_at: Date; slug: string };

const CursorPayloadSchema = z.discriminatedUnion("m", [
  z.object({ m: z.literal("full"), s: z.string().min(1).max(150) }).strict(),
  z.object({ m: z.literal("inc"), u: z.iso.datetime({ offset: true }), s: z.string().min(1).max(150) }).strict(),
]);

// Cursor opaque = base64url(encodeURIComponent(JSON)). encodeURIComponent menjaga btoa tetap Latin-1.
const toBase64Url = (value: string): string =>
  btoa(value).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const fromBase64Url = (value: string): string => {
  const base64 = value.replace(/-/g, "+").replace(/_/g, "/");
  return atob(base64.padEnd(base64.length + ((4 - (base64.length % 4)) % 4), "="));
};

export const encodeIntegrationCatalogCursor = (cursor: IntegrationCatalogFullCursor | IntegrationCatalogIncrementalCursor): string =>
  toBase64Url(encodeURIComponent(JSON.stringify(
    cursor.mode === "full"
      ? { m: "full", s: cursor.slug }
      : { m: "inc", u: cursor.updated_at.toISOString(), s: cursor.slug },
  )));

export const IntegrationCatalogCursorSchema = z.string().trim().min(1).max(512)
  .transform((raw, ctx): IntegrationCatalogFullCursor | IntegrationCatalogIncrementalCursor => {
    try {
      const decoded: unknown = JSON.parse(decodeURIComponent(fromBase64Url(raw)));
      const parsed = CursorPayloadSchema.safeParse(decoded);
      if (parsed.success) {
        return parsed.data.m === "full"
          ? { mode: "full", slug: parsed.data.s }
          : { mode: "incremental", updated_at: new Date(parsed.data.u), slug: parsed.data.s };
      }
    } catch {
      // jatuh ke issue di bawah
    }
    ctx.addIssue({ code: "custom", message: "Cursor tidak valid" });
    return z.NEVER;
  });
export type IntegrationCatalogCursorDTO = z.infer<typeof IntegrationCatalogCursorSchema>;

export const QueryIntegrationCatalogSchema = z.object({
  updated_since: z.iso.datetime({ offset: true, message: "updated_since harus ISO-8601 date-time" })
    .transform((value) => new Date(value)).optional(),
  cursor: IntegrationCatalogCursorSchema.optional(),
  take: zQueryNumber.pipe(z.number().int().min(1).max(500)).default(100),
  // Kebutuhan Ecommerce: ambil beberapa SKU sekaligus.
  codes: z.string().transform((raw) => raw.split(",").map((code) => code.trim()).filter(Boolean))
    .pipe(z.array(z.string().max(100)).min(1, "codes minimal 1").max(100, "codes maksimal 100")
      .refine((codes) => new Set(codes).size === codes.length, "codes tidak boleh duplikat"))
    .optional(),
  search: z.string().trim().min(1).max(100).optional(),
}).strict().superRefine((query, ctx) => {
  if (!query.cursor) return;
  const expected = query.updated_since ? "incremental" : "full";
  if (query.cursor.mode !== expected) {
    ctx.addIssue({ code: "custom", path: ["cursor"], message: "cursor tidak sesuai mode sync (full tanpa updated_since, incremental dengan updated_since)" });
  }
});
export type QueryIntegrationCatalogDTO = z.infer<typeof QueryIntegrationCatalogSchema>;

// server_time = jam server saat request diproses; consumer memakai server_time halaman pertama sebagai watermark (spec §7.6).
export type IntegrationCatalogPage<T> = { items: T[]; next_cursor: string | null; server_time: Date };

export const integrationCatalogPageOf = <T extends z.ZodType>(item: T) =>
  z.object({ items: z.array(item), next_cursor: z.string().nullable(), server_time: zDate }).strict();
```

`packages/shared/src/integration/catalog/fg/fg.schema.ts`:

```ts
import { z } from "zod";
import { ResponseFGSchema } from "../../../inventory/fg/fg.schema.js";

// Subset publik DTO FG yang sudah ada (spec D9) — tanpa id, updated_by, forecast_*.
export const ResponseIntegrationFGSchema = ResponseFGSchema.pick({
  slug: true, code: true, name: true, gender: true, status: true, size: true, category: true, unit: true,
  description: true, is_others: true, created_at: true, updated_at: true, deleted_at: true,
}).strict();
export type ResponseIntegrationFGDTO = z.infer<typeof ResponseIntegrationFGSchema>;
```

`packages/shared/src/integration/catalog/outlet/outlet.schema.ts`:

```ts
import { z } from "zod";
import { ResponseOutletSchema } from "../../../outlet/outlet.schema.js";

// Subset publik DTO outlet yang sudah ada (spec D9) — tanpa id, updated_by, supplies.
export const ResponseIntegrationOutletSchema = ResponseOutletSchema.pick({
  slug: true, code: true, name: true, type: true, phone: true, address: true, latitude: true, longitude: true,
  created_at: true, updated_at: true, deleted_at: true,
}).strict();
export type ResponseIntegrationOutletDTO = z.infer<typeof ResponseIntegrationOutletSchema>;
```

- [ ] **Step 4: Jalankan, pastikan lulus**

Run: `cd packages/shared && bun test src/integration && bun run gate`
Expected: PASS.

- [ ] **Step 5: Commit (contract handoff)**

```bash
git add packages/shared/src/integration/catalog
git commit -m "feat(shared): add integration catalog contracts

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

Catat SHA commit ini sebagai **Contract commit** di Execution Context. Setelah ini, track BE (Task 5–10) dan FE (Task 11–14) boleh berjalan paralel (file disjoint).

---

## Phase 3A — Backend track (serial; satu owner test slot)

### Task 5: Utilitas key & registry Redis

**REQUIRED SKILL:** `backend-service`, `backend-type-safety`, `backend-testing`

**Files:**
- Create: `apps/api/src/lib/integration-key.ts`
- Create: `apps/api/src/lib/integration-auth-registry.ts`
- Create: `apps/api/src/test/lib/integration-key.test.ts`

**Interfaces:**
- Produces:
  - `generateIntegrationKey(): GeneratedIntegrationKey` (`{ prefix, secret, apiKey, hash }`), `parseIntegrationKey(raw: string): ParsedIntegrationKey | null` (`{ prefix, secret }`), `hashIntegrationSecret(secret: string): string`.
  - `IntegrationKeyEntrySchema`, type `IntegrationKeyEntry = { keyId: string; prefix: string; expiresAt: string | null; client: { id: string; code: string; status: "ACTIVE" | "SUSPENDED"; scopes: string[] } }`, type `IntegrationRegistryLookup = { status: "hit"; entry } | { status: "absent" } | { status: "unbuilt"; gen: number } | { status: "unavailable" }`, `INTEGRATION_AUTH_GEN_KEY = "integration:auth-gen"`, `INTEGRATION_REGISTRY_TTL_SEC = 60`, `integrationRegistryKey(gen: number): string`, `lookupIntegrationRegistry(hash): Promise<IntegrationRegistryLookup>`, `writeIntegrationRegistry(gen, entries: ReadonlyArray<readonly [string, IntegrationKeyEntry]>): Promise<void>`, `bumpIntegrationAuthGeneration(): Promise<void>`.

- [ ] **Step 1: Tulis test yang gagal**

`apps/api/src/test/lib/integration-key.test.ts`:

```ts
import { beforeEach, describe, expect, test } from "bun:test";
import { redisClient } from "../../config/redis.js";
import { generateIntegrationKey, hashIntegrationSecret, parseIntegrationKey } from "../../lib/integration-key.js";
import {
    INTEGRATION_AUTH_GEN_KEY, INTEGRATION_REGISTRY_TTL_SEC, bumpIntegrationAuthGeneration, integrationRegistryKey,
    lookupIntegrationRegistry, writeIntegrationRegistry, type IntegrationKeyEntry,
} from "../../lib/integration-auth-registry.js";
import { flushRedis } from "../setup.js";

describe("integration key format", () => {
    test("generate → parse → hash round-trips", () => {
        const key = generateIntegrationKey();
        expect(key.apiKey).toMatch(/^erp_[a-z0-9]{8}_[A-Za-z0-9_-]{43}$/);
        expect(parseIntegrationKey(key.apiKey)).toEqual({ prefix: key.prefix, secret: key.secret });
        expect(key.hash).toBe(hashIntegrationSecret(key.secret));
        expect(key.hash).toMatch(/^[0-9a-f]{64}$/);
    });

    test("each generated key is unique", () => {
        const keys = Array.from({ length: 50 }, () => generateIntegrationKey());
        expect(new Set(keys.map((k) => k.prefix)).size).toBe(50);
        expect(new Set(keys.map((k) => k.hash)).size).toBe(50);
    });

    test("malformed keys and PASETO tokens are rejected without throwing", () => {
        for (const raw of ["", "erp_", "erp_ABCDEFGH_" + "a".repeat(43), "erp_abcdefgh_short", "v3.local.abc", `erp_abcdefgh_${"a".repeat(43)}x`]) {
            expect(parseIntegrationKey(raw)).toBeNull();
        }
    });
});

describe("integration auth registry", () => {
    beforeEach(flushRedis);
    const entry: IntegrationKeyEntry = {
        keyId: "k1", prefix: "abcdefgh", expiresAt: null,
        client: { id: "c1", code: "pos", status: "ACTIVE", scopes: ["integration:catalog:read"] },
    };

    test("unbuilt → write → hit / absent, with TTL", async () => {
        expect(await lookupIntegrationRegistry("h1")).toEqual({ status: "unbuilt", gen: 0 });
        await writeIntegrationRegistry(0, [["h1", entry]]);
        expect(await lookupIntegrationRegistry("h1")).toEqual({ status: "hit", entry });
        expect(await lookupIntegrationRegistry("unknown")).toEqual({ status: "absent" });
        const ttl = await redisClient.ttl(integrationRegistryKey(0));
        expect(ttl).toBeGreaterThan(0);
        expect(ttl).toBeLessThanOrEqual(INTEGRATION_REGISTRY_TTL_SEC);
    });

    test("an empty registry is still 'built' so unknown keys never trigger a rebuild", async () => {
        await writeIntegrationRegistry(0, []);
        expect(await lookupIntegrationRegistry("h1")).toEqual({ status: "absent" });
    });

    test("bumping the generation makes the previous registry invisible", async () => {
        await writeIntegrationRegistry(0, [["h1", entry]]);
        await bumpIntegrationAuthGeneration();
        expect(await lookupIntegrationRegistry("h1")).toEqual({ status: "unbuilt", gen: 1 });
        expect(await redisClient.ttl(INTEGRATION_AUTH_GEN_KEY)).toBe(-1);
    });

    test("rewriting a generation replaces old fields atomically", async () => {
        await writeIntegrationRegistry(0, [["h1", entry]]);
        await writeIntegrationRegistry(0, [["h2", entry]]);
        expect(await lookupIntegrationRegistry("h1")).toEqual({ status: "absent" });
        expect((await lookupIntegrationRegistry("h2")).status).toBe("hit");
    });

    test("a corrupt entry reads as absent (deny)", async () => {
        await writeIntegrationRegistry(0, []);
        await redisClient.hset(integrationRegistryKey(0), "h3", "{not json");
        expect(await lookupIntegrationRegistry("h3")).toEqual({ status: "absent" });
    });
});
```

- [ ] **Step 2: Jalankan, pastikan gagal**

Run: `cd apps/api && NODE_ENV=test bun test --serial --timeout 60000 src/test/lib/integration-key.test.ts`
Expected: FAIL (module not found).

- [ ] **Step 3: Implementasi**

`apps/api/src/lib/integration-key.ts`:

```ts
import { createHash, randomBytes } from "node:crypto";

// erp_<prefix>_<secret>: prefix = bagian publik (disimpan plaintext), secret = 32 byte base64url (43 char).
const KEY_PATTERN = /^erp_([a-z0-9]{8})_([A-Za-z0-9_-]{43})$/;
const PREFIX_ALPHABET = "abcdefghijklmnopqrstuvwxyz0123456789";

export type ParsedIntegrationKey = { prefix: string; secret: string };
export type GeneratedIntegrationKey = ParsedIntegrationKey & { apiKey: string; hash: string };

// SHA-256 cukup: secret 256-bit acak tidak bisa di-brute-force; hash lambat hanya membuang CPU per request (spec D11).
export const hashIntegrationSecret = (secret: string): string => createHash("sha256").update(secret).digest("hex");

const randomPrefix = (): string =>
    Array.from(randomBytes(8), (byte) => PREFIX_ALPHABET[byte % PREFIX_ALPHABET.length]).join("");

export const generateIntegrationKey = (): GeneratedIntegrationKey => {
    const prefix = randomPrefix();
    const secret = randomBytes(32).toString("base64url");
    return { prefix, secret, apiKey: `erp_${prefix}_${secret}`, hash: hashIntegrationSecret(secret) };
};

export const parseIntegrationKey = (raw: string): ParsedIntegrationKey | null => {
    const match = KEY_PATTERN.exec(raw);
    if (!match?.[1] || !match[2]) return null;
    return { prefix: match[1], secret: match[2] };
};
```

`apps/api/src/lib/integration-auth-registry.ts`:

```ts
import { z } from "zod";
import { IntegrationClientStatusEnumSchema } from "@erp/shared/enums";
import { redisClient } from "../config/redis.js";
import { logger } from "./logger.js";

// Generation counter global (spec §6.2): naik setelah setiap mutasi otorisasi; tanpa TTL.
export const INTEGRATION_AUTH_GEN_KEY = "integration:auth-gen";
export const INTEGRATION_REGISTRY_TTL_SEC = 60;
// Penanda "sudah dibangun" agar registry kosong tetap dianggap ada (key palsu tidak memicu rebuild/DB).
const BUILT_FIELD = "__built";

export const IntegrationKeyEntrySchema = z.object({
    keyId: z.string(),
    prefix: z.string(),
    expiresAt: z.string().nullable(),
    client: z.object({
        id: z.string(),
        code: z.string(),
        status: IntegrationClientStatusEnumSchema,
        scopes: z.array(z.string()),
    }),
});
export type IntegrationKeyEntry = z.infer<typeof IntegrationKeyEntrySchema>;

export type IntegrationRegistryLookup =
    | { status: "hit"; entry: IntegrationKeyEntry }
    | { status: "absent" }
    | { status: "unbuilt"; gen: number }
    | { status: "unavailable" };

export const integrationRegistryKey = (gen: number): string => `integration:auth-registry:${gen}`;

const parseEntry = (raw: string): IntegrationKeyEntry | null => {
    try {
        const value: unknown = JSON.parse(raw);
        const parsed = IntegrationKeyEntrySchema.safeParse(value);
        return parsed.success ? parsed.data : null;
    } catch {
        return null;
    }
};

export async function lookupIntegrationRegistry(hash: string): Promise<IntegrationRegistryLookup> {
    try {
        const rawGen = await redisClient.get(INTEGRATION_AUTH_GEN_KEY);
        const gen = rawGen === null ? 0 : Number(rawGen);
        if (!Number.isSafeInteger(gen) || gen < 0) return { status: "unavailable" };
        const [built, raw] = await redisClient.hmget(integrationRegistryKey(gen), BUILT_FIELD, hash);
        if (built === null || built === undefined) return { status: "unbuilt", gen };
        if (raw === null || raw === undefined) return { status: "absent" };
        const entry = parseEntry(raw);
        return entry ? { status: "hit", entry } : { status: "absent" };
    } catch (error) {
        logger.error("Integration auth registry read failed", { error });
        return { status: "unavailable" };
    }
}

// Ditulis di bawah generasi yang dibaca SEBELUM query DB. Penulis terlambat menulis ke generasi lama
// yang tidak dibaca lagi setelah admin INCR (race revoke, F2).
export async function writeIntegrationRegistry(
    gen: number,
    entries: ReadonlyArray<readonly [string, IntegrationKeyEntry]>,
): Promise<void> {
    const key = integrationRegistryKey(gen);
    const fields: Record<string, string> = { [BUILT_FIELD]: "1" };
    for (const [hash, entry] of entries) fields[hash] = JSON.stringify(entry);
    try {
        await redisClient.multi().del(key).hset(key, fields).expire(key, INTEGRATION_REGISTRY_TTL_SEC).exec();
    } catch (error) {
        logger.error("Integration auth registry write failed", { error });
    }
}

// Dipanggil SETELAH commit DB. Bila gagal, status basi dibatasi TTL registry 60 s.
export async function bumpIntegrationAuthGeneration(): Promise<void> {
    try {
        await redisClient.incr(INTEGRATION_AUTH_GEN_KEY);
    } catch (error) {
        logger.error("Integration auth generation bump failed", { error });
    }
}
```

- [ ] **Step 4: Jalankan, pastikan lulus**

Run: `cd apps/api && NODE_ENV=test bun test --serial --timeout 60000 src/test/lib/integration-key.test.ts && bun run check:conventions`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add apps/api/src/lib/integration-key.ts apps/api/src/lib/integration-auth-registry.ts apps/api/src/test/lib/integration-key.test.ts
git commit -m "feat(api): add integration api key format and auth registry

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

### Task 6: Auth service, middleware, scope guard, rate limiter

**REQUIRED SKILL:** `backend-service`, `backend-controller-routes`, `backend-type-safety`, `backend-testing`, `rbac-permissions`

**Files:**
- Create: `apps/api/src/modules/integration/auth/integration-auth.service.ts`
- Create: `apps/api/src/middleware/integration-auth.ts`
- Create: `apps/api/src/middleware/integration-scope.ts`
- Modify: `apps/api/src/types/index.ts`
- Modify: `apps/api/src/middleware/rate.limit.ts` (opsi `skip` async sebelum block check, `identify`, header `Retry-After`)
- Modify: `apps/api/src/config/env.ts` (`INTEGRATION_RATE_LIMIT_PER_MIN`)
- Modify: `apps/api/src/app.ts` (global limiter `skip`)
- Create: `apps/api/src/test/integration/integration.fixture.ts`
- Create: `apps/api/src/test/integration/integration-auth.test.ts`
- Modify: `apps/api/src/test/middleware/rate.limit.test.ts`

**Interfaces:**
- Consumes: Task 5.
- Produces:
  - `resolveIntegrationKey(hash: string): Promise<IntegrationKeyEntry | null>`, `touchIntegrationKeyUsage(keyId: string, ip: string | null): Promise<void>`.
  - `type IntegrationClientContext = { id: string; code: string; scopes: string[]; keyId: string }` (di `types/index.ts`).
  - `authenticateIntegration` (Hono middleware), `bearerIntegrationKey(header?: string): ParsedIntegrationKey | null`, `isVerifiedIntegrationRequest(c: Context): Promise<boolean>`.
  - `requireScope(scope: IntegrationScopeDTO)`.
  - `rateLimiter` opsi baru `skip?: (c: Context) => boolean | Promise<boolean>` (dievaluasi sebelum block check), `identify?: (c: Context) => string`.
  - Fixture `createIntegrationClientWithKey(opts)`, `cleanupIntegrationClients()`, `INTEGRATION_TEST_CODE_PREFIX = "it_"`.

- [ ] **Step 1: Fixture test**

`apps/api/src/test/integration/integration.fixture.ts`:

```ts
import prisma from "../../config/prisma.js";
import { generateIntegrationKey, type GeneratedIntegrationKey } from "../../lib/integration-key.js";

export const INTEGRATION_TEST_CODE_PREFIX = "it_";

type FixtureOptions = {
    code: string;
    scopes?: string[];
    status?: "ACTIVE" | "SUSPENDED";
    expiresAt?: Date | null;
    revoked?: boolean;
};

// Menulis langsung ke DB tanpa INCR generasi — test yang sudah membangun registry harus flushRedis/bump sendiri.
export async function createIntegrationClientWithKey(opts: FixtureOptions): Promise<{
    clientId: string; keyId: string; key: GeneratedIntegrationKey; authHeader: { Authorization: string };
}> {
    const client = await prisma.integrationClient.create({
        data: {
            code: `${INTEGRATION_TEST_CODE_PREFIX}${opts.code}`,
            name: opts.code,
            scopes: opts.scopes ?? ["integration:catalog:read"],
            status: opts.status ?? "ACTIVE",
            created_by: "fixture@test.local",
        },
    });
    const key = generateIntegrationKey();
    const row = await prisma.integrationApiKey.create({
        data: {
            client_id: client.id, key_prefix: key.prefix, key_hash: key.hash, label: "fixture",
            expires_at: opts.expiresAt ?? null, revoked_at: opts.revoked ? new Date() : null, created_by: "fixture@test.local",
        },
    });
    return { clientId: client.id, keyId: row.id, key, authHeader: { Authorization: `Bearer ${key.apiKey}` } };
}

export async function cleanupIntegrationClients(): Promise<void> {
    await prisma.integrationApiKey.deleteMany({ where: { client: { code: { startsWith: INTEGRATION_TEST_CODE_PREFIX } } } });
    await prisma.integrationClient.deleteMany({ where: { code: { startsWith: INTEGRATION_TEST_CODE_PREFIX } } });
}
```

- [ ] **Step 2: Tulis test middleware yang gagal**

`apps/api/src/test/integration/integration-auth.test.ts`:

```ts
import { afterAll, afterEach, beforeEach, describe, expect, test } from "bun:test";
import { Hono } from "hono";
import prisma from "../../config/prisma.js";
import { env } from "../../config/env.js";
import { redisClient } from "../../config/redis.js";
import { errorHandler } from "../../middleware/error.handler.js";
import { authenticateIntegration, isVerifiedIntegrationRequest } from "../../middleware/integration-auth.js";
import { requireScope } from "../../middleware/integration-scope.js";
import { rateLimiter, rateLimitBlockKey } from "../../middleware/rate.limit.js";
import { generateIntegrationKey } from "../../lib/integration-key.js";
import { bumpIntegrationAuthGeneration, integrationRegistryKey, writeIntegrationRegistry } from "../../lib/integration-auth-registry.js";
import { encryptAccess } from "../../lib/paseto.js";
import type { IntegrationClientContext } from "../../types/index.js";
import { flushRedis, TEST_SUPERADMIN_ID } from "../setup.js";
import { cleanupIntegrationClients, createIntegrationClientWithKey } from "./integration.fixture.js";

function guardedApp() {
    const app = new Hono<{ Variables: { integrationClient: IntegrationClientContext } }>();
    app.onError(errorHandler);
    app.use("*", authenticateIntegration);
    app.get("/open", (c) => c.json({ code: c.get("integrationClient").code }));
    app.get("/catalog", requireScope("integration:catalog:read"), (c) => c.json({ ok: true }));
    return app;
}

beforeEach(async () => {
    await cleanupIntegrationClients();
    await flushRedis();
});
afterAll(cleanupIntegrationClients);

describe("authenticateIntegration", () => {
    test("valid key sets the client context and builds the registry for the current generation", async () => {
        const { key, authHeader } = await createIntegrationClientWithKey({ code: "valid" });
        const res = await guardedApp().request("/open", { headers: authHeader });
        expect(res.status).toBe(200);
        expect(await res.json()).toEqual({ code: "it_valid" });
        expect(await redisClient.hexists(integrationRegistryKey(0), key.hash)).toBe(1);
    });

    test("missing, malformed, unknown, revoked and expired keys share one 401 body", async () => {
        const revoked = await createIntegrationClientWithKey({ code: "revoked", revoked: true });
        const expired = await createIntegrationClientWithKey({ code: "expired", expiresAt: new Date(Date.now() - 1000) });
        const user = await encryptAccess({ sub: TEST_SUPERADMIN_ID, role: "superadmin", perms: [], is_system: true, email: "x@test.local" });
        const headers: Array<Record<string, string>> = [
            {}, { Authorization: "Bearer nope" }, { Authorization: `Bearer erp_abcdefgh_${"a".repeat(43)}` },
            revoked.authHeader, expired.authHeader, { Authorization: `Bearer ${user}` },
        ];
        for (const h of headers) {
            const res = await guardedApp().request("/open", { headers: h });
            expect(res.status).toBe(401);
            expect(await res.json()).toMatchObject({ code: "INTEGRATION_UNAUTHORIZED", message: "Invalid API key" });
        }
    });

    test("unknown keys are answered from the built registry without a DB lookup", async () => {
        const { authHeader } = await createIntegrationClientWithKey({ code: "warm" });
        await guardedApp().request("/open", { headers: authHeader }); // membangun registry
        await cleanupIntegrationClients(); // DB kosong; registry generasi ini tetap dipakai sampai TTL/INCR
        const fake = { Authorization: `Bearer ${generateIntegrationKey().apiKey}` };
        expect((await guardedApp().request("/open", { headers: fake })).status).toBe(401);
        expect(await redisClient.hlen(integrationRegistryKey(0))).toBe(2); // __built + key lama, tidak dibangun ulang
    });

    test("a key whose prefix does not match its hash is rejected", async () => {
        const { key } = await createIntegrationClientWithKey({ code: "prefix" });
        const res = await guardedApp().request("/open", { headers: { Authorization: `Bearer erp_zzzzzzzz_${key.secret}` } });
        expect(res.status).toBe(401);
    });

    test("suspended client is 403", async () => {
        const { authHeader } = await createIntegrationClientWithKey({ code: "susp", status: "SUSPENDED" });
        const res = await guardedApp().request("/open", { headers: authHeader });
        expect(res.status).toBe(403);
        expect(await res.json()).toMatchObject({ code: "INTEGRATION_CLIENT_SUSPENDED" });
    });

    test("expiry is checked at request time even while the registry is warm", async () => {
        const { authHeader } = await createIntegrationClientWithKey({ code: "soon", expiresAt: new Date(Date.now() + 1500) });
        expect((await guardedApp().request("/open", { headers: authHeader })).status).toBe(200);
        await Bun.sleep(1700);
        expect((await guardedApp().request("/open", { headers: authHeader })).status).toBe(401);
    });

    test("usage is recorded at most once per minute", async () => {
        const { keyId, authHeader } = await createIntegrationClientWithKey({ code: "usage" });
        await guardedApp().request("/open", { headers: authHeader });
        await Bun.sleep(100);
        const first = await prisma.integrationApiKey.findUniqueOrThrow({ where: { id: keyId } });
        expect(first.last_used_at).not.toBeNull();
        await guardedApp().request("/open", { headers: authHeader });
        await Bun.sleep(100);
        const second = await prisma.integrationApiKey.findUniqueOrThrow({ where: { id: keyId } });
        expect(second.last_used_at?.getTime()).toBe(first.last_used_at?.getTime());
    });
});

describe("generation counter (F2)", () => {
    test("a registry written late under the old generation is ignored after revoke", async () => {
        const { key, keyId, clientId, authHeader } = await createIntegrationClientWithKey({ code: "race" });
        // Request A membaca generasi 0 dan DB (key aktif) ...
        const staleEntry = {
            keyId, prefix: key.prefix, expiresAt: null,
            client: { id: clientId, code: "it_race", status: "ACTIVE" as const, scopes: ["integration:catalog:read"] },
        };
        // ... admin revoke commit lalu INCR ...
        await prisma.integrationApiKey.update({ where: { id: keyId }, data: { revoked_at: new Date() } });
        await bumpIntegrationAuthGeneration();
        // ... lalu A menulis registry lamanya.
        await writeIntegrationRegistry(0, [[key.hash, staleEntry]]);
        expect((await guardedApp().request("/open", { headers: authHeader })).status).toBe(401);
    });

    test("a key created after the registry was built works as soon as the generation is bumped", async () => {
        const first = await createIntegrationClientWithKey({ code: "first" });
        expect((await guardedApp().request("/open", { headers: first.authHeader })).status).toBe(200);
        const second = await createIntegrationClientWithKey({ code: "second" });
        expect((await guardedApp().request("/open", { headers: second.authHeader })).status).toBe(401); // registry lama
        await bumpIntegrationAuthGeneration(); // admin createKey melakukan ini setelah commit (Task 8)
        expect((await guardedApp().request("/open", { headers: second.authHeader })).status).toBe(200);
    });
});

describe("global limiter skip (R2-F1/F3/F4)", () => {
    const namespaces: string[] = [];
    afterEach(async () => {
        for (const ns of namespaces.splice(0)) {
            const keys = await redisClient.keys(`ratelimit:*:${ns}:*`);
            if (keys.length) await redisClient.del(...keys);
        }
    });

    async function asProduction(action: () => Promise<void>): Promise<void> {
        const previous = env.NODE_ENV;
        env.NODE_ENV = "production";
        try { await action(); } finally { env.NODE_ENV = previous; }
    }

    function limitedIntegrationApp() {
        const namespace = `test-int-${crypto.randomUUID()}`;
        namespaces.push(namespace);
        const app = new Hono<{ Variables: { integrationClient: IntegrationClientContext } }>();
        app.onError(errorHandler);
        app.use("*", rateLimiter({ namespace, maxRequests: 2, interval: 60, temporaryBlockDuration: 60, enableBlocking: true, skip: isVerifiedIntegrationRequest }));
        app.use("/api/integration/*", authenticateIntegration);
        app.get("/api/integration/v1/ping", (c) => c.json({ code: c.get("integrationClient").code }));
        return { app, namespace };
    }

    test("fake keys exhaust the IP bucket, yet a valid key from the same IP is still served", async () => {
        const valid = await createIntegrationClientWithKey({ code: "shared" });
        const suspended = await createIntegrationClientWithKey({ code: "frozen", status: "SUSPENDED" });
        await asProduction(async () => {
            const { app, namespace } = limitedIntegrationApp();
            const fake = { Authorization: `Bearer ${generateIntegrationKey().apiKey}` };
            expect((await app.request("/api/integration/v1/ping", { headers: fake })).status).toBe(401);
            expect((await app.request("/api/integration/v1/ping", { headers: fake })).status).toBe(401);
            expect((await app.request("/api/integration/v1/ping", { headers: fake })).status).toBe(429);
            // IP terblokir; block key memiliki TTL (tidak permanen).
            const blockTtl = await redisClient.ttl(rateLimitBlockKey(namespace, "127.0.0.1"));
            expect(blockTtl).toBeGreaterThan(0);
            for (let i = 0; i < 5; i++) {
                expect((await app.request("/api/integration/v1/ping", { headers: valid.authHeader })).status).toBe(200);
            }
            // Key client suspended tidak dilewati → ikut terblokir di IP yang sama.
            expect((await app.request("/api/integration/v1/ping", { headers: suspended.authHeader })).status).toBe(429);
        });
    });

    test("only verified keys of ACTIVE clients on the integration prefix are skipped", async () => {
        const valid = await createIntegrationClientWithKey({ code: "skip" });
        const suspended = await createIntegrationClientWithKey({ code: "noskip", status: "SUSPENDED" });
        const check = async (path: string, auth?: string): Promise<boolean> => {
            const app = new Hono();
            let result = false;
            app.all("*", async (c) => { result = await isVerifiedIntegrationRequest(c); return c.text("ok"); });
            await app.request(path, { headers: auth ? { Authorization: auth } : {} });
            return result;
        };
        expect(await check("/api/integration/v1/catalog/outlets", valid.authHeader.Authorization)).toBe(true);
        expect(await check("/api/integration/v1/catalog/outlets", suspended.authHeader.Authorization)).toBe(false);
        expect(await check("/api/integration/v1/catalog/outlets", `Bearer ${generateIntegrationKey().apiKey}`)).toBe(false);
        expect(await check("/api/integration/v1/catalog/outlets")).toBe(false);
        expect(await check("/api/app/me", valid.authHeader.Authorization)).toBe(false);
    });
});

describe("requireScope", () => {
    test("missing scope is 403 INTEGRATION_FORBIDDEN_SCOPE", async () => {
        const { authHeader } = await createIntegrationClientWithKey({ code: "noscope", scopes: [] });
        const res = await guardedApp().request("/catalog", { headers: authHeader });
        expect(res.status).toBe(403);
        expect(await res.json()).toMatchObject({ code: "INTEGRATION_FORBIDDEN_SCOPE" });
    });
});
```

Tambahkan di akhir `apps/api/src/test/middleware/rate.limit.test.ts`:

```ts
describe("rate limiter identify/skip options", () => {
    function optionApp(opts: { identify?: (c: Context) => string; skip?: (c: Context) => boolean | Promise<boolean> }) {
        const namespace = `test-limit-${crypto.randomUUID()}`;
        namespaces.push(namespace);
        const app = new Hono();
        app.onError((error, c) => c.json({ code: error instanceof AppError ? error.code : "ERROR" }, error instanceof AppError && error.statusCode === 429 ? 429 : 500));
        app.use("*", rateLimiter({ namespace, maxRequests: 1, interval: 60, temporaryBlockDuration: 60, enableBlocking: true, ...opts }));
        app.all("*", (c) => c.json({ ok: true }));
        return { app, namespace };
    }

    test("identify buckets by the returned identity and 429 carries Retry-After", async () => {
        await runLimiter(async () => {
            const { app } = optionApp({ identify: (c) => `client:${c.req.header("X-Client") ?? "none"}` });
            expect((await app.request("/", { headers: { "X-Client": "pos" } })).status).toBe(200);
            const limited = await app.request("/", { headers: { "X-Client": "pos" } });
            expect(limited.status).toBe(429);
            expect(limited.headers.get("Retry-After")).toBe("60");
            expect((await app.request("/", { headers: { "X-Client": "ecommerce" } })).status).toBe(200);
        });
    });

    test("async skip bypasses counting and an existing IP block", async () => {
        await runLimiter(async () => {
            const { app, namespace } = optionApp({ skip: async (c) => c.req.header("X-Verified") === "yes" });
            await redisClient.set(rateLimitBlockKey(namespace, "127.0.0.1"), "1", "EX", 60);
            expect((await app.request("/")).status).toBe(429);
            for (let i = 0; i < 3; i++) expect((await app.request("/", { headers: { "X-Verified": "yes" } })).status).toBe(200);
        });
    });
});
```

Tambahkan `import type { Context } from "hono";` di bagian import file tersebut bila belum ada.

- [ ] **Step 3: Jalankan, pastikan gagal**

Run: `cd apps/api && NODE_ENV=test bun test --serial --timeout 60000 src/test/integration/integration-auth.test.ts src/test/middleware/rate.limit.test.ts`
Expected: FAIL (module `integration-auth.js` tidak ada; `identify`/`skip` belum didukung).

- [ ] **Step 4: Implementasi**

Tambahkan di `apps/api/src/types/index.ts`:

```ts
export type IntegrationClientContext = {
    id: string;
    code: string;
    scopes: string[];
    keyId: string;
};
```

`apps/api/src/modules/integration/auth/integration-auth.service.ts`:

```ts
import type { Prisma } from "@prisma/client";
import prisma from "../../../config/prisma.js";
import { redisClient } from "../../../config/redis.js";
import { isPrismaNotFoundError } from "../../../lib/prisma-errors.js";
import {
    lookupIntegrationRegistry, writeIntegrationRegistry, type IntegrationKeyEntry,
} from "../../../lib/integration-auth-registry.js";

const USAGE_THROTTLE_SEC = 60;

const ENTRY_SELECT = {
    id: true, key_hash: true, key_prefix: true, expires_at: true,
    client: { select: { id: true, code: true, status: true, scopes: true } },
} satisfies Prisma.IntegrationApiKeySelect;
type EntryRow = Prisma.IntegrationApiKeyGetPayload<{ select: typeof ENTRY_SELECT }>;

const toEntry = (row: EntryRow): IntegrationKeyEntry => ({
    keyId: row.id, prefix: row.key_prefix, expiresAt: row.expires_at?.toISOString() ?? null, client: row.client,
});

// Registry = semua key belum di-revoke (jumlah kecil). Key palsu dijawab dari registry tanpa query DB (spec §6.1).
export const resolveIntegrationKey = async (hash: string): Promise<IntegrationKeyEntry | null> => {
    const lookup = await lookupIntegrationRegistry(hash);
    if (lookup.status === "hit") return lookup.entry;
    if (lookup.status === "absent") return null;
    if (lookup.status === "unbuilt") {
        const rows = await prisma.integrationApiKey.findMany({ where: { revoked_at: null }, select: ENTRY_SELECT });
        await writeIntegrationRegistry(lookup.gen, rows.map((row) => [row.key_hash, toEntry(row)] as const));
        const match = rows.find((row) => row.key_hash === hash);
        return match ? toEntry(match) : null;
    }
    // Redis tidak tersedia: lookup langsung per hash.
    const row = await prisma.integrationApiKey.findFirst({ where: { key_hash: hash, revoked_at: null }, select: ENTRY_SELECT });
    return row ? toEntry(row) : null;
};

// Throttle via Redis SET NX: paling banyak satu UPDATE per key per menit.
export const touchIntegrationKeyUsage = async (keyId: string, ip: string | null): Promise<void> => {
    const first = await redisClient.set(`integration:key-used:${keyId}`, "1", "EX", USAGE_THROTTLE_SEC, "NX");
    if (first !== "OK") return;
    try {
        await prisma.integrationApiKey.update({ where: { id: keyId }, data: { last_used_at: new Date(), last_used_ip: ip } });
    } catch (error) {
        if (isPrismaNotFoundError(error)) return;
        throw error;
    }
};
```

`apps/api/src/middleware/integration-auth.ts`:

```ts
import type { Context, MiddlewareHandler } from "hono";
import { getConnInfo } from "hono/bun";
import { ForbiddenError, UnauthorizedError } from "../lib/errors.js";
import { hashIntegrationSecret, parseIntegrationKey, type ParsedIntegrationKey } from "../lib/integration-key.js";
import type { IntegrationKeyEntry } from "../lib/integration-auth-registry.js";
import { logger } from "../lib/logger.js";
import { resolveIntegrationKey, touchIntegrationKeyUsage } from "../modules/integration/auth/integration-auth.service.js";
import type { IntegrationClientContext } from "../types/index.js";

const INTEGRATION_PREFIX = "/api/integration/";

type KeyCheck =
    | { ok: true; entry: IntegrationKeyEntry }
    | { ok: false; reason: "malformed" | "unknown_key" | "prefix_mismatch" | "expired" };

export const bearerIntegrationKey = (header: string | undefined): ParsedIntegrationKey | null =>
    header?.startsWith("Bearer ") ? parseIntegrationKey(header.slice(7).trim()) : null;

const checkKey = async (header: string | undefined): Promise<KeyCheck> => {
    const parsed = bearerIntegrationKey(header);
    if (!parsed) return { ok: false, reason: "malformed" };
    const entry = await resolveIntegrationKey(hashIntegrationSecret(parsed.secret));
    if (!entry) return { ok: false, reason: "unknown_key" };
    if (entry.prefix !== parsed.prefix) return { ok: false, reason: "prefix_mismatch" };
    if (entry.expiresAt && Date.parse(entry.expiresAt) <= Date.now()) return { ok: false, reason: "expired" };
    return { ok: true, entry };
};

// Limiter global (sebelum block check) dilewati HANYA untuk key terverifikasi milik client ACTIVE.
// Key palsu, key client suspended, dan request tanpa key tetap dihitung per IP (spec §6.3, R2-F1/F3).
export const isVerifiedIntegrationRequest = async (c: Context): Promise<boolean> => {
    if (!c.req.path.startsWith(INTEGRATION_PREFIX)) return false;
    const check = await checkKey(c.req.header("Authorization"));
    return check.ok && check.entry.client.status === "ACTIVE";
};

export const authenticateIntegration: MiddlewareHandler<{ Variables: { integrationClient: IntegrationClientContext } }> = async (c, next) => {
    const check = await checkKey(c.req.header("Authorization"));
    if (!check.ok) {
        // Satu pesan untuk semua penolakan 401 — alasan rinci hanya di log server.
        logger.warn("Integration auth rejected", { reason: check.reason });
        throw new UnauthorizedError("Invalid API key", "INTEGRATION_UNAUTHORIZED");
    }
    const { entry } = check;
    if (entry.client.status !== "ACTIVE") {
        throw new ForbiddenError("Integration client suspended", "INTEGRATION_CLIENT_SUSPENDED");
    }

    c.set("integrationClient", { id: entry.client.id, code: entry.client.code, scopes: entry.client.scopes, keyId: entry.keyId });

    let ip: string | null = null;
    try {
        ip = getConnInfo(c).remote.address ?? null;
    } catch {
        ip = null;
    }
    void touchIntegrationKeyUsage(entry.keyId, ip).catch((error: unknown) => {
        logger.error("Integration key usage update failed", { error, keyId: entry.keyId });
    });

    await next();
};
```

`apps/api/src/middleware/integration-scope.ts`:

```ts
import type { MiddlewareHandler } from "hono";
import type { IntegrationScopeDTO } from "@erp/shared/integration/scope";
import { ForbiddenError } from "../lib/errors.js";
import type { IntegrationClientContext } from "../types/index.js";

export const requireScope = (scope: IntegrationScopeDTO): MiddlewareHandler<{ Variables: { integrationClient: IntegrationClientContext } }> =>
    async (c, next) => {
        if (!c.get("integrationClient").scopes.includes(scope)) {
            throw new ForbiddenError(`Scope required: ${scope}`, "INTEGRATION_FORBIDDEN_SCOPE");
        }
        await next();
    };
```

`apps/api/src/middleware/rate.limit.ts` — ubah `RateLimiterOptions` dan badan middleware:

```ts
interface RateLimiterOptions {
    namespace: string;
    maxRequests: number;
    interval: number; // seconds
    temporaryBlockDuration: number; // seconds
    skipPaths?: string[];
    /** Kredensial terverifikasi: lewati limiter seluruhnya, termasuk block IP (dievaluasi sebelum block check). */
    skip?: (c: Context) => boolean | Promise<boolean>;
    /** Ganti identitas bucket (default: akun/IP via rateLimitIdentity). */
    identify?: (c: Context) => string;
    enableBlocking?: boolean;
    enableLogging?: boolean;
}
```

Di destructuring `opts` tambahkan `skip, identify,`. Tepat setelah baris `if (env.NODE_ENV === "test") return next();` tambahkan:

```ts
        // Hanya kredensial yang sudah diverifikasi pemanggil; skipPaths tetap setelah block check.
        if (skip && (await skip(c))) return next();
```

Ganti baris identitas:

```ts
        const identity = identify ? identify(c) : await rateLimitIdentity(c, ip);
```

Di cabang `if (allowed === 0) {`, sebelum `throw new AppError("Too many requests", 429, "RATE_LIMIT_EXCEEDED");`, tambahkan:

```ts
            c.header("Retry-After", String(interval));
```

`apps/api/src/config/env.ts` — dalam `cleanEnv` tambahkan:

```ts
    INTEGRATION_RATE_LIMIT_PER_MIN: num({ default: 600 }),
```

dan setelah validasi TTL:

```ts
if (_env.INTEGRATION_RATE_LIMIT_PER_MIN <= 0) {
    throw new Error("INTEGRATION_RATE_LIMIT_PER_MIN must be positive");
}
```

`apps/api/src/app.ts` — import dan opsi global limiter:

```ts
import { isVerifiedIntegrationRequest } from "./middleware/integration-auth.js";
```

```ts
        skipPaths: ["/health"],
        skip: isVerifiedIntegrationRequest,
```

Catatan: request integrasi terverifikasi melakukan lookup registry dua kali (limiter global + auth). Biaya = 2 × (`GET` + `HMGET`) Redis; diterima demi menjaga limiter tetap generik.

- [ ] **Step 5: Jalankan, pastikan lulus**

Run: `cd apps/api && NODE_ENV=test bun test --serial --timeout 60000 src/test/integration/integration-auth.test.ts src/test/middleware/rate.limit.test.ts && bun run gate`
Expected: PASS. Jika `Retry-After` hilang dari respons 429, periksa bahwa `c.header()` dipanggil pada context yang sama dengan `onError` (Hono menyalin header context ke `c.json`); jangan longgarkan assertion.

- [ ] **Step 6: Commit**

```bash
git add apps/api/src/modules/integration/auth apps/api/src/middleware/integration-auth.ts apps/api/src/middleware/integration-scope.ts apps/api/src/middleware/rate.limit.ts apps/api/src/types/index.ts apps/api/src/config/env.ts apps/api/src/app.ts apps/api/src/test/integration apps/api/src/test/middleware/rate.limit.test.ts
git commit -m "feat(api): authenticate integration clients by api key

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

### Task 7: Endpoint katalog FG & outlet

**REQUIRED SKILL:** `backend-service`, `backend-controller-routes`, `backend-type-safety`, `backend-testing`

**Files:**
- Create: `apps/api/src/lib/integration-catalog.ts`
- Create: `apps/api/src/modules/integration/catalog/fg/fg.{schema,service,controller,route}.ts`
- Create: `apps/api/src/modules/integration/catalog/outlet/outlet.{schema,service,controller,route}.ts`
- Create: `apps/api/src/modules/integration/integration.routes.ts`
- Modify: `apps/api/src/app.ts` (mount `/api/integration/v1`)
- Create: `apps/api/src/test/lib/integration-catalog.test.ts`
- Create: `apps/api/src/test/integration/catalog.routes.test.ts`

**Interfaces:**
- Consumes: Task 4 schemas, Task 6 middleware.
- Produces: `GET /api/integration/v1/catalog/finished-goods`, `GET /api/integration/v1/catalog/outlets`; `catalogFilterWhere(query): CatalogFilterWhere`, `fullWhere(cursor?: IntegrationCatalogFullCursor): FullWhere`, `incrementalWhere(since: Date, cursor?: IntegrationCatalogIncrementalCursor): IncrementalWhere`, `nextPage<R extends { updated_at: Date; slug: string }, T>(rows: R[], take: number, toDTO: (row: R) => T, mode: "full" | "incremental", serverTime: Date): IntegrationCatalogPage<T>`, `catalogListArgs(query)`.

- [ ] **Step 1: Tulis test unit helper yang gagal**

`apps/api/src/test/lib/integration-catalog.test.ts`:

```ts
import { expect, test } from "bun:test";
import { QueryIntegrationCatalogSchema } from "@erp/shared/integration/catalog/catalog.schema";
import { catalogFilterWhere, catalogListArgs, fullWhere, incrementalWhere, nextPage } from "../../lib/integration-catalog.js";

const since = new Date("2099-01-01T00:00:00.000Z");
const rows = [1, 2, 3].map((i) => ({ updated_at: new Date(`2099-01-01T00:00:0${i}.000Z`), slug: `s${i}` }));

test("filter where maps codes and search, and is empty without them", () => {
    expect(catalogFilterWhere({})).toEqual({});
    expect(catalogFilterWhere({ codes: ["A", "B"], search: "rose" })).toEqual({
        code: { in: ["A", "B"] },
        OR: [{ code: { contains: "rose", mode: "insensitive" } }, { name: { contains: "rose", mode: "insensitive" } }],
    });
});

test("full where hides deleted rows and seeks past the cursor slug", () => {
    expect(fullWhere()).toEqual({ deleted_at: null });
    expect(fullWhere({ mode: "full", slug: "b" })).toEqual({ deleted_at: null, slug: { gt: "b" } });
});

test("incremental where adds the (updated_at, slug) keyset", () => {
    expect(incrementalWhere(since)).toEqual({ updated_at: { gt: since } });
    const cursor = { mode: "incremental" as const, updated_at: new Date("2099-01-01T00:00:05.000Z"), slug: "b" };
    expect(incrementalWhere(since, cursor)).toEqual({
        updated_at: { gt: since },
        OR: [{ updated_at: { gt: cursor.updated_at } }, { updated_at: cursor.updated_at, slug: { gt: "b" } }],
    });
});

test("pages emit a mode-specific cursor only when an extra row exists", () => {
    const now = new Date("2026-10-15T00:00:00.000Z");
    const full = nextPage(rows, 2, (r) => r.slug, "full", now);
    expect(full.items).toEqual(["s1", "s2"]);
    expect(full.server_time).toBe(now);
    expect(QueryIntegrationCatalogSchema.parse({ cursor: full.next_cursor }).cursor).toEqual({ mode: "full", slug: "s2" });
    const inc = nextPage(rows, 2, (r) => r.slug, "incremental", now);
    expect(QueryIntegrationCatalogSchema.parse({ updated_since: since.toISOString(), cursor: inc.next_cursor }).cursor)
        .toEqual({ mode: "incremental", updated_at: rows[1]!.updated_at, slug: "s2" });
    expect(nextPage(rows.slice(0, 2), 2, (r) => r.slug, "full", now).next_cursor).toBeNull();
});

test("list args choose where/order/take per mode and combine filters with AND", () => {
    const full = catalogListArgs(QueryIntegrationCatalogSchema.parse({ take: "2", codes: "A" }));
    expect(full).toEqual({ mode: "full", where: { AND: [{ deleted_at: null }, { code: { in: ["A"] } }] }, orderBy: [{ slug: "asc" }], take: 3 });
    const inc = catalogListArgs(QueryIntegrationCatalogSchema.parse({ updated_since: since.toISOString() }));
    expect(inc).toEqual({ mode: "incremental", where: { AND: [{ updated_at: { gt: since } }, {}] }, orderBy: [{ updated_at: "asc" }, { slug: "asc" }], take: 101 });
});
```

- [ ] **Step 2: Tulis test route katalog yang gagal**

`apps/api/src/test/integration/catalog.routes.test.ts`:

```ts
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import app from "../../app.js";
import prisma from "../../config/prisma.js";
import { integrationCatalogPageOf } from "@erp/shared/integration/catalog/catalog.schema";
import { ResponseIntegrationFGSchema } from "@erp/shared/integration/catalog/fg/fg.schema";
import { ResponseIntegrationOutletSchema } from "@erp/shared/integration/catalog/outlet/outlet.schema";
import { flushRedis } from "../setup.js";
import { cleanupIntegrationClients, createIntegrationClientWithKey } from "./integration.fixture.js";

const FG_PREFIX = "itfg-";
const OUTLET_PREFIX = "itout-";
const SINCE = "2098-12-31T00:00:00.000Z";
const at = (seconds: number) => new Date(Date.UTC(2099, 0, 1, 0, 0, seconds));
let auth: { Authorization: string } = { Authorization: "" };

const cleanup = async () => {
    await prisma.finishGood.deleteMany({ where: { slug: { startsWith: FG_PREFIX } } });
    await prisma.outlet.deleteMany({ where: { slug: { startsWith: OUTLET_PREFIX } } });
    await cleanupIntegrationClients();
};

type Page<T> = { items: T[]; next_cursor: string | null; server_time: string };
const get = async <T>(path: string): Promise<{ status: number; body: { data: Page<T> } }> => {
    const res = await app.request(`/api/integration/v1/catalog/${path}`, { headers: auth });
    return { status: res.status, body: (await res.json()) as { data: Page<T> } };
};
// Mengikuti next_cursor sampai null; `query` tanpa cursor.
const walk = async (resource: string, query: string): Promise<string[]> => {
    const seen: string[] = [];
    let cursor: string | null = null;
    do {
        const res: { status: number; body: { data: Page<{ slug: string }> } } =
            await get<{ slug: string }>(`${resource}?${query}${cursor ? `&cursor=${cursor}` : ""}`);
        expect(res.status).toBe(200);
        seen.push(...res.body.data.items.map((i) => i.slug));
        cursor = res.body.data.next_cursor;
    } while (cursor);
    return seen;
};
const ours = (slugs: string[], prefix: string) => slugs.filter((s) => s.startsWith(prefix));

beforeAll(async () => {
    await cleanup();
    await flushRedis();
    auth = (await createIntegrationClientWithKey({ code: "catalog" })).authHeader;
    for (let i = 0; i < 5; i++) {
        await prisma.finishGood.create({ data: { code: `ITFG-${i}`, slug: `${FG_PREFIX}${i}`, name: `IT FG ${i}`, updated_at: at(i) } });
    }
    await prisma.finishGood.create({ data: { code: "ITFG-DEL", slug: `${FG_PREFIX}del`, name: "IT FG deleted", deleted_at: at(10), updated_at: at(10) } });
    await prisma.outlet.create({ data: { code: "ITOUT-1", slug: `${OUTLET_PREFIX}1`, name: "IT Outlet 1", latitude: -6.2, longitude: 106.8, updated_at: at(1) } });
    await prisma.outlet.create({ data: { code: "ITOUT-DEL", slug: `${OUTLET_PREFIX}del`, name: "IT Outlet del", deleted_at: at(2), updated_at: at(2) } });
});
beforeEach(flushRedis);
afterAll(cleanup);

describe("GET /catalog/finished-goods", () => {
    test("full sync walks by slug, hides soft-deleted rows, and matches the strict contract", async () => {
        const first = await get<{ slug: string }>("finished-goods?take=500");
        expect(first.status).toBe(200);
        expect(integrationCatalogPageOf(ResponseIntegrationFGSchema).safeParse(first.body.data).success).toBe(true);
        expect(ours(await walk("finished-goods", "take=2"), FG_PREFIX)).toEqual([0, 1, 2, 3, 4].map((i) => `${FG_PREFIX}${i}`));
    });

    test("a row deleted between full-sync pages does not hide later rows (R2-F2)", async () => {
        const first = await get<{ slug: string }>("finished-goods?take=2&codes=ITFG-0,ITFG-1,ITFG-2,ITFG-3");
        expect(first.body.data.items.map((i) => i.slug)).toEqual([`${FG_PREFIX}0`, `${FG_PREFIX}1`]);
        await prisma.finishGood.update({ where: { slug: `${FG_PREFIX}0` }, data: { deleted_at: at(40), updated_at: at(40) } });
        const second = await get<{ slug: string }>(`finished-goods?take=2&codes=ITFG-0,ITFG-1,ITFG-2,ITFG-3&cursor=${first.body.data.next_cursor}`);
        expect(second.body.data.items.map((i) => i.slug)).toEqual([`${FG_PREFIX}2`, `${FG_PREFIX}3`]);
        await prisma.finishGood.update({ where: { slug: `${FG_PREFIX}0` }, data: { deleted_at: null, updated_at: at(0) } });
    });

    test("incremental sync walks the keyset, includes tombstones, and ends with next_cursor null", async () => {
        expect(await walk("finished-goods", `updated_since=${SINCE}&take=2`))
            .toEqual([0, 1, 2, 3, 4].map((i) => `${FG_PREFIX}${i}`).concat(`${FG_PREFIX}del`));
    });

    test("a row updated between incremental pages is not skipped", async () => {
        const first = await get<{ slug: string }>(`finished-goods?updated_since=${SINCE}&take=2`);
        expect(first.body.data.items.map((i) => i.slug)).toEqual([`${FG_PREFIX}0`, `${FG_PREFIX}1`]);
        await prisma.finishGood.update({ where: { slug: `${FG_PREFIX}0` }, data: { name: "IT FG 0 renamed", updated_at: at(20) } });
        const seen: string[] = [];
        let cursor = first.body.data.next_cursor;
        while (cursor) {
            const next = await get<{ slug: string }>(`finished-goods?updated_since=${SINCE}&take=2&cursor=${cursor}`);
            seen.push(...next.body.data.items.map((i) => i.slug));
            cursor = next.body.data.next_cursor;
        }
        expect(seen).toEqual([`${FG_PREFIX}2`, `${FG_PREFIX}3`, `${FG_PREFIX}4`, `${FG_PREFIX}del`, `${FG_PREFIX}0`]);
        await prisma.finishGood.update({ where: { slug: `${FG_PREFIX}0` }, data: { name: "IT FG 0", updated_at: at(0) } });
    });

    test("codes and search filter both sync modes", async () => {
        const byCodes = await get<{ code: string }>("finished-goods?codes=ITFG-1,ITFG-3");
        expect(byCodes.body.data.items.map((i) => i.code)).toEqual(["ITFG-1", "ITFG-3"]);
        const bySearch = await get<{ slug: string }>(`finished-goods?updated_since=${SINCE}&search=it fg 2`);
        expect(bySearch.body.data.items.map((i) => i.slug)).toEqual([`${FG_PREFIX}2`]);
    });

    test("replay window recovers a row committed late with an earlier updated_at (F3)", async () => {
        // Consumer sudah melihat sampai at(10); transaksi lain commit belakangan dengan stempel at(9).
        await prisma.finishGood.create({ data: { code: "ITFG-LATE", slug: `${FG_PREFIX}late`, name: "IT FG late", updated_at: at(9) } });
        const watermark = at(10);
        const naive = await get<{ slug: string }>(`finished-goods?updated_since=${watermark.toISOString()}&take=500`);
        expect(naive.body.data.items.map((i) => i.slug)).not.toContain(`${FG_PREFIX}late`);
        const replayFrom = new Date(watermark.getTime() - 5 * 60_000).toISOString();
        const replay = await get<{ slug: string }>(`finished-goods?updated_since=${replayFrom}&take=500`);
        expect(replay.body.data.items.map((i) => i.slug)).toContain(`${FG_PREFIX}late`);
        await prisma.finishGood.delete({ where: { slug: `${FG_PREFIX}late` } });
    });

    test("watermark from the first page's server_time catches rows created during a long full sync (R3-F1)", async () => {
        // Run full sync dimulai: W = server_time halaman pertama.
        const first = await get<{ slug: string }>("finished-goods?take=2&codes=ITFG-2,ITFG-3,ITFG-4,ITFG-A");
        const W = new Date(first.body.data.server_time);
        // Selama run (> 5 menit): record "a" dibuat dengan slug sebelum cursor, "z" di halaman akhir di-update W + 9 menit.
        await prisma.finishGood.create({ data: { code: "ITFG-A", slug: `${FG_PREFIX}0a`, name: "IT FG a", updated_at: new Date(W.getTime() + 60_000) } });
        await prisma.finishGood.update({ where: { slug: `${FG_PREFIX}4` }, data: { updated_at: new Date(W.getTime() + 9 * 60_000) } });
        const rest = await get<{ slug: string; updated_at: string }>(`finished-goods?take=2&codes=ITFG-2,ITFG-3,ITFG-4,ITFG-A&cursor=${first.body.data.next_cursor}`);
        // "a" cocok dengan filter, tetapi slug-nya di belakang cursor → tidak terambil run ini (keyset).
        const fullSeen = [...first.body.data.items, ...rest.body.data.items].map((i) => i.slug);
        expect(fullSeen).toEqual([`${FG_PREFIX}2`, `${FG_PREFIX}3`, `${FG_PREFIX}4`]);
        // Watermark naif (max updated_at − 5 menit) melewatkan "a".
        const naiveSince = new Date(W.getTime() + 9 * 60_000 - 5 * 60_000).toISOString();
        expect(await walk("finished-goods", `updated_since=${naiveSince}&take=500`)).not.toContain(`${FG_PREFIX}0a`);
        // Protokol spec §7.6: W − 5 menit menangkap "a".
        const since = new Date(W.getTime() - 5 * 60_000).toISOString();
        expect(await walk("finished-goods", `updated_since=${since}&take=500`)).toContain(`${FG_PREFIX}0a`);
        await prisma.finishGood.delete({ where: { slug: `${FG_PREFIX}0a` } });
        await prisma.finishGood.update({ where: { slug: `${FG_PREFIX}4` }, data: { updated_at: at(4) } });
    });

    test("purged rows vanish from both modes; full sync is the reconciliation source (F4)", async () => {
        const slug = `${FG_PREFIX}purge`;
        await prisma.finishGood.create({ data: { code: "ITFG-PURGE", slug, name: "IT FG purge", deleted_at: at(31), updated_at: at(31) } });
        expect(await walk("finished-goods", `updated_since=${SINCE}&take=500`)).toContain(slug);
        await prisma.finishGood.delete({ where: { slug } }); // sama dengan purge trash di fg.service.ts
        expect(await walk("finished-goods", "take=500")).not.toContain(slug);
        expect(await walk("finished-goods", `updated_since=${SINCE}&take=500`)).not.toContain(slug);
    });

    test("invalid query combinations are 422", async () => {
        const fullCursor = (await get<{ slug: string }>("finished-goods?take=1")).body.data.next_cursor;
        expect((await get(`finished-goods?updated_since=${SINCE}&cursor=${fullCursor}`)).status).toBe(422);
        expect((await get("finished-goods?cursor=bad!!")).status).toBe(422);
        expect((await get("finished-goods?page=2")).status).toBe(422);
        expect((await get("finished-goods?take=1000")).status).toBe(422);
        expect((await get("finished-goods?unknown=1")).status).toBe(422);
    });
});

describe("GET /catalog/outlets", () => {
    test("full sync excludes soft-deleted outlets and returns numeric coordinates", async () => {
        const { status, body } = await get<{ slug: string; latitude: number | null }>("outlets?take=500");
        expect(status).toBe(200);
        expect(integrationCatalogPageOf(ResponseIntegrationOutletSchema).safeParse(body.data).success).toBe(true);
        const mine = body.data.items.filter((i) => i.slug.startsWith(OUTLET_PREFIX));
        expect(mine.map((i) => i.slug)).toEqual([`${OUTLET_PREFIX}1`]);
        expect(mine[0]?.latitude).toBe(-6.2);
    });

    test("incremental sync returns the outlet tombstone", async () => {
        const { body } = await get<{ slug: string; deleted_at: string | null }>(`outlets?updated_since=${SINCE}`);
        expect(body.data.items.map((i) => i.slug)).toEqual([`${OUTLET_PREFIX}1`, `${OUTLET_PREFIX}del`]);
        expect(body.data.items[1]?.deleted_at).not.toBeNull();
        expect(body.data.next_cursor).toBeNull();
    });
});

describe("credential isolation", () => {
    test("API key cannot reach /api/app and missing key cannot reach catalog", async () => {
        expect((await app.request("/api/app/me", { headers: auth })).status).toBe(401);
        expect((await app.request("/api/integration/v1/catalog/outlets")).status).toBe(401);
    });
});
```

- [ ] **Step 3: Jalankan, pastikan gagal**

Run: `cd apps/api && NODE_ENV=test bun test --serial --timeout 60000 src/test/lib/integration-catalog.test.ts src/test/integration/catalog.routes.test.ts`
Expected: FAIL (module not found; 404 route).

- [ ] **Step 4: Implementasi helper**

`apps/api/src/lib/integration-catalog.ts`:

```ts
import {
    encodeIntegrationCatalogCursor,
    type IntegrationCatalogFullCursor, type IntegrationCatalogIncrementalCursor, type IntegrationCatalogPage,
    type QueryIntegrationCatalogDTO,
} from "@erp/shared/integration/catalog/catalog.schema";

type KeysetRow = { updated_at: Date; slug: string };
type InsensitiveContains = { contains: string; mode: "insensitive" };

export type CatalogFilterWhere = {
    code?: { in: string[] };
    OR?: Array<{ code: InsensitiveContains } | { name: InsensitiveContains }>;
};
export type FullWhere = { deleted_at: null; slug?: { gt: string } };
export type IncrementalWhere = {
    updated_at: { gt: Date };
    OR?: Array<{ updated_at: { gt: Date } } | { updated_at: Date; slug: { gt: string } }>;
};
export type CatalogListArgs = {
    mode: "full" | "incremental";
    where: { AND: [FullWhere | IncrementalWhere, CatalogFilterWhere] };
    orderBy: Array<{ slug: "asc" } | { updated_at: "asc" }>;
    take: number;
};

// Filter Ecommerce (beberapa SKU sekaligus + pencarian); digabung AND agar tidak bentrok dengan OR keyset.
export const catalogFilterWhere = (query: { codes?: string[]; search?: string }): CatalogFilterWhere => ({
    ...(query.codes ? { code: { in: query.codes } } : {}),
    ...(query.search
        ? { OR: [{ code: { contains: query.search, mode: "insensitive" } }, { name: { contains: query.search, mode: "insensitive" } }] }
        : {}),
});

// Full sync keyset by slug: delete/update di tengah run tidak menggeser record lain (R2-F2).
export const fullWhere = (cursor?: IntegrationCatalogFullCursor): FullWhere =>
    cursor ? { deleted_at: null, slug: { gt: cursor.slug } } : { deleted_at: null };

// Incremental keyset (updated_at, slug): row yang di-update pindah ke akhir tanpa menggeser row lain.
export const incrementalWhere = (since: Date, cursor?: IntegrationCatalogIncrementalCursor): IncrementalWhere =>
    cursor
        ? {
            updated_at: { gt: since },
            OR: [{ updated_at: { gt: cursor.updated_at } }, { updated_at: cursor.updated_at, slug: { gt: cursor.slug } }],
        }
        : { updated_at: { gt: since } };

export const catalogListArgs = (query: QueryIntegrationCatalogDTO): CatalogListArgs => {
    const filter = catalogFilterWhere(query);
    if (query.updated_since) {
        const cursor = query.cursor?.mode === "incremental" ? query.cursor : undefined;
        return {
            mode: "incremental",
            where: { AND: [incrementalWhere(query.updated_since, cursor), filter] },
            orderBy: [{ updated_at: "asc" }, { slug: "asc" }],
            take: query.take + 1,
        };
    }
    const cursor = query.cursor?.mode === "full" ? query.cursor : undefined;
    return { mode: "full", where: { AND: [fullWhere(cursor), filter] }, orderBy: [{ slug: "asc" }], take: query.take + 1 };
};

// rows diambil take + 1 agar next_cursor diketahui tanpa count.
export const nextPage = <R extends KeysetRow, T>(
    rows: R[], take: number, toDTO: (row: R) => T, mode: "full" | "incremental", serverTime: Date,
): IntegrationCatalogPage<T> => {
    const page = rows.slice(0, take);
    const last = page.at(-1);
    const next_cursor = rows.length > take && last
        ? encodeIntegrationCatalogCursor(
            mode === "full" ? { mode, slug: last.slug } : { mode, updated_at: last.updated_at, slug: last.slug },
        )
        : null;
    return { items: page.map(toDTO), next_cursor, server_time: serverTime };
};
```

- [ ] **Step 5: Implementasi modul FG**

`apps/api/src/modules/integration/catalog/fg/fg.schema.ts`:

```ts
export * from "@erp/shared/integration/catalog/fg/fg.schema";
export * from "@erp/shared/integration/catalog/catalog.schema";
```

`apps/api/src/modules/integration/catalog/fg/fg.service.ts`:

```ts
import type { Prisma } from "@prisma/client";
import prisma from "../../../../config/prisma.js";
import { catalogListArgs, nextPage } from "../../../../lib/integration-catalog.js";
import type { IntegrationCatalogPage, QueryIntegrationCatalogDTO, ResponseIntegrationFGDTO } from "./fg.schema.js";

const FG_SELECT = {
    slug: true, code: true, name: true, gender: true, status: true, description: true, is_others: true,
    created_at: true, updated_at: true, deleted_at: true,
    size: { select: { size: true } },
    category: { select: { name: true } },
    unit: { select: { name: true } },
} satisfies Prisma.FinishGoodSelect;
type FGRow = Prisma.FinishGoodGetPayload<{ select: typeof FG_SELECT }>;

// Mengikuti mapper FG yang ada (fg.service.ts: category/unit = name, size = angka).
const toDTO = (row: FGRow): ResponseIntegrationFGDTO => ({
    slug: row.slug, code: row.code, name: row.name, gender: row.gender, status: row.status,
    size: row.size?.size ?? null, category: row.category?.name ?? null, unit: row.unit?.name ?? null,
    description: row.description, is_others: row.is_others,
    created_at: row.created_at, updated_at: row.updated_at, deleted_at: row.deleted_at,
});

export const list = async (query: QueryIntegrationCatalogDTO): Promise<IntegrationCatalogPage<ResponseIntegrationFGDTO>> => {
    // Diambil sebelum query: watermark consumer tidak boleh melewati data yang belum terbaca (spec §7.6).
    const serverTime = new Date();
    const { mode, where, orderBy, take } = catalogListArgs(query);
    const rows = await prisma.finishGood.findMany({ where, orderBy, take, select: FG_SELECT });
    return nextPage(rows, query.take, toDTO, mode, serverTime);
};
```

`apps/api/src/modules/integration/catalog/fg/fg.controller.ts`:

```ts
import type { Context } from "hono";
import { sendSuccess } from "../../../../lib/api.response.js";
import { getValidated } from "../../../../lib/validator.js";
import * as fgService from "./fg.service.js";
import type { QueryIntegrationCatalogDTO } from "./fg.schema.js";

export const listHandler = async (c: Context) => {
    const query = getValidated<QueryIntegrationCatalogDTO>(c, "query");
    return sendSuccess(c, await fgService.list(query), 200);
};
```

`apps/api/src/modules/integration/catalog/fg/fg.route.ts`:

```ts
import { Hono } from "hono";
import { validate } from "../../../../lib/validator.js";
import { requireScope } from "../../../../middleware/integration-scope.js";
import type { IntegrationClientContext } from "../../../../types/index.js";
import { QueryIntegrationCatalogSchema } from "./fg.schema.js";
import { listHandler } from "./fg.controller.js";

const catalogFgRoute = new Hono<{ Variables: { integrationClient: IntegrationClientContext } }>();

catalogFgRoute.get("/", requireScope("integration:catalog:read"), validate("query", QueryIntegrationCatalogSchema), listHandler);

export default catalogFgRoute;
```

Jika `where`/`orderBy` dari `CatalogListArgs` tidak dapat di-assign ke `Prisma.FinishGoodWhereInput`/`FinishGoodOrderByWithRelationInput` saat typecheck, sesuaikan tipe di `lib/integration-catalog.ts` (bukan cast di service) — misalnya `orderBy` sebagai `Array<{ slug: "asc" } | { updated_at: "asc" }>` sudah kompatibel dengan kedua model.

- [ ] **Step 6: Implementasi modul outlet**

`apps/api/src/modules/integration/catalog/outlet/outlet.schema.ts`:

```ts
export * from "@erp/shared/integration/catalog/outlet/outlet.schema";
export * from "@erp/shared/integration/catalog/catalog.schema";
```

`apps/api/src/modules/integration/catalog/outlet/outlet.service.ts`:

```ts
import type { Prisma } from "@prisma/client";
import prisma from "../../../../config/prisma.js";
import { catalogListArgs, nextPage } from "../../../../lib/integration-catalog.js";
import type { IntegrationCatalogPage, QueryIntegrationCatalogDTO, ResponseIntegrationOutletDTO } from "./outlet.schema.js";

const OUTLET_SELECT = {
    slug: true, code: true, name: true, type: true, phone: true, address: true, latitude: true, longitude: true,
    created_at: true, updated_at: true, deleted_at: true,
} satisfies Prisma.OutletSelect;
type OutletRow = Prisma.OutletGetPayload<{ select: typeof OUTLET_SELECT }>;

// Koordinat Decimal → number, sama dengan mapper outlet yang ada.
const toDTO = (row: OutletRow): ResponseIntegrationOutletDTO => ({
    slug: row.slug, code: row.code, name: row.name, type: row.type, phone: row.phone, address: row.address,
    latitude: row.latitude != null ? Number(row.latitude) : null,
    longitude: row.longitude != null ? Number(row.longitude) : null,
    created_at: row.created_at, updated_at: row.updated_at, deleted_at: row.deleted_at,
});

export const list = async (query: QueryIntegrationCatalogDTO): Promise<IntegrationCatalogPage<ResponseIntegrationOutletDTO>> => {
    // Diambil sebelum query: watermark consumer tidak boleh melewati data yang belum terbaca (spec §7.6).
    const serverTime = new Date();
    const { mode, where, orderBy, take } = catalogListArgs(query);
    const rows = await prisma.outlet.findMany({ where, orderBy, take, select: OUTLET_SELECT });
    return nextPage(rows, query.take, toDTO, mode, serverTime);
};
```

`apps/api/src/modules/integration/catalog/outlet/outlet.controller.ts`:

```ts
import type { Context } from "hono";
import { sendSuccess } from "../../../../lib/api.response.js";
import { getValidated } from "../../../../lib/validator.js";
import * as outletService from "./outlet.service.js";
import type { QueryIntegrationCatalogDTO } from "./outlet.schema.js";

export const listHandler = async (c: Context) => {
    const query = getValidated<QueryIntegrationCatalogDTO>(c, "query");
    return sendSuccess(c, await outletService.list(query), 200);
};
```

`apps/api/src/modules/integration/catalog/outlet/outlet.route.ts`:

```ts
import { Hono } from "hono";
import { validate } from "../../../../lib/validator.js";
import { requireScope } from "../../../../middleware/integration-scope.js";
import type { IntegrationClientContext } from "../../../../types/index.js";
import { QueryIntegrationCatalogSchema } from "./outlet.schema.js";
import { listHandler } from "./outlet.controller.js";

const catalogOutletRoute = new Hono<{ Variables: { integrationClient: IntegrationClientContext } }>();

catalogOutletRoute.get("/", requireScope("integration:catalog:read"), validate("query", QueryIntegrationCatalogSchema), listHandler);

export default catalogOutletRoute;
```

- [ ] **Step 7: Router integrasi dan mount**

`apps/api/src/modules/integration/integration.routes.ts`:

```ts
import { Hono } from "hono";
import type { Context } from "hono";
import { env } from "../../config/env.js";
import { authenticateIntegration } from "../../middleware/integration-auth.js";
import { rateLimiter } from "../../middleware/rate.limit.js";
import type { IntegrationClientContext } from "../../types/index.js";
import catalogFgRoute from "./catalog/fg/fg.route.js";
import catalogOutletRoute from "./catalog/outlet/outlet.route.js";

// Rate limit per client, bukan per IP (spec D13). Dijalankan setelah auth agar identitas tersedia.
const integrationRateLimit = rateLimiter({
    namespace: "integration",
    maxRequests: env.INTEGRATION_RATE_LIMIT_PER_MIN,
    interval: 60,
    temporaryBlockDuration: 60,
    enableBlocking: false,
    enableLogging: env.isProduction,
    identify: (c: Context) => `client:${(c.get("integrationClient") as IntegrationClientContext).code}`,
});

const integrationRoutes = new Hono<{ Variables: { integrationClient: IntegrationClientContext } }>()
    .use(authenticateIntegration)
    .use(integrationRateLimit);

integrationRoutes.route("/catalog/finished-goods", catalogFgRoute);
integrationRoutes.route("/catalog/outlets", catalogOutletRoute);

export default integrationRoutes;
```

Di `apps/api/src/app.ts`:

```ts
import integrationRoutes from "./modules/integration/integration.routes.js";
```

dan ubah komentar + mount:

```ts
// Auth & infra: /api/auth (di luar /api/app, infra). Semua modul application digrup
// di app.routes.ts dan di-mount sekali di /api/app (tambah modul baru di sana, bukan di sini).
// /api/integration/v1: client server-to-server ber-API key — terpisah dari token user.
const routes = app
    .route("/api/auth", authRoute)
    .route("/api/app", appRoutes)
    .route("/api/integration/v1", integrationRoutes);
```

- [ ] **Step 8: Jalankan, pastikan lulus**

Run: `cd apps/api && NODE_ENV=test bun test --serial --timeout 60000 src/test/lib/integration-catalog.test.ts src/test/integration && bun run gate`
Expected: PASS (arch N1/L*/B1/C1 bersih).

- [ ] **Step 9: Audit jalur update `updated_at` (spec §7.5)**

Run:
```bash
cd apps/api && grep -rnE "UPDATE\s+\"?(finish_goods|outlets)\"?|\\\$executeRaw[^;]*(finish_goods|outlets)|finishGood\.updateMany|outlet\.updateMany|finishGood\.createMany|outlet\.createMany" src prisma/seed.ts
```
Lalu: `grep -rnE "timeout: *[0-9_]+" src/modules/application/inventory/fg src/modules/application/outlet` — semua timeout transaksi yang menulis `finish_goods`/`outlets` harus < 300000 (replay window 5 menit, spec §7.5).
Expected: catat setiap hit di ledger. Untuk tiap hit raw SQL `UPDATE` yang tidak men-set `updated_at`, buka file dan konfirmasi; `updateMany`/`createMany` Prisma tetap mengisi `@updatedAt`. Jika ditemukan jalur raw SQL yang tidak memperbarui `updated_at`, STOP dan laporkan ke user (keputusan di luar scope plan).

- [ ] **Step 10: Commit**

```bash
git add apps/api/src/lib/integration-catalog.ts apps/api/src/modules/integration apps/api/src/app.ts apps/api/src/test/lib/integration-catalog.test.ts apps/api/src/test/integration/catalog.routes.test.ts
git commit -m "feat(api): add integration catalog endpoints for finished goods and outlets

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

### Task 8: Admin API client & key

**REQUIRED SKILL:** `backend-dev-flow`, `backend-service`, `backend-controller-routes`, `backend-type-safety`, `backend-testing`, `rbac-permissions`

**Files:**
- Create: `apps/api/src/modules/application/integration-client/integration-client.{schema,service,controller,route}.ts`
- Modify: `apps/api/src/modules/application/app.routes.ts`
- Create: `apps/api/src/test/integration-client/integration-client.service.test.ts`
- Create: `apps/api/src/test/integration-client/integration-client.routes.test.ts`

**Interfaces:**
- Consumes: Task 3 schemas, Task 5 helpers, Task 6 fixture.
- Produces: service `list(query)`, `detail(code)`, `create(data, actor)`, `update(code, data, actor)`, `setStatus(code, status, actor)`, `createKey(code, data, actor)`, `revokeKey(code, prefix, actor)`; route `/api/app/integration-clients` (spec §8).

- [ ] **Step 1: Tulis test service yang gagal**

`apps/api/src/test/integration-client/integration-client.service.test.ts`:

```ts
import { afterAll, beforeEach, describe, expect, test } from "bun:test";
import prisma from "../../config/prisma.js";
import { redisClient } from "../../config/redis.js";
import { INTEGRATION_AUTH_GEN_KEY } from "../../lib/integration-auth-registry.js";
import { ResponseIntegrationClientSchema } from "@erp/shared/integration/client/client.schema";
import * as service from "../../modules/application/integration-client/integration-client.service.js";
import { flushRedis } from "../setup.js";
import { cleanupIntegrationClients, createIntegrationClientWithKey } from "../integration/integration.fixture.js";

const ACTOR = "admin@test.local";
const authGen = async (): Promise<number> => Number((await redisClient.get(INTEGRATION_AUTH_GEN_KEY)) ?? 0);
const base = { name: "POS", scopes: ["integration:catalog:read" as const] };

beforeEach(async () => { await cleanupIntegrationClients(); await flushRedis(); });
afterAll(cleanupIntegrationClients);

describe("integration-client.service", () => {
    test("create trims blank domain to null and duplicate code is 400", async () => {
        const created = await service.create({ ...base, code: "it_pos", domain: "  " }, ACTOR);
        expect(created).toMatchObject({ code: "it_pos", domain: null, status: "ACTIVE", active_key_count: 0, api_keys: [] });
        await expect(service.create({ ...base, code: "it_pos" }, ACTOR)).rejects.toMatchObject({ statusCode: 400 });
    });

    test("createKey returns plaintext once, stores only the hash, and caps active keys at 2", async () => {
        await service.create({ ...base, code: "it_cap" }, ACTOR);
        const first = await service.createKey("it_cap", { label: "a" }, ACTOR);
        expect(first.api_key).toMatch(/^erp_[a-z0-9]{8}_/);
        const row = await prisma.integrationApiKey.findUniqueOrThrow({ where: { key_prefix: first.key_prefix } });
        expect(row.key_hash).not.toContain(first.api_key);
        const genAfterFirst = await authGen();
        await service.createKey("it_cap", { label: "b" }, ACTOR);
        expect(await authGen()).toBe(genAfterFirst + 1);
        await expect(service.createKey("it_cap", { label: "c" }, ACTOR)).rejects.toMatchObject({ statusCode: 409, code: "INTEGRATION_KEY_LIMIT" });
        expect(await authGen()).toBe(genAfterFirst + 1);
        const detail = await service.detail("it_cap");
        expect(detail.active_key_count).toBe(2);
        expect(JSON.stringify(detail)).not.toContain(row.key_hash);
    });

    test("concurrent key creation cannot exceed the cap", async () => {
        await service.create({ ...base, code: "it_race" }, ACTOR);
        await service.createKey("it_race", { label: "a" }, ACTOR);
        const results = await Promise.allSettled([
            service.createKey("it_race", { label: "b" }, ACTOR),
            service.createKey("it_race", { label: "c" }, ACTOR),
        ]);
        expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
        expect(await prisma.integrationApiKey.count({ where: { client: { code: "it_race" }, revoked_at: null } })).toBe(2);
    });

    test("expired keys do not count toward the cap", async () => {
        const { key } = await createIntegrationClientWithKey({ code: "exp", expiresAt: new Date(Date.now() - 1000) });
        await service.createKey("it_exp", { label: "a" }, ACTOR);
        await service.createKey("it_exp", { label: "b" }, ACTOR);
        const detail = await service.detail("it_exp");
        expect(detail.api_keys.find((k) => k.key_prefix === key.prefix)?.status).toBe("EXPIRED");
        expect(detail.active_key_count).toBe(2);
    });

    test("revoke marks the key, bumps the auth generation, and a second revoke is 409", async () => {
        const { key } = await createIntegrationClientWithKey({ code: "rev" });
        const before = await authGen();
        const result = await service.revokeKey("it_rev", key.prefix, ACTOR);
        expect(result.api_keys[0]).toMatchObject({ status: "REVOKED", revoked_by: ACTOR });
        expect(await authGen()).toBe(before + 1);
        await expect(service.revokeKey("it_rev", key.prefix, ACTOR)).rejects.toMatchObject({ statusCode: 409, code: "INTEGRATION_KEY_REVOKED" });
        await expect(service.revokeKey("it_other", key.prefix, ACTOR)).rejects.toMatchObject({ statusCode: 404 });
    });

    test("update and status changes bump the auth generation; failures do not", async () => {
        await createIntegrationClientWithKey({ code: "upd" });
        const start = await authGen();
        await service.update("it_upd", { scopes: ["integration:catalog:read"] }, ACTOR);
        expect(await authGen()).toBe(start + 1);
        expect((await service.setStatus("it_upd", "SUSPENDED", ACTOR)).status).toBe("SUSPENDED");
        expect(await authGen()).toBe(start + 2);
        await expect(service.update("it_missing", { name: "X1" }, ACTOR)).rejects.toMatchObject({ statusCode: 404 });
        expect(await authGen()).toBe(start + 2);
    });

    test("stale scopes stored in the DB are filtered from responses instead of failing", async () => {
        await createIntegrationClientWithKey({ code: "stale", scopes: ["integration:catalog:read", "integration:legacy:write"] });
        const detail = await service.detail("it_stale");
        expect(detail.scopes).toEqual(["integration:catalog:read"]);
        expect(ResponseIntegrationClientSchema.safeParse(detail).success).toBe(true);
        const list = await service.list({ search: "it_stale" });
        expect(list.items.map((c) => c.code)).toEqual(["it_stale"]);
    });
});
```

- [ ] **Step 2: Tulis test route yang gagal**

`apps/api/src/test/integration-client/integration-client.routes.test.ts`:

```ts
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import app from "../../app.js";
import prisma from "../../config/prisma.js";
import { getAllPermissions } from "../../lib/permissions.js";
import { encryptAccess } from "../../lib/paseto.js";
import { TEST_STAFF_ID, TEST_SUPERADMIN_ID, flushRedis } from "../setup.js";
import { cleanupIntegrationClients } from "../integration/integration.fixture.js";

const ALL_PERMS = getAllPermissions().map((p) => p.key);
const SUPER_EMAIL = "ic-route-super@test.local";
let superToken = "";
let readToken = "";
let noneToken = "";
const auth = (token: string) => ({ Authorization: `Bearer ${token}`, "Content-Type": "application/json" });
const BASE = "/api/app/integration-clients";

beforeAll(async () => {
    superToken = await encryptAccess({ sub: TEST_SUPERADMIN_ID, role: "superadmin", perms: ALL_PERMS, is_system: true, email: SUPER_EMAIL });
    readToken = await encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms: ["system:integration:read"], is_system: false, email: "ic-read@test.local" });
    noneToken = await encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms: [], is_system: false, email: "ic-none@test.local" });
});
beforeEach(async () => { await cleanupIntegrationClients(); await flushRedis(); });
afterAll(cleanupIntegrationClients);

const post = (path: string, token: string, body?: object) =>
    app.request(`${BASE}${path}`, { method: "POST", headers: auth(token), ...(body ? { body: JSON.stringify(body) } : {}) });

describe("integration-client routes", () => {
    test("read needs system:integration:read; writes need manage", async () => {
        expect((await app.request(BASE, { headers: auth(noneToken) })).status).toBe(403);
        expect((await app.request(BASE, { headers: auth(readToken) })).status).toBe(200);
        expect((await post("", readToken, { code: "it_x", name: "X1", scopes: ["integration:catalog:read"] })).status).toBe(403);
        expect((await app.request(BASE)).status).toBe(401);
    });

    test("full admin round trip; plaintext key only in the create response", async () => {
        const created = await post("", superToken, { code: "it_pos", name: "POS", domain: "pos.example.test", scopes: ["integration:catalog:read"] });
        expect(created.status).toBe(201);

        const keyRes = await post("/it_pos/keys", superToken, { label: "prod" });
        expect(keyRes.status).toBe(201);
        const { data: key } = (await keyRes.json()) as { data: { api_key: string; key_prefix: string } };
        const stored = await prisma.integrationApiKey.findUniqueOrThrow({ where: { key_prefix: key.key_prefix } });

        const catalog = await app.request("/api/integration/v1/catalog/outlets", { headers: { Authorization: `Bearer ${key.api_key}` } });
        expect(catalog.status).toBe(200);

        const detailText = await (await app.request(`${BASE}/it_pos`, { headers: auth(readToken) })).text();
        expect(detailText).not.toContain(key.api_key);
        expect(detailText).not.toContain(stored.key_hash);

        const put = await app.request(`${BASE}/it_pos`, { method: "PUT", headers: auth(superToken), body: JSON.stringify({ name: "POS Baru", code: "hijack" }) });
        expect(put.status).toBe(200);
        expect(((await put.json()) as { data: { code: string; name: string } }).data).toMatchObject({ code: "it_pos", name: "POS Baru" });

        const logs = await prisma.loggingActivity.findMany({ where: { email: SUPER_EMAIL } });
        expect(logs.length).toBeGreaterThanOrEqual(3);
        expect(JSON.stringify(logs)).not.toContain(key.api_key);
        expect(JSON.stringify(logs)).not.toContain(stored.key_hash);
    });

    test("revoke, suspend and scope removal cut off a cached key on the next request", async () => {
        await post("", superToken, { code: "it_cut", name: "Cut", scopes: ["integration:catalog:read"] });
        const { data: key } = (await (await post("/it_cut/keys", superToken, { label: "a" })).json()) as { data: { api_key: string; key_prefix: string } };
        const call = () => app.request("/api/integration/v1/catalog/outlets", { headers: { Authorization: `Bearer ${key.api_key}` } });
        expect((await call()).status).toBe(200);

        // Scope dicabut tidak bisa lewat PUT (scopes ≥1); simulasikan client lama tanpa scope via DB + PUT lain untuk invalidasi.
        await prisma.integrationClient.update({ where: { code: "it_cut" }, data: { scopes: [] } });
        expect((await call()).status).toBe(200); // masih ter-cache
        expect((await app.request(`${BASE}/it_cut`, { method: "PUT", headers: auth(superToken), body: JSON.stringify({ name: "Cut 2" }) })).status).toBe(200);
        expect((await call()).status).toBe(403);
        await prisma.integrationClient.update({ where: { code: "it_cut" }, data: { scopes: ["integration:catalog:read"] } });
        expect((await post("/it_cut/activate", superToken)).status).toBe(200);
        expect((await call()).status).toBe(200);

        expect((await post("/it_cut/suspend", superToken)).status).toBe(200);
        expect((await call()).status).toBe(403);
        expect((await post("/it_cut/activate", superToken)).status).toBe(200);
        expect((await call()).status).toBe(200);

        expect((await post(`/it_cut/keys/${key.key_prefix}/revoke`, superToken)).status).toBe(200);
        expect((await call()).status).toBe(401);
    });

    test("validation errors are 422 and unknown client is 404", async () => {
        expect((await post("", superToken, { code: "BAD CODE", name: "X1", scopes: [] })).status).toBe(422);
        expect((await post("/it_none/keys", superToken, { label: "a" })).status).toBe(404);
        expect((await post("/it_none/keys", superToken, { label: "a", expires_at: "2000-01-01T00:00:00Z" })).status).toBe(422);
        expect((await app.request(`${BASE}/it_none`, { headers: auth(readToken) })).status).toBe(404);
    });
});
```

- [ ] **Step 3: Jalankan, pastikan gagal**

Run: `cd apps/api && NODE_ENV=test bun test --serial --timeout 60000 src/test/integration-client`
Expected: FAIL (module not found / 404).

- [ ] **Step 4: Implementasi schema re-export**

`apps/api/src/modules/application/integration-client/integration-client.schema.ts`:

```ts
export * from "@erp/shared/integration/client/client.schema";
export * from "@erp/shared/integration/scope";
```

- [ ] **Step 5: Implementasi service**

`apps/api/src/modules/application/integration-client/integration-client.service.ts`:

```ts
import { Prisma, type IntegrationClientStatus } from "@prisma/client";
import prisma from "../../../config/prisma.js";
import { BadRequestError, ConflictError, NotFoundError } from "../../../lib/errors.js";
import { generateIntegrationKey } from "../../../lib/integration-key.js";
import { bumpIntegrationAuthGeneration } from "../../../lib/integration-auth-registry.js";
import { isPrismaNotFoundError, isPrismaUniqueError } from "../../../lib/prisma-errors.js";
import { GetPagination } from "../../../lib/utils/pagination.js";
import type { PaginatedResponse } from "../../../types/index.js";
import {
    MAX_ACTIVE_INTEGRATION_KEYS, isIntegrationScope,
    type IntegrationApiKeyStatusDTO, type QueryIntegrationClientDTO, type RequestIntegrationApiKeyDTO,
    type RequestIntegrationClientDTO, type ResponseIntegrationApiKeyCreatedDTO, type ResponseIntegrationApiKeyDTO,
    type ResponseIntegrationClientDTO,
} from "./integration-client.schema.js";

const NOT_FOUND = "Client integrasi tidak ditemukan";
const KEY_NOT_FOUND = "API key tidak ditemukan";
const KEY_REVOKED = "API key sudah di-revoke";
const DUPLICATE_CODE = "Kode client sudah digunakan";
const KEY_PREFIX_ATTEMPTS = 3;

export type UpdateIntegrationClientInput = Partial<Omit<RequestIntegrationClientDTO, "code">>;

const CLIENT_INCLUDE = {
    api_keys: {
        orderBy: { created_at: "desc" },
        // key_hash sengaja tidak dipilih: response admin tidak pernah membutuhkannya.
        select: {
            key_prefix: true, label: true, expires_at: true, revoked_at: true, revoked_by: true,
            last_used_at: true, last_used_ip: true, created_by: true, created_at: true,
        },
    },
} satisfies Prisma.IntegrationClientInclude;
type ClientRow = Prisma.IntegrationClientGetPayload<{ include: typeof CLIENT_INCLUDE }>;
type KeyRow = ClientRow["api_keys"][number];

const keyStatus = (key: Pick<KeyRow, "revoked_at" | "expires_at">, now: Date): IntegrationApiKeyStatusDTO =>
    key.revoked_at ? "REVOKED" : key.expires_at && key.expires_at <= now ? "EXPIRED" : "ACTIVE";

const toKeyDTO = (key: KeyRow, now: Date): ResponseIntegrationApiKeyDTO => ({
    key_prefix: key.key_prefix, label: key.label, status: keyStatus(key, now),
    expires_at: key.expires_at, revoked_at: key.revoked_at, revoked_by: key.revoked_by,
    last_used_at: key.last_used_at, last_used_ip: key.last_used_ip, created_by: key.created_by, created_at: key.created_at,
});

const toClientDTO = (row: ClientRow): ResponseIntegrationClientDTO => {
    const now = new Date();
    const keys = row.api_keys.map((key) => toKeyDTO(key, now));
    const lastUsed = keys.reduce<Date | null>(
        (latest, key) => (key.last_used_at && (!latest || key.last_used_at > latest) ? key.last_used_at : latest), null);
    return {
        code: row.code, name: row.name, domain: row.domain, description: row.description,
        // Scope yang sudah dihapus dari registry disaring, bukan membuat response gagal parse di FE.
        scopes: row.scopes.filter(isIntegrationScope),
        status: row.status,
        active_key_count: keys.filter((key) => key.status === "ACTIVE").length,
        last_used_at: lastUsed,
        created_by: row.created_by, updated_by: row.updated_by, created_at: row.created_at, updated_at: row.updated_at,
        api_keys: keys,
    };
};

const blankToNull = (value: string | null | undefined): string | null | undefined =>
    value === undefined ? undefined : value === null || value.trim() === "" ? null : value.trim();

export const list = async (query: QueryIntegrationClientDTO): Promise<PaginatedResponse<ResponseIntegrationClientDTO, QueryIntegrationClientDTO>> => {
    const { skip, take } = GetPagination(Number(query.page ?? 1), Number(query.take ?? 25));
    const where: Prisma.IntegrationClientWhereInput = {
        ...(query.status ? { status: query.status } : {}),
        ...(query.search ? {
            OR: [
                { code: { contains: query.search, mode: "insensitive" } },
                { name: { contains: query.search, mode: "insensitive" } },
            ],
        } : {}),
    };
    const [rows, total] = await Promise.all([
        prisma.integrationClient.findMany({ where, include: CLIENT_INCLUDE, orderBy: { name: "asc" }, skip, take }),
        prisma.integrationClient.count({ where }),
    ]);
    return { items: rows.map(toClientDTO), total, page: Number(query.page ?? 1), take, query };
};

export const detail = async (code: string): Promise<ResponseIntegrationClientDTO> => {
    const row = await prisma.integrationClient.findUnique({ where: { code }, include: CLIENT_INCLUDE });
    if (!row) throw new NotFoundError(NOT_FOUND);
    return toClientDTO(row);
};

export const create = async (data: RequestIntegrationClientDTO, actorEmail: string): Promise<ResponseIntegrationClientDTO> => {
    try {
        const row = await prisma.integrationClient.create({
            data: {
                code: data.code, name: data.name.trim(), domain: blankToNull(data.domain) ?? null,
                description: blankToNull(data.description) ?? null, scopes: [...new Set(data.scopes)], created_by: actorEmail,
            },
            include: CLIENT_INCLUDE,
        });
        return toClientDTO(row);
    } catch (error) {
        if (isPrismaUniqueError(error)) throw new BadRequestError(DUPLICATE_CODE);
        throw error;
    }
};

export const update = async (code: string, data: UpdateIntegrationClientInput, actorEmail: string): Promise<ResponseIntegrationClientDTO> => {
    try {
        const row = await prisma.integrationClient.update({
            where: { code },
            data: {
                ...(data.name !== undefined ? { name: data.name.trim() } : {}),
                ...(data.domain !== undefined ? { domain: blankToNull(data.domain) } : {}),
                ...(data.description !== undefined ? { description: blankToNull(data.description) } : {}),
                ...(data.scopes !== undefined ? { scopes: [...new Set(data.scopes)] } : {}),
                updated_by: actorEmail,
            },
            include: CLIENT_INCLUDE,
        });
        // Setelah commit: registry generasi lama tidak dibaca lagi (spec §6.2).
        await bumpIntegrationAuthGeneration();
        return toClientDTO(row);
    } catch (error) {
        if (isPrismaNotFoundError(error)) throw new NotFoundError(NOT_FOUND);
        throw error;
    }
};

export const setStatus = async (code: string, status: IntegrationClientStatus, actorEmail: string): Promise<ResponseIntegrationClientDTO> => {
    try {
        const row = await prisma.integrationClient.update({ where: { code }, data: { status, updated_by: actorEmail }, include: CLIENT_INCLUDE });
        await bumpIntegrationAuthGeneration();
        return toClientDTO(row);
    } catch (error) {
        if (isPrismaNotFoundError(error)) throw new NotFoundError(NOT_FOUND);
        throw error;
    }
};

const insertKeyWithinCap = async (code: string, data: RequestIntegrationApiKeyDTO, actorEmail: string): Promise<ResponseIntegrationApiKeyCreatedDTO> => {
    const generated = generateIntegrationKey();
    const row = await prisma.$transaction(async (tx) => {
        // Row lock pada client menyerialkan pembuatan key paralel (TOCTOU kuota, spec §8).
        const locked = await tx.$queryRaw<Array<{ id: string }>>`SELECT id FROM integration_clients WHERE code = ${code} FOR UPDATE`;
        const client = locked[0];
        if (!client) throw new NotFoundError(NOT_FOUND);
        const now = new Date();
        const active = await tx.integrationApiKey.count({
            where: { client_id: client.id, revoked_at: null, OR: [{ expires_at: null }, { expires_at: { gt: now } }] },
        });
        if (active >= MAX_ACTIVE_INTEGRATION_KEYS) {
            throw new ConflictError(`Maksimal ${MAX_ACTIVE_INTEGRATION_KEYS} API key aktif per client; revoke key lama terlebih dahulu`, "INTEGRATION_KEY_LIMIT");
        }
        return tx.integrationApiKey.create({
            data: {
                client_id: client.id, key_prefix: generated.prefix, key_hash: generated.hash, label: data.label.trim(),
                expires_at: data.expires_at ? new Date(data.expires_at) : null, created_by: actorEmail,
            },
        });
    });
    // Setelah commit: registry dibangun ulang pada request berikutnya sehingga key baru langsung berlaku.
    await bumpIntegrationAuthGeneration();
    return { ...toKeyDTO(row, new Date()), api_key: generated.apiKey };
};

export const createKey = async (code: string, data: RequestIntegrationApiKeyDTO, actorEmail: string): Promise<ResponseIntegrationApiKeyCreatedDTO> => {
    for (let attempt = 1; ; attempt++) {
        try {
            return await insertKeyWithinCap(code, data, actorEmail);
        } catch (error) {
            // Tabrakan prefix acak (36^8) sangat jarang; ulangi dengan key baru.
            if (isPrismaUniqueError(error) && attempt < KEY_PREFIX_ATTEMPTS) continue;
            throw error;
        }
    }
};

export const revokeKey = async (code: string, prefix: string, actorEmail: string): Promise<ResponseIntegrationClientDTO> => {
    await prisma.$transaction(async (tx) => {
        const key = await tx.integrationApiKey.findFirst({
            where: { key_prefix: prefix, client: { code } },
            select: { id: true, revoked_at: true },
        });
        if (!key) throw new NotFoundError(KEY_NOT_FOUND);
        if (key.revoked_at) throw new ConflictError(KEY_REVOKED, "INTEGRATION_KEY_REVOKED");
        const result = await tx.integrationApiKey.updateMany({
            where: { id: key.id, revoked_at: null },
            data: { revoked_at: new Date(), revoked_by: actorEmail },
        });
        if (result.count === 0) throw new ConflictError(KEY_REVOKED, "INTEGRATION_KEY_REVOKED");
    });
    await bumpIntegrationAuthGeneration();
    return detail(code);
};
```

- [ ] **Step 6: Implementasi controller**

`apps/api/src/modules/application/integration-client/integration-client.controller.ts`:

```ts
import type { Context } from "hono";
import { sendSuccess } from "../../../lib/api.response.js";
import { getValidated } from "../../../lib/validator.js";
import { logActivity } from "../../../lib/activity-logger.js";
import type { RequestUser } from "../../../types/index.js";
import * as integrationClientService from "./integration-client.service.js";
import type {
    ParamIntegrationApiKeyDTO, ParamIntegrationClientDTO, QueryIntegrationClientDTO,
    RequestIntegrationApiKeyDTO, RequestIntegrationClientDTO,
} from "./integration-client.schema.js";

const actorOf = (c: Context): string => (c.get("user") as RequestUser).email;

export const listHandler = async (c: Context) => {
    const query = getValidated<QueryIntegrationClientDTO>(c, "query");
    return sendSuccess(c, await integrationClientService.list(query), 200);
};

export const detailHandler = async (c: Context) => {
    const { code } = getValidated<ParamIntegrationClientDTO>(c, "param");
    return sendSuccess(c, await integrationClientService.detail(code), 200);
};

export const createHandler = async (c: Context) => {
    const body = getValidated<RequestIntegrationClientDTO>(c, "json");
    const data = await integrationClientService.create(body, actorOf(c));
    await logActivity(c, "CREATE", `Client integrasi: ${data.code}`);
    return sendSuccess(c, data, 201);
};

export const updateHandler = async (c: Context) => {
    const { code } = getValidated<ParamIntegrationClientDTO>(c, "param");
    const body = getValidated<integrationClientService.UpdateIntegrationClientInput>(c, "json");
    const data = await integrationClientService.update(code, body, actorOf(c));
    await logActivity(c, "UPDATE", `Client integrasi: ${code}`);
    return sendSuccess(c, data, 200);
};

export const suspendHandler = async (c: Context) => {
    const { code } = getValidated<ParamIntegrationClientDTO>(c, "param");
    const data = await integrationClientService.setStatus(code, "SUSPENDED", actorOf(c));
    await logActivity(c, "UPDATE", `Suspend client integrasi: ${code}`);
    return sendSuccess(c, data, 200);
};

export const activateHandler = async (c: Context) => {
    const { code } = getValidated<ParamIntegrationClientDTO>(c, "param");
    const data = await integrationClientService.setStatus(code, "ACTIVE", actorOf(c));
    await logActivity(c, "UPDATE", `Aktifkan client integrasi: ${code}`);
    return sendSuccess(c, data, 200);
};

export const createKeyHandler = async (c: Context) => {
    const { code } = getValidated<ParamIntegrationClientDTO>(c, "param");
    const body = getValidated<RequestIntegrationApiKeyDTO>(c, "json");
    const data = await integrationClientService.createKey(code, body, actorOf(c));
    // Hanya prefix yang dicatat — secret/hash tidak pernah masuk log.
    await logActivity(c, "CREATE", `API key integrasi ${code}: ${data.key_prefix}`);
    return sendSuccess(c, data, 201);
};

export const revokeKeyHandler = async (c: Context) => {
    const { code, prefix } = getValidated<ParamIntegrationApiKeyDTO>(c, "param");
    const data = await integrationClientService.revokeKey(code, prefix, actorOf(c));
    await logActivity(c, "UPDATE", `Revoke API key integrasi ${code}: ${prefix}`);
    return sendSuccess(c, data, 200);
};
```

- [ ] **Step 7: Implementasi route dan mount**

`apps/api/src/modules/application/integration-client/integration-client.route.ts`:

```ts
import { Hono } from "hono";
import { requirePerm } from "../../../middleware/permission.js";
import { validate } from "../../../lib/validator.js";
import { PERMISSIONS } from "../../../lib/permissions.js";
import type { RequestUser } from "../../../types/index.js";
import {
    ParamIntegrationApiKeySchema, ParamIntegrationClientSchema, QueryIntegrationClientSchema,
    RequestIntegrationApiKeySchema, RequestIntegrationClientSchema,
} from "./integration-client.schema.js";
import {
    activateHandler, createHandler, createKeyHandler, detailHandler, listHandler, revokeKeyHandler, suspendHandler, updateHandler,
} from "./integration-client.controller.js";

const integrationClientRoute = new Hono<{ Variables: { user: RequestUser } }>();

integrationClientRoute.get("/", requirePerm(PERMISSIONS.system.integrationRead), validate("query", QueryIntegrationClientSchema), listHandler);
integrationClientRoute.post("/", requirePerm(PERMISSIONS.system.integrationManage), validate("json", RequestIntegrationClientSchema), createHandler);
integrationClientRoute.get("/:code", requirePerm(PERMISSIONS.system.integrationRead), validate("param", ParamIntegrationClientSchema), detailHandler);
integrationClientRoute.put("/:code", requirePerm(PERMISSIONS.system.integrationManage), validate("param", ParamIntegrationClientSchema), validate("json", RequestIntegrationClientSchema.omit({ code: true }).partial()), updateHandler);
integrationClientRoute.post("/:code/suspend", requirePerm(PERMISSIONS.system.integrationManage), validate("param", ParamIntegrationClientSchema), suspendHandler);
integrationClientRoute.post("/:code/activate", requirePerm(PERMISSIONS.system.integrationManage), validate("param", ParamIntegrationClientSchema), activateHandler);
integrationClientRoute.post("/:code/keys", requirePerm(PERMISSIONS.system.integrationManage), validate("param", ParamIntegrationClientSchema), validate("json", RequestIntegrationApiKeySchema), createKeyHandler);
integrationClientRoute.post("/:code/keys/:prefix/revoke", requirePerm(PERMISSIONS.system.integrationManage), validate("param", ParamIntegrationApiKeySchema), revokeKeyHandler);

export default integrationClientRoute;
```

Di `apps/api/src/modules/application/app.routes.ts`:

```ts
import integrationClientRoute from "./integration-client/integration-client.route.js";
```

```ts
appRoutes.route("/integration-clients", integrationClientRoute);
```

- [ ] **Step 8: Jalankan, pastikan lulus**

Run: `cd apps/api && NODE_ENV=test bun test --serial --timeout 60000 src/test/integration-client src/test/integration && bun run gate`
Expected: PASS. Bila `PUT` dengan `{code: "hijack"}` mengembalikan 422 alih-alih mengabaikan `code`, periksa bahwa schema PUT tidak `.strict()` (default Zod object = strip).

- [ ] **Step 9: Commit**

```bash
git add apps/api/src/modules/application/integration-client apps/api/src/modules/application/app.routes.ts apps/api/src/test/integration-client
git commit -m "feat(api): add integration client admin endpoints

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

### Task 9: OpenAPI 3.1 + dokumentasi consumer

**REQUIRED SKILL:** `backend-type-safety`, `backend-testing`, `module-documentation`

**Files:**
- Create: `apps/api/src/lib/integration-openapi.ts`
- Create: `apps/api/scripts/integration-openapi.ts`
- Modify: `apps/api/package.json` (script `integration:openapi`)
- Create: `docs/integration/openapi.v1.json` (di-generate)
- Create: `docs/integration/README.md`
- Create: `apps/api/src/test/integration/openapi.test.ts`

**Interfaces:**
- Consumes: Task 4 schemas.
- Produces: `buildIntegrationOpenApi()`, `serializeIntegrationOpenApi(): string`.

- [ ] **Step 1: Tulis test yang gagal**

`apps/api/src/test/integration/openapi.test.ts`:

```ts
import { expect, test } from "bun:test";
import { buildIntegrationOpenApi, serializeIntegrationOpenApi } from "../../lib/integration-openapi.js";

const DOC_PATH = new URL("../../../../../docs/integration/openapi.v1.json", import.meta.url);

test("committed OpenAPI document matches the generator (run `bun run integration:openapi`)", async () => {
    expect(await Bun.file(DOC_PATH).text()).toBe(serializeIntegrationOpenApi());
});

test("document is OpenAPI 3.1 with both catalog operations behind bearer auth", () => {
    const doc = buildIntegrationOpenApi();
    const params = doc.paths["/catalog/finished-goods"].get.parameters.map((param) => param.name);
    expect(params).toEqual(["updated_since", "cursor", "take", "codes", "search"]);
    expect(doc.openapi).toBe("3.1.0");
    expect(Object.keys(doc.paths).sort()).toEqual(["/catalog/finished-goods", "/catalog/outlets"]);
    expect(doc.components.securitySchemes.apiKey).toMatchObject({ type: "http", scheme: "bearer" });
    expect(doc.security).toEqual([{ apiKey: [] }]);
});

test("every $ref resolves and item schemas are strict with date-time fields", () => {
    const doc = buildIntegrationOpenApi();
    const refs = [...JSON.stringify(doc).matchAll(/"\$ref":"#\/components\/schemas\/([A-Za-z]+)"/g)].map((m) => m[1]!);
    expect(refs.length).toBeGreaterThan(0);
    for (const ref of refs) expect(doc.components.schemas).toHaveProperty(ref);

    const fg = doc.components.schemas.IntegrationFG as { additionalProperties?: boolean; required?: string[]; properties?: Record<string, { format?: string }> };
    expect(fg.additionalProperties).toBe(false);
    expect(fg.required).toEqual(expect.arrayContaining(["slug", "code", "name", "status", "updated_at", "deleted_at"]));
    expect(fg.properties?.updated_at?.format).toBe("date-time");
    expect(fg.properties).not.toHaveProperty("id");
    expect(JSON.stringify(doc.components.schemas)).not.toContain("$schema");
});

test("non-integer numbers are declared double so Go/TS clients do not fall back to float32", () => {
    type Node = { type?: unknown; format?: string; anyOf?: Node[] };
    const doubleOf = (node: Node | undefined): string | undefined =>
        node?.format ?? node?.anyOf?.find((branch) => branch.type === "number")?.format;
    const schemas = buildIntegrationOpenApi().components.schemas as Record<string, { properties?: Record<string, Node> }>;
    expect(doubleOf(schemas.IntegrationOutlet?.properties?.latitude)).toBe("double");
    expect(doubleOf(schemas.IntegrationOutlet?.properties?.longitude)).toBe("double");
    expect(doubleOf(schemas.IntegrationFG?.properties?.size)).toBe("double");
});
```

- [ ] **Step 2: Jalankan, pastikan gagal**

Run: `cd apps/api && NODE_ENV=test bun test --serial --timeout 60000 src/test/integration/openapi.test.ts`
Expected: FAIL (module not found).

- [ ] **Step 3: Implementasi generator**

`apps/api/src/lib/integration-openapi.ts`:

```ts
import { z } from "zod";
import { zDate } from "@erp/shared/lib/boundary";
import { ResponseIntegrationFGSchema } from "@erp/shared/integration/catalog/fg/fg.schema";
import { ResponseIntegrationOutletSchema } from "@erp/shared/integration/catalog/outlet/outlet.schema";

type JsonSchema = Record<string, unknown>;

// zDate (union Date | ISO string) → string date-time di wire; tanpa override hasilnya {} (unrepresentable).
const toSchema = (schema: z.ZodType): JsonSchema => {
    const { $schema: _dialect, ...rest } = z.toJSONSchema(schema, {
        io: "output",
        unrepresentable: "any",
        override: (ctx) => {
            if (ctx.zodSchema === zDate) {
                for (const key of Object.keys(ctx.jsonSchema)) delete ctx.jsonSchema[key];
                Object.assign(ctx.jsonSchema, { type: "string", format: "date-time" });
                return;
            }
            // Tanpa format, generator Go memilih float32 (koordinat 106.816667 terpotong); double = float64.
            const type = ctx.jsonSchema.type;
            const isNumber = type === "number" || (Array.isArray(type) && type.includes("number"));
            if (isNumber && ctx.jsonSchema.format === undefined) ctx.jsonSchema.format = "double";
        },
    });
    return rest;
};

const ref = (name: string) => ({ $ref: `#/components/schemas/${name}` });

const pageSchema = (item: string) => ({
    type: "object", additionalProperties: false, required: ["items", "next_cursor", "server_time"],
    description: "Full sync (tanpa updated_since): record aktif urut slug. Incremental (dengan updated_since): urut (updated_at, slug), termasuk tombstone deleted_at. next_cursor null = halaman terakhir.",
    properties: {
        items: { type: "array", items: ref(item) },
        next_cursor: { type: ["string", "null"] },
        server_time: { type: "string", format: "date-time", description: "Jam server saat request diproses. Simpan nilai halaman pertama sebuah run sebagai watermark." },
    },
});

const PARAMETERS = [
    { name: "updated_since", in: "query", required: false, description: "ISO-8601 date-time. Mengaktifkan incremental sync (record dengan updated_at > nilai ini, termasuk yang dihapus).", schema: { type: "string", format: "date-time" } },
    { name: "cursor", in: "query", required: false, description: "Nilai next_cursor dari halaman sebelumnya pada mode yang sama (full atau incremental).", schema: { type: "string" } },
    { name: "take", in: "query", required: false, schema: { type: "integer", minimum: 1, maximum: 500, default: 100 } },
    { name: "codes", in: "query", required: false, description: "Daftar code dipisah koma (1–100, unik).", schema: { type: "string" } },
    { name: "search", in: "query", required: false, description: "Cari di code atau name (case-insensitive).", schema: { type: "string", minLength: 1, maxLength: 100 } },
];

const errorResponse = (description: string) => ({ description, content: { "application/json": { schema: ref("Error") } } });

const operation = (operationId: string, summary: string, item: string) => ({
    operationId,
    summary,
    tags: ["catalog"],
    parameters: PARAMETERS,
    responses: {
        "200": {
            description: "OK",
            content: {
                "application/json": {
                    schema: {
                        type: "object", additionalProperties: false, required: ["status", "data"],
                        properties: { status: { const: "success" }, data: pageSchema(item) },
                    },
                },
            },
        },
        "401": errorResponse("INTEGRATION_UNAUTHORIZED — key tidak ada, salah format, tidak dikenal, revoked, atau expired."),
        "403": errorResponse("INTEGRATION_CLIENT_SUSPENDED atau INTEGRATION_FORBIDDEN_SCOPE."),
        "422": errorResponse("VALIDATION_ERROR — query tidak valid (lihat details)."),
        "429": { ...errorResponse("RATE_LIMIT_EXCEEDED — batas per client atau terlalu banyak kegagalan auth dari IP yang sama; tunggu sesuai Retry-After."), headers: { "Retry-After": { schema: { type: "integer" } } } },
    },
});

export const buildIntegrationOpenApi = () => ({
    openapi: "3.1.0",
    info: {
        title: "ERP Integration API",
        version: "1.0.0",
        description: "API server-to-server untuk aplikasi internal. Autentikasi: Authorization: Bearer erp_<prefix>_<secret>. Abaikan field yang tidak dikenal.",
    },
    servers: [{ url: "/api/integration/v1" }],
    security: [{ apiKey: [] }],
    paths: {
        "/catalog/finished-goods": { get: operation("listCatalogFinishedGoods", "Katalog finished goods", "IntegrationFG") },
        "/catalog/outlets": { get: operation("listCatalogOutlets", "Katalog outlet", "IntegrationOutlet") },
    },
    components: {
        securitySchemes: { apiKey: { type: "http", scheme: "bearer", bearerFormat: "erp_<prefix>_<secret>" } },
        schemas: {
            IntegrationFG: toSchema(ResponseIntegrationFGSchema),
            IntegrationOutlet: toSchema(ResponseIntegrationOutletSchema),
            Error: {
                type: "object",
                required: ["success", "error", "message", "code", "requestId"],
                properties: {
                    success: { const: false },
                    error: { type: "string" },
                    message: { type: "string" },
                    code: { type: "string", description: "Kode stabil: INTEGRATION_UNAUTHORIZED, INTEGRATION_CLIENT_SUSPENDED, INTEGRATION_FORBIDDEN_SCOPE, VALIDATION_ERROR, RATE_LIMIT_EXCEEDED." },
                    requestId: { type: "string", description: "Sertakan saat melaporkan masalah." },
                    details: { description: "Hanya untuk VALIDATION_ERROR: daftar issue per field." },
                },
            },
        },
    },
});

export const serializeIntegrationOpenApi = (): string => `${JSON.stringify(buildIntegrationOpenApi(), null, 2)}\n`;
```

`apps/api/scripts/integration-openapi.ts`:

```ts
import { serializeIntegrationOpenApi } from "../src/lib/integration-openapi.js";

const target = new URL("../../../docs/integration/openapi.v1.json", import.meta.url);
await Bun.write(target, serializeIntegrationOpenApi());
console.log(`integration-openapi: wrote ${target.pathname}`);
```

Di `apps/api/package.json` `scripts`, setelah `"gen:feature"`:

```json
        "integration:openapi": "bun scripts/integration-openapi.ts"
```

(tambahkan koma pada baris `gen:feature`).

- [ ] **Step 4: Generate dokumen**

Run: `cd apps/api && bun run integration:openapi && head -40 ../../docs/integration/openapi.v1.json`
Expected: file dibuat; `IntegrationFG.properties.updated_at` = `{"type":"string","format":"date-time"}`; `deleted_at` = `anyOf` date-time/null. Jika `override` tidak terpanggil untuk `zDate` (hasil `{}`), STOP dan perbaiki deteksi di `toSchema` — test Step 1 memastikan.

- [ ] **Step 5: Tulis `docs/integration/README.md`**

```markdown
# ERP Integration API v1

API server-to-server untuk aplikasi internal (POS, Ecommerce). Kontrak mesin: [`openapi.v1.json`](openapi.v1.json) (OpenAPI 3.1, di-generate dari `@erp/shared/integration/*`; jangan edit manual — jalankan `cd apps/api && bun run integration:openapi`).

## Autentikasi

- Admin ERP membuat client di **Administrasi → Integrasi API** dan menerbitkan API key. Key ditampilkan **sekali**; simpan di secret manager server Anda.
- Setiap request: `Authorization: Bearer erp_<prefix>_<secret>`.
- Hanya dari **server** Anda. Jangan pernah menaruh key di aplikasi kasir/browser.
- Base URL: `https://<host-erp>/api/integration/v1`.

## Rotasi key tanpa downtime

1. Terbitkan key baru (maks. 2 key aktif per client).
2. Deploy key baru ke server Anda.
3. Revoke key lama di ERP. Revoke berlaku pada request berikutnya.

## Error

Format: `{ "success": false, "error", "message", "code", "requestId" }`. Sertakan `requestId` saat melapor masalah.

| HTTP | code | Arti |
|---|---|---|
| 401 | `INTEGRATION_UNAUTHORIZED` | Key tidak ada / salah format / tidak dikenal / revoked / expired |
| 403 | `INTEGRATION_CLIENT_SUSPENDED` | Client dinonaktifkan admin |
| 403 | `INTEGRATION_FORBIDDEN_SCOPE` | Client tidak punya scope endpoint ini |
| 422 | `VALIDATION_ERROR` | Query tidak valid (lihat `details`) |
| 429 | `RATE_LIMIT_EXCEEDED` | Melebihi batas per client (default 600/menit), atau IP Anda terkena batas global karena request tanpa key valid; tunggu `Retry-After` detik |

## Katalog: full vs incremental sync

Endpoint: `GET /catalog/finished-goods` (padanan `GET products` pada dokumen kebutuhan Ecommerce), `GET /catalog/outlets` (scope `integration:catalog:read`).

- Identitas record: `slug` (stabil, tidak berubah saat nama berubah) dan `code` (SKU, immutable di ERP). ERP tidak menyimpan harga jual FG; harga dimiliki aplikasi Anda.
- Filter opsional di kedua mode: `codes=FG-001,FG-002` (1–100 kode) dan `search=<teks>` (code/nama).
- Kedua mode mengembalikan `{ items, next_cursor, server_time }`. Ulangi dengan `&cursor=<next_cursor>` (dari mode yang sama) sampai `next_cursor` = `null`.
- **Full sync** (tanpa `updated_since`): `?take=500` → hanya record aktif (belum dihapus), urut `slug`. Penghapusan/perubahan di tengah run tidak menggeser halaman.
- **Incremental sync**: `?updated_since=<ISO>&take=500` → perubahan sejak waktu itu, urut `(updated_at, slug)`.
- **Protokol watermark (wajib):**
  1. Saat memulai run (full atau incremental), simpan `server_time` dari **halaman pertama** sebagai calon watermark `W`.
  2. Ambil semua halaman sampai `next_cursor` = `null`; upsert idempoten per `slug`.
  3. Hanya bila run selesai, simpan `W` sebagai watermark. Run kosong tetap memajukan watermark ke `W`. Run gagal di tengah: pertahankan watermark lama dan ulangi run dari awal.
  4. Run incremental berikutnya memakai `updated_since = watermark − 5 menit` (replay window untuk transaksi yang commit terlambat).
  5. **Jangan** menurunkan watermark dari `max(updated_at)` hasil sync — record yang dibuat selama full sync panjang bisa terlewat.
- Urutan setelah full sync: semua halaman → rekonsiliasi → watermark = `W(full)` → incremental berikutnya dari `W(full) − 5 menit`.
- Record dengan `deleted_at` terisi adalah **tombstone**: sembunyikan/hapus di sisi Anda. Barang yang dinonaktifkan memakai `status` (mis. `DISCONTINUE`) dan tetap dikirim.
- **Full sync + rekonsiliasi minimal setiap 24 jam (wajib):** ERP dapat menghapus permanen record yang sudah di-trash; penghapusan itu **tidak** muncul di incremental. Record lokal yang tidak ada di hasil full sync harus dinonaktifkan/dihapus — **hanya setelah seluruh halaman satu run berhasil** (`next_cursor` = `null`, tanpa error di tengah) dan **tidak pernah** dari hasil yang memakai `codes`/`search`. Bila run gagal di tengah, ulangi dari awal; jangan rekonsiliasi dengan hasil parsial. Full sync yang sama juga memperbarui nama kategori/unit (rename kategori/unit tidak mengubah `updated_at` FG).
- Abaikan field yang tidak dikenal; field baru dapat ditambahkan di `v1`. Perubahan breaking hanya di `v2`.

## Di luar v1 saat ini

Stok, reservasi (reserve/commit/release), riwayat mutasi stok, koreksi stok, ringkasan stok, allowlist barang/gudang per client, dan harga jual belum tersedia. ERP saat ini menyimpan stok sebagai snapshot bulanan; kebutuhan tersebut dirancang di spec terpisah.

## Contoh

```bash
curl -s -H "Authorization: Bearer $ERP_API_KEY" \
  "https://<host-erp>/api/integration/v1/catalog/finished-goods?updated_since=2026-10-01T00:00:00Z&take=500"
```

Generate client Go: `oapi-codegen -generate types,client -package erp docs/integration/openapi.v1.json > erp.gen.go` (diverifikasi dengan `oapi-codegen v2.8.0` + Go 1.26: `go build` dan `go vet` bersih; koordinat dan `size` menjadi `*float64`).

## Catatan operasional

- `last_used_ip` di admin berisi IP yang dilihat server ERP; di belakang reverse proxy nilainya bisa IP proxy.
```

- [ ] **Step 6: Jalankan, pastikan lulus**

Run: `cd apps/api && NODE_ENV=test bun test --serial --timeout 60000 src/test/integration/openapi.test.ts && bun run gate`
Expected: PASS.

- [ ] **Step 7: Commit**

```bash
git add apps/api/src/lib/integration-openapi.ts apps/api/scripts/integration-openapi.ts apps/api/package.json apps/api/src/test/integration/openapi.test.ts docs/integration
git commit -m "docs(api): generate integration OpenAPI contract and consumer guide

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

### Task 10: Gate BE — test penuh, security review, code review

**REQUIRED SKILL:** `backend-security-review`, `backend-testing`, `backend-code-review`, `verification-before-completion`

**Files:**
- Create: `docs/superpowers/reviews/2026-10-15-internal-integration-api-backend-security-evidence.md`

- [ ] **Step 1: Suite API penuh (test slot)**

Run: `cd apps/api && bun run test`
Expected: PASS. Catat jumlah test, durasi, exit code di ledger. Kegagalan → `systematic-debugging`, jangan longgarkan assertion.

- [ ] **Step 2: Jalankan `backend-security-review`** atas `apps/api/src/{lib/integration-*,middleware/integration-*,middleware/rate.limit.ts,modules/integration,modules/application/integration-client}` dan tulis evidence dengan format file contoh `2026-10-14-po-term-documents-backend-security-evidence.md` (tabel §1–§6, findings, remediation, `Status: PASS`). Wajib mencakup: isolasi kredensial, pesan 401 generik, hash/secret tidak di response/log, `$queryRaw` ber-parameter (`FOR UPDATE`), generation counter (race revoke, F2), registry key (key palsu tanpa query DB), limiter global `skip` hanya untuk key terverifikasi aktif dan dievaluasi sebelum block check (R2-F1/F3), rate limit per client tanpa block, dan bukti bahwa tidak ada jalur request integrasi tanpa batas.
- [ ] **Step 3: STOP — presentasikan findings ke user** (gate tetap berhenti di mode FULL maupun STEP-BY-STEP). Terapkan perbaikan hanya setelah go-ahead.
- [ ] **Step 4: Jalankan `backend-code-review`** atas diff BE; proses temuan via `receiving-code-review`. STOP untuk go-ahead sebelum menerapkan perbaikan.
- [ ] **Step 5: Commit evidence**

```bash
git add docs/superpowers/reviews/2026-10-15-internal-integration-api-backend-security-evidence.md
git commit -m "docs(review): add integration api backend security evidence

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

Lepas test slot setelah Step 1 dan perbaikan lanjutan selesai (catat di ledger).

---

## Phase 3B — Frontend track (paralel dengan 3A setelah Contract commit)

### Task 11: Service + queries

**REQUIRED SKILL:** `frontend-dev-flow`, `frontend-schema-dto`, `frontend-service`, `frontend-query-hooks`, `frontend-type-safety`, `frontend-testing`

**Files:**
- Create: `apps/web/src/features/integration-client/integration-client.service.ts`
- Create: `apps/web/src/features/integration-client/integration-client.queries.ts`
- Create: `apps/web/src/test/integration-client/integration-client.service.test.ts`
- Create: `apps/web/src/test/integration-client/integration-client.queries.test.ts`

**Interfaces:**
- Produces: service `list`, `detail`, `create`, `update`, `suspend`, `activate`, `createKey`, `revokeKey`; `INTEGRATION_CLIENT_KEY = "integration-client"`, `integrationClientQueries.list(params)`, `.detail(code)`.

- [ ] **Step 1: Tulis test yang gagal**

`apps/web/src/test/integration-client/integration-client.service.test.ts`:

```ts
import { beforeEach, describe, expect, test, vi, type Mock } from "vitest";
vi.mock("@/lib/api", () => ({ apiFetch: vi.fn() }));
import { apiFetch } from "@/lib/api";
import * as service from "@/features/integration-client/integration-client.service";

const apiFetchMock = apiFetch as Mock<typeof apiFetch>;
beforeEach(() => apiFetchMock.mockReset());

describe("integration-client.service", () => {
    test("list and detail read from /integration-clients", async () => {
        apiFetchMock.mockResolvedValue({});
        await service.list({ status: "ACTIVE", page: 2 });
        expect(apiFetchMock).toHaveBeenCalledWith("/integration-clients", { searchParams: { status: "ACTIVE", page: 2 } });
        await service.detail("pos_main");
        expect(apiFetchMock).toHaveBeenCalledWith("/integration-clients/pos_main");
    });

    test("create posts, update puts a partial body without code", async () => {
        apiFetchMock.mockResolvedValue({});
        const body = { code: "pos", name: "POS", scopes: ["integration:catalog:read" as const] };
        await service.create(body);
        expect(apiFetchMock).toHaveBeenCalledWith("/integration-clients", { method: "POST", json: body });
        await service.update("pos", { name: "POS 2" });
        expect(apiFetchMock).toHaveBeenCalledWith("/integration-clients/pos", { method: "PUT", json: { name: "POS 2" } });
    });

    test("status and key actions post to their sub-resources", async () => {
        apiFetchMock.mockResolvedValue({});
        await service.suspend("pos");
        expect(apiFetchMock).toHaveBeenCalledWith("/integration-clients/pos/suspend", { method: "POST" });
        await service.activate("pos");
        expect(apiFetchMock).toHaveBeenCalledWith("/integration-clients/pos/activate", { method: "POST" });
        await service.createKey("pos", { label: "prod", expires_at: null });
        expect(apiFetchMock).toHaveBeenCalledWith("/integration-clients/pos/keys", { method: "POST", json: { label: "prod", expires_at: null } });
        await service.revokeKey("pos", "k7f3a9c2");
        expect(apiFetchMock).toHaveBeenCalledWith("/integration-clients/pos/keys/k7f3a9c2/revoke", { method: "POST" });
    });
});
```

`apps/web/src/test/integration-client/integration-client.queries.test.ts`:

```ts
import { describe, expect, test } from "vitest";
import { integrationClientQueries } from "@/features/integration-client/integration-client.queries";

describe("integrationClientQueries", () => {
    test("keys are namespaced and include params", () => {
        expect(integrationClientQueries.list({ page: 1 }).queryKey).toEqual(["integration-client", "list", { page: 1 }]);
        expect(integrationClientQueries.detail("pos").queryKey).toEqual(["integration-client", "detail", "pos"]);
    });
});
```

- [ ] **Step 2: Jalankan, pastikan gagal**

Run: `cd apps/web && bunx vitest run src/test/integration-client`
Expected: FAIL (module not found).

- [ ] **Step 3: Implementasi**

`apps/web/src/features/integration-client/integration-client.service.ts`:

```ts
import { apiFetch } from "@/lib/api";
import type { PaginatedResponse } from "@erp/shared";
import type {
    QueryIntegrationClientDTO, RequestIntegrationApiKeyDTO, RequestIntegrationClientDTO,
    ResponseIntegrationApiKeyCreatedDTO, ResponseIntegrationClientDTO,
} from "@erp/shared/integration/client/client.schema";

const BASE = "/integration-clients";

export const list = (params: QueryIntegrationClientDTO = {}): Promise<PaginatedResponse<ResponseIntegrationClientDTO, QueryIntegrationClientDTO>> =>
    apiFetch<PaginatedResponse<ResponseIntegrationClientDTO, QueryIntegrationClientDTO>>(BASE, { searchParams: params });
export const detail = (code: string): Promise<ResponseIntegrationClientDTO> =>
    apiFetch<ResponseIntegrationClientDTO>(`${BASE}/${code}`);
export const create = (body: RequestIntegrationClientDTO): Promise<ResponseIntegrationClientDTO> =>
    apiFetch<ResponseIntegrationClientDTO>(BASE, { method: "POST", json: body });
export const update = (code: string, body: Partial<Omit<RequestIntegrationClientDTO, "code">>): Promise<ResponseIntegrationClientDTO> =>
    apiFetch<ResponseIntegrationClientDTO>(`${BASE}/${code}`, { method: "PUT", json: body });
export const suspend = (code: string): Promise<ResponseIntegrationClientDTO> =>
    apiFetch<ResponseIntegrationClientDTO>(`${BASE}/${code}/suspend`, { method: "POST" });
export const activate = (code: string): Promise<ResponseIntegrationClientDTO> =>
    apiFetch<ResponseIntegrationClientDTO>(`${BASE}/${code}/activate`, { method: "POST" });
export const createKey = (code: string, body: RequestIntegrationApiKeyDTO): Promise<ResponseIntegrationApiKeyCreatedDTO> =>
    apiFetch<ResponseIntegrationApiKeyCreatedDTO>(`${BASE}/${code}/keys`, { method: "POST", json: body });
export const revokeKey = (code: string, prefix: string): Promise<ResponseIntegrationClientDTO> =>
    apiFetch<ResponseIntegrationClientDTO>(`${BASE}/${code}/keys/${prefix}/revoke`, { method: "POST" });
```

(`code` dan `prefix` sudah dibatasi regex `[a-z0-9_]` di shared schema, jadi aman dipakai di path tanpa encoding.)

`apps/web/src/features/integration-client/integration-client.queries.ts`:

```ts
import { queryOptions } from "@tanstack/react-query";
import type { QueryIntegrationClientDTO } from "@erp/shared/integration/client/client.schema";
import * as service from "./integration-client.service";

export const INTEGRATION_CLIENT_KEY = "integration-client";
export const integrationClientQueries = {
    list: (params: QueryIntegrationClientDTO) =>
        queryOptions({ queryKey: [INTEGRATION_CLIENT_KEY, "list", params], queryFn: () => service.list(params) }),
    detail: (code: string) =>
        queryOptions({ queryKey: [INTEGRATION_CLIENT_KEY, "detail", code], queryFn: () => service.detail(code) }),
};
```

- [ ] **Step 4: Jalankan, pastikan lulus**

Run: `cd apps/web && bunx vitest run src/test/integration-client && bun run check`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add apps/web/src/features/integration-client/integration-client.service.ts apps/web/src/features/integration-client/integration-client.queries.ts apps/web/src/test/integration-client
git commit -m "feat(web): add integration client service and queries

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

### Task 12: Hooks, form schema, label

**REQUIRED SKILL:** `frontend-query-hooks`, `frontend-schema-dto`, `frontend-type-safety`, `frontend-testing`

**Files:**
- Create: `apps/web/src/features/integration-client/use.integration-client.ts`
- Create: `apps/web/src/features/integration-client/integration-client-form.schema.ts`
- Create: `apps/web/src/features/integration-client/integration-client.labels.ts`
- Create: `apps/web/src/test/integration-client/use.integration-client.test.tsx`
- Create: `apps/web/src/test/integration-client/integration-client.form.test.ts`

**Interfaces:**
- Consumes: Task 11.
- Produces: `useIntegrationClients(params)`, `useIntegrationClient(code)`, `useFormIntegrationClient()` → `{ create, update }`, `useActionIntegrationClient()` → `{ suspend, activate, createKey, revokeKey }`, `useIntegrationClientTableState()`; `IntegrationClientFormSchema`, `IntegrationClientFormValues`, `toIntegrationClientRequest`, `ApiKeyFormSchema`, `ApiKeyFormValues`, `toApiKeyRequest`, `mapApiKeyErrorPath(path): "expires_on" | null`, `formErrorMessage(error: unknown): string`; `INTEGRATION_SCOPE_LABELS`, `INTEGRATION_CLIENT_STATUS_LABELS`, `INTEGRATION_API_KEY_STATUS_LABELS`.

- [ ] **Step 1: Tulis test yang gagal**

`apps/web/src/test/integration-client/integration-client.form.test.ts`:

```ts
import { describe, expect, test } from "vitest";
import { ApiClientError } from "@/lib/api";
import {
    ApiKeyFormSchema, IntegrationClientFormSchema, formErrorMessage, mapApiKeyErrorPath, toApiKeyRequest, toIntegrationClientRequest,
} from "@/features/integration-client/integration-client-form.schema";

describe("integration client form", () => {
    test("blank optional text becomes null on the wire", () => {
        const values = IntegrationClientFormSchema.parse({ code: "pos", name: "POS", domain: "", description: " ", scopes: ["integration:catalog:read"] });
        expect(toIntegrationClientRequest(values)).toEqual({ code: "pos", name: "POS", domain: null, description: null, scopes: ["integration:catalog:read"] });
    });

    test("key expiry date becomes end-of-day ISO; empty means no expiry", () => {
        expect(toApiKeyRequest(ApiKeyFormSchema.parse({ label: "prod", expires_on: "" }))).toEqual({ label: "prod", expires_at: null });
        const req = toApiKeyRequest(ApiKeyFormSchema.parse({ label: "prod", expires_on: "2099-12-31" }));
        const at = new Date(req.expires_at ?? "");
        expect(at.getFullYear()).toBe(2099);
        expect(at.getHours()).toBe(23);
        expect(at.getMinutes()).toBe(59);
    });

    test("server expires_at issues land on the expires_on field; other paths use the default mapping", () => {
        expect(mapApiKeyErrorPath(["expires_at"])).toBe("expires_on");
        expect(mapApiKeyErrorPath("expires_at")).toBe("expires_on");
        expect(mapApiKeyErrorPath(["label"])).toBeNull();
    });

    test("non-validation failures still produce a visible message (F5)", () => {
        expect(formErrorMessage(new ApiClientError(409, "Maksimal 2 API key aktif per client"))).toBe("Maksimal 2 API key aktif per client");
        expect(formErrorMessage(new ApiClientError(400, "Kode client sudah digunakan"))).toBe("Kode client sudah digunakan");
        expect(formErrorMessage(new ApiClientError(500, ""))).toBe("Terjadi kesalahan. Coba lagi.");
        expect(formErrorMessage(new Error("network"))).toBe("Terjadi kesalahan. Coba lagi.");
    });
});
```

`apps/web/src/test/integration-client/use.integration-client.test.tsx`:

```tsx
/** @vitest-environment jsdom */
import { beforeEach, describe, expect, test, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";

const createKeyMock = vi.fn();
const revokeKeyMock = vi.fn();
vi.mock("@/features/integration-client/integration-client.service", () => ({
    list: vi.fn(), detail: vi.fn(), create: vi.fn(), update: vi.fn(), suspend: vi.fn(), activate: vi.fn(),
    createKey: (...args: unknown[]) => createKeyMock(...args),
    revokeKey: (...args: unknown[]) => revokeKeyMock(...args),
}));
vi.mock("jotai", async (importOriginal) => {
    const actual = await importOriginal<typeof import("jotai")>();
    return { ...actual, useSetAtom: () => vi.fn() };
});

import { useActionIntegrationClient } from "@/features/integration-client/use.integration-client";

const SECRET = "erp_k7f3a9c2_secretsecretsecretsecretsecretsecretsec";

function setup() {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
    qc.setQueryData(["integration-client", "detail", "pos"], { code: "pos" });
    const invalidate = vi.spyOn(qc, "invalidateQueries");
    const setData = vi.spyOn(qc, "setQueryData");
    const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={qc}>{children}</QueryClientProvider>;
    return { qc, invalidate, setData, wrapper };
}

beforeEach(() => { createKeyMock.mockReset(); revokeKeyMock.mockReset(); });

describe("useActionIntegrationClient", () => {
    test("createKey invalidates the client but never writes the secret into the query cache", async () => {
        createKeyMock.mockResolvedValue({ key_prefix: "k7f3a9c2", api_key: SECRET });
        const { qc, invalidate, setData, wrapper } = setup();
        setData.mockClear();
        const { result } = renderHook(() => useActionIntegrationClient(), { wrapper });
        let created: { api_key: string } | undefined;
        await act(async () => { created = await result.current.createKey.mutateAsync({ code: "pos", body: { label: "prod" } }); });
        expect(created?.api_key).toBe(SECRET);
        expect(setData).not.toHaveBeenCalled();
        expect(invalidate).toHaveBeenCalledWith({ queryKey: ["integration-client"], type: "all" });
        expect(JSON.stringify(qc.getQueryCache().getAll().map((q) => q.state.data))).not.toContain(SECRET);
    });

    test("revokeKey calls the service with code and prefix", async () => {
        revokeKeyMock.mockResolvedValue({ code: "pos" });
        const { wrapper } = setup();
        const { result } = renderHook(() => useActionIntegrationClient(), { wrapper });
        await act(async () => { await result.current.revokeKey.mutateAsync({ code: "pos", prefix: "k7f3a9c2" }); });
        expect(revokeKeyMock).toHaveBeenCalledWith("pos", "k7f3a9c2");
    });
});
```

- [ ] **Step 2: Jalankan, pastikan gagal**

Run: `cd apps/web && bunx vitest run src/test/integration-client`
Expected: FAIL (module not found).

- [ ] **Step 3: Implementasi**

`apps/web/src/features/integration-client/integration-client.labels.ts`:

```ts
import type { IntegrationScopeDTO } from "@erp/shared/integration/scope";
import type { IntegrationApiKeyStatusDTO } from "@erp/shared/integration/client/client.schema";
import type { IntegrationClientStatusDTO } from "@erp/shared/enums";

export const INTEGRATION_SCOPE_LABELS: Record<IntegrationScopeDTO, { label: string; description: string }> = {
    "integration:catalog:read": { label: "Katalog (baca)", description: "Baca katalog finished goods dan outlet" },
};

export const INTEGRATION_CLIENT_STATUS_LABELS: Record<IntegrationClientStatusDTO, string> = {
    ACTIVE: "Aktif",
    SUSPENDED: "Ditangguhkan",
};

export const INTEGRATION_API_KEY_STATUS_LABELS: Record<IntegrationApiKeyStatusDTO, string> = {
    ACTIVE: "Aktif",
    EXPIRED: "Kedaluwarsa",
    REVOKED: "Dicabut",
};
```

`apps/web/src/features/integration-client/integration-client-form.schema.ts`:

```ts
import { z } from "zod";
import { endOfDay, parseISO } from "date-fns";
import { ApiClientError } from "@/lib/api";
import {
    RequestIntegrationApiKeySchema, RequestIntegrationClientSchema,
    type RequestIntegrationApiKeyDTO, type RequestIntegrationClientDTO,
} from "@erp/shared/integration/client/client.schema";

// Form menyimpan teks kosong; wire memakai null (konversi di boundary form, bukan coerce).
export const IntegrationClientFormSchema = RequestIntegrationClientSchema.extend({
    domain: z.string().trim().max(255, "Domain maksimal 255 karakter"),
    description: z.string().trim().max(500, "Deskripsi maksimal 500 karakter"),
});
export type IntegrationClientFormValues = z.input<typeof IntegrationClientFormSchema>;

export function toIntegrationClientRequest(values: z.output<typeof IntegrationClientFormSchema>): RequestIntegrationClientDTO {
    return {
        code: values.code, name: values.name, scopes: values.scopes,
        domain: values.domain === "" ? null : values.domain,
        description: values.description === "" ? null : values.description,
    };
}

// Date picker memberi "yyyy-MM-dd"; key berlaku sampai akhir hari lokal tersebut.
export const ApiKeyFormSchema = RequestIntegrationApiKeySchema.omit({ expires_at: true }).extend({
    expires_on: z.string(),
});
export type ApiKeyFormValues = z.input<typeof ApiKeyFormSchema>;

export function toApiKeyRequest(values: z.output<typeof ApiKeyFormSchema>): RequestIntegrationApiKeyDTO {
    return {
        label: values.label,
        expires_at: values.expires_on === "" ? null : endOfDay(parseISO(values.expires_on)).toISOString(),
    };
}

// Issue server di `expires_at` ditampilkan pada field form `expires_on`; path lain memakai mapping default helper.
export const mapApiKeyErrorPath = (path: string | Array<string | number>): "expires_on" | null =>
    (Array.isArray(path) ? path.join(".") : path) === "expires_at" ? "expires_on" : null;

// handleApiFormError hanya menangani 400/422 ber-details; 409, 400 tanpa details, dan 5xx butuh pesan root (F5).
export const formErrorMessage = (error: unknown): string =>
    error instanceof ApiClientError && error.message ? error.message : "Terjadi kesalahan. Coba lagi.";
```

`apps/web/src/features/integration-client/use.integration-client.ts`:

```ts
import { useCallback, useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate, useSearch } from "@tanstack/react-router";
import { useSetAtom } from "jotai";
import { useDebounce } from "@/shared/hooks";
import { errorAtom, notificationAtom } from "@/shared/store";
import type { ApiClientError } from "@/lib/api";
import {
    QueryIntegrationClientSchema,
    type QueryIntegrationClientDTO, type RequestIntegrationApiKeyDTO, type RequestIntegrationClientDTO,
    type ResponseIntegrationApiKeyCreatedDTO, type ResponseIntegrationClientDTO,
} from "@erp/shared/integration/client/client.schema";
import * as integrationClientService from "./integration-client.service";
import { INTEGRATION_CLIENT_KEY, integrationClientQueries } from "./integration-client.queries";

const TITLE = "Integrasi API";

export function useIntegrationClients(params: QueryIntegrationClientDTO) {
    const query = useQuery(integrationClientQueries.list(params));
    return { clients: query.data, isLoading: query.isLoading, isFetching: query.isFetching, isError: query.isError };
}

export function useIntegrationClient(code: string) {
    const query = useQuery(integrationClientQueries.detail(code));
    return { client: query.data, isLoading: query.isLoading, isError: query.isError, error: query.error };
}

function useInvalidateIntegrationClients() {
    const qc = useQueryClient();
    return useCallback(() => qc.invalidateQueries({ queryKey: [INTEGRATION_CLIENT_KEY], type: "all" }), [qc]);
}

export function useFormIntegrationClient() {
    const setNotif = useSetAtom(notificationAtom);
    const invalidate = useInvalidateIntegrationClients();

    const create = useMutation<ResponseIntegrationClientDTO, ApiClientError, RequestIntegrationClientDTO>({
        mutationFn: (body) => integrationClientService.create(body),
        onSuccess: () => { setNotif({ title: TITLE, message: "Client berhasil ditambahkan" }); void invalidate(); },
    });
    const update = useMutation<ResponseIntegrationClientDTO, ApiClientError, { code: string; body: Partial<Omit<RequestIntegrationClientDTO, "code">> }>({
        mutationFn: ({ code, body }) => integrationClientService.update(code, body),
        onSuccess: () => { setNotif({ title: TITLE, message: "Client berhasil diperbarui" }); void invalidate(); },
    });
    return { create, update };
}

export function useActionIntegrationClient() {
    const setNotif = useSetAtom(notificationAtom);
    const setError = useSetAtom(errorAtom);
    const invalidate = useInvalidateIntegrationClients();
    const onError = (fallback: string) => (err: ApiClientError) => setError({ message: err.message || fallback });

    const suspend = useMutation<ResponseIntegrationClientDTO, ApiClientError, string>({
        mutationFn: (code) => integrationClientService.suspend(code),
        onSuccess: () => { setNotif({ title: TITLE, message: "Client ditangguhkan" }); void invalidate(); },
        onError: onError("Gagal menangguhkan client"),
    });
    const activate = useMutation<ResponseIntegrationClientDTO, ApiClientError, string>({
        mutationFn: (code) => integrationClientService.activate(code),
        onSuccess: () => { setNotif({ title: TITLE, message: "Client diaktifkan" }); void invalidate(); },
        onError: onError("Gagal mengaktifkan client"),
    });
    // Secret hanya dikembalikan ke pemanggil (state lokal dialog); tidak ditulis ke query cache.
    // gcTime 0: tanpa ini hasil mutation (berisi plaintext key) tetap di mutation cache ±5 menit setelah reset().
    const createKey = useMutation<ResponseIntegrationApiKeyCreatedDTO, ApiClientError, { code: string; body: RequestIntegrationApiKeyDTO }>({
        gcTime: 0,
        mutationFn: ({ code, body }) => integrationClientService.createKey(code, body),
        onSuccess: () => { void invalidate(); },
    });
    const revokeKey = useMutation<ResponseIntegrationClientDTO, ApiClientError, { code: string; prefix: string }>({
        mutationFn: ({ code, prefix }) => integrationClientService.revokeKey(code, prefix),
        onSuccess: () => { setNotif({ title: TITLE, message: "API key dicabut" }); void invalidate(); },
        onError: onError("Gagal mencabut API key"),
    });
    return { suspend, activate, createKey, revokeKey };
}

const ROUTE_ID = "/(application)/integration-client/";
const ROUTE_PATH = "/integration-client/";

export function useIntegrationClientTableState() {
    const navigate = useNavigate({ from: ROUTE_PATH });
    const search = QueryIntegrationClientSchema.parse(useSearch({ from: ROUTE_ID }));
    const patch = useCallback(
        (next: Partial<QueryIntegrationClientDTO>) =>
            navigate({ from: ROUTE_PATH, search: (prev: QueryIntegrationClientDTO) => ({ ...prev, ...next }) }),
        [navigate],
    );
    const [searchInput, setSearchInput] = useState(search.search ?? "");
    const debounced = useDebounce(searchInput, 500);
    useEffect(() => {
        patch({ search: debounced || undefined, page: 1 });
    }, [debounced, patch]);

    const queryParams = useMemo<QueryIntegrationClientDTO>(
        () => ({ page: search.page ?? 1, take: search.take ?? 25, search: search.search || undefined, status: search.status }),
        [search],
    );
    return {
        search: searchInput,
        setSearch: setSearchInput,
        queryParams,
        setPage: (page: number) => patch({ page }),
        setPageSize: (take: number) => patch({ take, page: 1 }),
    };
}
```

- [ ] **Step 4: Jalankan, pastikan lulus**

Run: `cd apps/web && bunx vitest run src/test/integration-client && bun run check`
Expected: PASS (F002/F004/F005/F007 bersih). Catatan: `check` bisa gagal pada `ROUTE_ID` sampai Task 13 membuat route file dan `routeTree.gen.ts` diperbarui; bila begitu, jalankan hanya `bunx vitest run src/test/integration-client` di sini dan `bun run check` di Task 13 Step 5.

- [ ] **Step 5: Commit**

```bash
git add apps/web/src/features/integration-client apps/web/src/test/integration-client
git commit -m "feat(web): add integration client hooks and form schema

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

### Task 13: Route, UI, sidebar

**REQUIRED SKILL:** `frontend-ui-design`, `frontend-dev-flow`, `rbac-permissions`, `frontend-type-safety`, `webapp-testing`

**Files:**
- Create: `apps/web/src/app/(application)/integration-client/index.tsx`
- Create: `apps/web/src/app/(application)/integration-client/$code.tsx`
- Create: `apps/web/src/features/integration-client/components/index.tsx` (list)
- Create: `apps/web/src/features/integration-client/components/table/columns.tsx`
- Create: `apps/web/src/features/integration-client/components/integration-client-form-dialog.tsx`
- Create: `apps/web/src/features/integration-client/components/integration-client-detail.tsx`
- Create: `apps/web/src/features/integration-client/components/api-key-table.tsx`
- Create: `apps/web/src/features/integration-client/components/api-key-create-dialog.tsx`
- Modify: `apps/web/src/components/layout/sidebar.config.ts`
- Modify: `apps/web/src/test/layout/sidebar.permissions.test.ts`
- Modify: `apps/web/src/routeTree.gen.ts` (di-generate oleh dev server)

**Interfaces:**
- Consumes: Task 11–12.

- [ ] **Step 1: Test sidebar yang gagal**

Tambahkan di `apps/web/src/test/layout/sidebar.permissions.test.ts`:

```ts
describe("Integrasi API sidebar item", () => {
    it("appears for system:integration:read and is hidden without it", () => {
        const withRead = titlesOf(filterSidebarGroups(SIDEBAR_GROUPS, canFrom([PERMISSIONS.system.integrationRead]), true));
        expect(withRead.has("Integrasi API")).toBe(true);
        const without = titlesOf(filterSidebarGroups(SIDEBAR_GROUPS, canFrom([PERMISSIONS.user.read]), true));
        expect(without.has("Integrasi API")).toBe(false);
    });
});
```

Run: `cd apps/web && bunx vitest run src/test/layout/sidebar.permissions.test.ts`
Expected: FAIL (item belum ada).

- [ ] **Step 2: Sidebar**

Di `apps/web/src/components/layout/sidebar.config.ts`, tambahkan `PlugZap` ke import `lucide-react`, lalu di grup `label: "Administrasi"` setelah item "Divisi & Hak Akses":

```ts
      {
        title: "Integrasi API",
        url: "/integration-client",
        icon: PlugZap,
        perm: PERMISSIONS.system.integrationRead,
      },
```

Run: `cd apps/web && bunx vitest run src/test/layout/sidebar.permissions.test.ts`
Expected: PASS.

- [ ] **Step 3: Route files**

`apps/web/src/app/(application)/integration-client/index.tsx`:

```tsx
import { createFileRoute } from "@tanstack/react-router";
import { requirePermission } from "@/features/auth/require-permission";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import { QueryIntegrationClientSchema } from "@erp/shared/integration/client/client.schema";
import { integrationClientQueries } from "@/features/integration-client/integration-client.queries";
import { IntegrationClientList } from "@/features/integration-client/components";

export const Route = createFileRoute("/(application)/integration-client/")({
    beforeLoad: ({ context }) => requirePermission(context.store, PERMISSIONS.system.integrationRead),
    validateSearch: (search) => QueryIntegrationClientSchema.parse(search),
    loaderDeps: ({ search }) => ({ search }),
    loader: ({ context, deps }) => context.queryClient.ensureQueryData(integrationClientQueries.list(deps.search)),
    component: IntegrationClientList,
});
```

`apps/web/src/app/(application)/integration-client/$code.tsx`:

```tsx
import { createFileRoute, Link, type ErrorComponentProps } from "@tanstack/react-router";
import { requirePermission } from "@/features/auth/require-permission";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import { ApiClientError } from "@/lib/api";
import { integrationClientQueries } from "@/features/integration-client/integration-client.queries";
import { IntegrationClientDetail } from "@/features/integration-client/components/integration-client-detail";

export const Route = createFileRoute("/(application)/integration-client/$code")({
    beforeLoad: ({ context }) => requirePermission(context.store, PERMISSIONS.system.integrationRead),
    loader: ({ context, params }) => context.queryClient.ensureQueryData(integrationClientQueries.detail(params.code)),
    errorComponent: IntegrationClientError,
    component: IntegrationClientDetailPage,
});

function IntegrationClientDetailPage() {
    const { code } = Route.useParams();
    return <IntegrationClientDetail code={code} />;
}

function IntegrationClientError({ error }: ErrorComponentProps) {
    const notFound = error instanceof ApiClientError && error.status === 404;
    return (
        <div className="space-y-3">
            <p role="alert" className="text-destructive">{notFound ? "Client integrasi tidak ditemukan." : "Gagal memuat client integrasi."}</p>
            <Link to="/integration-client" className="text-primary">Kembali ke daftar</Link>
        </div>
    );
}
```

- [ ] **Step 4: Komponen**

`apps/web/src/features/integration-client/components/table/columns.tsx`:

```tsx
import type { ColumnDef } from "@tanstack/react-table";
import { Link } from "@tanstack/react-router";
import { formatDistanceToNow } from "date-fns";
import { id as localeId } from "date-fns/locale";
import { cn } from "@/lib/utils";
import type { ResponseIntegrationClientDTO } from "@erp/shared/integration/client/client.schema";
import { INTEGRATION_CLIENT_STATUS_LABELS, INTEGRATION_SCOPE_LABELS } from "../../integration-client.labels";

export const pill = "rounded-full border px-2 py-0.5 text-[9px] font-black uppercase tracking-widest";

export const lastUsedLabel = (value: Date | null): string =>
    value ? formatDistanceToNow(value, { addSuffix: true, locale: localeId }) : "Belum pernah";

export const IntegrationClientColumns = (): ColumnDef<ResponseIntegrationClientDTO>[] => [
    {
        id: "client",
        header: () => <span className="text-[9px] uppercase">CLIENT</span>,
        cell: ({ row }) => (
            <Link to="/integration-client/$code" params={{ code: row.original.code }} className="flex flex-col">
                <span className="text-sm font-bold text-foreground">{row.original.name}</span>
                <span className="font-mono text-[11px] text-muted-foreground">{row.original.code}</span>
            </Link>
        ),
    },
    {
        id: "domain",
        header: () => <span className="text-[9px] uppercase">DOMAIN</span>,
        cell: ({ row }) => <span className="text-sm text-muted-foreground">{row.original.domain ?? "—"}</span>,
    },
    {
        id: "scopes",
        header: () => <span className="text-[9px] uppercase">SCOPE</span>,
        cell: ({ row }) => (
            <div className="flex flex-wrap gap-1">
                {row.original.scopes.map((scope) => (
                    <span key={scope} className={cn(pill, "border-info/25 bg-info/10 text-info")}>{INTEGRATION_SCOPE_LABELS[scope].label}</span>
                ))}
            </div>
        ),
    },
    {
        id: "status",
        header: () => <span className="text-[9px] uppercase">STATUS</span>,
        cell: ({ row }) => (
            <span className={cn(pill, row.original.status === "ACTIVE" ? "border-success/25 bg-success/10 text-success" : "border-warning/25 bg-warning/10 text-warning")}>
                {INTEGRATION_CLIENT_STATUS_LABELS[row.original.status]}
            </span>
        ),
    },
    {
        id: "keys",
        header: () => <span className="text-[9px] uppercase">KEY AKTIF</span>,
        cell: ({ row }) => <span className="text-sm tabular-nums">{row.original.active_key_count}</span>,
    },
    {
        id: "last_used",
        header: () => <span className="text-[9px] uppercase">TERAKHIR DIPAKAI</span>,
        cell: ({ row }) => <span className="text-sm text-muted-foreground">{lastUsedLabel(row.original.last_used_at)}</span>,
    },
];
```

`apps/web/src/features/integration-client/components/index.tsx`:

```tsx
import { useMemo, useState } from "react";
import { Plus, Search } from "lucide-react";
import { usePageTitle } from "@/components/providers/page-title";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Can } from "@/components/auth/can";
import { PERMISSIONS } from "@/shared/permissions";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { DataTable } from "@/components/ui/table/data";
import { TableSkeleton } from "@/components/ui/usage/table.skeleton";
import type { ResponseIntegrationClientDTO } from "@erp/shared/integration/client/client.schema";
import { useIntegrationClientTableState, useIntegrationClients } from "../use.integration-client";
import { IntegrationClientColumns } from "./table/columns";
import { IntegrationClientFormDialog } from "./integration-client-form-dialog";

export function IntegrationClientList() {
    usePageTitle("Integrasi API");
    const table = useIntegrationClientTableState();
    const { clients, isLoading, isFetching } = useIntegrationClients(table.queryParams);
    const [formOpen, setFormOpen] = useState(false);
    const columns = useMemo(() => IntegrationClientColumns(), []);

    return (
        <div className="flex w-full flex-col gap-5">
            <div className="flex flex-col justify-between gap-4 md:flex-row md:items-center">
                <div>
                    <h1 className="text-2xl font-bold tracking-tight text-foreground">Integrasi API</h1>
                    <p className="text-sm text-muted-foreground">Client server-to-server (POS, Ecommerce) dan API key-nya.</p>
                </div>
                <Can perm={PERMISSIONS.system.integrationManage}>
                    <Button size="sm" className="font-bold shadow-none" onClick={() => setFormOpen(true)}>
                        <Plus className="mr-2 size-4" /> Tambah Client
                    </Button>
                </Can>
            </div>

            <Card className="rounded-md border-border shadow-none">
                <CardHeader className="p-4 md:p-6">
                    <InputGroup className="w-full bg-card md:w-72">
                        <InputGroupAddon><Search className="size-4 text-muted-foreground" /></InputGroupAddon>
                        <InputGroupInput placeholder="Cari kode atau nama client..." value={table.search} className="h-9 text-xs font-medium"
                            onChange={(event) => table.setSearch(event.target.value)} aria-label="Cari client integrasi" />
                    </InputGroup>
                </CardHeader>
                <CardContent className="border-t border-border p-6">
                    {isLoading || isFetching ? (
                        <TableSkeleton />
                    ) : (
                        <DataTable
                            tableId="integration-client-table"
                            columns={columns}
                            data={clients?.items ?? []}
                            page={table.queryParams.page ?? 1}
                            pageSize={table.queryParams.take ?? 25}
                            total={clients?.total ?? 0}
                            onPageChange={table.setPage}
                            onPageSizeChange={table.setPageSize}
                            getRowId={(row: ResponseIntegrationClientDTO) => row.code}
                        />
                    )}
                </CardContent>
            </Card>

            <IntegrationClientFormDialog client={null} open={formOpen} onOpenChange={setFormOpen} />
        </div>
    );
}
```

`apps/web/src/features/integration-client/components/integration-client-form-dialog.tsx`:

```tsx
import { useEffect } from "react";
import { Controller, useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { PlugZap } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Form } from "@/components/ui/form/main";
import { InputForm } from "@/components/ui/form/input";
import { TextareaForm } from "@/components/ui/form/text.area";
import { handleApiFormError } from "@/lib/utils/error";
import { INTEGRATION_SCOPES } from "@erp/shared/integration/scope";
import type { ResponseIntegrationClientDTO } from "@erp/shared/integration/client/client.schema";
import { IntegrationClientFormSchema, formErrorMessage, toIntegrationClientRequest, type IntegrationClientFormValues } from "../integration-client-form.schema";
import { INTEGRATION_SCOPE_LABELS } from "../integration-client.labels";
import { useFormIntegrationClient } from "../use.integration-client";

interface Props {
    client: ResponseIntegrationClientDTO | null;
    open: boolean;
    onOpenChange: (open: boolean) => void;
}

const EMPTY: IntegrationClientFormValues = { code: "", name: "", domain: "", description: "", scopes: ["integration:catalog:read"] };

export function IntegrationClientFormDialog({ client, open, onOpenChange }: Props) {
    const isEdit = client !== null;
    const { create, update } = useFormIntegrationClient();
    const form = useForm<IntegrationClientFormValues>({ resolver: zodResolver(IntegrationClientFormSchema), defaultValues: EMPTY });

    useEffect(() => {
        if (!open) return;
        form.reset(client ? {
            code: client.code, name: client.name, domain: client.domain ?? "", description: client.description ?? "", scopes: client.scopes,
        } : EMPTY);
    }, [open, client, form]);

    const onSubmit = async (values: IntegrationClientFormValues) => {
        const body = toIntegrationClientRequest(IntegrationClientFormSchema.parse(values));
        try {
            if (client) {
                const { code: _code, ...rest } = body;
                await update.mutateAsync({ code: client.code, body: rest });
            } else {
                await create.mutateAsync(body);
            }
            onOpenChange(false);
        } catch (error) {
            if (!handleApiFormError(error, form.setError)) form.setError("root", { type: "server", message: formErrorMessage(error) });
        }
    };
    const pending = create.isPending || update.isPending;

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent>
                <DialogHeader className="flex flex-row items-center gap-3">
                    <div className="rounded-md bg-primary/10 p-2.5"><PlugZap className="size-5 text-primary" /></div>
                    <div>
                        <DialogTitle className="text-base font-bold text-foreground">{isEdit ? "Ubah Client" : "Tambah Client"}</DialogTitle>
                        <DialogDescription className="text-[11px] text-muted-foreground">Domain hanya label identitas, bukan kontrol akses.</DialogDescription>
                    </div>
                </DialogHeader>
                <Form methods={form} onSubmit={form.handleSubmit(onSubmit)} className="flex flex-col gap-4">
                    <InputForm name="code" control={form.control} label="Kode" placeholder="pos_main" readOnly={isEdit} error={form.formState.errors.code} />
                    <InputForm name="name" control={form.control} label="Nama" placeholder="POS Toko" error={form.formState.errors.name} />
                    <InputForm name="domain" control={form.control} label="Domain (label)" placeholder="pos.contoh.co.id" error={form.formState.errors.domain} />
                    <TextareaForm name="description" control={form.control} label="Deskripsi" maxLength={500} error={form.formState.errors.description} />
                    <Controller
                        control={form.control}
                        name="scopes"
                        render={({ field, fieldState }) => (
                            <fieldset className="flex flex-col gap-2">
                                <legend className="mb-1 text-sm font-medium">Scope</legend>
                                {INTEGRATION_SCOPES.map((scope) => (
                                    <div key={scope} className="flex items-start gap-2">
                                        <Checkbox
                                            id={`scope-${scope}`}
                                            checked={field.value.includes(scope)}
                                            onCheckedChange={(checked) =>
                                                field.onChange(checked === true ? [...field.value, scope] : field.value.filter((s) => s !== scope))}
                                        />
                                        <Label htmlFor={`scope-${scope}`} className="flex flex-col items-start gap-0.5">
                                            <span>{INTEGRATION_SCOPE_LABELS[scope].label}</span>
                                            <span className="text-[11px] font-normal text-muted-foreground">{INTEGRATION_SCOPE_LABELS[scope].description}</span>
                                        </Label>
                                    </div>
                                ))}
                                {fieldState.error?.message && <p className="text-[11px] text-destructive">{fieldState.error.message}</p>}
                            </fieldset>
                        )}
                    />
                    {form.formState.errors.root?.message && <p role="alert" className="text-[11px] text-destructive">{form.formState.errors.root.message}</p>}
                    <DialogFooter>
                        <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>Batal</Button>
                        <Button type="submit" variant="success" disabled={pending}>{pending ? "Menyimpan..." : isEdit ? "Simpan" : "Tambah"}</Button>
                    </DialogFooter>
                </Form>
            </DialogContent>
        </Dialog>
    );
}
```

`apps/web/src/features/integration-client/components/api-key-create-dialog.tsx`:

```tsx
import { useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Check, Copy, KeyRound } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Form } from "@/components/ui/form/main";
import { InputForm } from "@/components/ui/form/input";
import { DatePickerForm } from "@/components/ui/form/date-picker";
import { handleApiFormError } from "@/lib/utils/error";
import { ApiKeyFormSchema, formErrorMessage, mapApiKeyErrorPath, toApiKeyRequest, type ApiKeyFormValues } from "../integration-client-form.schema";
import { useActionIntegrationClient } from "../use.integration-client";

interface Props {
    code: string;
    open: boolean;
    onClose: () => void;
}

const EMPTY: ApiKeyFormValues = { label: "", expires_on: "" };

export function ApiKeyCreateDialog({ code, open, onClose }: Props) {
    const { createKey } = useActionIntegrationClient();
    const form = useForm<ApiKeyFormValues>({ resolver: zodResolver(ApiKeyFormSchema), defaultValues: EMPTY });
    // Plaintext key hanya di state lokal; reset() + gcTime 0 pada mutation membuang hasilnya dari mutation cache.
    const [secret, setSecret] = useState<string | null>(null);
    const [copied, setCopied] = useState(false);

    const close = () => {
        createKey.reset();
        setSecret(null);
        setCopied(false);
        form.reset(EMPTY);
        onClose();
    };

    const onSubmit = async (values: ApiKeyFormValues) => {
        try {
            const created = await createKey.mutateAsync({ code, body: toApiKeyRequest(ApiKeyFormSchema.parse(values)) });
            setSecret(created.api_key);
            createKey.reset();
        } catch (error) {
            const handled = handleApiFormError(error, form.setError, { mapPath: mapApiKeyErrorPath });
            if (!handled) form.setError("root", { type: "server", message: formErrorMessage(error) });
        }
    };

    const copy = async () => {
        if (!secret) return;
        await navigator.clipboard.writeText(secret);
        setCopied(true);
        setTimeout(() => setCopied(false), 1500);
    };

    return (
        <Dialog open={open} onOpenChange={(next) => { if (!next && !secret) close(); }}>
            <DialogContent
                className="max-w-lg"
                showCloseButton={!secret}
                onInteractOutside={(event) => { if (secret) event.preventDefault(); }}
                onEscapeKeyDown={(event) => { if (secret) event.preventDefault(); }}
            >
                <DialogHeader>
                    <DialogTitle className="flex items-center gap-2"><KeyRound className="size-5 text-warning" /> {secret ? "API Key Dibuat" : "Buat API Key"}</DialogTitle>
                    <DialogDescription>
                        {secret
                            ? <>Salin key ini sekarang dan simpan di secret manager server. <strong>Key ini tidak akan ditampilkan lagi.</strong></>
                            : <>Maksimal 2 key aktif per client. Gunakan key kedua untuk rotasi tanpa downtime.</>}
                    </DialogDescription>
                </DialogHeader>

                {secret ? (
                    <>
                        <div className="flex items-center gap-2 rounded-md border border-warning/25 bg-warning/10 p-3">
                            <code className="flex-1 break-all font-mono text-xs font-bold text-warning">{secret}</code>
                            <Button type="button" size="icon" variant="ghost" onClick={copy} aria-label="Salin API key">
                                {copied ? <Check className="size-4 text-success" /> : <Copy className="size-4" />}
                            </Button>
                        </div>
                        <DialogFooter>
                            <Button type="button" onClick={close}>Saya sudah menyimpan key ini</Button>
                        </DialogFooter>
                    </>
                ) : (
                    <Form methods={form} onSubmit={form.handleSubmit(onSubmit)} className="flex flex-col gap-4">
                        <InputForm name="label" control={form.control} label="Label" placeholder="production" error={form.formState.errors.label} />
                        <DatePickerForm name="expires_on" control={form.control} label="Kedaluwarsa (opsional)" placeholder="Tanpa kedaluwarsa" clearable
                            error={form.formState.errors.expires_on} />
                        {form.formState.errors.root?.message && <p role="alert" className="text-[11px] text-destructive">{form.formState.errors.root.message}</p>}
                        <DialogFooter>
                            <Button type="button" variant="outline" onClick={close}>Batal</Button>
                            <Button type="submit" variant="success" disabled={createKey.isPending}>{createKey.isPending ? "Membuat..." : "Buat Key"}</Button>
                        </DialogFooter>
                    </Form>
                )}
            </DialogContent>
        </Dialog>
    );
}
```


`apps/web/src/features/integration-client/components/api-key-table.tsx`:

```tsx
import { format } from "date-fns";
import { id as localeId } from "date-fns/locale";
import { Ban } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Can } from "@/components/auth/can";
import { ConfirmDialog } from "@/components/ui/dialog/dialog.confirm";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { cn } from "@/lib/utils";
import { PERMISSIONS } from "@/shared/permissions";
import type { ResponseIntegrationApiKeyDTO } from "@erp/shared/integration/client/client.schema";
import { INTEGRATION_API_KEY_STATUS_LABELS } from "../integration-client.labels";
import { lastUsedLabel, pill } from "./table/columns";
import { useActionIntegrationClient } from "../use.integration-client";

const STATUS_CLASS: Record<ResponseIntegrationApiKeyDTO["status"], string> = {
    ACTIVE: "border-success/25 bg-success/10 text-success",
    EXPIRED: "border-border bg-muted text-muted-foreground",
    REVOKED: "border-destructive/25 bg-destructive/10 text-destructive",
};

const dateLabel = (value: Date | null): string => (value ? format(value, "d MMM yyyy", { locale: localeId }) : "—");

export function ApiKeyTable({ code, keys }: { code: string; keys: ResponseIntegrationApiKeyDTO[] }) {
    const { revokeKey } = useActionIntegrationClient();
    if (keys.length === 0) return <p className="text-sm text-muted-foreground">Belum ada API key.</p>;
    return (
        <Table>
            <TableHeader>
                <TableRow>
                    <TableHead>Prefix</TableHead>
                    <TableHead>Label</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead>Kedaluwarsa</TableHead>
                    <TableHead>Terakhir dipakai</TableHead>
                    <TableHead>Dibuat</TableHead>
                    <TableHead className="text-right">Aksi</TableHead>
                </TableRow>
            </TableHeader>
            <TableBody>
                {keys.map((key) => (
                    <TableRow key={key.key_prefix}>
                        <TableCell className="font-mono text-xs">erp_{key.key_prefix}_…</TableCell>
                        <TableCell>{key.label}</TableCell>
                        <TableCell><span className={cn(pill, STATUS_CLASS[key.status])}>{INTEGRATION_API_KEY_STATUS_LABELS[key.status]}</span></TableCell>
                        <TableCell>{dateLabel(key.expires_at)}</TableCell>
                        <TableCell className="text-muted-foreground">
                            {lastUsedLabel(key.last_used_at)}{key.last_used_ip ? ` · ${key.last_used_ip}` : ""}
                        </TableCell>
                        <TableCell className="text-muted-foreground">{dateLabel(key.created_at)} · {key.created_by}</TableCell>
                        <TableCell className="text-right">
                            {key.status === "ACTIVE" && (
                                <Can perm={PERMISSIONS.system.integrationManage}>
                                    <ConfirmDialog
                                        trigger={<Button size="sm" variant="outline" className="text-destructive"><Ban className="mr-1 size-3.5" /> Revoke</Button>}
                                        title="Revoke API key?"
                                        description={`Key erp_${key.key_prefix}_… langsung berhenti berfungsi dan tidak dapat diaktifkan lagi.`}
                                        confirmLabel="Revoke"
                                        variant="destructive"
                                        isPending={revokeKey.isPending}
                                        onConfirm={() => revokeKey.mutateAsync({ code, prefix: key.key_prefix }).then(() => undefined)}
                                    />
                                </Can>
                            )}
                        </TableCell>
                    </TableRow>
                ))}
            </TableBody>
        </Table>
    );
}
```

Sebelum menulis file ini, periksa ekspor `apps/web/src/components/ui/table.tsx` (`Table`, `TableHeader`, `TableBody`, `TableRow`, `TableHead`, `TableCell`); bila nama berbeda, pakai nama yang diekspor file tersebut.

`apps/web/src/features/integration-client/components/integration-client-detail.tsx`:

```tsx
import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { ArrowLeft, KeyRound, Pencil, PauseCircle, PlayCircle } from "lucide-react";
import { usePageTitle } from "@/components/providers/page-title";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Can } from "@/components/auth/can";
import { ConfirmDialog } from "@/components/ui/dialog/dialog.confirm";
import { cn } from "@/lib/utils";
import { PERMISSIONS } from "@/shared/permissions";
import { MAX_ACTIVE_INTEGRATION_KEYS } from "@erp/shared/integration/client/client.schema";
import { INTEGRATION_CLIENT_STATUS_LABELS, INTEGRATION_SCOPE_LABELS } from "../integration-client.labels";
import { useActionIntegrationClient, useIntegrationClient } from "../use.integration-client";
import { lastUsedLabel, pill } from "./table/columns";
import { ApiKeyTable } from "./api-key-table";
import { ApiKeyCreateDialog } from "./api-key-create-dialog";
import { IntegrationClientFormDialog } from "./integration-client-form-dialog";

export function IntegrationClientDetail({ code }: { code: string }) {
    const { client } = useIntegrationClient(code);
    const { suspend, activate } = useActionIntegrationClient();
    const [editOpen, setEditOpen] = useState(false);
    const [keyOpen, setKeyOpen] = useState(false);
    usePageTitle(client ? `Integrasi: ${client.name}` : "Integrasi API");

    if (!client) return <p role="status" className="text-sm text-muted-foreground">Memuat client…</p>;
    const suspended = client.status === "SUSPENDED";
    const keyLimitReached = client.active_key_count >= MAX_ACTIVE_INTEGRATION_KEYS;

    return (
        <div className="flex w-full flex-col gap-5">
            <Link to="/integration-client" className="flex items-center gap-1 text-sm text-muted-foreground"><ArrowLeft className="size-4" /> Integrasi API</Link>
            <div className="flex flex-col justify-between gap-4 md:flex-row md:items-start">
                <div>
                    <div className="flex items-center gap-2">
                        <h1 className="text-2xl font-bold tracking-tight text-foreground">{client.name}</h1>
                        <span className={cn(pill, suspended ? "border-warning/25 bg-warning/10 text-warning" : "border-success/25 bg-success/10 text-success")}>
                            {INTEGRATION_CLIENT_STATUS_LABELS[client.status]}
                        </span>
                    </div>
                    <p className="font-mono text-sm text-muted-foreground">{client.code}</p>
                </div>
                <Can perm={PERMISSIONS.system.integrationManage}>
                    <div className="flex flex-wrap gap-2">
                        <Button size="sm" variant="outline" onClick={() => setEditOpen(true)}><Pencil className="mr-1 size-3.5" /> Ubah</Button>
                        {suspended ? (
                            <Button size="sm" variant="outline" disabled={activate.isPending} onClick={() => activate.mutate(client.code)}>
                                <PlayCircle className="mr-1 size-3.5" /> Aktifkan
                            </Button>
                        ) : (
                            <ConfirmDialog
                                trigger={<Button size="sm" variant="outline" className="text-warning"><PauseCircle className="mr-1 size-3.5" /> Tangguhkan</Button>}
                                title="Tangguhkan client?"
                                description="Semua API key client ini langsung ditolak sampai client diaktifkan lagi."
                                confirmLabel="Tangguhkan"
                                variant="destructive"
                                isPending={suspend.isPending}
                                onConfirm={() => suspend.mutateAsync(client.code).then(() => undefined)}
                            />
                        )}
                    </div>
                </Can>
            </div>

            <Card className="rounded-md border-border shadow-none">
                <CardContent className="grid gap-4 p-6 sm:grid-cols-2 lg:grid-cols-4">
                    <div><p className="text-[11px] uppercase text-muted-foreground">Domain (label)</p><p className="text-sm">{client.domain ?? "—"}</p></div>
                    <div>
                        <p className="text-[11px] uppercase text-muted-foreground">Scope</p>
                        <div className="mt-1 flex flex-wrap gap-1">
                            {client.scopes.map((scope) => <span key={scope} className={cn(pill, "border-info/25 bg-info/10 text-info")}>{INTEGRATION_SCOPE_LABELS[scope].label}</span>)}
                        </div>
                    </div>
                    <div><p className="text-[11px] uppercase text-muted-foreground">Terakhir dipakai</p><p className="text-sm">{lastUsedLabel(client.last_used_at)}</p></div>
                    <div><p className="text-[11px] uppercase text-muted-foreground">Dibuat oleh</p><p className="text-sm">{client.created_by}</p></div>
                    {client.description && <p className="text-sm text-muted-foreground sm:col-span-2 lg:col-span-4">{client.description}</p>}
                </CardContent>
            </Card>

            <Card className="rounded-md border-border shadow-none">
                <CardHeader className="flex flex-row items-center justify-between gap-3 p-4 md:p-6">
                    <div>
                        <h2 className="text-base font-bold">API Key</h2>
                        <p className="text-[11px] text-muted-foreground">{client.active_key_count} dari {MAX_ACTIVE_INTEGRATION_KEYS} key aktif</p>
                    </div>
                    <Can perm={PERMISSIONS.system.integrationManage}>
                        <Button size="sm" disabled={keyLimitReached} onClick={() => setKeyOpen(true)}>
                            <KeyRound className="mr-1 size-3.5" /> Buat API Key
                        </Button>
                    </Can>
                </CardHeader>
                <CardContent className="border-t border-border p-6">
                    <ApiKeyTable code={client.code} keys={client.api_keys} />
                </CardContent>
            </Card>

            <IntegrationClientFormDialog client={client} open={editOpen} onOpenChange={setEditOpen} />
            <ApiKeyCreateDialog code={client.code} open={keyOpen} onClose={() => setKeyOpen(false)} />
        </div>
    );
}
```

- [ ] **Step 5: Generate route tree dan cek**

Run: `cd apps/web && bun run dev` (biarkan berjalan; plugin TanStack meregenerasi `src/routeTree.gen.ts`), lalu di terminal lain: `cd apps/web && bun run check && bunx vitest run src/test/integration-client src/test/layout`
Expected: `routeTree.gen.ts` memuat `/(application)/integration-client/` dan `/$code`; check (conventions, arch, typecheck) PASS; test PASS. Jalankan juga `bun run scripts/check-parity.ts` dari root: 0 error/0 warn.

- [ ] **Step 6: Verifikasi browser (wajib, bukan unit test)**

REQUIRED SKILL: `webapp-testing`. Dengan API (`cd apps/api && bun run dev`) dan web berjalan, login sebagai super admin dan rekam screenshot ke `docs/superpowers/reviews/assets/2026-10-15-integration-client/`:
1. Sidebar Administrasi → "Integrasi API" tampil; list kosong (empty state) dan loading skeleton.
2. Tambah client `pos_demo` (validasi: kode huruf besar ditolak; scope wajib).
3. Detail: buat key → dialog secret tampil; klik di luar dan Escape **tidak** menutup; copy berhasil; "Saya sudah menyimpan" menutup; key tidak tampil lagi setelah buka ulang dialog.
4. Buat key kedua → tombol "Buat API Key" nonaktif (2/2).
5. `curl` key ke `/api/integration/v1/catalog/outlets` → 200; revoke via UI (ConfirmDialog) → `curl` → 401; status key "Dicabut".
6. Tangguhkan client → `curl` key aktif → 403; Aktifkan → 200.
7. Login sebagai user dengan hanya `system:integration:read` → tombol tambah/ubah/revoke tidak tampil.
8. Lebar 375 px: tidak ada horizontal page scroll pada list dan detail.
9. Error form (F5): kode client duplikat → pesan tampil; buat key ketika 2 key aktif (via `curl`/DevTools, tombol nonaktif) → pesan 409 tampil di dialog; matikan API sementara lalu submit → pesan "Terjadi kesalahan. Coba lagi." tampil.

Catat hasil per poin di ledger.

- [ ] **Step 7: Commit**

```bash
git add "apps/web/src/app/(application)/integration-client" apps/web/src/features/integration-client/components apps/web/src/components/layout/sidebar.config.ts apps/web/src/test/layout/sidebar.permissions.test.ts apps/web/src/routeTree.gen.ts docs/superpowers/reviews/assets/2026-10-15-integration-client
git commit -m "feat(web): add integration client admin pages

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

### Task 14: Gate FE — security review, code review

**REQUIRED SKILL:** `frontend-security-review`, `frontend-code-review`, `frontend-testing`, `component-refactoring` (bila file > 400 baris)

**Files:**
- Create: `docs/superpowers/reviews/2026-10-15-internal-integration-api-frontend-security-evidence.md`

- [ ] **Step 1:** Run `cd apps/web && bun run gate` → PASS; catat.
- [ ] **Step 2:** Jalankan `frontend-security-review`; evidence wajib mencakup: secret hanya di state lokal + `createKey.reset()`, tidak ada `localStorage`/query cache untuk secret (dibuktikan test Task 12), tidak ada redirect dari input user, render teks (tanpa `dangerouslySetInnerHTML`), tidak ada `VITE_` baru. Format seperti `2026-10-14-po-term-documents-frontend-security-evidence.md`, akhiri `Status: PASS`.
- [ ] **Step 3: STOP — presentasikan findings ke user**; perbaikan setelah go-ahead.
- [ ] **Step 4:** Jalankan `frontend-code-review`; proses via `receiving-code-review`; STOP untuk go-ahead sebelum perbaikan.
- [ ] **Step 5: Commit**

```bash
git add docs/superpowers/reviews/2026-10-15-internal-integration-api-frontend-security-evidence.md
git commit -m "docs(review): add integration api frontend security evidence

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

## Phase 4 — Integrasi & penutupan

### Task 15: Whole-branch gate, bukti consumer Go, review

**REQUIRED SKILL:** `requesting-code-review`, `receiving-code-review`, `verification-before-completion`

**Files:**
- Modify: `docs/product-context.md` (status implementasi — lihat Step 4)
- Create: `docs/superpowers/reviews/2026-10-15-internal-integration-api-go-client-evidence.md`

- [ ] **Step 1: Gate penuh (serial, memory-heavy)**

Run (berurutan): `cd packages/shared && bun run gate`, `cd apps/web && bun run gate`, `cd apps/api && bun run gate && bun run test`, lalu dari root `bun run check:security` dan `bun run scripts/check-parity.ts`.
Expected: semua PASS; catat exit code dan jumlah test di ledger.

- [ ] **Step 2: Bukti generate client Go**

Run (bila `go` tersedia): 
```bash
cd "$(mktemp -d)" && go mod init erpcheck && go run github.com/oapi-codegen/oapi-codegen/v2/cmd/oapi-codegen@latest -generate types,client -package erp /Users/mandalika/Documents/Mandalika/ERP-FLAMBOYAN/docs/integration/openapi.v1.json > erp.gen.go && go mod tidy && go build ./...
```
Expected: build sukses. Tulis evidence (perintah, versi oapi-codegen, hasil). Bila `go` tidak tersedia, catat "unavailable" di evidence dan minta user/tim POS menjalankannya — jangan klaim lulus.

- [ ] **Step 3: Whole-branch review**

Jalankan `requesting-code-review` atas `git merge-base main HEAD..HEAD`; proses setiap temuan via `receiving-code-review`; STOP untuk go-ahead sebelum perbaikan.

- [ ] **Step 4: Perbarui status produk**

Di `docs/product-context.md` bagian "Implemented and verified domains", tambahkan butir:

```markdown
- Integration API v1 (server-to-server, API key per client): katalog FG dan outlet
  read-only (`/api/integration/v1`) serta admin client/key. Tidak mencakup
  penerimaan transaksi penjualan, HRIS, IP allowlist, atau webhook.
```

- [ ] **Step 5: Commit**

```bash
git add docs/product-context.md docs/superpowers/reviews/2026-10-15-internal-integration-api-go-client-evidence.md
git commit -m "docs: record integration api v1 status and go client evidence

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

- [ ] **Step 6:** Lanjut ke `finishing-a-development-branch` (PR ke `main`).

---

## Dependency map

```
Task 0 → Task 1 (DB) → Task 2 → Task 3 → Task 4 (contract commit)
                                              ├─ BE: Task 5 → 6 → 7 → 8 → 9 → 10
                                              └─ FE: Task 11 → 12 → 13 → 14
                                                          (paralel dengan BE; file disjoint)
Task 10 + Task 14 → Task 15
```

BE Task 5–10 berbagi satu test slot DB/Redis → serial. FE tidak butuh API berjalan kecuali Task 13 Step 6 (browser), yang menunggu Task 8.

## SOP Compliance (dibawa dari spec §15–§16)

Backend: R005/CS1 (Task 3/4 + re-export Task 7/8), R002 (Task 8 controller), R003 (createKey/revokeKey `$transaction`), R007 (create/update/setStatus/touch), R004 (`sendSuccess` semua controller), R006 (semua route), D1 (middleware → `integration-auth.service.ts`), L/N/B1/C/S1 (Task 7/8 struktur; `gate` arch), index (Task 1), raw SQL (`FOR UPDATE` tagged template), status codes (Global Constraints), R001 (entry registry via Zod), R009 (query schema), testing (Task 5–9), import/export N/A.

Frontend: F001/F006 (DTO shared, `Control<T>`), F002 (`useForm*`/`useAction*`), F003 advisory (komponen dipecah), F004 (generic eksplisit), F005 (import shared; `.extend()` form-only), F007 (konversi di `toApiKeyRequest`/`toIntegrationClientRequest`), FS1 (service sendiri), FL1–FL3 (schema → service → queries → hooks → components), FN1 (`integration-client.*`).

## Addendum — perubahan setelah eksekusi (review whole-branch + Codex code review)

Kode di repo adalah sumber kebenaran; blok kode di atas mencerminkan rencana awal plus koreksi yang ditemukan saat eksekusi (`integrationCatalogPageOf`, tipe update FE inline, `requirePerm` inline per route, `gcTime: 0`, `format: "double"`). Perubahan berikut dibuat setelah review dan **tidak** disalin ke blok kode di atas; lihat spec §21 dan `docs/superpowers/reviews/2026-10-15-internal-integration-api-plan-codex-review.md`:

- `codes` dibatasi 1900 karakter total (422), cursor slug maks 255, skema `Bearer` tidak sensitif huruf, `Retry-After` pada `RATE_LIMIT_BLOCKED`, `Cache-Control: no-store` pada respons create-key, OpenAPI/README dikoreksi, test `updated_at` identik (dibuktikan dengan mutasi keyset).
- FE: pencarian daftar memakai `useDebouncedUrlInput` (deep link halaman 2 dan tombol Back tetap), dialog create-key tidak bisa ditutup saat request pending, dialog edit tidak menimpa ketikan saat refetch, penanganan error `clipboard`.
- Deviasi proses: Task 12 dan 13 di-commit bersama (typecheck hook bergantung pada route Task 13); migration `20261015110000_integration_clients` diganti nama agar berurutan setelah `po_term_documents` dan dua `DROP INDEX` drift bawaan repo dibuang.

## Verification ledger

| Task | Owner | Command | Env | Exit | Evidence | Pending |
|---|---|---|---|---|---|---|
| 0 | controller (sesi ini) | shared `bun test`; web `bun run gate`; api `bun run gate` + suite terfokus | `flamboyan_test` + Redis DB 2 | 0 | shared 687, web 1269, api 495 lulus | — |
| 1–4 | controller | `prisma migrate deploy` ke `flamboyan_test`; shared `bun run gate` | `flamboyan_test` | 0 | shared 705 lulus; migration murni aditif | — |
| 5–9 | controller | api `bun run gate`; test per task | `flamboyan_test` + Redis | 0 | OpenAPI drift test, Go build/vet | — |
| 10 | controller | api `bun run test` (suite penuh); `bun run check:security` | `flamboyan_test` | 1 (2 test seed) | 3333 lulus / 2 gagal pre-existing di `main` `f855e6f1` (`forecast-growth.seed.test.ts`); security PASS | 2 test seed (di luar scope) |
| 11–14 | controller | web `bun run gate`; Playwright 29 skenario | API `NODE_ENV=test` + dev server | 0 | 13 screenshot di `docs/superpowers/reviews/assets/` | follow-up tabel mobile |
| 15 | controller | shared gate 707; api gate + suite 3333; web gate 1284 (189 file); `check:security` PASS | `flamboyan_test` | 0 (kecuali 2 test seed pre-existing) | `go build`/`go vet` OK (`oapi-codegen v2.8.0`); reviewer independen + Codex diproses | skenario browser diulang pada kode FE final (29/29) + 17 pengukuran dialog; tabel key di mobile = follow-up |

Slot test DB/Redis: dimiliki satu controller sepanjang eksekusi; dilepas setelah suite terakhir selesai dan tidak ada proses runner tersisa.
