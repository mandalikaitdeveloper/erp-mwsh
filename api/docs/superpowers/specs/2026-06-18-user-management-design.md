# User Management ERP — Design Spec

**Date:** 2026-06-18
**Status:** Approved
**Base path:** `/api/app/users`
**Source:** `src/modules/application/user/`

---

## 1. Overview

Modul administrasi akun ERP: Developer dan System position mengelola seluruh siklus akun — buat, ubah profil, ganti posisi, kelola status, reset password, dan hapus. Dirancang terpisah dari self-service `/me` (user kelola data sendiri).

**Auth guard**: Semua endpoint hanya dapat diakses token dengan `role === "developer"` ATAU `is_system === true`. Middleware baru: `requireSystem`.

**Privilege guard**: Tidak bisa mengelola user yang posisinya Developer atau `is_system`. Berlaku hanya untuk mutating operations pada user yang sudah ada (bukan create).

---

## 2. Keputusan Desain

### Approach 1 — Extend PASETO token dengan `is_system`

`is_system` ada di DB (`Position` model) tapi tidak ada di token saat ini. Solusi: tambah `is_system: boolean` ke `AccessClaims` dan `RequestUser`.

| File | Perubahan |
|---|---|
| `src/lib/paseto.ts` | Tambah `is_system: boolean` ke `AccessClaims` |
| `src/types/index.ts` | Tambah `is_system: boolean` ke `RequestUser` |
| `src/modules/auth/auth.service.ts` | Include `position.is_system` saat `encryptAccess` |
| `src/middleware/system.ts` | `requireSystem` — cek `role === 'developer' \|\| is_system` |

**Breaking change ringan**: token lama tidak punya `is_system`. Sesi existing mendapat field ini otomatis saat refresh token berikutnya.

### Password Reset — Generate & Return Once

Generate random 12-char temp password via `crypto.getRandomValues`, hash + simpan ke `Account.password`, revoke semua refresh token target, return plaintext SEKALI di response. Tidak disimpan ke DB dalam bentuk plaintext.

### Status Awal Create

User baru langsung `ACTIVE` — tidak perlu aktivasi manual.

---

## 3. Scope & Endpoints

| # | Method | Path | Fungsi |
|---|---|---|---|
| 1 | GET | `/api/app/users` | List + filter paginated (search name/email, filter position/status) |
| 2 | GET | `/api/app/users/:id` | Detail Account + User + Position |
| 3 | POST | `/api/app/users` | Buat Account + User dalam satu request (tx) |
| 4 | PATCH | `/api/app/users/:id/profile` | Update first_name, last_name |
| 5 | PATCH | `/api/app/users/:id/position` | Ganti posisi + revoke refresh token |
| 6 | PATCH | `/api/app/users/:id/status` | Ubah status ACTIVE/PENDING/SUSPENDED (SUSPENDED → revoke token) |
| 7 | POST | `/api/app/users/:id/reset-password` | Generate temp password, return sekali, revoke token |
| 8 | DELETE | `/api/app/users/:id` | Soft delete (set deleted_at + revoke token) |
| 9 | DELETE | `/api/app/users/:id/hard` | Hard delete (Prisma cascade) |

### Out of Scope

- Edit email — perlu verifikasi + unique flow, iterasi mendatang.
- Upload foto user lain — iterasi mendatang.
- Self-service (ganti password sendiri, update profil sendiri) → `/me`.
- RBAC (kelola posisi & divisi) → `rbac` module.
- Activity log viewer — data ada di `logging_activities`, UI belum dibuat.

---

## 4. Business Rules

### Guard urutan (semua mutating endpoints 4–9)

1. Fetch `target.position` dari DB
2. Jika `target.position.slug === 'developer' || target.position.is_system` → `403 ForbiddenError`
3. Execute operation

### Token revoke (operasi yang mengubah akses)

Dijalankan setelah operasi sukses via:

```ts
prisma.refreshToken.updateMany({
  where: { account_id: targetId, revoked_at: null },
  data: { revoked_at: new Date() }
})
```

