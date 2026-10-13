# User Signatures (`/me`) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Every authenticated user can upload, view, replace, and deactivate one active signature image on `/me`, stored privately in S3 with non-destructive history.

**Architecture:** New `user_signatures` table (partial unique index = max one active row per user, cascade on account hard-delete). New `me/signature` sub-module in `apps/api` mirroring `me/address`, a single `ResponseSignatureSchema` contract in `@erp/shared`, and a self-fetching `SignatureCard` sub-feature in `apps/web/src/features/me/signature/`.

**Tech Stack:** Prisma 7 (`partialIndexes` preview), Hono + Bun, Bun `S3Client` (`src/lib/s3.ts`), sharp (`src/lib/image.ts`), Zod 4 in `@erp/shared`, TanStack Start + React Query, Vitest, `bun test`.

**Spec:** `docs/superpowers/specs/2026-10-13-user-signatures-design.md` (approved; Codex review round 2 APPROVED at `5145a1e3`).

---

## Execution Context
- Execution mode: `PENDING`
- Executor: `PENDING`
- Branch: `feature/user-signatures` (base `main`, merged at `2d11dd38`)
- Contract commit: `PENDING` (recorded after Task 2)

## Global Constraints (carried from spec SOP Compliance)

Backend (`docs/conventions/sop-design-rules.md`):
- Wire schema lives only in `packages/shared/src/me/signature/signature.schema.ts`; BE `signature.schema.ts` is a single `export *` (R005/CS1). No `RequestCreate*`/`RequestUpdate*`.
- Prisma only in `signature.service.ts` (D1). Upload = `$transaction` (R003). Delete = single `updateMany` + `count` check (R007 note in spec §6.3).
- Every mutating handler calls `logActivity` (R002); every handler returns `sendSuccess` (R004); route file `export default` (R006).
- No `any`, `as any`, `Record<string, any>`, bare `Function`; exported functions return DTOs, not `unknown` (R001/R008). No `z.coerce.*` (R009).
- Layer direction route → controller → service → schema; `src/lib/**` never imports modules (L1-L3, B1, S1, C1, C2).
- Status codes: 200 read/delete, 201 upload, 404 no active signature, 409 concurrent upload, 413 too large, 422 validation (`ValidationError` default).

Frontend (`docs/conventions/frontend-sop-design-rules.md`):
- No local `z.object` mirror; import from `@erp/shared/me/signature/signature.schema` (F005). No `z.coerce` (F007).
- Mutation hooks named `useForm*` with explicit `<Response, ApiClientError, Request>` generics (F002/F004).
- Layer direction service → queries → hooks → components (FL1-FL3); leaf-prefix names (`signature.service.ts`) (FN1); no cross-feature `.service.ts` import (FS1); components ≤400 lines (F003 advisory).
- No signature prefetch in the `/me` route loader (spec §7, review F3).

Testing (`docs/conventions/testing-policy.md`):
- Backend + shared + FE service/hooks: RED → GREEN → REFACTOR with recorded failing output.
- `SignatureCard` presentation: browser/visual verification, no component unit test.
- DB/Redis tests: one owner per PostgreSQL/Redis test pair. Record owner + command in the Evidence Log before running; never run overlapping API suites. Prisma CLI commands get an explicit, validated test `DATABASE_URL`.

## Dependency Order

```
Task 1 (DB) → Task 2 (shared contract, commit = contract handoff)
   ├── BE track: Task 3 → Task 4 → Task 5
   └── FE track: Task 6 → Task 7 → Task 8 → Task 9      (does not wait for BE)
Task 10 (integration review + full gates) after both tracks
```

BE and FE tracks own disjoint files and may run in parallel after Task 2. Only the BE track uses the test DB slot.

## File Map

| File | Action | Responsibility | Task |
|------|--------|----------------|------|
| `apps/api/prisma/schema.prisma` | Modify | `UserSignature` model + `User.signatures` | 1 |
| `apps/api/prisma/migrations/20261013090000_user_signatures/migration.sql` | Create | Table, indexes, FK | 1 |
| `packages/shared/src/me/signature/signature.schema.ts` | Create | `ResponseSignatureSchema` / DTO | 2 |
| `packages/shared/src/me/signature/signature.schema.test.ts` | Create | Contract tests | 2 |
| `apps/api/src/modules/application/me/signature/signature.schema.ts` | Create | Re-export | 3 |
| `apps/api/src/modules/application/me/signature/signature.service.ts` | Create | get/upload/delete logic | 3 |
| `apps/api/src/test/me/signature/signature.service.test.ts` | Create | Service tests | 3 |
| `apps/api/src/test/lib/image.test.ts` | Modify | Alpha preservation test | 3 |
| `apps/api/src/modules/application/me/signature/signature.controller.ts` | Create | Handlers | 4 |
| `apps/api/src/modules/application/me/signature/signature.route.ts` | Create | Hono routes | 4 |
| `apps/api/src/modules/application/me/me.route.ts` | Modify | Mount `/signature` | 4 |
| `apps/api/src/test/me/signature/signature.route.test.ts` | Create | Route tests | 4 |
| `apps/api/src/test/user/user.service.test.ts` | Modify | hardDelete cascade regression | 4 |
| `apps/web/src/features/me/signature/signature.service.ts` | Create | apiFetch calls | 6 |
| `apps/web/src/test/me/signature/signature.service.test.ts` | Create | Service tests | 6 |
| `apps/web/src/features/me/signature/signature.queries.ts` | Create | queryOptions | 7 |
| `apps/web/src/features/me/signature/use.signature.ts` | Create | Read/form/image-retry hooks | 7 |
| `apps/web/src/test/me/signature/use.signature.test.tsx` | Create | Hook tests | 7 |
| `apps/web/src/features/me/signature/components/signature-card.tsx` | Create | Card UI | 8 |
| `apps/web/src/features/me/components/index.tsx` | Modify | Render `<SignatureCard />` | 8 |

---

### TASK 1: Database — `UserSignature` model and migration

**REQUIRED SKILL:** `backend-database`, `backend-type-safety`

**Owner / boundary:** BE controller (single owner). Files: `apps/api/prisma/schema.prisma`, new migration folder. Working dir: `apps/api`.

**Verification:** migration applied to the test DB, `prisma migrate diff --from-config-datasource --to-schema prisma/schema.prisma --exit-code` against the test DB exits `0` (no drift).

- [ ] **Step 1: Validate the test DB target**

Run from `apps/api`:
```bash
grep -E '^DATABASE_URL=' .env.test
```
Expected: a URL whose database name ends with `_test` (e.g. `flamboyan_test`). Export it for this task only:
```bash
export TEST_DB_URL="$(grep -E '^DATABASE_URL=' .env.test | cut -d= -f2- | tr -d '"')"
echo "$TEST_DB_URL" | grep -q '_test' && echo OK
```
Expected: `OK`. If not `OK`, STOP — do not run Prisma CLI.

Record in the Evidence Log: owner, `TEST_DB_URL` (without password), command list.

- [ ] **Step 2: Confirm the test DB is at the latest migration (baseline)**

```bash
DATABASE_URL="$TEST_DB_URL" bunx prisma migrate status
```
Expected: `Database schema is up to date!`. If pending migrations exist, run `DATABASE_URL="$TEST_DB_URL" bunx prisma migrate deploy` first and re-check.

- [ ] **Step 3: Add the model to `schema.prisma`**

In `model User` (around line 172), add the relation line after `addresses  Address[]`:
```prisma
  addresses  Address[]
  signatures UserSignature[]
```

Add the new model directly after `model Address { ... }`:
```prisma
model UserSignature {
  id             String    @id @default(uuid())
  user_id        String
  file_key       String    @db.VarChar(255)
  created_at     DateTime  @default(now())
  deactivated_at DateTime?
  user           User      @relation(fields: [user_id], references: [id], onDelete: Cascade)

  @@unique([user_id], where: raw("deactivated_at IS NULL"), map: "user_signatures_one_active_per_user")
  @@index([user_id, created_at])
  @@map("user_signatures")
}
```

- [ ] **Step 4: Validate the schema**

