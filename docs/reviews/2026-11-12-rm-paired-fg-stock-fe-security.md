# Frontend security evidence — RM paired FG stock (fe track)

Plan: `docs/plans/2026-11-12-rm-paired-fg-stock.md`, tasks T6–T7.
Diff: `git diff f5796cf2..40445e75 -- apps/web/src` (commits `36da122e` T6, `40445e75` T7).
Reviewer: claude:claude-opus-5-5 (building session, flow §7). The whole-branch CODE review by another model family follows (O7).

Skill: frontend-security-review
Scope: apps/web/src/features/inventory/fg (Create FG, Edit FG, FG Builder product step, form schemas), apps/web/src/features/forecast/rm (Recommendation and Planning columns, Work Order dialog, paired-fg-stock.labels.ts)
Findings: none. Two items to verify after the `be` merge (route side, not open findings): V1 and V2 below.
Remediation: not needed.
Re-review: no fix to check. `bun run check:security` after the commit of this file: `security-quality: PASS (44 changed files, 1 security scope(s))`.
Status: PASS

## Entry points reviewed: 4

1. Create FG dialog → `RmRecommendationFields` (`<Can perm={PERMISSIONS.inventory.fgWrite}>`) → `useFormInventoryFG().create` → `fgService.create` → `POST /api/app/inventory/fg` (`requirePerm(inventory:fg:write)`, `fg.route.ts`).
2. Edit FG dialog → same section → `useFormInventoryFG().update` → `PATCH /api/app/inventory/fg/:slug` (`requirePerm(inventory:fg:write)`).
3. FG Builder product step → same section → `useFormFGBuilder().create` → `POST /api/app/inventory/fg/builder` (`requirePerm(inventory:fg:write)`, `builder.route.ts:13`).
4. Recommendation, Planning, Master RM lists and the Work Order dialog → existing `rm.service` reads → `GET /api/app/forecast/rm` (no change to the call); the new text reads only `paired_fg_stock.rm_stock` and `paired_fg_stock.fg_stock` (numbers).

## Verify after the `be` merge

- V1 (FS01, AB23): the FG create, builder, and edit routes accept `count_fg_stock_in_rm_planning` from a caller with `inventory:fg:write` and without `inventory:fg:forecast:write`. The UI sends it on that permission only (`withFGForecastAccess` does not strip it). T2 tests this on the backend.
- V2 (A08): Edit FG loads `fg.count_fg_stock_in_rm_planning ?? false` and always sends the boolean (brief: "treat undefined as false"). If an FG response omits the field, an Edit FG save writes `false` over a stored `true`. T2 adds the field to every FG response and parses detail and list with `ResponseFGSchema` (plan A1, AC17). If that check is not in the merged branch, change `toFGFormValues` to leave the field out when the response omits it (omitted on edit keeps the stored value, FG api.md).

## ✅ Checked, no issue

- Authorization (FS01): no new route, sidebar entry, or permission key. The new section is inside screens that `inventory:fg:write` already gates, and it has its own `<Can perm={PERMISSIONS.inventory.fgWrite}>`, the key of the backend routes. It does not need `inventory:fg:forecast:write` (FG README F1). No inline super-admin logic.
- Tokens and session (FS02, FA07): no Web Storage, no token in a URL or query key, no server-side store write.
- Transport (FA02, FS07, FS08): no new API call; the existing services and `apiFetch` send the body.
- Env and bundle (FS05): no new `VITE_*` value.
- Rendering (FS03): the breakdown "RM x + FG y" is React text from two numbers; `fg_code` is not rendered. No `dangerouslySetInnerHTML`. No print builder change: print and CSV keep the summed `current_stock` (`paired-fg-stock.report.test.ts`).
- Redirects (FS04): none.
- Errors (FS06): a field error on the setting shows through `FormMessage`; the existing submit handlers keep `handleApiFormError` and the generic toast.
- Integrity (FF05, FS09, FS10, FS11): the boolean is a user setting, not an authority. The backend decides when it applies (PS1: live pair, FG status, trash). The screens show `current_stock` and `paired_fg_stock` from the response; the client computes no stock sum. Master RM "Need Purchase" reuses the existing display formula on the server sum (AC7a). No `idempotency_key` in `RequestFGSchema`. No personal data in a URL.
- Uploads, downloads: none changed. CSV stays a backend `Blob` (`exportReportCsv`).
- Dependencies: none changed, so `bun audit` is not needed.

## Coverage (owasp.md)

- Idempotency: n/a — FG create, edit, and builder have no `idempotency_key` in the contract; this change adds one boolean to the existing bodies.
- Race conditions: not found — two Edit FG saves are last-write-wins like every other FG master field (no version on FG). The setting has no cross-row invariant (plan N4).
- N+1 (HTTP): not found — no new request; the RM rows carry `paired_fg_stock` in the list response.
- A01 Access control / API1 / API5 / API7: not found — the UI gate uses `inventory:fg:write`, the backend key; route side V1 after merge.
- A02 Misconfiguration / API8: n/a — no config change.
- A03 Supply chain: n/a — no dependency change.
- A04 Cryptography: n/a — no token or secret handling change.
- A05 Injection: not found — React text rendering only; print values are numbers through the existing escaping builder.
- A06 Insecure design / API6: not found — the client sends one user setting; the backend owns PS1–PS8.
- A07 Authentication / API2: n/a — no session change.
- A08 Data integrity: not found — see V2 for the response contract the edit form relies on.
- A09 Logging and alerting: n/a — no client logging; the backend activity log covers the setting (F3).
- A10 Exceptional conditions: not found — a missing `paired_fg_stock` shows today's text; a missing setting loads off.
- API3 Object properties: not found — the body adds only `count_fg_stock_in_rm_planning`, a field of `RequestFGSchema`.
- API4 Resource consumption: n/a — no new request or list size change.
- API9 Inventory: n/a — no new endpoint.
- API10 Third-party APIs: n/a — none.