Triggered oleh: change position, change status → SUSPENDED, reset password, soft delete.

### Create user

- Email unique → 409 jika duplikat (Prisma P2002)
- Hash password via `Bun.password.hash()`
- Atomic transaction: `Account.create` + `User.create`
- Status: `ACTIVE` langsung

### List users

- Tampilkan semua user (termasuk Developer/is_system) — read-only visibility
- Response include `is_restricted: true` untuk Developer/is_system targets
- Exclude soft-deleted (`deleted_at IS NULL`)

---

## 5. Schema (Zod)

4 pasang standar — SOP Iron Law: schema file hanya base schema, consumer (route) terapkan `.omit()` / `.pick()` / `.partial()`.

```ts
// ─── Request (satu base schema, semua field yang mungkin ada) ─────
RequestUserSchema  — email, password (min8), position_id, first_name, last_name?, status
RequestUserDTO     — z.input<typeof RequestUserSchema>

// ─── Response ─────────────────────────────────────────────────────
ResponseUserSchema — id, email, status, is_restricted, position, profile, created_at, updated_at
ResponseUserDTO    — z.infer<typeof ResponseUserSchema>

// ─── Query ────────────────────────────────────────────────────────
QueryUserSchema    — search?, position_id?, status?, page, take (max 100)
QueryUserDTO       — z.input<typeof QueryUserSchema>

// ─── Param ────────────────────────────────────────────────────────
ParamUserSchema    — id: UUID
ParamUserDTO       — z.input<typeof ParamUserSchema>
```

**Consumer (route) usage:**
```ts
POST /           → validate("json", RequestUserSchema.omit({ status: true }))
PATCH /:id/profile → validate("json", RequestUserSchema.pick({ first_name, last_name }).partial().refine(...))
PATCH /:id/position → validate("json", RequestUserSchema.pick({ position_id }))
PATCH /:id/status  → validate("json", RequestUserSchema.pick({ status }))
```

### Enum

```prisma
enum STATUS { PENDING  ACTIVE  SUSPENDED }
```

---

## 6. Response Shapes

```jsonc
// List (200)
{ "status": "success", "data": { "items": [...], "total": 42, "page": 1, "take": 20 } }

// Detail / Create (200 / 201)
{ "status": "success", "data": { "id", "email", "status", "is_restricted", "position", "profile", "created_at", "updated_at" } }

// Reset password (200)
{ "status": "success", "data": { "temp_password": "Xy9#mK2pLq4!" } }

// Soft delete (200)
{ "status": "success", "data": { "id", "deleted_at" } }

// Hard delete (200)
{ "status": "success", "data": { "message": "User permanently deleted" } }
```

---

## 7. Error Catalog

| HTTP | Code | Trigger |
|---|---|---|
| 403 | `FORBIDDEN` | Bukan Developer/is_system, atau target adalah Developer/is_system |
| 404 | `NOT_FOUND` | Account tidak ditemukan / soft-deleted |
| 409 | `CONFLICT` | Email sudah digunakan (P2002) |
| 422 | `VALIDATION_ERROR` | Zod parse fail |

---

## 8. Database

Tidak ada migration baru. Model: `Account`, `User`, `Position`, `RefreshToken` sudah cukup.

Perubahan token: `is_system: boolean` ditambah ke `AccessClaims` + `RequestUser` — tidak ada kolom baru di DB.

---

## 9. Activity Log

| Operasi | LogActivities |
|---|---|
| Create | `CREATE` |
| Update profile / change position / change status / reset password | `UPDATE` |
| Soft delete | `DELETE` |
| Hard delete | `CLEAN` |

---

## 10. Referensi

- Module doc: [`docs/application/user/README.md`](../application/user/README.md)
- FE contract: [`docs/application/user/frontend-integration.md`](../application/user/frontend-integration.md)
- Postman: folder `User Management` di `docs/postman/erp-mandalika.postman_collection.json`
