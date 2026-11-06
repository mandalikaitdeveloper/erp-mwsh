# Errors and Request Validation — `errors.ts`, `errorHandler`, `validator.ts`, `prisma-errors.ts`

Rules: E01–E05, H02, H03, H05 in `rules.md`.

## `src/lib/errors.ts` — the error types

```ts
export class AppError extends Error {
    public readonly statusCode: number;
    public readonly code: string;
    constructor(message: string, statusCode: number, code: string) { /* sets prototype */ }
}

export class NotFoundError extends AppError { constructor(message = "Resource not found", code = "NOT_FOUND") { super(message, 404, code); } }
export class BadRequestError extends AppError { /* 400 BAD_REQUEST */ }
export class UnauthorizedError extends AppError { /* 401 UNAUTHORIZED */ }
export class ForbiddenError extends AppError { /* 403 FORBIDDEN */ }
export class ValidationError extends AppError { details?: unknown; /* 422 (or the given status) VALIDATION_ERROR */ }
export class ConflictError extends AppError { /* 409 CONFLICT */ }
export class TooManyRequestsError extends AppError { /* 429 TOO_MANY_REQUESTS */ }
export class StorageError extends AppError { /* 502 STORAGE_ERROR */ }
export class PayloadTooLargeError extends AppError { /* 413 PAYLOAD_TOO_LARGE */ }
export class ImageProcessError extends AppError { /* 500 IMAGE_PROCESS_ERROR */ }
export class ServiceUnavailableError extends AppError { retryAfterSeconds?: number; /* 503 SERVICE_UNAVAILABLE */ }
```

- Throw the subclass that matches the status, with an Indonesian message and a specific code when
  the frontend must react: `new ConflictError("Idempotency key sudah dipakai untuk payload lain", "IDEMPOTENCY_CONFLICT")`.
- Codes are `UPPER_SNAKE`, prefixed by the area when shared names would clash
  (`STOCK_DOCUMENT_NOT_FOUND`, `PURCHASE_PO_CANDIDATE_LOCK_TIMEOUT`).
- Keep repeated errors in module-private factories: `const documentNotFound = () => new NotFoundError(…, "STOCK_DOCUMENT_NOT_FOUND")`.
- Add a new subclass only for a new HTTP status that several modules need. A new business case is
  a new `code`, not a new class.

### No placeholder routes

The contract lock (`docs/ai-development-flow.md` §6.2) registers no placeholder route. A route
exists only with its real handler, `validate(...)`, and `requirePerm(...)`. Never throw a
hand-made 501 to reserve a path.

## `src/middleware/error.handler.ts` — the only renderer

`app.onError(errorHandler)` turns every thrown value into the error envelope:

| Thrown | Response |
|---|---|
| `ValidationError` | `{ success: false, error: "ValidationError", message, code, details?, requestId }` with its status |
| Other `AppError` | `{ success: false, error: <class name>, message, code, requestId }`; `Retry-After` for `ServiceUnavailableError` with seconds |
| Hono `HTTPException` (for example the 503 of `/health`, `timeout`) | `{ success: false, error: "HttpException", message, code: "HTTP_EXCEPTION", requestId }` |
| Anything else | Logged once (`Unhandled Exception`, stack outside production); `500 { error: "InternalServerError", message: "Internal Server Error", code: "INTERNAL_SERVER_ERROR" }` |

Unknown paths return `404 NOT_FOUND` from `app.notFound`. Never catch an error in a controller
only to format it (E04). Never throw a 500 by hand.

## `src/lib/validator.ts` — the only input boundary

```ts
export function validate<T>(target: "json" | "query" | "param", schema: ZodSchema<T>, statusCode = 422);
export function getValidated<T>(c: Context, target: "json" | "query" | "param"): T;
export const hasPerm = (c: Context, perm: string): boolean;   // is_system → true; else perms.includes(perm)
```

- `validate` runs `schema.safeParse(value)` in Hono's validator and throws
  `new ValidationError("Validasi gagal", result.error.issues, statusCode)`. The `details` are the
  zod issues (path, code, message). The frontend maps them to form fields.
- Pass a status other than 422 only when the module contract says so.
- Take status codes from the status table in `rules/api.md`. It overrides
  `apps/api/docs/ERROR_HANDLING.md` when the two disagree (L084).
- Malformed JSON never reaches the handler: Hono's validator throws an `HTTPException` (400)
  before `safeParse`, and `errorHandler` renders it with code `HTTP_EXCEPTION`.
- `getValidated<T>` returns the parsed value. The generic must be the DTO of the same schema.

## `src/lib/prisma-errors.ts` — constraint mapping helpers (E03)

| Helper | Prisma code | Typical mapping |
|---|---|---|
| `isPrismaUniqueError(err)` | P2002 | 400 "… sudah digunakan" (project standard) |
| `isPrismaUniqueErrorOn(err, field)` | P2002 on one field (reads `meta.target`, `fields`, driver adapter cause) | Pick the message per field |
| `isPrismaNotFoundError(err)` | P2025 | 404 |
| `isPrismaForeignKeyError(err)` | P2003, or the driver's "violates foreign key constraint" | 409 "masih dipakai" |
| `isPrismaTransactionStartTimeout(err)` | P2028 "Unable to start a transaction" | 409 or 503 "coba lagi" |
| `isPrismaSerializationError(err)` | P2034 / P2028 | Retry once or 409 |

```ts
try {
    const row = await prisma.supplier.update({ where: { slug }, data: { ...restData, updated_by: actorEmail } });
    return mapResponse(row);
} catch (err: unknown) {
    if (isPrismaNotFoundError(err)) throw new NotFoundError("Supplier tidak ditemukan");
    if (isPrismaUniqueErrorOn(err, "code")) throw new BadRequestError("Code supplier sudah digunakan");
    if (isPrismaUniqueErrorOn(err, "phone")) throw new BadRequestError("Nomor telepon supplier sudah digunakan");
    throw err;   // E02: everything else stays a 500
}
```

Inside an interactive transaction, a mapped error thrown from the callback rolls back the whole
transaction. Map after the transaction when the caller must see the business error, or throw the
`AppError` inside the callback.

## Narrowing `unknown` in `catch`

`useUnknownInCatchVariables` types every `catch` variable as `unknown`. Narrow before use:

```ts
} catch (err) {
    if (err instanceof AppError) throw err;
    logger.error("Sheet write failed", { error: err instanceof Error ? err.message : String(err) });
    throw new ServiceUnavailableError("Google Sheets tidak dapat dihubungi");
}
```
