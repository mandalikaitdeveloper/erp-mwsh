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
- **Idempotency.** The candidate request schemas have no `idempotency_key`. A replay of approve or save correction with the old version answers 409, which the panel shows as a reload hint. A replay of delete correction after a success answers 404 (`rm-work-order.shared.ts:193`, the correction no longer exists). Neither replay repeats the effect.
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

## Follow-up re-check (2026-10-23, commits 5be06382..bffc7dbe)

Changes: a correction is allowed for a period without a Work Order; `GET /forecast/rm` accepts
`work_order_review`; the shared DataTable header assembly changed (no security surface).

- **Access control (S01).** Unchanged routes and keys: `PUT|DELETE /purchase/po/candidates/<category>/:rm_slug/correction` keep `requirePerm(purchase:po:<category>:candidate-correction)` and `assertCandidateScope` (one preferred supplier in the URL bucket, RM row `FOR UPDATE`). The UI shows Review on a row without a Work Order only for the correction key.
- **Business rule and integrity (A08).** A correction is a proposal only: it never changes a Work Order quantity or status. An APPROVED Work Order still rejects a correction (400). Add-to-draft still requires an APPROVED Work Order with the expected version (`assertCandidateSupplierScope`), so a correction without a Work Order opens no path to a PO. The correction keeps `expected_version` and its history rows.
- **Race conditions (D12).** `lockCorrectableWorkOrder` reads the Work Order `FOR UPDATE` after the RM row lock that every Work Order writer takes (`lockActiveWorkOrderRm`, `assertCandidateScope`), so a Work Order cannot appear or be approved between the check and the correction write.
- **Finalized period.** The correction path had no finalized-period guard before this change and has none now; only Work Order save and approve use `assertWorkOrderPeriodOpen`. Recorded in the plan; not widened.
- **Injection and N+1 (D07, D09).** The filter is a fixed `Prisma.sql` fragment chosen from a Zod enum; the period values are bound parameters. Two `LEFT JOIN`s on tables unique on `(rm_id, month, year)`: one row per RM, no per-row query.
- **Input validation.** `work_order_review` is `z.enum([...])`; an unknown value answers 400.

## Coverage (owasp.md)

- Idempotency: not found — checked the three candidate actions; their schemas have no `idempotency_key`. Approve and save correction replays with the old version answer 409; a delete correction replay answers 404 because the row is gone. No replay repeats the effect. No new mutation endpoint.
- Race conditions: not found — `assertCandidateScope` locks the RM row `FOR UPDATE` in the same transaction as the version-checked write. Frontend: the review target resets on every context change (`selectionKey`), so a dialog cannot act on another period (code review r1 F1, fixed).
- N+1: not found — `purchaseCategory` comes from the existing batched `supplierMaterial.findMany`; the frontend makes no API call per row.
- A01 Access control / API1 / API5 / API7: not found — `requirePerm` per category on the candidate routes, the service category check, and `assertCandidateScope`; `<Can anyOf>` and the panel `<Can>` are UX only. Tenant isolation: n/a (S09). API7 (SSRF): n/a, no outbound URL.
- A02 Misconfiguration / API8: n/a — no CORS, header, env, or deployment change.
- A03 Supply chain: n/a — no dependency change.
- A04 Cryptography: n/a — no token, secret, or crypto change.
- A05 Injection: not found — no new SQL; the correction reason renders as React text; no HTML builder change.
- A06 Insecure design / API6: not found after the fix — the Review action is bound to the current list context; the backend still owns approval and correction rules (DRAFT only, finalized-period guard).
- A07 Authentication / API2: n/a — no authentication or session change.
- A08 Data integrity: not found — the client sends ids, versions, the period, and the correction quantity and reason; the backend checks the category, the version, and the period lock.
- A09 Logging and alerting: not found — the existing candidate controllers write `logActivity`; no new log line. Alerting: no rule, unchanged.
- A10 Exceptional conditions: not found — the panel maps `ApiClientError` to its message and 409 to a reload hint; no new error path.
- API3 Object properties: not found — the new response field is an enum or null; no request field added.
- API4 Resource consumption: not found — no new query, no per-row request, no new list or page size.
- API9 Inventory: not found — no endpoint added; the frontend calls only existing candidate routes.
- API10 Third-party APIs: n/a — no external API.
