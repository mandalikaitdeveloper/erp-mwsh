# S3 Upload Foundation Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build shared lib foundation for S3 file/image upload — `src/lib/image.ts` (sharp compress) + `src/lib/s3.ts` (Bun S3Client wrapper) — so any future module can call them directly without re-implementing upload logic.

**Architecture:** Two focused lib files with no HTTP layer. Images always go through backend (sharp compress → putObject). Raw files use presignPutUrl so FE uploads directly to S3 without backend as data conduit. All objects in private bucket; access via presigned GET URL (TTL 3600s). DB stores key, not URL.

**Tech Stack:** Bun built-in S3Client, sharp (already installed), bun:test, crypto.randomUUID (built-in)

## Global Constraints

- Runtime: Bun (not Node). Use `bun test` not jest/vitest.
- Import paths must end with `.js` (ESM).
- `bun:test` — import `{ describe, test, expect, mock, beforeEach }` from `"bun:test"`.
- No `dotenv` — Bun loads `.env` automatically.
- `presign()` on Bun S3File is **synchronous** — returns `string`, not `Promise<string>`.
- `sharp` is already in `package.json` dependencies — do NOT run `bun add sharp`.
- All error classes extend `AppError` from `src/lib/errors.ts`.
- No comments except where behavior is non-obvious.

---

## File Map

| File | Action | Responsibility |
|---|---|---|
| `src/config/env.ts` | Modify | Add `S3_PRESIGNED_TTL_SEC` |
| `src/lib/errors.ts` | Modify | Add `StorageError`, `ImageProcessError` |
| `src/lib/image.ts` | Create | `toWebp()` — sharp compress to WebP |
| `src/lib/s3.ts` | Create | S3Client wrapper — `generateKey`, `putObject`, `deleteObject`, `presignUrl`, `presignPutUrl`, `keyFromUrl` |
| `src/test/lib/image.test.ts` | Create | Unit tests for `image.ts` |
| `src/test/lib/s3.test.ts` | Create | Unit tests for `s3.ts` with mocked S3Client |

---

## Task 1: Env + Error Classes

**Files:**
- Modify: `src/config/env.ts`
- Modify: `src/lib/errors.ts`

**Interfaces:**
- Produces: `env.S3_PRESIGNED_TTL_SEC: number`, `StorageError`, `ImageProcessError` — consumed by Tasks 2, 3

- [ ] **Step 1: Add `S3_PRESIGNED_TTL_SEC` to env.ts**

Open `src/config/env.ts`. Find the S3 block (after `S3_PUBLIC_URL`). Add one line:

```ts
// S3
S3_BUCKET: str({ default: "erp-flamboyan" }),
S3_REGION: str({ default: "auto" }),
S3_ACCESS_KEY_ID: str({ default: "" }),
S3_SECRET_ACCESS_KEY: str({ default: "" }),
S3_ENDPOINT: str({ default: "" }),
S3_PUBLIC_URL: url({ default: "https://cdn.example.com" }),
S3_PRESIGNED_TTL_SEC: num({ default: 3600 }),
```

- [ ] **Step 2: Add `StorageError` and `ImageProcessError` to errors.ts**

Open `src/lib/errors.ts`. Append at end of file:

```ts
export class StorageError extends AppError {
    constructor(message = "Storage operation failed", code = "STORAGE_ERROR") {
        super(message, 502, code);
    }
}

export class ImageProcessError extends AppError {
    constructor(message = "Image processing failed") {
        super(message, 500, "IMAGE_PROCESS_ERROR");
    }
}
```

- [ ] **Step 3: Verify typecheck passes**

```bash
bun run typecheck
```

Expected: no errors.

- [ ] **Step 4: Commit**

```bash
rtk git add src/config/env.ts src/lib/errors.ts && rtk git commit -m "feat(storage): add S3_PRESIGNED_TTL_SEC env var and storage error classes"
```

---

## Task 2: image.ts — Sharp Compression

**Files:**
- Create: `src/lib/image.ts`
- Create: `src/test/lib/image.test.ts`

**Interfaces:**
- Consumes: `ImageProcessError` from `src/lib/errors.ts`
- Produces: `toWebp(buffer: Buffer, opts?: ToWebpOptions): Promise<Buffer>` — consumed by callers that upload images

- [ ] **Step 1: Create test file**

Create `src/test/lib/image.test.ts`:

```ts
import { describe, test, expect } from "bun:test";
import sharp from "sharp";
import { toWebp } from "../../lib/image.js";
import { ImageProcessError } from "../../lib/errors.js";

async function makeJpeg(width = 100, height = 100): Promise<Buffer> {
    return sharp({
        create: { width, height, channels: 3, background: { r: 200, g: 100, b: 50 } },
    })
        .jpeg()
        .toBuffer();
}

describe("toWebp", () => {
    test("converts JPEG buffer to WebP format", async () => {
        const input = await makeJpeg();
        const output = await toWebp(input);
        const meta = await sharp(output).metadata();
        expect(meta.format).toBe("webp");
    });

    test("output dimension does not exceed maxSize", async () => {
        const input = await makeJpeg(800, 600);
        const output = await toWebp(input, { maxSize: 200 });
        const meta = await sharp(output).metadata();
        expect(Math.max(meta.width!, meta.height!)).toBeLessThanOrEqual(200);
    });

    test("small image is not upscaled beyond its original size", async () => {
        const input = await makeJpeg(50, 50);
        const output = await toWebp(input, { maxSize: 512 });
        const meta = await sharp(output).metadata();
        expect(meta.width).toBe(50);
        expect(meta.height).toBe(50);
    });

    test("throws ImageProcessError on invalid buffer", async () => {
        const bad = Buffer.from("not-an-image");
        await expect(toWebp(bad)).rejects.toThrow(ImageProcessError);
    });
});
```

- [ ] **Step 2: Run tests to confirm they fail**

```bash
bun test src/test/lib/image.test.ts
```

Expected: `error: Cannot find module '../../lib/image.js'`

- [ ] **Step 3: Create `src/lib/image.ts`**

```ts
import sharp from "sharp";
import { ImageProcessError } from "./errors.js";

type ToWebpOptions = {
    maxSize?: number;
    quality?: number;
};

export async function toWebp(
    buffer: Buffer,
    { maxSize = 512, quality = 80 }: ToWebpOptions = {},
): Promise<Buffer> {
    try {
        return await sharp(buffer)
            .rotate()
            .resize(maxSize, maxSize, { fit: "inside", withoutEnlargement: true })
            .webp({ quality })
            .toBuffer();
    } catch {
        throw new ImageProcessError();
    }
}
```

- [ ] **Step 4: Run tests to confirm they pass**

```bash
bun test src/test/lib/image.test.ts
```

Expected: all 4 tests PASS.

- [ ] **Step 5: Commit**

```bash
rtk git add src/lib/image.ts src/test/lib/image.test.ts && rtk git commit -m "feat(storage): add image.ts with toWebp sharp compression"
```

---

## Task 3: s3.ts — S3Client Wrapper

**Files:**
- Create: `src/lib/s3.ts`
- Create: `src/test/lib/s3.test.ts`

**Interfaces:**
- Consumes: `env.S3_BUCKET`, `env.S3_REGION`, `env.S3_ACCESS_KEY_ID`, `env.S3_SECRET_ACCESS_KEY`, `env.S3_ENDPOINT`, `env.S3_PRESIGNED_TTL_SEC` from `src/config/env.ts`
- Consumes: `StorageError` from `src/lib/errors.ts`
- Produces (all exported from `src/lib/s3.ts`):
  - `generateKey(module: string, entityId: string, ext: string): string`
  - `putObject(key: string, buf: Buffer, contentType: string): Promise<void>`
  - `deleteObject(key: string): Promise<void>`
  - `presignUrl(key: string, expiresIn?: number): string`
  - `presignPutUrl(key: string, contentType: string, expiresIn?: number): string`
  - `keyFromUrl(url: string): string`

- [ ] **Step 1: Create test file**

Create `src/test/lib/s3.test.ts`:

```ts
import { describe, test, expect, mock, beforeEach } from "bun:test";
import { StorageError } from "../../lib/errors.js";

// --- Mock setup MUST come before any import of s3.ts ---
const mockWrite = mock(() => Promise.resolve());
const mockDelete = mock(() => Promise.resolve());
const mockPresign = mock(() => "https://bucket.r2.dev/test/id/uuid.webp?sig=abc");

mock.module("bun", () => ({
    S3Client: class MockS3Client {
        constructor(_opts: unknown) {}
        file(_key: string) {
            return { write: mockWrite, delete: mockDelete, presign: mockPresign };
        }
    },
}));

// Dynamic import AFTER mock — ensures MockS3Client is used at module init
const {
    generateKey,
    putObject,
    deleteObject,
    presignUrl,
    presignPutUrl,
    keyFromUrl,
} = await import("../../lib/s3.js");

beforeEach(() => {
    mockWrite.mockClear();
    mockDelete.mockClear();
    mockPresign.mockClear();
});

describe("generateKey", () => {
    test("returns module/entityId/uuid.ext format", () => {
        const key = generateKey("accounts", "entity-123", "webp");
        expect(key).toMatch(/^accounts\/entity-123\/[0-9a-f-]{36}\.webp$/);
    });

    test("strips leading dot from extension", () => {
        const key = generateKey("docs", "id1", ".pdf");
        expect(key).toMatch(/^docs\/id1\/[0-9a-f-]{36}\.pdf$/);
    });

    test("each call produces a unique key", () => {
        const a = generateKey("m", "e", "webp");
        const b = generateKey("m", "e", "webp");
        expect(a).not.toBe(b);
    });
});

describe("putObject", () => {
    test("calls file.write with buffer and content-type", async () => {
        const buf = Buffer.from("data");
        await putObject("accounts/id/uuid.webp", buf, "image/webp");
        expect(mockWrite).toHaveBeenCalledTimes(1);
        expect(mockWrite).toHaveBeenCalledWith(buf, { type: "image/webp" });
    });

    test("throws StorageError on S3 failure", async () => {
        mockWrite.mockImplementationOnce(() => Promise.reject(new Error("network")));
        await expect(putObject("k", Buffer.from("x"), "image/webp")).rejects.toThrow(StorageError);
    });
});

describe("deleteObject", () => {
    test("calls file.delete", async () => {
        await deleteObject("accounts/id/uuid.webp");
        expect(mockDelete).toHaveBeenCalledTimes(1);
    });

    test("throws StorageError on S3 failure", async () => {
        mockDelete.mockImplementationOnce(() => Promise.reject(new Error("forbidden")));
        await expect(deleteObject("k")).rejects.toThrow(StorageError);
    });
});

describe("presignUrl", () => {
    test("calls file.presign with method GET and expiresIn", () => {
        presignUrl("accounts/id/uuid.webp");
        expect(mockPresign).toHaveBeenCalledWith({ method: "GET", expiresIn: 3600 });
    });

    test("accepts custom expiresIn", () => {
        presignUrl("accounts/id/uuid.webp", 900);
        expect(mockPresign).toHaveBeenCalledWith({ method: "GET", expiresIn: 900 });
    });

    test("returns the signed URL string", () => {
        const url = presignUrl("accounts/id/uuid.webp");
        expect(url).toBe("https://bucket.r2.dev/test/id/uuid.webp?sig=abc");
    });
});

describe("presignPutUrl", () => {
    test("calls file.presign with method PUT, type, and expiresIn", () => {
        presignPutUrl("docs/id/uuid.pdf", "application/pdf");
        expect(mockPresign).toHaveBeenCalledWith({
            method: "PUT",
            type: "application/pdf",
            expiresIn: 3600,
        });
    });

    test("accepts custom expiresIn", () => {
        presignPutUrl("docs/id/uuid.pdf", "application/pdf", 1800);
        expect(mockPresign).toHaveBeenCalledWith({
            method: "PUT",
            type: "application/pdf",
            expiresIn: 1800,
        });
    });
});

describe("keyFromUrl", () => {
    test("extracts key from virtual-hosted presigned URL", () => {
        const url = "https://bucket.r2.dev/accounts/abc123/uuid.webp?X-Amz-Credential=xxx";
        expect(keyFromUrl(url)).toBe("accounts/abc123/uuid.webp");
    });

    test("strips leading slash", () => {
        const url = "https://bucket.r2.dev/docs/id/file.pdf";
        expect(keyFromUrl(url)).toBe("docs/id/file.pdf");
    });
});
```

- [ ] **Step 2: Run tests to confirm they fail**

```bash
bun test src/test/lib/s3.test.ts
```

Expected: `error: Cannot find module '../../lib/s3.js'`

- [ ] **Step 3: Create `src/lib/s3.ts`**

```ts
import { S3Client } from "bun";
import { env } from "../config/env.js";
import { StorageError } from "./errors.js";

const client = new S3Client({
    bucket: env.S3_BUCKET,
    region: env.S3_REGION,
    accessKeyId: env.S3_ACCESS_KEY_ID,
    secretAccessKey: env.S3_SECRET_ACCESS_KEY,
    ...(env.S3_ENDPOINT ? { endpoint: env.S3_ENDPOINT } : {}),
});

export function generateKey(module: string, entityId: string, ext: string): string {
    const clean = ext.replace(/^\./, "");
    return `${module}/${entityId}/${crypto.randomUUID()}.${clean}`;
}

export async function putObject(key: string, buf: Buffer, contentType: string): Promise<void> {
    try {
        await client.file(key).write(buf, { type: contentType });
    } catch {
        throw new StorageError("Failed to upload file", "S3_UPLOAD_ERROR");
    }
}

export async function deleteObject(key: string): Promise<void> {
    try {
        await client.file(key).delete();
    } catch {
        throw new StorageError("Failed to delete file", "S3_DELETE_ERROR");
    }
}

export function presignUrl(key: string, expiresIn: number = env.S3_PRESIGNED_TTL_SEC): string {
    return client.file(key).presign({ method: "GET", expiresIn });
}

export function presignPutUrl(
    key: string,
    contentType: string,
    expiresIn: number = env.S3_PRESIGNED_TTL_SEC,
): string {
    return client.file(key).presign({ method: "PUT", type: contentType, expiresIn });
}

export function keyFromUrl(url: string): string {
    return new URL(url).pathname.replace(/^\/+/, "");
}
```

- [ ] **Step 4: Run tests to confirm they pass**

```bash
bun test src/test/lib/s3.test.ts
```

Expected: all 11 tests PASS.

- [ ] **Step 5: Run full test suite — no regressions**

```bash
bun run test
```

Expected: all existing tests still pass.

- [ ] **Step 6: Typecheck**

```bash
bun run typecheck
```

Expected: no errors.

- [ ] **Step 7: Commit**

```bash
rtk git add src/lib/s3.ts src/test/lib/s3.test.ts && rtk git commit -m "feat(storage): add s3.ts with putObject, deleteObject, presignUrl, presignPutUrl, generateKey"
```
