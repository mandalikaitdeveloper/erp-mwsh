# S3 Upload Foundation — Design Spec

**Date:** 2026-06-17
**Status:** Approved
**Scope:** Shared lib foundation (`src/lib/`) — no HTTP endpoints

---

## 1. Overview

Foundation layer untuk file/image upload ke S3-compatible storage (AWS S3, Cloudflare R2, MinIO).
Dua lib file: `image.ts` (sharp compression) + `s3.ts` (Bun S3Client wrapper).
Caller (service/controller) memanggil lib ini langsung — tidak ada module HTTP tersendiri.

---

## 2. Architecture

```
src/lib/
├── image.ts        # sharp wrapper: toWebp()
├── s3.ts           # S3Client: putObject, deleteObject, presignUrl, generateKey, keyFromUrl
src/config/
└── env.ts          # tambah S3_PRESIGNED_TTL_SEC
src/lib/
└── errors.ts       # tambah StorageError, ImageProcessError
```

### Data Flow — Image Upload

```
Caller (service)
  1. toWebp(rawBuffer, opts)                         → compressed Buffer (WebP)
  2. generateKey("accounts", entityId, "webp")       → "accounts/{id}/{uuid}.webp"
  3. putObject(key, webpBuf, "image/webp")            → void
  4. presignUrl(key)                                  → signed URL (TTL 3600s)
  5. DB: simpan key (bukan URL)
```

### Data Flow — File Upload

```
Caller (service)
  1. generateKey("documents", entityId, "pdf")       → "documents/{id}/{uuid}.pdf"
  2. putObject(key, rawBuf, "application/pdf")        → void
  3. presignUrl(key)                                  → signed URL (TTL 3600s)
  4. DB: simpan key (bukan URL)
```

### Key Format

```
{module}/{entityId}/{uuid}.{ext}
```

Contoh:
- `accounts/abc123/550e8400-e29b-41d4-a716-446655440000.webp`
- `documents/inv001/x9y8z7w6-v5u4-t3s2-r1q0-p9o8n7m6l5k4.pdf`

---

## 3. Bucket Model

**Private bucket** — semua objek tidak publicly accessible.
Akses via **presigned GET URL**, TTL **3600 detik** (1 jam).

- Service **tidak simpan URL di DB** — simpan `key` saja
- URL di-generate fresh setiap kali response dikirim ke client
- Presigned URL tidak di-cache (expire, tidak worth cache complexity)

`S3_PUBLIC_URL` env tetap ada (tidak dihapus) tapi tidak digunakan di `s3.ts`.

---

## 4. API Contracts

### `src/lib/image.ts`

```ts
type ToWebpOptions = {
    maxSize?: number;   // default: 512 — sisi terpanjang (px), aspect preserved, no upscale
    quality?: number;   // default: 80 — range 1–100
};

export async function toWebp(buffer: Buffer, opts?: ToWebpOptions): Promise<Buffer>
```

Behavior:
- `.rotate()` sebelum resize — normalisasi EXIF orientation
- `fit: "inside"`, `withoutEnlargement: true` — tidak upscale
- Output selalu WebP
- Throws `ImageProcessError` on sharp failure

### `src/lib/s3.ts`

```ts
// Generate key dengan UUID v4
export function generateKey(module: string, entityId: string, ext: string): string

// Upload object
export async function putObject(key: string, buf: Buffer, contentType: string): Promise<void>

// Delete object — idempoten, silent on 404
export async function deleteObject(key: string): Promise<void>

// Generate presigned GET URL (baca object — private bucket)
export async function presignUrl(key: string, expiresIn?: number): Promise<string>
// expiresIn default: env.S3_PRESIGNED_TTL_SEC (3600)

// Generate presigned PUT URL (FE upload langsung ke S3, tanpa lewat backend)
export async function presignPutUrl(key: string, contentType: string, expiresIn?: number): Promise<string>
// expiresIn default: env.S3_PRESIGNED_TTL_SEC (3600)

// Extract key dari presigned URL (untuk delete-before-replace)
export function keyFromUrl(url: string): string
```

