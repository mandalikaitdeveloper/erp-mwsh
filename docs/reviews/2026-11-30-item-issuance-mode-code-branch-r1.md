# CODE review r1 — item issuance mode, whole branch (integration)

Reviewed SHA: e5998dce5 (base origin/staging eda7ae8f0) · Reviewer: codex:gpt-6-luna, effort medium, 3 parallel integration slices (Orca workers, detached review worktree) · Builders: claude:sonnet (be, fe)

Scope: the integrated BE ↔ FE contract, verify-after-merge items V1–V4 of the fe security evidence, and the records commit. Each track had its own APPROVED CODE review (code-fe-r1, code-be-r1).

Verdict: APPROVED (3 of 3 slices, 0 findings)

## Slice i1-import-status

Does the import status contract hold end to end (V2)? The worker writes `failed_code` and `failed_reason`; the status route returns them; the web reads `failed_code` and reacts only for RM. Check the stored-status parse of an old status without the field, and that a non-mode failure keeps `failed_code: null`.
Files:
  - packages/shared/src/item/issuance/import/import.schema.ts
  - apps/api/src/modules/application/item/issuance/import/queue/issuance-import.worker.ts
  - apps/api/src/modules/application/item/issuance/import/import.service.ts (status read)
  - apps/web/src/features/item/issuance/import/use.import.ts
  - apps/web/src/features/item/issuance/import/components/import-progress-section.tsx


Verdict: APPROVED
Summary: [Certain] The import status contract holds end to end. Stored status parsing accepts legacy records without failed_code, and non-mode final failures set failed_code to null.
Findings:
- None
Coverage: README BR/AC; diff of the five import status files; worker status writes and status read path.
Limitations: no tests run; import-status.shared.ts not in the file list.

## Slice i2-write-gate

Do the RM write routes answer 409 `RM_ISSUANCE_DISABLED` before any period, channel, or item check (V1, V4), and does the web map exactly that 409 (status 409 and code) for save, lock, unlock, preview, and execute? Are the permission keys of the routes unchanged? Does FG stay ungated on both sides?
Files:
  - apps/api/src/modules/application/item/issuance/issuance.service.ts
  - apps/api/src/modules/application/item/issuance/issuance.route.ts
  - apps/api/src/modules/application/item/issuance/import/import.route.ts
  - apps/web/src/features/auth/rm-issuance-mode.ts
  - apps/web/src/features/item/issuance/use.issuance.ts


Verdict: APPROVED
Summary: No high or medium findings; RM writes gate before service validations, and FG remains ungated. Web maps the exact 409 code for the mutations.
Findings:
- None
Coverage: issuance.service.ts, issuance.route.ts, import route, auth/rm-issuance-mode.ts, use.issuance.ts; gate ordering, status/code mapping, route permissions, FG behavior.
Limitations: no tests run.

## Slice i3-role-and-records

Role editor (V3): does the server keep the stored `item:rm-issuance:*` and `inventory:rm-issuance:*` keys while FG Forecast is active, matching the web pinning? Records: do docs/modules/item/issuance-mode/{README,api,flow}.md and docs/modules/item/issuance/{README,api,flow}.md (commit e5998dce5) match the merged code (status `implemented`, the 409 row, `failed_code`, the RM worker one-transaction text, the progress-every-10-batches text, the measured 1.77 s)?
Files:
  - apps/api/src/modules/application/rbac/role/role.service.ts
  - apps/web/src/features/rbac/role/permission-selection.ts
  - docs/modules/item/issuance-mode/flow.md
  - docs/modules/item/issuance-mode/api.md
  - docs/modules/item/issuance/api.md


Verdict: APPROVED
Summary: [Certain] Server pins stored keys for both inventory and item prefixes, matching web behavior. The issuance-mode docs and parent API/flow align with the records.
Findings:
- None
Coverage: role.service.ts diff; permission-selection.ts diff; issuance-mode README, flow.md, api.md; issuance api.md, README.md, flow.md record checks.
Limitations: no tests run.

