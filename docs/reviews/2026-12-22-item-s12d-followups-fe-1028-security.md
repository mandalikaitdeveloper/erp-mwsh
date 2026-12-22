# Frontend Security Review — QC special test required per item (plan c, T12 and T13, track fe)

Scope: apps/web/src/features/item/rm, apps/web/src/features/item/fg/builder, apps/web/src/features/item/components, apps/web/src/features/qc/incoming
Skill: frontend-security-review
Findings: none must-fix. Two notes, both low: (1) `apps/web/src/features/item/fg/builder/components/fg-builder-step-detail.tsx`: the form keeps a ticked "Wajib uji khusus" while Rencanakan Pembelian is off, and the box returns ticked when the editor turns the setting on again; the request never carries it (FF05). (2) `apps/web/src/features/qc/incoming/components/special-test-card.tsx`: the locked tick and the hidden "Keluarkan" are UX only; the server refusal `QC_SPECIAL_TEST_REQUIRED` is the authority (FS01), verify after the `be` merge.
Remediation: none needed. Note 1: `toFgBuilderRequest` sends `special_test_required` only as `plan_purchase === true && special_test_required === true`, so the wire value is false while the setting is off. Note 2: the web shows the 422 message above "Simpan" and reloads the detail; the backend route check is verified in the whole-branch CODE review.
Re-review: orchestrator O7 runs `bun run check:security -- --base <merge-base> --head HEAD` on the committed refs and records its output here.
Status: PASS

## Frontend Security Review — QC special test required per item (Fast tier of plan c, T12 and T13)

Entry points reviewed: 4
- RM side panel `RmItemFormSheet` → `useFormRm` create and update (`use.rm.ts`) → `rm.service.ts` → `POST /api/app/item/rm`, `PUT /api/app/item/rm/:id` (`item:rm:write`; the field is new, the guards are unchanged).
- FG Builder Detail and Review steps → `toFgBuilderRequest` → `fg.service.ts` → `POST /api/app/item/fg`, `PUT /api/app/item/fg/:id` (`item:fg:write`; verify after merge that the route refuses `special_test_required: true` without `plan_purchase`: 422 `ITEM_SPECIAL_TEST_NOT_PURCHASABLE`, plan c T6).
- Item report and CSV keys (`item-report-keys.ts`) → `POST` export and print of `/api/app/item/rm|fg` (read keys; the key `special_test_required` is in the shared `ITEM_*_REPORT_COLUMN_KEYS`).
- "Cek Kualitas" → `useIncomingDecisionForm` → `incoming-decision.service.ts` → `POST /api/app/qc/incoming/:slug/decisions` (`qc:incoming:decide` + category scope; verify after merge: 422 `QC_SPECIAL_TEST_REQUIRED`, plan c T9).

### 🔴 Must fix
None.

### 🟡 Should fix
None. The two notes of Findings are low and need no change in this launch.

### Coverage (owasp.md)
- Idempotency: not found — the check dialog is unchanged in its key lifecycle (`useQCDialogSession`, `command.submit`, `command.resend`; FS10, FS12). The new refusal path calls `refreshPlans(onRefused())` after a sure 422 and does not create a key.
- Race conditions: not found — a flag that changes after the dialog opened is decided by the server at save time under the lot lock (BR9); the web reloads the lot after the 422. The refusal is not an uncertain outcome, so no resend path is added.
- N+1: not found — no `apiFetch` or query call in a loop or per row (FD06); `decisionContext` in `startDecisionValues` is a pure call.
- A01 Access control / API1 / API5 / API7: not found — no guard, `<Can>`, sidebar entry, or permission key changed on the web (FS01). The flag is a field on screens that already hold their write gate. Tenant isolation: n/a (S09).
- A02 Misconfiguration / API8: n/a — no config, header, CORS, or env change (`VITE_*` untouched; FS05).
- A03 Supply chain: n/a — no dependency change.
- A04 Cryptography: not found — no token, cookie, or Web Storage access added (FS02).
- A05 Injection: not found — no `dangerouslySetInnerHTML`, `eval`, or `href` from user data; the 422 message renders as React text through `QCFormError` (FS03).
- A06 Insecure design / API6: not found — the locked tick and the hidden form field are display only; the server refuses the save (FS09, FF05).
- A07 Authentication / API2: not found — no auth flow touched.
- A08 Data integrity: not found — the FG request sets the flag from `plan_purchase`, so the client never asks for a flag on a non-purchasable FG (BR1, BR2); the DB CHECK is the last guard (plan c T4).
- A09 Logging and alerting: not found — no `console.*` added (FS06).
- A10 Exceptional conditions: not found — the 422 maps through `showQCApiError`; an unknown code still goes to the generic root message (FS06).
- API3 Object properties: not found — one boolean field added to the item request and to the lot response; no role, owner, or status field sent.
- API4 Resource consumption: not found — no new list, no new query.
- API9 Inventory: n/a — no endpoint added.
- API10 Third-party APIs: n/a.

### ✅ Checked, no issue
- Authorization: the changed screens keep their guards; the new field sits inside the existing write sections (FS01).
- Tokens: zero Web Storage, `document.cookie`, or server-side store writes in the diff (FS02).
- Integrity: the flag follows the setting that makes an FG purchasable; the check save still sends only `special_tests`, never a flag (FS09).
- Rendering: zero `dangerouslySetInnerHTML`; `verify-greps --include-ui`: no hit (6a–6i, 390 added lines).
- Tests that hold the points above: `builder.utils.test.ts`, `use.incoming-decision-form.test.tsx`, `incoming-special-test-required.test.tsx`.

Re-review (QA fixes Q5 `aaf3cc23b` and Q7 `2c56846a4`, merged `b5722a7d0`): the checkbox "Wajib uji khusus" moves from the Detail step to the Pembelian step, and its Review row moves to the Pembelian block. No new input, request, permission gate, or data path. `bun run check:security -- --base ed3861075f --head HEAD` on `68dc12f927` gave "security-quality: PASS (175 changed files, 2 security scope(s))".
