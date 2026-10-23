# Security evidence — Work Order review in Recommendation (feature/recommendation-approval)

Skill: backend-security-review, frontend-security-review
Scope: apps/api/src/modules/application/forecast/rm/internal (planning scope, planning read, forecast read), apps/web/src/features/forecast/rm (recommendation columns, review dialog, list page), packages/shared/src/forecast/rm/rm-planning.schema.ts; diff from main 5451bd3a.
Findings: none. No high, medium, or low finding.
Remediation: not needed.
Re-review: on commit d32101bb, run from the repo root.
- `bun test --serial --timeout 30000 src/test/forecast/rm/rm-planning.{scope,anchor}.test.ts` in `apps/api` → 44 pass, 0 fail
- `NODE_OPTIONS=--max-old-space-size=8192 bunx tsc --noEmit` in `apps/api` → exit 0
- `bun run --cwd packages/shared gate` → 894 pass
- `bun run --cwd apps/web gate` → conventions 0 error, arch pass, tsc pass, logic 1759 pass
- `bun run --cwd apps/web test:ui src/test/forecast/rm` → 111 pass
- `bun run check:security` → `security-quality: PASS (36 changed files, 2 security scope(s))`
Status: PASS

## Entry points

| UI | Hook | Service | Backend route | Permission key |
|---|---|---|---|---|
| Recommendation → Status WO → Review → Approve Work Order | `useActionApproveCandidateWorkOrder` | `candidates.service.ts` `approveCandidateWorkOrder` | `POST /purchase/po/candidates/<category>/:rm_slug/work-order/approve` | `purchase:po:<category>:candidate-approve` |
| Review → Simpan koreksi | `useFormCandidateCorrection` | `saveCandidateCorrection` | `PUT /purchase/po/candidates/<category>/:rm_slug/correction` | `purchase:po:<category>:candidate-correction` |
| Review → Hapus koreksi (ConfirmDialog in the panel) | `useActionDeleteCandidateCorrection` | `deleteCandidateCorrection` | `DELETE /purchase/po/candidates/<category>/:rm_slug/correction` | `purchase:po:<category>:candidate-correction` |
| Recommendation list (`planning.purchase_category`) | `useForecastRmQuery` | `rm.service.ts` | `GET /forecast/rm` | `forecast:rm:read` (unchanged) |

No route, validator, or permission key was added or changed.

## Backend checks (backend-security-review)

- **Access control (S01).** The candidate routes keep `requirePerm` per category (`candidates.route.ts:40-56`). The service checks the category permission again (`candidates.service.ts:101`, `:118`).
- **Scope and IDOR.** `purchase_category` is display data, not an authority. `assertCandidateScope` (`candidates.service.ts:312`) locks the RM row and accepts the call only when the single preferred supplier matches the URL category. A forged category answers 403.
- **Integrity and races.** Approve and correction keep optimistic `expected_version` checks in one transaction with the scope check. The finalized-period guard (`RM_PERIOD_FINALIZED`) is unchanged.
- **Idempotency.** The candidate request schemas have no `idempotency_key`. The version check makes a replay answer 409, which the panel shows as a reload hint.
- **N+1 and SQL (D07, D09).** `purchaseCategory` comes from the existing `supplierMaterial.findMany` in `fetchPlanningGroupMap`. No new query, no `await` in a loop, no raw SQL.
- **Data exposure.** The new field holds one of three enum values or null. It reveals only the bucket that `planning.group` already shows on the FFO, FP Import, and FP Local tabs.
- **Errors, logs, secrets.** No new error text, log line, or configuration.

## Frontend checks (frontend-security-review)

- **Authorization (FS01).** The Review button sits in `<Can anyOf={[poPermission(category, "candidate-approve"), poPermission(category, "candidate-correction")]}>`. The panel keeps its own `<Can>` per action. Keys come from `PERMISSIONS` through `poPermission`. No new route or sidebar entry. The button is hidden in the read-only archive and without a purchase category.
- **Tokens and session (FS02, FA07).** No storage, token, or store change.
- **Transport (FA02, FS07, FS08).** Every call goes through the existing candidate service and `apiFetch`. The Forecast feature imports the Purchase hooks and component, not the service (FA03, FS1 passes).
- **Env and bundle (FS05).** No `import.meta.env` use.
- **Rendering (FS03).** No `dangerouslySetInnerHTML`. The correction reason renders as React text. No `title` attribute added.
- **Redirects (FS04).** None.
- **Errors (FS06).** The panel shows `ApiClientError.message` or a generic Indonesian message; 409 shows a reload hint.
- **Client trust (FF05, FS09–FS11).** The request sends ids, versions, the period, and the correction quantity and reason. The category in the URL is checked by the backend. The row color and status are display only. No personal data in a URL.
- **Uploads, downloads, dependencies.** None. No new package.

## Coverage (owasp.md)

- Broken access control: checked — backend `requirePerm` + service category check + `assertCandidateScope`; UI gates are UX only.
- Injection: checked — no new SQL or HTML rendering.
- Idempotency: checked — no `idempotency_key` in the schema; `expected_version` rejects a replay (409).
- Race conditions: checked — RM row lock `FOR UPDATE` and version checks in one transaction.
- N+1: checked — backend adds no query; frontend makes no API call per row.
- Sensitive data exposure: checked — enum only.
- Security misconfiguration: not applicable — no config change.
- Vulnerable components: not applicable — no dependency change.
