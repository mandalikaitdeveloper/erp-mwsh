# L285 — New shared schema export failed R005 without its DTO

Date: 2026-11-25 · Area: backend · Source: verify · Status: active
Keywords: R005, DTO, export, schema, shared, FieldsSchema, contract

## Symptom

`bun run --cwd packages/shared gate` failed on T4 of `docs/plans/2026-11-25-bound-list-page-offset.md` with 9 `[R005] Schema 'Query<Name>FieldsSchema' wajib punya export type Query<Name>FieldsDTO` errors, and the R005 export-pair audit test failed.

## Cause

The plan listed the new `Query<Name>FieldsSchema` exports without their DTO types. R005 pairs every exported `XSchema` in `@erp/shared` with an exported `XDTO`, also for a plain alias.

## Rule

Export a DTO type with every new exported @erp/shared schema; R005 refuses a schema alone.

## Guard

R005 in `packages/shared` `check:conventions` and the export-pair audit test in `src/forecast/forecast.schema.test.ts` (machine). This lesson makes a plan name the DTO with each new export.

## Evidence

T4 commit of `docs/plans/2026-11-25-bound-list-page-offset.md`; the first gate run: 9 errors; after the DTO types: `0 error`, 1930 pass.