```bash
bunx prisma validate
```
Expected: `The schema at prisma/schema.prisma is valid`.
If it rejects `where:` on `@@unique` (fallback from spec §4): delete only the `@@unique(...)` line from the schema, keep everything else, and after Step 5 append this line to the generated `migration.sql`:
```sql
CREATE UNIQUE INDEX "user_signatures_one_active_per_user" ON "user_signatures"("user_id") WHERE "deactivated_at" IS NULL;
```
Record which branch was taken in the Evidence Log.

- [ ] **Step 5: Generate the migration SQL from the test DB → schema diff**

```bash
mkdir -p prisma/migrations/20261013090000_user_signatures
DATABASE_URL="$TEST_DB_URL" bunx prisma migrate diff \
  --from-config-datasource --to-schema prisma/schema.prisma --script \
  > prisma/migrations/20261013090000_user_signatures/migration.sql
cat prisma/migrations/20261013090000_user_signatures/migration.sql
```
Expected content (order/quoting may differ slightly; nothing else may appear — any unrelated DDL means drift and STOPS the task):
```sql
-- CreateTable
CREATE TABLE "user_signatures" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "file_key" VARCHAR(255) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deactivated_at" TIMESTAMP(3),

    CONSTRAINT "user_signatures_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "user_signatures_user_id_created_at_idx" ON "user_signatures"("user_id", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "user_signatures_one_active_per_user" ON "user_signatures"("user_id") WHERE (deactivated_at IS NULL);

-- AddForeignKey
ALTER TABLE "user_signatures" ADD CONSTRAINT "user_signatures_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
```

- [ ] **Step 6: Apply, regenerate client, verify no drift**

```bash
DATABASE_URL="$TEST_DB_URL" bunx prisma migrate deploy
bunx prisma generate
DATABASE_URL="$TEST_DB_URL" bunx prisma migrate diff \
  --from-config-datasource --to-schema prisma/schema.prisma --exit-code
echo "exit=$?"
```
Expected: deploy applies `20261013090000_user_signatures`; diff prints `No difference detected.` and `exit=0`.

- [ ] **Step 7: Typecheck**

```bash
bun run typecheck
```
Expected: exit 0.

- [ ] **Step 8: Commit**

```bash
git add apps/api/prisma/schema.prisma apps/api/prisma/migrations/20261013090000_user_signatures
git commit -m "feat(me): add user_signatures table"
```

---

### TASK 2: Shared contract — `ResponseSignatureSchema`

**REQUIRED SKILL:** `backend-schema-dto`, `frontend-schema-dto`, `backend-type-safety`, `test-driven-development`

**Owner / boundary:** shared-contract owner. Files: `packages/shared/src/me/signature/*`. Working dir: `packages/shared`.

**Verification:** `bun test src/me/signature` → all pass; `bun run gate` → exit 0. Commit hash recorded as **Contract commit** in Execution Context.

- [ ] **Step 1: Write the failing test** — `packages/shared/src/me/signature/signature.schema.test.ts`

```ts
import { describe, expect, test } from "bun:test";
import { ResponseSignatureSchema } from "./signature.schema";

const valid = {
  id: "7f1c2a9e-4b7d-4f6a-9a51-0c3e2d1b8f00",
  url: "https://cdn.example.com/signatures/acc/uuid.webp?X-Amz-Signature=abc",
  created_at: "2026-10-13T08:00:00.000Z",
};

describe("ResponseSignatureSchema", () => {
  test("parses a valid wire payload and converts created_at to Date", () => {
    const parsed = ResponseSignatureSchema.parse(valid);
    expect(parsed.id).toBe(valid.id);
    expect(parsed.url).toBe(valid.url);
    expect(parsed.created_at).toBeInstanceOf(Date);
    expect(parsed.created_at.toISOString()).toBe(valid.created_at);
  });

  test("accepts a native Date for created_at", () => {
    const parsed = ResponseSignatureSchema.parse({ ...valid, created_at: new Date(valid.created_at) });
    expect(parsed.created_at.toISOString()).toBe(valid.created_at);
  });

  test("nullable variant accepts null (no active signature)", () => {
    expect(ResponseSignatureSchema.nullable().parse(null)).toBeNull();
  });

  test("rejects a non-uuid id", () => {
    expect(ResponseSignatureSchema.safeParse({ ...valid, id: "abc" }).success).toBe(false);
  });

  test("rejects an empty url", () => {
    expect(ResponseSignatureSchema.safeParse({ ...valid, url: "" }).success).toBe(false);
  });

  test("rejects an invalid date", () => {
    expect(ResponseSignatureSchema.safeParse({ ...valid, created_at: "not-a-date" }).success).toBe(false);
  });
});
```

- [ ] **Step 2: Run it to verify it fails**

```bash
bun test src/me/signature
```
Expected: FAIL — `Cannot find module './signature.schema'`.

- [ ] **Step 3: Implement** — `packages/shared/src/me/signature/signature.schema.ts`

```ts
import { z } from "zod";
import { zDate } from "../../lib/boundary.js";

export const ResponseSignatureSchema = z.object(
  {
    id: z.string({ message: "ID harus berupa teks" }).guid("ID tidak valid"),
    url: z
      .string({ message: "URL tanda tangan harus berupa teks" })
      .min(1, "URL tanda tangan wajib diisi"),
    created_at: zDate,
  },
  { message: "Response harus berupa objek" },
);
export type ResponseSignatureDTO = z.infer<typeof ResponseSignatureSchema>;
```

- [ ] **Step 4: Run tests and gate**

```bash
bun test src/me/signature && bun run gate
```
Expected: 6 pass; gate exit 0.

- [ ] **Step 5: Commit (contract handoff)**

```bash
git add packages/shared/src/me/signature
git commit -m "feat(shared): add user signature response contract"
git rev-parse --short HEAD
```
Record the hash as **Contract commit** in Execution Context. BE (Task 3) and FE (Task 6) tracks may now start in parallel.

---

### TASK 3: Backend service — get / upload / delete

**REQUIRED SKILL:** `backend-dev-flow`, `backend-service`, `backend-schema-dto`, `backend-type-safety`, `backend-testing`, `test-driven-development`

**Owner / boundary:** BE track. Files: `apps/api/src/modules/application/me/signature/signature.{schema,service}.ts`, `apps/api/src/test/me/signature/signature.service.test.ts`, `apps/api/src/test/lib/image.test.ts`. Working dir: `apps/api`. Holds the test DB slot.

**Verification:** `NODE_ENV=test bun test --serial --timeout 60000 src/test/me/signature/signature.service.test.ts src/test/lib/image.test.ts` → all pass.

- [ ] **Step 1: Create the BE schema re-export** — `apps/api/src/modules/application/me/signature/signature.schema.ts`

```ts
export * from "@erp/shared/me/signature/signature.schema";
```

- [ ] **Step 2: Write the failing service tests** — `apps/api/src/test/me/signature/signature.service.test.ts`

```ts
import { describe, test, expect, beforeAll, afterAll, beforeEach, spyOn } from "bun:test";
import prisma from "../../../config/prisma.js";
import * as s3Lib from "../../../lib/s3.js";
import * as imageLib from "../../../lib/image.js";
import {
    getSignature,
    uploadSignature,
    deleteSignature,
} from "../../../modules/application/me/signature/signature.service.js";
import { AppError, ConflictError, NotFoundError, ValidationError } from "../../../lib/errors.js";

// spyOn (not mock.module) keeps mocks scoped to this file.
const mockPutObject    = spyOn(s3Lib, "putObject").mockImplementation(async () => {});
const mockDeleteObject = spyOn(s3Lib, "deleteObject").mockImplementation(async () => {});
const mockPresignUrl   = spyOn(s3Lib, "presignUrl").mockImplementation((key: string) => `https://cdn.example.com/${key}`);
const mockToWebp       = spyOn(imageLib, "toWebp").mockImplementation(async (buf: Buffer) => buf);
let keySeq = 0;
const mockGenerateKey  = spyOn(s3Lib, "generateKey").mockImplementation(
    (module: string, entityId: string) => `${module}/${entityId}/key-${++keySeq}.webp`,
);