### Usage di Caller

```ts
import { toWebp } from "../../lib/image.js";
import { generateKey, putObject, deleteObject, presignUrl, presignPutUrl } from "../../lib/s3.js";

// Flow A: Upload image via backend (wajib — sharp jalan di server)
if (entity.avatar_key) await deleteObject(entity.avatar_key);
const webp = await toWebp(rawBuffer, { maxSize: 512, quality: 80 });
const key = generateKey("accounts", entity.id, "webp");
await putObject(key, webp, "image/webp");
const signedGetUrl = await presignUrl(key);  // untuk baca

// Flow B: Upload file langsung dari FE (PDF/XLSX — tanpa backend pegang data)
// Step 1 — BE generate key + presigned PUT URL, kembalikan ke FE
const key = generateKey("documents", entity.id, "pdf");
const uploadUrl = await presignPutUrl(key, "application/pdf");
// FE PUT file ke uploadUrl langsung, lalu notify BE selesai
// Step 2 — BE simpan key di DB, generate GET URL untuk response
const signedGetUrl = await presignUrl(key);
```

---

## 5. Error Handling

### New errors di `src/lib/errors.ts`

```ts
export class StorageError extends AppError {
    constructor(message = "Storage operation failed", code: string = "STORAGE_ERROR") {
        super(message, 502, code);
    }
}

export class ImageProcessError extends AppError {
    constructor(message = "Image processing failed") {
        super(message, 500, "IMAGE_PROCESS_ERROR");
    }
}
```

### Error Map

| Scenario | Behavior |
|---|---|
| sharp internal error | throws `ImageProcessError(500, IMAGE_PROCESS_ERROR)` |
| S3 upload fail (network/auth/quota) | throws `StorageError(502, S3_UPLOAD_ERROR)` |
| S3 delete fail (non-404) | throws `StorageError(502, S3_DELETE_ERROR)` |
| S3 delete — key tidak ada | **silent** (idempoten) |
| S3 presign fail | throws `StorageError(500, S3_PRESIGN_ERROR)` |

---

## 6. Env Changes

### `src/config/env.ts` — tambah

```ts
S3_PRESIGNED_TTL_SEC: num({ default: 3600 }),
```

### `.env.example` — tambah

```env
S3_PRESIGNED_TTL_SEC=3600
```

---

## 7. Dependencies

```bash
bun add sharp
bun add -d @types/sharp
```

`bun` S3Client built-in — tidak perlu install AWS SDK.

---

## 8. Testing Strategy

### `src/test/lib/image.test.ts`
- Valid JPEG buffer → output Buffer dengan mime `image/webp`
- `maxSize` respected — output dimension ≤ maxSize
- `withoutEnlargement` — small image tidak di-upscale
- Invalid buffer → throws `ImageProcessError`

### `src/test/lib/s3.test.ts`
Mock `bun` S3Client via `mock()`:
- `generateKey` format: `{module}/{entityId}/{uuid}.{ext}`
- `putObject` memanggil `client.file(key).write(buf, opts)`
- `deleteObject` memanggil `client.file(key).delete()`
- `presignUrl` memanggil `client.file(key).presign({ expiresIn })` — GET
- `presignPutUrl` memanggil `client.file(key).presign({ expiresIn, method: "PUT", type: contentType })` — PUT
- `keyFromUrl` — extract key dari presigned URL string

Tidak ada integration test ke real S3 — CI tidak butuh bucket.

---

## 9. Out of Scope

- HTTP upload endpoint (multipart/form-data parsing)
- Multipart upload (untuk file > 100MB) — tambah nanti jika diperlukan
- Chunked/resumable upload (tus.io)
- Image resize variants (thumbnail, medium, large) — satu size per upload
- CDN invalidation
- Upload progress / streaming
- File size validation — tanggung jawab caller sebelum memanggil lib
