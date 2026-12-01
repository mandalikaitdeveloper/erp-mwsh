# CODE review r1 — unit conversion, whole branch

Reviewed SHA: 7bf832189 (diff 1b53ef7c9..7bf832189, 71 files) · Reviewer: agy gemini-4-neon-high (Orca antigravity workers, detached review worktree, 7 slices) · Builders: claude:sonnet (contract, be), codex:gpt-6.1-terra (fe), claude:opus-5-5 (records) · Date: 2026-12-02
Full replies: Orca run run_5590a9784aa4, dispatches ctx_1743b637d63d (s1), ctx_4d7544c2e75a (s2), ctx_89a3f1dcf5b2 (s3), ctx_b9cf5b3ff4a1 (s4), ctx_e5211abb3d07 (s5), ctx_a8df82e07e44 (s6), ctx_f2abd5fe93f4 (s7). Review worktree `git status` clean after every slice.

| Slice | Verdict | Findings |
|---|---|---|
| 1 contract | APPROVED | 2 low |
| 2 be unit conversion | APPROVED | 2 low |
| 3 be item, import, unit | REVISE | 1 medium, 1 low |
| 4 web page, list, hooks | REVISE | 1 medium, 5 low |
| 5 web sheet, check, rows | REVISE | 3 medium, 6 low |
| 6 web item field | REVISE | 1 medium, 3 low |
| 7 docs, skills, Postman | REVISE | 1 medium, 2 low |

## Dispositions

| ID | Sev. | Finding (short) | Disposition | Owner |
|---|---|---|---|---|
| B1-F1 | low | No B-tree index for the list sort by name (D02) | rejected: small master table, `take` max 100; the exception is written in data.md | docs |
| B1-F2 | low | New request schemas use the legacy `RequestCreate<F>Schema` names (H01) | rejected: the names match the neighbor contracts (`master/unit`, `item`); a rename changes no behavior and touches both apps after their reviews | – |
| B2-F1 | low | No held-lock race test for the update base-change FK fallback | accepted | be |
| B2-F2 | low | Missing G14 JSDoc lines on exported service functions | accepted | be |
| B3-F1 | medium | Import lock statement reads the conversion base through a LEFT JOIN under `FOR UPDATE OF items`; EvalPlanQual keeps the joined rows of the old snapshot, so a parallel conversion change can fail a whole 500-row batch (D14, N6) | accepted | be |
| B3-F2 | low | BR13 test fixtures seed the base unit as a child (violates BR3); usage counts not isolated | accepted | be |
| B4-F1 | medium | List queries with the raw input, not the debounced URL value; over 100 characters sticks in 422 | accepted | fe |
| B4-F2 | low | `panel=edit` without `id` opens the create form | accepted | fe |
| B4-F3 | low | `updated_at` formatted with `toLocaleDateString`, not the WIB helper (FD08) | accepted | fe |
| B4-F4 | low | Name column hideable and not bold; counts not formatted or right-aligned | accepted | fe |
| B4-F5 | low | Delete error shows non-API error text (FS06) | accepted | fe |
| B4-F6 | low | Error Alert without destructive variant; inline prop types | accepted | fe |
| B5-F1 | medium | No navigation guard (DS-O05); dirty form state carries to another conversion and can PUT to the wrong id | accepted | fe |
| B5-F2 | medium | 422 on `levels` or `version` is silent | accepted | fe |
| B5-F3 | medium | Cek hitung does not retry after an error (same query key) | accepted | fe |
| B5-F4..F9 | low | Cek hitung error text and unmapped details; unchecked `error.body` cast; submit not success variant, plain error div; tab order and aria forwarding; inline prop types; no logic tests for form schema and formatter | accepted | fe |
| B6-F1 | medium | `SelectForm` writes string values into the numeric field before `setValue`; Zod error stays after a failed submit; "Tanpa konversi" never shows checked | accepted | fe |
| B6-F2..F4 | low | Case-sensitive unit name match; `unit_conversion_id` missing in the Identitas step trigger fields; inline props and error color | accepted | fe |
| B7-F1 | medium | Postman list request sends an empty `base_unit_id` (422) | accepted | docs |
| B7-F2 | low | `unit_conversion_id` variable not declared; Cek hitung example ids empty | accepted | docs |
| B7-F3 | low | `rules/security.md` S01 list misses `master/unit-conversion` | accepted | docs |
| (s7 note) | – | the records edit re-encoded Unicode escapes in 13 other Postman hunks | accepted: restore the original encoding | docs |