const PREFIX = `sigsvc-${Date.now()}`;
let ownerA: { accountId: string; userId: string };
let ownerB: { accountId: string; userId: string };

async function createOwner(suffix: string) {
    const position = await prisma.position.findUniqueOrThrow({ where: { slug: "staff" } });
    const account = await prisma.account.create({
        data: { email: `${PREFIX}-${suffix}@example.com`, password: "dummy", status: "ACTIVE", position_id: position.id },
    });
    const user = await prisma.user.create({ data: { account_id: account.id, first_name: "Sig", last_name: suffix } });
    return { accountId: account.id, userId: user.id };
}

function pngFile(bytes = 16, type = "image/png") {
    return new File([new Uint8Array(bytes)], "ttd.png", { type });
}

beforeAll(async () => {
    ownerA = await createOwner("a");
    ownerB = await createOwner("b");
});

beforeEach(async () => {
    await prisma.userSignature.deleteMany({ where: { user_id: { in: [ownerA.userId, ownerB.userId] } } });
    mockPutObject.mockClear();
    mockDeleteObject.mockClear();
});

afterAll(async () => {
    await prisma.account.deleteMany({ where: { email: { startsWith: PREFIX } } });
    mockPutObject.mockRestore();
    mockDeleteObject.mockRestore();
    mockPresignUrl.mockRestore();
    mockToWebp.mockRestore();
    mockGenerateKey.mockRestore();
});

describe("getSignature", () => {
    test("returns null when the user has no active signature", async () => {
        expect(await getSignature(ownerA.userId)).toBeNull();
    });
});

describe("uploadSignature", () => {
    test("first upload stores the object and creates one active row", async () => {
        const result = await uploadSignature(ownerA, pngFile());

        expect(mockPutObject).toHaveBeenCalledTimes(1);
        const [key, , contentType] = mockPutObject.mock.calls[0]!;
        expect(key).toStartWith(`signatures/${ownerA.accountId}/`);
        expect(contentType).toBe("image/webp");

        const rows = await prisma.userSignature.findMany({ where: { user_id: ownerA.userId } });
        expect(rows).toHaveLength(1);
        expect(rows[0]!.deactivated_at).toBeNull();
        expect(result).toEqual({ id: rows[0]!.id, url: `https://cdn.example.com/${key}`, created_at: rows[0]!.created_at });
        expect(await getSignature(ownerA.userId)).toEqual(result);
    });

    test("second upload deactivates the old row, keeps it, and never deletes its object", async () => {
        const first = await uploadSignature(ownerA, pngFile());
        const second = await uploadSignature(ownerA, pngFile());

        const rows = await prisma.userSignature.findMany({ where: { user_id: ownerA.userId }, orderBy: { created_at: "asc" } });
        expect(rows).toHaveLength(2);
        expect(rows.find((r) => r.id === first.id)!.deactivated_at).toBeInstanceOf(Date);
        expect(rows.find((r) => r.id === second.id)!.deactivated_at).toBeNull();
        expect(mockDeleteObject).not.toHaveBeenCalled();
    });

    test("rejects an unsupported MIME type with 422 and stores nothing", async () => {
        const err = await uploadSignature(ownerA, pngFile(16, "image/gif")).catch((e: unknown) => e);
        expect(err).toBeInstanceOf(ValidationError);
        expect((err as ValidationError).statusCode).toBe(422);
        expect(mockPutObject).not.toHaveBeenCalled();
    });

    test("rejects a file larger than 2 MB with 413", async () => {
        const err = await uploadSignature(ownerA, pngFile(2 * 1024 * 1024 + 1)).catch((e: unknown) => e);
        expect(err).toBeInstanceOf(AppError);
        expect((err as AppError).statusCode).toBe(413);
        expect((err as AppError).code).toBe("IMAGE_TOO_LARGE");
        expect(mockPutObject).not.toHaveBeenCalled();
    });

    test("removes the just-uploaded object when the transaction fails", async () => {
        const missingUser = { accountId: ownerA.accountId, userId: "00000000-0000-0000-0000-000000000099" };
        await expect(uploadSignature(missingUser, pngFile())).rejects.toThrow();
        const [uploadedKey] = mockPutObject.mock.calls[0]!;
        expect(mockDeleteObject).toHaveBeenCalledWith(uploadedKey);
    });

    test("concurrent uploads leave exactly one active row; losers get 409", async () => {
        const results = await Promise.allSettled([
            uploadSignature(ownerA, pngFile()),
            uploadSignature(ownerA, pngFile()),
            uploadSignature(ownerA, pngFile()),
        ]);
        const active = await prisma.userSignature.count({ where: { user_id: ownerA.userId, deactivated_at: null } });
        expect(active).toBe(1);
        for (const r of results) {
            if (r.status === "rejected") expect(r.reason).toBeInstanceOf(ConflictError);
        }
        expect(results.some((r) => r.status === "fulfilled")).toBe(true);
    });
});

describe("deleteSignature", () => {
    test("deactivates the active row without deleting the object", async () => {
        const uploaded = await uploadSignature(ownerA, pngFile());
        expect(await deleteSignature(ownerA.userId)).toEqual({ ok: true });

        const row = await prisma.userSignature.findUniqueOrThrow({ where: { id: uploaded.id } });
        expect(row.deactivated_at).toBeInstanceOf(Date);
        expect(await getSignature(ownerA.userId)).toBeNull();
        expect(mockDeleteObject).not.toHaveBeenCalled();
    });

    test("throws 404 when there is no active signature", async () => {
        await expect(deleteSignature(ownerA.userId)).rejects.toThrow(NotFoundError);
    });

    test("is scoped to its owner", async () => {
        await uploadSignature(ownerB, pngFile());
        await expect(deleteSignature(ownerA.userId)).rejects.toThrow(NotFoundError);
        expect(await getSignature(ownerB.userId)).not.toBeNull();
    });
});
```

- [ ] **Step 3: Add the alpha-preservation test** — append to `apps/api/src/test/lib/image.test.ts` (keep existing imports; add `sharp` import if absent: `import sharp from "sharp";`, and `toWebp` is already imported from `../../lib/image.js` — if not, add it)

```ts
describe("toWebp alpha channel", () => {
    test("keeps transparency for a transparent PNG signature", async () => {
        const png = await sharp({
            create: { width: 40, height: 20, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } },
        }).png().toBuffer();

        const webp = await toWebp(png, { maxSize: 800, quality: 90 });
        const meta = await sharp(webp).metadata();

        expect(meta.format).toBe("webp");
        expect(meta.hasAlpha).toBe(true);
    });
});
```

- [ ] **Step 4: Run tests to verify they fail**

Record test-slot ownership in the Evidence Log first.
```bash
NODE_ENV=test bun test --serial --timeout 60000 src/test/me/signature/signature.service.test.ts src/test/lib/image.test.ts
```
Expected: service suite FAILS with `Cannot find module .../signature.service.js`; the alpha test PASSES (it documents existing behavior — if it fails, STOP and raise it: spec §6.1 assumption broken).

- [ ] **Step 5: Implement the service** — `apps/api/src/modules/application/me/signature/signature.service.ts`

```ts
import prisma from "../../../../config/prisma.js";
import {
    AppError,
    ConflictError,
    NotFoundError,
    ValidationError,
} from "../../../../lib/errors.js";
import { isPrismaUniqueError } from "../../../../lib/prisma-errors.js";
import { toWebp } from "../../../../lib/image.js";
import {
    generateKey,
    putObject,
    deleteObject,
    presignUrl,
} from "../../../../lib/s3.js";
import type { ResponseSignatureDTO } from "./signature.schema.js";

const MAX_SIGNATURE_BYTES = 2 * 1024 * 1024;
const ALLOWED_MIME: readonly string[] = ["image/png", "image/jpeg", "image/webp"];

export interface SignatureOwner {
    accountId: string;
    userId: string;
}

type SignatureRow = { id: string; file_key: string; created_at: Date };
const signatureSelect = { id: true, file_key: true, created_at: true } as const;

