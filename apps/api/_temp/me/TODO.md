# TODO — Modul `me` (Self-Service Account)

> Checklist implementasi layer-by-layer. Kontrak: [`./README.md`](./README.md) (BE) + [`./frontend-integration.md`](./frontend-integration.md) (FE).
> BE = `backend-dev-flow` (DB → schema → service → controller/routes → test). FE = `frontend-dev-flow` (schema → service → queries → hooks → UI).
> Endpoint **belum boleh dipakai FE** sampai lolos gate §C (`frontend-integration.md §9`).

**Status global:** ✅ **BE selesai (BE-0…BE-5)** · ✅ **FE dibuat** (`app/src/features/me/` + `address/`: schema/service(`apiFetch`)/queries/hooks/components — diff vs BE = 0) · **integration-ready**

> **Refactor struktur (2026-05-25):** `address` dipecah jadi **sub-module** `me/address/` (set layer sendiri: schema/service/controller/route), pola folder `import/` di `backend-dev-flow`. `me.route.ts` me-mount `addressRoute` di `/addresses` → **URL & kontrak FE tidak berubah**; gate `authMiddleware`+`requireActive` diwarisi sub-route. Helper resolver user dipindah ke `me.shared.ts` (`findUserOrThrow`/`resolveOwnUserId`, dipakai me & address); `getAccountId` diekspor dari `me.controller.ts`. Test ikut dipecah: `src/test/me/` (profil/foto/password) + `src/test/me/address/`. typecheck hijau · 101 test pass.

---

## Fase BE-0 — Database (`backend-database`) ✅

- [x] Drop `deleted_at` dari model `Address` (`api/prisma/schema.prisma`) — address = **hard delete**. (Tidak ada `@@index([deleted_at])` di `Address`, hanya kolomnya.)
- [x] Update `api/docs/CONVENTIONS.md §3` (keluarkan `addresses` dari daftar soft-delete; sisakan `accounts`, `users`).
- [x] Update `api/docs/DATABASE.md` (hapus `deleted_at` dari node `Address` di ERD + catatan soft-delete).
- [x] `cd api && bunx prisma migrate dev --name address_hard_delete` (`20260523072828_address_hard_delete`) + `bunx prisma generate`.

## Fase BE-1 — Config & lib ✅

