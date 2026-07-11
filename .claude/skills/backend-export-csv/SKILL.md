---
name: backend-export-csv
description: Use when creating or modifying a data export endpoint in ERP Mandalika backend — CSV default (not XLSX), export↔import header round-trip consistency, ExcelJS csv.writeBuffer or manual RFC 4180, UTF-8 BOM + CRLF, EXPORT_MAX_ROWS cap.
---

# Backend — Export CSV (SOP)

**Default: CSV, not XLSX.** XLSX only if explicitly required (multi-sheet styling). Reference: `fg.service.ts → exportCsv(query)`.

## Header Round-Trip Rule (Critical)

Export headers **must be case-exact + space-exact** matches of the Zod keys in `import.schema.ts`. Users must be able to re-import an exported file without renaming columns.

**Single source of truth** — define header constants in `import.schema.ts`, reuse in export:

```ts
// import.schema.ts
export const FG_IMPORT_HEADERS = {
  code: "PRODUCT CODE",
  name: "PRODUCT NAME",
  size: "SIZE",
} as const;

// fg.service.ts (export)
import { FG_IMPORT_HEADERS } from "./import/import.schema.js";
const COLUMNS = [
  { header: FG_IMPORT_HEADERS.code, key: "code", width: 15 },
  { header: FG_IMPORT_HEADERS.name, key: "name", width: 40 },
];
```

Rules:
1. Every import schema key → must appear in export with identical spelling.
2. Display-only columns (not in import schema) → annotate as display-only in module docs.
3. `SIZE` column = raw number (`60`), not `"60 ML"` — avoids `z.coerce.number()` failure on re-import.
4. Enums export as Zod tokens: `WOMEN`, `MEN`, `UNISEX` — not translated strings.
5. Identity column = business **SLUG** (write-once), exported with its REAL value — never internal UUID, never left empty. Importer matches by slug first, CODE fallback (see `backend-import-pipeline` → Identity Matching).

## Implementation

**Option A — ExcelJS `csv.writeBuffer()`** (default):
```ts
const wb = new ExcelJS.Workbook();
const sheet = wb.addWorksheet("Data");
sheet.columns = columns.map(({ header, key, width }) => ({ header, key, width }));
data.forEach(row => sheet.addRow(row));
return await wb.csv.writeBuffer();
```

**Option B — Manual RFC 4180** (for GRAND TOTAL / multi-section reports):
```ts
const escape = (v: unknown) => {
  const s = v == null ? "" : String(v);
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
const lines = [headers.map(escape).join(",")];
rows.forEach(row => lines.push(headers.map(h => escape(row[h])).join(",")));
lines.push("", `GRAND TOTAL,${escape(total)}`);
return `﻿${lines.join("\r\n")}`;  // BOM prefix
```

## Controller Response

```ts
return new Response(buffer, {
  status: 200,
  headers: {
    "Content-Type": "text/csv; charset=utf-8",
    "Content-Disposition": `attachment; filename="export-${Date.now()}.csv"`,
  },
});
```

- MIME: `text/csv; charset=utf-8` (not `application/octet-stream`)
- Status: **200** synchronous export; if async → **202** + separate download endpoint (see `backend-import-pipeline`)

## Limits & Verification

- `EXPORT_MAX_ROWS = 50_000` — check `count()` before rendering, not after. Exceed → **400** with filter instructions.
- Round-trip integration test required: export → parse CSV → `FGImportRowSchema.safeParse()` → all rows valid.
- Manually open CSV in Excel macOS before merge to verify BOM + accents.