export async function getSignature(userId: string): Promise<ResponseSignatureDTO | null> {
    const row = await prisma.userSignature.findFirst({
        where: { user_id: userId, deactivated_at: null },
        select: signatureSelect,
    });
    return row ? toSignatureDTO(row) : null;
}

export async function uploadSignature(
    owner: SignatureOwner,
    file: File,
): Promise<ResponseSignatureDTO> {
    if (!ALLOWED_MIME.includes(file.type)) {
        throw new ValidationError("Format tanda tangan harus PNG, JPEG, atau WebP");
    }
    if (file.size > MAX_SIGNATURE_BYTES) {
        throw new AppError("Ukuran tanda tangan maksimal 2 MB", 413, "IMAGE_TOO_LARGE");
    }

    const webp = await toWebp(Buffer.from(await file.arrayBuffer()), { maxSize: 800, quality: 90 });
    const key = generateKey("signatures", owner.accountId, "webp");

    // S3 first: the DB row is a permanent reference and must never point at a missing object.
    await putObject(key, webp, "image/webp");

    try {
        const row = await prisma.$transaction(async (tx) => {
            await tx.userSignature.updateMany({
                where: { user_id: owner.userId, deactivated_at: null },
                data: { deactivated_at: new Date() },
            });
            return tx.userSignature.create({
                data: { user_id: owner.userId, file_key: key },
                select: signatureSelect,
            });
        });
        return toSignatureDTO(row);
    } catch (err) {
        deleteObject(key).catch(() => {});
        if (isPrismaUniqueError(err)) {
            throw new ConflictError(
                "Upload tanda tangan lain sedang diproses, coba lagi",
                "SIGNATURE_UPLOAD_CONFLICT",
            );
        }
        throw err;
    }
}

export async function deleteSignature(userId: string): Promise<{ ok: true }> {
    // updateMany never raises P2025/P2002; the count is the not-found signal.
    const { count } = await prisma.userSignature.updateMany({
        where: { user_id: userId, deactivated_at: null },
        data: { deactivated_at: new Date() },
    });
    if (count === 0) throw new NotFoundError("Tanda tangan tidak ditemukan");
    return { ok: true as const };
}

function toSignatureDTO(row: SignatureRow): ResponseSignatureDTO {
    return { id: row.id, url: presignUrl(row.file_key), created_at: row.created_at };
}
```

- [ ] **Step 6: Run tests to verify they pass**

```bash
NODE_ENV=test bun test --serial --timeout 60000 src/test/me/signature/signature.service.test.ts src/test/lib/image.test.ts
```
Expected: all pass. If the concurrency test is flaky (all three succeed sequentially), that still satisfies the invariant assertion (`active === 1`); do not weaken the assertions.

- [ ] **Step 7: Typecheck + conventions**

```bash
bun run typecheck && bun run check:conventions
```
Expected: exit 0.

- [ ] **Step 8: Commit**

```bash
git add apps/api/src/modules/application/me/signature apps/api/src/test/me/signature/signature.service.test.ts apps/api/src/test/lib/image.test.ts
git commit -m "feat(me): add signature service with non-destructive history"
```

---

### TASK 4: Backend controller, routes, and hardDelete regression

**REQUIRED SKILL:** `backend-controller-routes`, `backend-type-safety`, `backend-testing`, `test-driven-development`

**Owner / boundary:** BE track. Files: `signature.controller.ts`, `signature.route.ts`, `me.route.ts`, `apps/api/src/test/me/signature/signature.route.test.ts`, `apps/api/src/test/user/user.service.test.ts` (append one test inside `describe("hardDelete")`). Working dir: `apps/api`. Holds the test DB slot.

**Verification:** `NODE_ENV=test bun test --serial --timeout 60000 src/test/me/signature src/test/user/user.service.test.ts` → all pass; `bun run gate` → exit 0.

- [ ] **Step 1: Write failing route tests** — `apps/api/src/test/me/signature/signature.route.test.ts`

```ts
import { describe, test, expect, beforeAll, afterAll, beforeEach, spyOn } from "bun:test";
import app from "../../../app.js";
import { encryptAccess } from "../../../lib/paseto.js";
import prisma from "../../../config/prisma.js";
import * as s3Lib from "../../../lib/s3.js";
import * as imageLib from "../../../lib/image.js";

const mockPutObject    = spyOn(s3Lib, "putObject").mockImplementation(async () => {});
const mockDeleteObject = spyOn(s3Lib, "deleteObject").mockImplementation(async () => {});
const mockPresignUrl   = spyOn(s3Lib, "presignUrl").mockImplementation((key: string) => `https://cdn.example.com/${key}`);
const mockToWebp       = spyOn(imageLib, "toWebp").mockImplementation(async (buf: Buffer) => buf);

const PREFIX = `sigrt-${Date.now()}`;
const URL_PATH = "/api/app/me/signature";
let tokenA: string;
let tokenB: string;
let userA: string;
let userB: string;

async function createOwner(suffix: string) {
    const position = await prisma.position.findUniqueOrThrow({ where: { slug: "staff" } });
    const email = `${PREFIX}-${suffix}@example.com`;
    const account = await prisma.account.create({
        data: { email, password: "dummy", status: "ACTIVE", position_id: position.id },
    });
    const user = await prisma.user.create({ data: { account_id: account.id, first_name: "Sig", last_name: suffix } });
    const token = await encryptAccess({ sub: account.id, role: "staff", perms: [], is_system: false, email });
    return { token, userId: user.id };
}

function upload(token: string, file?: File | string) {
    const form = new FormData();
    if (file !== undefined) form.append("file", file);
    return app.request(URL_PATH, { method: "POST", headers: { Authorization: `Bearer ${token}` }, body: form });
}

function png(bytes = 16, type = "image/png") {
    return new File([new Uint8Array(bytes)], "ttd.png", { type });
}

beforeAll(async () => {
    ({ token: tokenA, userId: userA } = await createOwner("a"));
    ({ token: tokenB, userId: userB } = await createOwner("b"));
});

beforeEach(async () => {
    await prisma.userSignature.deleteMany({ where: { user_id: { in: [userA, userB] } } });
});

afterAll(async () => {
    await prisma.account.deleteMany({ where: { email: { startsWith: PREFIX } } });
    mockPutObject.mockRestore();
    mockDeleteObject.mockRestore();
    mockPresignUrl.mockRestore();
    mockToWebp.mockRestore();
});

describe("auth", () => {
    test("401 without token", async () => {
        const res = await app.request(URL_PATH);
        expect(res.status).toBe(401);
    });
});

describe("GET /api/app/me/signature", () => {
    test("200 with null when no active signature", async () => {
        const res = await app.request(URL_PATH, { headers: { Authorization: `Bearer ${tokenA}` } });
        expect(res.status).toBe(200);
        const body = (await res.json()) as { data: unknown };
        expect(body.data).toBeNull();
    });
});

describe("POST /api/app/me/signature", () => {
    test("201 returns the active signature", async () => {
        const res = await upload(tokenA, png());
        expect(res.status).toBe(201);
        const body = (await res.json()) as { data: { id: string; url: string; created_at: string } };
        expect(body.data.url).toContain("signatures/");
        expect(typeof body.data.id).toBe("string");

        const get = await app.request(URL_PATH, { headers: { Authorization: `Bearer ${tokenA}` } });
        const getBody = (await get.json()) as { data: { id: string } };
        expect(getBody.data.id).toBe(body.data.id);
    });

    test("422 when the file field is missing", async () => {
        expect((await upload(tokenA)).status).toBe(422);
    });

    test("422 when the file field is not a file", async () => {
        expect((await upload(tokenA, "not-a-file")).status).toBe(422);
    });

    test("422 for an unsupported MIME type", async () => {
        expect((await upload(tokenA, png(16, "image/gif"))).status).toBe(422);
    });

    test("413 for a file larger than 2 MB", async () => {
        expect((await upload(tokenA, png(2 * 1024 * 1024 + 1))).status).toBe(413);
    });

    test("413 when the multipart body exceeds 3 MB", async () => {
        expect((await upload(tokenA, png(3 * 1024 * 1024 + 1))).status).toBe(413);
    });
});

