# L251 — Sheet sync escaped formulas in one row builder only

Date: 2026-11-23 · Area: security · Source: browser · Status: active
Keywords: formula, csv, injection, sheet, USER_ENTERED, barcode, S18, export

## Symptom

The stock opname black box run (BB48) created an RM with barcode `=QA-SO-FORMULA`; the RM master answered 201. The FG master refuses such a code with 422.

## Cause

Each module escaped formula text in its own row builder or schema. FG did it; the RM, supplier, and fragrance sheet rows and the RM barcode inputs did not. The Sheets client writes with `USER_ENTERED`, so an unescaped `=` cell runs as a formula.

## Rule

Escape formula text in the shared Sheets client, and guard every input path of an exported text column.

## Guard

`GoogleSheetsClient` escapes every write (`apps/api/src/test/lib/google-sheets.test.ts`). `RequestRMSchema` and `RMImportRowSchema` refuse the prefix through `startsWithSpreadsheetFormula` (`packages/shared/src/inventory/rm/rm.schema.test.ts`). The rule line is in `.agents/skills/sheet-sync/SKILL.md`.

## Evidence

QA report `docs/qa/2026-11-22-warehouse-stock-opname.md` → BB48, Q9; commits `19fc6845a`, `ce87d6149`, `c56272d07`.
