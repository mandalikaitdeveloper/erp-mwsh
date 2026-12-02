# Security review: BE CSV and Excel compatibility (T11)

Skill: backend-security-review
Scope: apps/api, packages/shared

Findings:

- **F-01 (Medium, pre-existing in this function, S06, S19, API4).** `apps/api/src/lib/get.file.ts:27` and `:31`.
  Scenario: an authenticated user with an import permission sends a multipart body with no
  `Content-Length`. `c.req.formData()` at `:31` buffers the whole body. The MIME check, size check
  (`:39`), and ZIP check (`:43`) run only after the buffer exists. No `bodyLimit` covers the upload
  routes (`apps/api/src/app.ts` has only the 60 s `timeout`). [Likely]: the memory cost is bounded
  only by the 60 s timeout, not by the 10 MB limit.
  Fix: put a `bodyLimit({ maxSize: MAX_FILE_BYTES + MULTIPART_OVERHEAD_BYTES })` from `hono/body-limit`
  on each CSV upload route, or refuse a multipart request without `Content-Length` before `formData()`.
  Disposition: fixed, commit `31425cc42`. The preview routes of the supplier, fragrance supplier, FG, and RM imports have the `bodyLimit`. The recipe import already has an 11 MiB `bodyLimit` on its parent router (`recipe.route.ts`), so it needs no second one.

- **F-02 (Low, S19).** `apps/api/src/lib/get.file.ts:12` and `:43`.
  Scenario: the MIME list now accepts `application/vnd.ms-excel`. Browsers send this type for `.xls`
  files too. The ZIP check at `:43` refuses only `.xlsx`. A legacy `.xls` file (OLE2 signature
  `D0 CF 11 E0 A1 B1 1A E1`) passes and is decoded as Windows-1252 text. [Certain] for the code path.
  Effect: the preview shows row errors, or rows built from binary bytes. Execute reads the preview
  cache, so no silent write is expected. [Likely] for that effect.
  Fix: refuse the OLE2 signature with the same message style as `XLSX_NOT_SUPPORTED`, and add a route test.
  Disposition: fixed, commit `52734a7e2`. `GetUploadedFile` refuses the OLE2 signature with the `XLSX_NOT_SUPPORTED` error.

- **F-03 (Low, API4, S22).** `packages/shared/src/lib/csv-number.ts:30` (`csvNumberMessage`).
  Scenario: `csvNumberMessage` copies the whole trimmed cell into the message. The cell can hold up
  to 100 KiB (`max_record_size`). For reason `invalid`, the message is about the cell length plus
  about 110 bytes. A 10 MB file with many small invalid cells gives a preview response and Redis
  cache of about 10 times the upload size. The FG master import (`apps/api/src/modules/application/inventory/fg/import`)
  showed no row cap in this review. The RM import (10,000 rows), the FG issuance import (5,000 rows),
  and the recipe import (50,000 rows) do have caps. [Likely].
  Checked and not a risk: the message starts with the fixed text `Angka '`, so spreadsheet formula
  injection at the cell start is not possible. `apps/web/src` has no `dangerouslySetInnerHTML`, so
  the message renders as text. No worker or logger call writes row messages to the log.
  Fix: truncate the echoed cell in `csvNumberMessage` to 50 characters with `…`, and add a test for the
  length bound.
  Disposition: accepted risk. Bounded by the 10 MB upload and the 100 KiB record limit. The shared file `packages/shared/src/lib/csv-number.ts` stays byte-equal with S7d (ADR 0024 §8). This branch does not change it.

- **F-04 (Low, pre-existing, not in this diff, S12).** `packages/shared/src/inventory/fg/import/import.schema.ts:50`
  to `:70` and `packages/shared/src/inventory/rm/import/import.schema.ts:49` to `:52`.
  Scenario: FG `SIZE` (int, min 1), `RM moq`, `minStock`, and `leadTime` have a minimum but no
  maximum. `sanitizeNumber` now returns any finite value. A value such as `1e300` written as digits
  reaches the schema. [Guessing]: the database column type may reject it with an error that is not
  mapped to a 400. This is not verified at runtime.
  Fix: add `.max()` bounds that match the database column, in a separate task.
  Disposition: accepted risk, pre-existing, not in this diff. Follow-up issue to be filed at the finish.