describe("DELETE /api/app/me/signature", () => {
    test("200 deactivates; GET then returns null", async () => {
        await upload(tokenA, png());
        const res = await app.request(URL_PATH, { method: "DELETE", headers: { Authorization: `Bearer ${tokenA}` } });
        expect(res.status).toBe(200);

        const get = await app.request(URL_PATH, { headers: { Authorization: `Bearer ${tokenA}` } });
        expect(((await get.json()) as { data: unknown }).data).toBeNull();
        expect(await prisma.userSignature.count({ where: { user_id: userA } })).toBe(1);
    });

    test("404 when there is no active signature", async () => {
        const res = await app.request(URL_PATH, { method: "DELETE", headers: { Authorization: `Bearer ${tokenA}` } });
        expect(res.status).toBe(404);
    });
});

describe("account isolation", () => {
    test("user B cannot see or delete user A's signature", async () => {
        await upload(tokenA, png());

        const getB = await app.request(URL_PATH, { headers: { Authorization: `Bearer ${tokenB}` } });
        expect(((await getB.json()) as { data: unknown }).data).toBeNull();

        const delB = await app.request(URL_PATH, { method: "DELETE", headers: { Authorization: `Bearer ${tokenB}` } });
        expect(delB.status).toBe(404);

        expect(await prisma.userSignature.count({ where: { user_id: userA, deactivated_at: null } })).toBe(1);
    });
});
```

- [ ] **Step 2: Write the hardDelete regression** — in `apps/api/src/test/user/user.service.test.ts` change line 1 to `import { describe, test, expect, beforeAll, afterAll, spyOn } from "bun:test";`, add `import * as s3Lib from "../../lib/s3.js";` after the `UserService` import, then add inside `describe("hardDelete", ...)` (with the fallback branch of Task 1, Step 6's drift check also covers the manual index):

```ts
  test("cascades user_signatures and leaves S3 objects untouched", async () => {
    const deleteSpy = spyOn(s3Lib, "deleteObject").mockImplementation(async () => {});
    try {
      const acc = await createAccount(`${PREFIX}-hard-sig@t.com`, regularPosId);
      const user = await prisma.user.findUniqueOrThrow({ where: { account_id: acc.id } });
      await prisma.userSignature.create({
        data: { user_id: user.id, file_key: `signatures/${acc.id}/old.webp`, deactivated_at: new Date() },
      });
      await prisma.userSignature.create({
        data: { user_id: user.id, file_key: `signatures/${acc.id}/active.webp` },
      });
      await prisma.account.update({ where: { id: acc.id }, data: { status: "SUSPENDED" } });

      await UserService.hardDelete(acc.id);

      expect(await prisma.userSignature.count({ where: { user_id: user.id } })).toBe(0);
      expect(deleteSpy).not.toHaveBeenCalled();
    } finally {
      deleteSpy.mockRestore();
    }
  });
```

- [ ] **Step 3: Run tests to verify the route tests fail**

```bash
NODE_ENV=test bun test --serial --timeout 60000 src/test/me/signature/signature.route.test.ts src/test/user/user.service.test.ts
```
Expected: route tests FAIL (404 from unmounted path for GET/POST/DELETE, so `200/201/422/413` assertions fail; the 401 test may already pass). The hardDelete regression PASSES already (cascade landed in Task 1) — it is a regression guard, record that.

- [ ] **Step 4: Implement the controller** — `apps/api/src/modules/application/me/signature/signature.controller.ts`

```ts
import type { Context } from "hono";
import { sendSuccess } from "../../../../lib/api.response.js";
import { ValidationError } from "../../../../lib/errors.js";
import { logActivity } from "../../../../lib/activity-logger.js";
import { resolveUserId } from "../me.shared.js";
import { getAccountId } from "../me.controller.js";
import * as signatureService from "./signature.service.js";

export async function getSignatureHandler(c: Context) {
    const userId = await resolveUserId(getAccountId(c));
    const data = await signatureService.getSignature(userId);
    return sendSuccess(c, data, 200);
}

export async function uploadSignatureHandler(c: Context) {
    const accountId = getAccountId(c);
    const body = await c.req.parseBody();
    const file = body["file"];
    if (!(file instanceof File)) throw new ValidationError("File tanda tangan wajib diisi");
    const userId = await resolveUserId(accountId);
    const data = await signatureService.uploadSignature({ accountId, userId }, file);
    await logActivity(c, "UPDATE", "Uploaded signature");
    return sendSuccess(c, data, 201);
}

export async function deleteSignatureHandler(c: Context) {
    const userId = await resolveUserId(getAccountId(c));
    const data = await signatureService.deleteSignature(userId);
    await logActivity(c, "DELETE", "Deleted signature");
    return sendSuccess(c, data, 200);
}
```

- [ ] **Step 5: Implement the route** — `apps/api/src/modules/application/me/signature/signature.route.ts`

```ts
import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { PayloadTooLargeError } from "../../../../lib/errors.js";
import {
    getSignatureHandler,
    uploadSignatureHandler,
    deleteSignatureHandler,
} from "./signature.controller.js";

const signatureRoute = new Hono();

signatureRoute.get("/", getSignatureHandler);
signatureRoute.post(
    "/",
    bodyLimit({
        maxSize: 3 * 1024 * 1024,
        onError: () => { throw new PayloadTooLargeError("Ukuran multipart tanda tangan melebihi batas"); },
    }),
    uploadSignatureHandler,
);
signatureRoute.delete("/", deleteSignatureHandler);