- [x] `cd api && bun add sharp` (`sharp@0.34.5`).
- [x] Tambah env S3 (`S3_BUCKET`, `S3_REGION`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`, `S3_ENDPOINT?`, `S3_PUBLIC_URL`) ke `src/config/env.ts` (**envalid**, bukan Zod — sesuai kodebase nyata) + `.env`, `.env.test`, `.env.production`, dan `.env.example` baru. `S3_ENDPOINT` opsional (default `""`); sisanya required.
- [x] `api/src/lib/storage/s3.ts` — wrapper `Bun.S3Client`: `putObject(key, buf, contentType)`, `deleteObject(key)`, `keyFromUrl(url)`, `urlFromKey(key)`.
- [x] `api/src/lib/image/process.ts` — `toWebp(buffer, { maxSize: 512, quality: 80 })` via sharp (`fit:inside`, `withoutEnlargement`, normalisasi EXIF `.rotate()`).

## Fase BE-2 — Schema (`backend-schema-dto`) ✅

- [x] `api/src/modules/application/me/me.schema.ts` — konvensi SOP **Request/Response** + DTO:
    - [x] Request: `RequestUpdateProfileSchema`, `RequestChangePasswordSchema`, `RequestCreateAddressSchema`, `RequestUpdateAddressSchema` (+ `Request*DTO`).
    - [x] Response (contract test gate §C #3): `ResponseMeProfileSchema`, `ResponsePhotoSchema`, `ResponseOkSchema`, `ResponseAddressListSchema`, `ResponseAddressItemSchema` (+ `Response*DTO`; sub-shape `accountShape`/`profileShape`/`addressShape` internal). Query: tidak ada (endpoint me tanpa query param).
    - [x] **Kontrak diperbaiki:** `RequestUpdateAddressSchema` buang `.default` `country`/`is_primary` (Zod v4 `.partial()` tetap menyuntik default → menimpa data PATCH). README §3 + frontend-integration §1/§2 disinkronkan ke nama SOP (diff FE↔BE = 0).
    - [x] **auth dirapikan ikut SOP:** `auth.schema.ts` → `RequestRegister/Login/RefreshSchema` + `Request*DTO`; importer (controller/service/route/test) disesuaikan. 61 test hijau.

## Fase BE-3 — Service (`backend-service`) ✅

- [x] `api/src/modules/application/me/me.service.ts` (functional, top-down, no-`any`):
    - [x] `getProfile(accountId)` — resolve User via `account_id` (1 query + account relation).
    - [x] `updateProfile(accountId, input)` — partial (absent skip / null clear); P2025 → 401.
    - [x] `changePassword(accountId, input)` — verify argon2 (salah → 401) → hash di luar tx → `$transaction(account.update + refreshToken.updateMany revoke semua)`.
    - [x] `uploadPhoto(accountId, buf, mime)` — validasi mime(400)/size(413) → sharp→webp → `Bun.s3` put → `user.update` → cleanup objek lama (best-effort).
    - [x] `deletePhoto(accountId)` — `photo=null` → `Bun.s3` delete (best-effort, idempoten).
    - [x] `listAddresses`, `createAddress` (tx hanya saat is_primary), `updateAddress`, `deleteAddress` (hard, atomic), `setPrimaryAddress` (tx).
    - [x] Ownership guard (`assertOwnedAddress` dalam tx + `deleteMany where {id,user_id}`) + `$transaction` set-primary. **Bersih N+1** (scan §E), **TOCTOU** aman (ownership di dalam tx / atomic where).
    - [x] Helper generic `findUserOrThrow<S>` (DRY) + `toMeProfileDTO`/`toAddressDTO` (Date→ISO). Account/user dari token absen → **401** (konsisten `auth.me`), 404 khusus Address. README §6 ditambah baris 401.
    - [x] `bun run typecheck` hijau · `bun test` 61 pass.

## Fase BE-4 — Controller & Routes (`backend-controller-routes`) ✅

- [x] `api/src/modules/application/me/me.controller.ts` — 10 handler tipis; `getAccountId(c)` dari `c.get("user").id`; multipart via `c.req.parseBody()` (field `file`, cek `instanceof File`, mime/ukuran tetap divalidasi di service); status code **201** create address, **200** sisanya.
- [x] `api/src/modules/application/me/me.route.ts` — `meRoute.use("*", authMiddleware, requireActive)` + `validate("json", …)` per endpoint + `validate("param", RequestAddressParamSchema)` (uuid guard). Rute `/addresses/:id/primary` didaftarkan sebelum `/addresses/:id`.
- [x] **Gate `ACTIVE`:** middleware reusable baru `api/src/middleware/active.ts` (`requireActive`) — lookup `account.status`; tak ada → 401 `"Account not found"`, bukan ACTIVE → 403 `"Account is not active"`. Dipakai semua `/api/app/*` ke depan.
- [x] **Param schema:** `RequestAddressParamSchema = z.object({ id: z.guid() })` + `RequestAddressParamDTO` ditambah ke `me.schema.ts` (Zod v4 top-level `z.guid()`).
- [x] Mount `app.route("/api/app/me", meRoute)` di `api/src/app.ts`.
- [x] `bun run typecheck` hijau · `bun test` 61 pass.

## Fase BE-5 — Test & Postman ✅

- [x] `api/src/test/me/me.service.test.ts` (real DB, 23 test: profile/password/photo/address CRUD + ownership + single-primary) + `me.route.test.ts` (17 test: status code, auth gate 401/403, multipart, uuid guard 400, ownership 404).
- [x] Mock **S3 & sharp** di `src/test/setup.ts` (`s3Mocks`/`imageMocks` via `mock.module`, dieksekusi saat preload → sebelum `app.ts`). DB tetap nyata sesuai pola kodebase (bukan mock prisma).
- [x] Contract test: response asli lolos `Response*Schema.safeParse` (MeProfile/Photo/Ok/AddressList/AddressItem) di route test.
- [x] Postman folder **Me (Self-Service)** (10 item) di `api/docs/postman/erp-mandalika.postman_collection.json` — upsert (folder Auth + root utuh), + variable `address_id` (auto-set dari Create Address).
- [x] `bun run typecheck` hijau · `bun test` **101 pass** (61 + 40 me).

## Fase FE — mirror (`frontend-dev-flow`)

- [x] ~~Tambah opsi `formData?: FormData` ke `apiFetch`~~ — **sudah ada** (`RequestOptions.formData` di `app/src/lib/api.ts`); upload multipart langsung lewat jalur Bearer + 401-refresh.
- [x] `app/src/features/me/me.schema.ts` + `address/address.schema.ts` (mirror 1:1, **diff vs BE = 0** terverifikasi).
- [x] `me.service.ts` + `address/address.service.ts` (fungsi terekspor via **`apiFetch`**, bukan axios).
- [x] `me.queries.ts` + `address/address.queries.ts` (queryOptions factory).
- [x] `use.me.ts` + `use.address.ts` (hooks split).
- [x] Komponen (`features/me/components/` + `address/components/`). _Route file & FE test: belum diverifikasi di audit ini._
- [x] Gate §C terpenuhi (terdokumentasi · diff 0 · parse test hijau · Postman) — **integration-ready**.

---

## Gate integration-ready (§C) — ringkas

Per endpoint butuh: terdokumentasi ✅ · diff FE↔BE = 0 · lolos parse test · Postman entry. Tracking di [`./frontend-integration.md §9`](./frontend-integration.md).