No finding of high severity. No crash, loop, or unbounded scan found in the decoder or the delimiter
scan. The record limit, the ZIP refusal order, the fixed CSV error text, and the recipe quantity range
hold (see Re-review).

Remediation:

- F-01: Applied in `31425cc42`. Preview routes of four imports have `bodyLimit`; each has a 413 route test.
- F-02: Applied in `52734a7e2`. OLE2 refusal in `GetUploadedFile`, with a unit test.
- F-03: Not applied. Accepted risk (see Disposition).
- F-04: Not applied. Accepted risk (see Disposition).

Re-review:

Re-review after the T11 fixes. Diff reviewed (exact command): `git diff 7e39c6787..HEAD -- apps/api packages/shared`
(HEAD `52734a7e2` for the code; the evidence commit changes no file under `apps/api` or `packages/shared`).

Fix checks:

- F-01 RED: before the route change, the suppliers, fragrance, FG, and RM preview tests returned 400, not 413. The recipe test returned 413 with `Ukuran multipart melebihi batas unggah resep` (the parent `bodyLimit`). GREEN after the change: all five pass.
- F-01 order: `bodyLimit` follows `requirePerm`, so an unauthenticated or unpermitted request gets 401 or 403 first. [Certain].
- F-02 RED: the legacy `.xls` test returned 200. GREEN after the change: 400 with `XLSX_NOT_SUPPORTED`. [Certain].
- Scoped runs: six paths, 220 pass, 0 fail. `src/test/inventory src/test/suppliers src/test/forecast/recipe/import src/test/warehouse/stock-opname src/test/lib`: 2074 pass, 0 fail, 153 files.
- API gate (`conventions`, `arch`, `typecheck`): exit 0. `check:parity`: exit 0.
- No new route, permission, query, or dependency. Abuse-case walk: no mutating endpoint changed.

Earlier review (HEAD `47683d2d4`; 22 files; 1077 insertions, 52 deletions; SHA-256 of the diff text starts `84e648712b2baec9`). Its checks still hold:

Checked, no issue:

- Decoding (`DecodeCsv`, `csv.ts:16`): UTF-16LE uses a non-fatal decoder, and the Windows-1252 decoder is non-fatal. UTF-8 uses `fatal: true` inside `try`/`catch`. No path throws or loops. [Certain]. Known limit, not a risk: a UTF-16BE file (`FE FF`) falls through to Windows-1252 and gives garbage. [Likely].
- Delimiter scan (`DetectCsvDelimiter`, `csv.ts:33`): one pass over the text, stops at the first unquoted line break. Linear. [Certain].
- Number regexes (`csv-number.ts:10`, `:11`): no nested quantifier and anchored, so no catastrophic backtracking. Cell length is bounded by `max_record_size`. [Likely].
- Record limit, `ParseCSV` (`csv.ts:49`): csv-parse receives the UTF-8 buffer, so `max_record_size` counts UTF-8 bytes. This matches ADR 0024 §1. [Certain].
- Record limit, recipe parser (`import-parse.shared.ts:28`): csv-parse converts a string input to a UTF-8 buffer (`csv-parse@7.0.3`, `sync.js:2771`), so `max_record_size: 102_400` counts UTF-8 bytes, not characters. Effect: for UTF-16 uploads the limit is looser than before, because ASCII is now 1 byte per character. For Windows-1252 uploads with bytes `0x80`–`0xFF`, the limit is stricter, as ADR 0024 §1 states. The constant `102_400` duplicates `MAX_CSV_RECORD_BYTES`; this is a DRY note only.
- ZIP refusal order: `GetUploadedFile` runs in the controller before any service parse, for the FG, RM, issuance, recipe, count, and supplier imports. The refusal happens before `ParseCSV` or `parseRecipeCsv`. [Certain].
- MIME widening: exactly one type is added, `application/vnd.ms-excel`. No other type is accepted. [Certain]. Effect: see F-02.
- E04, CSV parse errors: `ParseCSV` maps `CsvError` to `BadRequestError("Format CSV tidak valid", "INVALID_CSV_FORMAT")`. `parseRecipeCsv` uses a fixed message. No csv-parse text reaches the client. [Certain]. Other errors are rethrown, as before.
- S12, recipe quantity: `import.schema.ts` pipes the parsed number into `RequestFGRecipeSchema` item quantity (`recipe.schema.ts:10`). That schema enforces `min(0.000001)`, `lt(1e12)`, and at most 6 decimals (`hasMaxDecimals(6)`). The old 6-decimal regex is therefore still enforced. [Certain].
- S12, stock count: `parseCountedQty` (`count-csv.utils.ts:64`) passes the number to `FGStockNonnegativeQuantitySchema` (`int`, `min(0)`, `max(1e9)`). The RM count uses `PurchaseNonnegativeDecimalSchema` (`min(0)`, finite). [Likely], because the RM max was not re-read.
- S12, RM issuance: `RMIssuanceQtySchema` enforces `min(0)`, finite, and at most 2 decimals. [Certain].
- Negative input: `parseCsvNumber` accepts a sign, and the downstream `min` rejects negatives. [Certain].
- Ambiguous numbers: the rule refuses `1,500` and `1.500` before any value is produced. [Certain].
- Dependencies: no `package.json` or lockfile change in the diff. `check:audit` is not required for this diff.
- Routes: no route file is in the diff. The existing `requirePerm` gates are unchanged. This review did not re-walk each route.
- Abuse-case walk: no new or changed mutating endpoint. Import execute endpoints are unchanged. Each row answers n/a with this reason.
- Out of scope, not in this diff: other upload services read `file.arrayBuffer()` directly (`me`, `signature`, `reject`, `term-document`, `attachment`, `incoming-arrival-files`). They do not use `GetUploadedFile`. This review did not check them.
- Not run: `bun run check:security` (the orchestrator runs it after the merge). No test was run. This is a code read only.

### Coverage (owasp.md)
- Idempotency: n/a. The diff adds no stock, money, or document POST, and changes no execute path.
- Race conditions: n/a. The diff changes no state transition or lock.
- N+1: not found. The diff adds no query or loop over rows; checked by reading the diff.
- A01 Access control / API1 / API5 / API7: not found. The diff touches no route or permission. The change makes no outbound call, so SSRF is n/a. Tenant isolation: n/a (S09).
- A02 Misconfiguration / API8: found F-01 (no body limit on the CSV upload routes), fixed in `31425cc42`. The CORS and `secureHeaders` config is unchanged.
- A03 Supply chain: n/a. No dependency or lockfile change in the diff.
- A04 Cryptography: n/a. No secret, key, or hash change.
- A05 Injection: not found. No SQL change. The echoed cell (F-03) is text, starts after a fixed prefix, and has no HTML sink in `apps/web/src`.
- A06 Insecure design / API6: not found for the changed number rule. Downstream bounds hold for recipe, stock count, and RM issuance. F-04 is a pre-existing gap in FG and RM master fields.
- A07 Authentication / API2: n/a. No auth or token change.
- A08 Data integrity: not found. No posted record, history table, or write path changed.
- A09 Logging and alerting: not found. No logger call was added. Row messages are not logged today (checked both import workers).
- A10 Exceptional conditions: not found. `ParseCSV` and `parseRecipeCsv` return fixed 400 messages. The decoder does not throw.
- API3 Object properties: not found. The change adds schemas and parsers only. No response DTO changed.
- API4 Resource consumption: found F-01 (size check after buffering, fixed in `31425cc42`) and F-03 (echoed cell size, accepted risk). Recipe, RM, and issuance imports have row caps. The FG master import showed no row cap in this review.
- API9 Inventory: n/a. No route added or removed.
- API10 Third-party APIs: n/a. The change calls no third-party API.

Status: PASS

Reason: F-01 (Medium) and F-02 (Low) are fixed. F-03 and F-04 (Low) are accepted risks, with a Disposition each. No 🔴 finding remains.