export default signatureRoute;
```

- [ ] **Step 6: Mount it** — `apps/api/src/modules/application/me/me.route.ts`

Add the import next to the address import:
```ts
import addressRoute from "./address/address.route.js";
import signatureRoute from "./signature/signature.route.js";
```
Add the mount after `meRoute.route("/addresses", addressRoute);`:
```ts
meRoute.route("/addresses", addressRoute);
meRoute.route("/signature", signatureRoute);
```

- [ ] **Step 7: Run tests to verify they pass**

```bash
NODE_ENV=test bun test --serial --timeout 60000 src/test/me/signature src/test/user/user.service.test.ts src/test/me/me.route.test.ts
```
Expected: all pass (existing `/me` route tests unchanged).

- [ ] **Step 8: Gate**

```bash
bun run gate
```
Expected: conventions + arch + typecheck exit 0.

- [ ] **Step 9: Commit**

```bash
git add apps/api/src/modules/application/me/signature apps/api/src/modules/application/me/me.route.ts apps/api/src/test/me/signature/signature.route.test.ts apps/api/src/test/user/user.service.test.ts
git commit -m "feat(me): expose /me/signature endpoints"
```

---

### TASK 5: Backend security + code review closure

**REQUIRED SKILL:** `backend-security-review`, `backend-code-review`

**Owner / boundary:** BE track reviewer (fresh agent or controller). Read-only except fixes to Task 3/4 files.

**Verification:** both reviews recorded in the Evidence Log with findings and dispositions; any fix re-runs Task 4 Step 7 command → pass.

- [ ] **Step 1:** Run `backend-security-review` over `apps/api/src/modules/application/me/signature/**` and the migration. Must explicitly check: no client-supplied IDs (IDOR), MIME + size + sharp re-encode, bodyLimit, presigned GET only, no S3 key leak beyond the presigned URL, activity log on mutations.
- [ ] **Step 2:** Run `backend-code-review` on the same diff (`git diff <contract-commit>..HEAD -- apps/api`).
- [ ] **Step 3:** Fix confirmed findings with a failing test first where behavior changes; re-run Task 4 Step 7 + `bun run gate`.
- [ ] **Step 4:** Release the test DB slot in the Evidence Log (confirm no `bun test` processes remain: `pgrep -fl "bun test"` → empty).
- [ ] **Step 5: Commit** fixes (if any): `git commit -m "fix(me): address signature backend review findings"`.

---

### TASK 6: Frontend service

**REQUIRED SKILL:** `frontend-dev-flow`, `frontend-schema-dto`, `frontend-service`, `frontend-type-safety`, `frontend-testing`, `test-driven-development`

**Owner / boundary:** FE track. Files: `apps/web/src/features/me/signature/signature.service.ts`, `apps/web/src/test/me/signature/signature.service.test.ts`. Working dir: `apps/web`. No DB slot.

**Verification:** `bunx vitest run --config vitest.logic.config.ts src/test/me/signature/signature.service.test.ts` → pass.

- [ ] **Step 1: Write the failing test** — `apps/web/src/test/me/signature/signature.service.test.ts`

```ts
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/api", () => ({ apiFetch: vi.fn() }));

import { apiFetch } from "@/lib/api";
import * as signatureService from "@/features/me/signature/signature.service";

const apiFetchMock = vi.mocked(apiFetch);
const wire = {
    id: "7f1c2a9e-4b7d-4f6a-9a51-0c3e2d1b8f00",
    url: "https://cdn.example.com/signatures/acc/uuid.webp",
    created_at: "2026-10-13T08:00:00.000Z",
};

afterEach(() => apiFetchMock.mockReset());

describe("signatureService", () => {
    it("getSignature reads /me/signature and parses dates", async () => {
        apiFetchMock.mockResolvedValueOnce(wire);
        const result = await signatureService.getSignature();
        expect(apiFetchMock).toHaveBeenCalledWith("/me/signature");
        expect(result?.created_at).toBeInstanceOf(Date);
        expect(result?.id).toBe(wire.id);
    });

    it("getSignature returns null when there is no active signature", async () => {
        apiFetchMock.mockResolvedValueOnce(null);
        await expect(signatureService.getSignature()).resolves.toBeNull();
    });

    it("getSignature rejects a malformed response", async () => {
        apiFetchMock.mockResolvedValueOnce({ ...wire, id: "abc" });
        await expect(signatureService.getSignature()).rejects.toThrow();
    });

    it("uploadSignature POSTs multipart with the file field", async () => {
        apiFetchMock.mockResolvedValueOnce(wire);
        const file = new File(["x"], "ttd.png", { type: "image/png" });
        const result = await signatureService.uploadSignature(file);

        const [path, options] = apiFetchMock.mock.calls[0]!;
        expect(path).toBe("/me/signature");
        expect(options?.method).toBe("POST");
        expect(options?.formData?.get("file")).toBe(file);
        expect(result.created_at).toBeInstanceOf(Date);
    });

    it("deleteSignature sends DELETE", async () => {
        apiFetchMock.mockResolvedValueOnce({ ok: true });
        await signatureService.deleteSignature();
        expect(apiFetchMock).toHaveBeenCalledWith("/me/signature", { method: "DELETE" });
    });
});
```

- [ ] **Step 2: Run to verify it fails**

```bash
bunx vitest run --config vitest.logic.config.ts src/test/me/signature/signature.service.test.ts
```
Expected: FAIL — cannot resolve `@/features/me/signature/signature.service`.

- [ ] **Step 3: Implement** — `apps/web/src/features/me/signature/signature.service.ts`

```ts
import { apiFetch } from "@/lib/api";
import { ResponseSignatureSchema } from "@erp/shared/me/signature/signature.schema";
import type { ResponseSignatureDTO } from "@erp/shared/me/signature/signature.schema";

const BASE = "/me/signature";

export const getSignature = (): Promise<ResponseSignatureDTO | null> =>
    apiFetch<unknown>(BASE).then((response) => ResponseSignatureSchema.nullable().parse(response));

export const uploadSignature = (file: File): Promise<ResponseSignatureDTO> => {
    const formData = new FormData();
    formData.append("file", file);
    return apiFetch<unknown>(BASE, { method: "POST", formData })
        .then((response) => ResponseSignatureSchema.parse(response));
};

export const deleteSignature = async (): Promise<void> => {
    await apiFetch<void>(BASE, { method: "DELETE" });
};
```

- [ ] **Step 4: Run to verify it passes**

```bash
bunx vitest run --config vitest.logic.config.ts src/test/me/signature/signature.service.test.ts
```
Expected: 5 pass.

- [ ] **Step 5: Commit**

```bash
git add apps/web/src/features/me/signature/signature.service.ts apps/web/src/test/me/signature/signature.service.test.ts
git commit -m "feat(web): add signature service"
```

---

### TASK 7: Frontend queries and hooks (incl. expired-URL recovery)

**REQUIRED SKILL:** `frontend-query-hooks`, `frontend-type-safety`, `frontend-testing`, `test-driven-development`

**Owner / boundary:** FE track. Files: `signature.queries.ts`, `use.signature.ts`, `apps/web/src/test/me/signature/use.signature.test.tsx`. Working dir: `apps/web`.

**Verification:** `bunx vitest run --config vitest.logic.config.ts src/test/me/signature` → all pass.

- [ ] **Step 1: Write the failing tests** — `apps/web/src/test/me/signature/use.signature.test.tsx`

```tsx
/** @vitest-environment jsdom */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Provider as JotaiProvider } from "jotai";
import { createStore } from "jotai/vanilla";
import type { ReactNode } from "react";

const getSignatureMock = vi.fn();
const uploadSignatureMock = vi.fn();
const deleteSignatureMock = vi.fn();
vi.mock("@/features/me/signature/signature.service", () => ({
    getSignature: (...a: unknown[]) => getSignatureMock(...a),
    uploadSignature: (...a: unknown[]) => uploadSignatureMock(...a),
    deleteSignature: (...a: unknown[]) => deleteSignatureMock(...a),
}));

import {
    nextImageErrorAction,
    useFormSignature,
    useSignature,
    useSignatureImageRetry,
} from "@/features/me/signature/use.signature";
import { signatureQueries, SIGNATURE_STALE_TIME_MS } from "@/features/me/signature/signature.queries";
import { notificationAtom } from "@/shared/store";

const SIG = { id: "sig-1", url: "https://cdn.example.com/a.webp", created_at: new Date() };

let client: QueryClient;
let store: ReturnType<typeof createStore>;
function wrapper({ children }: { children: ReactNode }) {
    return <JotaiProvider store={store}><QueryClientProvider client={client}>{children}</QueryClientProvider></JotaiProvider>;
}

beforeEach(() => {
    client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
    store = createStore();
    getSignatureMock.mockResolvedValue(SIG);
});
afterEach(() => { vi.clearAllMocks(); client.clear(); });

describe("signatureQueries", () => {
    it("uses the ['me','signature'] key and a stale time below the 60-minute presign TTL", () => {
        const options = signatureQueries.detail();
        expect(options.queryKey).toEqual(["me", "signature"]);
        expect(options.staleTime).toBe(SIGNATURE_STALE_TIME_MS);
        expect(SIGNATURE_STALE_TIME_MS).toBeLessThan(60 * 60 * 1000);
    });
});

describe("useSignature", () => {
    it("loads the active signature", async () => {
        const { result } = renderHook(() => useSignature(), { wrapper });
        await waitFor(() => expect(result.current.data).toEqual(SIG));
    });
});

describe("useFormSignature", () => {
    it("upload invalidates ['me','signature'] and notifies", async () => {
        uploadSignatureMock.mockResolvedValueOnce(SIG);
        const invalidate = vi.spyOn(client, "invalidateQueries");
        const { result } = renderHook(() => useFormSignature(), { wrapper });

        const file = new File(["x"], "ttd.png", { type: "image/png" });
        await act(() => result.current.uploadSignature.mutateAsync(file));

        expect(uploadSignatureMock).toHaveBeenCalledWith(file);
        expect(invalidate).toHaveBeenCalledWith({ queryKey: ["me", "signature"] });
        expect(store.get(notificationAtom)).toMatchObject({ title: "Upload Tanda Tangan" });
    });

    it("delete invalidates ['me','signature'] and notifies", async () => {
        deleteSignatureMock.mockResolvedValueOnce(undefined);
        const invalidate = vi.spyOn(client, "invalidateQueries");
        const { result } = renderHook(() => useFormSignature(), { wrapper });

        await act(() => result.current.deleteSignature.mutateAsync());

        expect(invalidate).toHaveBeenCalledWith({ queryKey: ["me", "signature"] });
        expect(store.get(notificationAtom)).toMatchObject({ title: "Hapus Tanda Tangan" });
    });
});

describe("nextImageErrorAction", () => {
    it("refetches the first time a signature id fails", () => {
        expect(nextImageErrorAction(null, "sig-1")).toBe("refetch");
    });
    it("fails when the same signature id fails again", () => {
        expect(nextImageErrorAction("sig-1", "sig-1")).toBe("fail");
    });
    it("refetches again for a different signature id", () => {
        expect(nextImageErrorAction("sig-1", "sig-2")).toBe("refetch");
    });
});

describe("useSignatureImageRetry", () => {
    it("refetches once per signature id, then reports failure", () => {
        const refetch = vi.fn();
        const { result } = renderHook(() => useSignatureImageRetry("sig-1", refetch));

        act(() => result.current.onImageError());
        expect(refetch).toHaveBeenCalledTimes(1);
        expect(result.current.imageFailed).toBe(false);

        act(() => result.current.onImageError());
        expect(refetch).toHaveBeenCalledTimes(1);
        expect(result.current.imageFailed).toBe(true);
    });

    it("manual reset clears the failure and allows one more automatic retry", () => {
        const refetch = vi.fn();
        const { result } = renderHook(() => useSignatureImageRetry("sig-1", refetch));

        act(() => result.current.onImageError());
        act(() => result.current.onImageError());
        act(() => result.current.resetImageRetry());
        expect(result.current.imageFailed).toBe(false);

        act(() => result.current.onImageError());
        expect(refetch).toHaveBeenCalledTimes(2);
    });

    it("clears the failure when the signature id changes (new upload)", () => {
        const refetch = vi.fn();
        const { result, rerender } = renderHook(({ id }) => useSignatureImageRetry(id, refetch), {
            initialProps: { id: "sig-1" as string | undefined },
        });
        act(() => result.current.onImageError());
        act(() => result.current.onImageError());
        expect(result.current.imageFailed).toBe(true);

        rerender({ id: "sig-2" });
        expect(result.current.imageFailed).toBe(false);
    });
});
```

- [ ] **Step 2: Run to verify they fail**

```bash
bunx vitest run --config vitest.logic.config.ts src/test/me/signature/use.signature.test.tsx
```
Expected: FAIL — cannot resolve `@/features/me/signature/use.signature`.

- [ ] **Step 3: Implement queries** — `apps/web/src/features/me/signature/signature.queries.ts`

```ts
import { queryOptions } from "@tanstack/react-query";
import * as signatureService from "./signature.service";

// Below the 60-minute presigned URL TTL (S3_PRESIGNED_TTL_SEC) so a remount gets a fresh URL.
export const SIGNATURE_STALE_TIME_MS = 30 * 60 * 1000;

export const signatureQueries = {
    all: ["me", "signature"] as const,
    detail: () =>
        queryOptions({
            queryKey: ["me", "signature"] as const,
            queryFn: () => signatureService.getSignature(),
            staleTime: SIGNATURE_STALE_TIME_MS,
        }),
};
```

- [ ] **Step 4: Implement hooks** — `apps/web/src/features/me/signature/use.signature.ts`

```ts
import { useCallback, useEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useSetAtom } from "jotai";
import * as signatureService from "./signature.service";
import { signatureQueries } from "./signature.queries";
import { errorAtom, notificationAtom } from "@/shared/store";
import { ApiClientError } from "@/lib/api";
import type { ResponseSignatureDTO } from "@erp/shared/me/signature/signature.schema";

export function useSignature() {
    return useQuery(signatureQueries.detail());
}

export function useFormSignature() {
    const setErr = useSetAtom(errorAtom);
    const setNotif = useSetAtom(notificationAtom);
    const queryClient = useQueryClient();

    const uploadSignature = useMutation<ResponseSignatureDTO, ApiClientError, File>({
        mutationFn: (file) => signatureService.uploadSignature(file),
        onSuccess: () => {
            setNotif({ title: "Upload Tanda Tangan", message: "Berhasil menyimpan tanda tangan" });
            queryClient.invalidateQueries({ queryKey: signatureQueries.all });
        },
        onError: (err) => setErr({ message: err.message }),
    });

    const deleteSignature = useMutation<void, ApiClientError, void>({
        mutationFn: () => signatureService.deleteSignature(),
        onSuccess: () => {
            setNotif({ title: "Hapus Tanda Tangan", message: "Berhasil menghapus tanda tangan" });
            queryClient.invalidateQueries({ queryKey: signatureQueries.all });
        },
        onError: (err) => setErr({ message: err.message }),
    });

    return { uploadSignature, deleteSignature };
}

/**
 * Guard keyed by signature id, not URL: every refetch yields a new presigned URL,
 * so a per-URL guard would retry forever when S3 is unreachable.
 */
export function nextImageErrorAction(
    retriedId: string | null,
    currentId: string,
): "refetch" | "fail" {
    return retriedId === currentId ? "fail" : "refetch";
}

export function useSignatureImageRetry(
    signatureId: string | undefined,
    refetch: () => unknown,
) {
    const retriedIdRef = useRef<string | null>(null);
    const [imageFailed, setImageFailed] = useState(false);

    useEffect(() => {
        setImageFailed(false);
    }, [signatureId]);

    const onImageError = useCallback(() => {
        if (!signatureId) return;
        if (nextImageErrorAction(retriedIdRef.current, signatureId) === "refetch") {
            retriedIdRef.current = signatureId;
            void refetch();
            return;
        }
        setImageFailed(true);
    }, [signatureId, refetch]);

    const resetImageRetry = useCallback(() => {
        retriedIdRef.current = null;
        setImageFailed(false);
    }, []);

    return { imageFailed, onImageError, resetImageRetry };
}
```

- [ ] **Step 5: Run to verify they pass**

```bash
bunx vitest run --config vitest.logic.config.ts src/test/me/signature
```
Expected: all pass (service + hooks).

- [ ] **Step 6: Commit**

```bash
git add apps/web/src/features/me/signature/signature.queries.ts apps/web/src/features/me/signature/use.signature.ts apps/web/src/test/me/signature/use.signature.test.tsx
git commit -m "feat(web): add signature queries and hooks with expired-url recovery"
```

---

### TASK 8: Frontend UI — `SignatureCard` on `/me`

**REQUIRED SKILL:** `frontend-ui-design`, `frontend-type-safety` (read `docs/DESIGN.md` first; provisional baseline = `apps/web/src/styles.css` + `frontend-ui-design`)

**Owner / boundary:** FE track. Files: `apps/web/src/features/me/signature/components/signature-card.tsx` (new), `apps/web/src/features/me/components/index.tsx` (import + one render line). Do NOT touch `apps/web/src/app/(application)/me/index.tsx` (no loader prefetch).

**Testing scope:** presentation — browser/visual evidence, no component unit test (testing-policy).

**Verification:** `bun run typecheck` → exit 0; browser evidence (Step 4) recorded with screenshots.

- [ ] **Step 1: Implement the card** — `apps/web/src/features/me/signature/components/signature-card.tsx`

```tsx
import { useRef } from "react";
import type { ChangeEvent } from "react";
import { useSetAtom } from "jotai";
import { Loader2, PenLine, RefreshCw, Trash2, Upload } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { ConfirmDialog } from "@/components/ui/dialog/dialog.confirm";
import { errorAtom } from "@/shared/store";
import { useFormSignature, useSignature, useSignatureImageRetry } from "../use.signature";

const ACCEPTED_TYPES = ["image/png", "image/jpeg", "image/webp"];
const MAX_BYTES = 2 * 1024 * 1024;

export function SignatureCard() {
    const { data: signature, isLoading, isError, refetch, isFetching } = useSignature();
    const { uploadSignature, deleteSignature } = useFormSignature();
    const { imageFailed, onImageError, resetImageRetry } = useSignatureImageRetry(signature?.id, refetch);
    const setErr = useSetAtom(errorAtom);
    const inputRef = useRef<HTMLInputElement>(null);

    const busy = uploadSignature.isPending || deleteSignature.isPending;

    const handleFile = (event: ChangeEvent<HTMLInputElement>) => {
        const file = event.target.files?.[0];
        event.target.value = "";
        if (!file) return;
        if (!ACCEPTED_TYPES.includes(file.type)) {
            setErr({ message: "Format tanda tangan harus PNG, JPEG, atau WebP" });
            return;
        }
        if (file.size > MAX_BYTES) {
            setErr({ message: "Ukuran tanda tangan maksimal 2 MB" });
            return;
        }
        uploadSignature.mutate(file);
    };

    const reload = () => {
        resetImageRetry();
        void refetch();
    };

    const pickFile = () => inputRef.current?.click();

    return (
        <Card className="border-border rounded-md shadow-none">
            <CardHeader className="flex flex-row items-center gap-3">
                <div className="p-2.5 bg-primary/10 rounded-md">
                    <PenLine className="w-5 h-5 text-primary" />
                </div>
                <CardTitle className="text-base font-bold text-foreground">Tanda Tangan</CardTitle>
            </CardHeader>
            <CardContent className="flex flex-col gap-4">
                <input
                    ref={inputRef}
                    type="file"
                    className="hidden"
                    accept={ACCEPTED_TYPES.join(",")}
                    onChange={handleFile}
                    aria-label="Pilih file tanda tangan"
                />

                {isLoading ? (
                    <Skeleton className="h-32 w-full rounded-md" />
                ) : isError || imageFailed ? (
                    <div className="flex h-32 flex-col items-center justify-center gap-2 rounded-md border border-dashed border-border text-center">
                        <p className="text-sm text-muted-foreground">Tanda tangan gagal dimuat</p>
                        <Button variant="outline" size="sm" type="button" onClick={reload} disabled={isFetching}>
                            <RefreshCw className={`mr-2 h-4 w-4 ${isFetching ? "animate-spin" : ""}`} />
                            Muat ulang
                        </Button>
                    </div>
                ) : signature ? (
                    // White "paper" background on purpose: dark ink must stay visible in dark mode.
                    <div className="flex h-32 items-center justify-center rounded-md border border-dashed border-border bg-white p-3">
                        <img
                            src={signature.url}
                            alt="Tanda tangan"
                            onError={onImageError}
                            className="max-h-full max-w-full object-contain"
                        />
                    </div>
                ) : (
                    <div className="flex h-32 flex-col items-center justify-center gap-1 rounded-md border border-dashed border-border text-center">
                        <p className="text-sm text-muted-foreground">Belum ada tanda tangan</p>
                        <p className="text-[10px] text-muted-foreground">PNG transparan disarankan, maks 2 MB</p>
                    </div>
                )}

                {!isLoading && !isError && (
                    <div className="flex flex-wrap justify-center gap-2">
                        <Button variant="outline" size="sm" type="button" onClick={pickFile} disabled={busy}>
                            {uploadSignature.isPending ? (
                                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                            ) : (
                                <Upload className="mr-2 h-4 w-4" />
                            )}
                            {signature ? "Ganti" : "Upload"}
                        </Button>
                        {signature && (
                            <ConfirmDialog
                                trigger={
                                    <Button
                                        variant="ghost"
                                        size="sm"
                                        type="button"
                                        disabled={busy}
                                        className="text-destructive hover:bg-destructive/10 hover:text-destructive font-bold"
                                    >
                                        <Trash2 className="mr-2 h-4 w-4" />
                                        Hapus
                                    </Button>
                                }
                                title="Hapus tanda tangan?"
                                description="Tanda tangan aktif akan dinonaktifkan. Anda dapat mengunggah tanda tangan baru kapan saja."
                                confirmLabel="Hapus"
                                variant="destructive"
                                isPending={deleteSignature.isPending}
                                onConfirm={() => deleteSignature.mutateAsync()}
                            />
                        )}
                    </div>
                )}
            </CardContent>
        </Card>
    );
}
```

- [ ] **Step 2: Render it on `/me`** — `apps/web/src/features/me/components/index.tsx`

Add the import after `import { useMe, useFormMe } from "../use.me";`:
```tsx
import { SignatureCard } from "../signature/components/signature-card";
```
Insert `<SignatureCard />` between the photo card and the password card in the right column. Locate the end of the photo card (the `Hapus Foto` button block):
```tsx
                                    Hapus Foto
                                </Button>
                            )}
                        </CardContent>
                    </Card>

                    <SignatureCard />

                    <Card className="border-border rounded-md shadow-none">
```
(Only the `<SignatureCard />` line and one blank line are new.)

- [ ] **Step 3: Typecheck + conventions**

```bash
bun run check
```
Expected: exit 0.

- [ ] **Step 4: Browser verification** (`webapp-testing` or the `run` skill; API + web dev servers with a test S3 bucket or MinIO)

Record a screenshot and one-line result for each in the Evidence Log:
1. Empty state: "Belum ada tanda tangan" + **Upload**.
2. Upload transparent PNG → preview renders on white, button becomes **Ganti**, success toast.
3. Replace with another file → preview changes.
4. Client-side reject: GIF and a 3 MB file → error toast, no network POST.
5. **Hapus** → confirm dialog → empty state returns.
6. `GET /me/signature` forced to fail (DevTools request blocking or `page.route` → 500): card shows "Tanda tangan gagal dimuat" + **Muat ulang**; profile, photo, and password cards still render.
7. Broken image URL (block the S3 host): exactly one extra `GET /me/signature`, then the error state; **Muat ulang** triggers a refetch.
8. Keyboard: Tab reaches Upload/Ganti/Hapus and the dialog buttons; visible focus ring; Esc closes the dialog.
9. Responsive at 375 px and ≥1280 px; dark mode keeps the signature readable (white paper area).

- [ ] **Step 5: Commit**

```bash
git add apps/web/src/features/me/signature/components/signature-card.tsx apps/web/src/features/me/components/index.tsx
git commit -m "feat(web): add signature card to profile page"
```

---

### TASK 9: Frontend security + code review closure

**REQUIRED SKILL:** `frontend-security-review`, `frontend-code-review`

**Owner / boundary:** FE track reviewer. Read-only except fixes to Task 6–8 files.

**Verification:** reviews recorded; after any fix `cd apps/web && bun run gate` → exit 0.

- [ ] **Step 1:** `frontend-security-review` on `apps/web/src/features/me/signature/**`: no token/URL persistence beyond React Query memory, `<img src>` only from the parsed contract, no `dangerouslySetInnerHTML`, no new `VITE_` vars.
- [ ] **Step 2:** `frontend-code-review` on `git diff <contract-commit>..HEAD -- apps/web`.
- [ ] **Step 3:** Fix confirmed findings (failing hook/service test first when logic changes); run `bun run gate`.
- [ ] **Step 4: Commit** fixes (if any): `git commit -m "fix(web): address signature frontend review findings"`.

---

### TASK 10: Integration review and fresh gates

**REQUIRED SKILL:** `requesting-code-review`, `verification-before-completion`

**Owner / boundary:** controller. Requires Task 5 and Task 9 closed. Acquire the test DB slot.

**Verification:** every command below exits 0 on the final commit; results recorded with the commit hash.

- [ ] **Step 1: Fresh gates** (serialize; memory-heavy)

```bash
cd packages/shared && bun run gate
cd ../../apps/api && bun run gate && bun run test
cd ../web && bun run gate && bun run test:ui
```
Expected: all exit 0. Record pass/fail counts.

- [ ] **Step 2: Acceptance check** — map spec §9 criteria 1–8 to evidence (test name or screenshot) in the Evidence Log.
- [ ] **Step 3: Whole-branch review** via `requesting-code-review` over `git diff main...HEAD`.
- [ ] **Step 4:** Resolve findings, re-run only affected checks, release the test DB slot, then hand off to `finishing-a-development-branch`.

---

## Evidence Log

| Task | Owner | Commit | Command | Result | Notes |
|------|-------|--------|---------|--------|-------|
| — | — | — | — | — | Filled during execution |

Test DB slot: owner `—`, target `—`, released `—`.
