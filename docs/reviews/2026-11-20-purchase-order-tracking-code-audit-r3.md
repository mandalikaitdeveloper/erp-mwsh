# Purchase Order Tracking — CODE audit r3 (PR #378)

- Stage: CODE, audit round 3, delta only
- Reviewed commit: `9b4f2b263`; last reviewed: `25c41fd9f`; delta `25c41fd9f..9b4f2b263` (A7–A9 and their evidence)
- Reviewer: Codex CLI `gpt-6-luna`, effort `high`, `codex exec -s read-only`, 2 slices (e1, e2)
- Builder: Claude Code `sonnet`; coordinator Claude Code `opus`

| Slice | Verdict | Round 2 findings | New findings |
|---|---|---|---|
| e1 | REVISE | r2-d2-F1 reported not fixed (logo path) | r3-e1-F1 high, rejected |
| e2 | APPROVED | r2-d3-F1, r2-d3-F2, r2-d4-F1 fixed | - |

## Reviewer replies and dispositions

### e1

```text
Verdict: REVISE  
Summary: [Certain] A7 prevents bootstrap on the login route, but an in-page link from that route can still bootstrap the shared cookie as the other account. The regression tests do not cover that path.

Round 2 findings: r2-d2-F1 — not fixed: the tab can still switch to account B after the mismatch. The login route blocks refresh, but the logo links to `/` ([login-page.tsx:16](/Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/PO-Tracking/apps/web/src/features/auth/components/login-page.tsx:16)); the application shell then calls `resolveAuthToken` ([auth.shell.ts:74](/Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/PO-Tracking/apps/web/src/features/auth/auth.shell.ts:74)). After the mismatch cleared the session, `ownAccountId` is `null`, so the refresh guard accepts B ([auth.refresh-lock.ts:154](/Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/PO-Tracking/apps/web/src/features/auth/auth.refresh-lock.ts:154)). The shell checks `hasAccountChanged` only when the resolved token is null ([auth.shell.ts:82](/Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/PO-Tracking/apps/web/src/features/auth/auth.shell.ts:82)).

Findings:
- id: r3-e1-F1
  severity: high
  rule: FS02
  path: apps/web/src/features/auth/auth.shell.ts:74
  evidence: After a mismatch clears the session, clicking the login page logo navigates to `/`. The shell calls `resolveAuthToken`; with no own account, the guard accepts the shared cookie’s answer for B and the shell can load B’s session. The test checks the shell decision and login-route guard separately ([login.account-changed.test.tsx:103–109](/Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/PO-Tracking/apps/web/src/test/auth/login.account-changed.test.tsx:103)), but does not exercise this in-page navigation.
  fix: Have the shell guard honor the account-changed flag before resolving the cookie, and test navigation from the account-changed login page to `/` without applying B’s token. Keep successful login available.

Coverage: Read the r2 finding and disposition, the A7–A9 plan rows, the complete e1 diff, all seven requested files at HEAD, and the security evidence. Also checked the auth guard, bridge, refresh action, and login form; frontend rules, auth and security review checklists, and testing policy.

Limitations: Did not run tests, gates, or browser checks, as instructed.
```

Disposition r3-e1-F1: Rejected (user decision 2026-11-20). Confirmed: from `/login?notice=account_changed` the logo link to `/` lets the shell bootstrap the shared cookie (`auth.shell.ts:74`). The suggested fix (honor `hasAccountChanged` in the shell) would not close it: `window.location.assign` reloads the page and resets that in-memory flag. The navigation is an explicit user action with the same result as a new tab in the same browser; identity, permissions and caches are consistently those of the cookie's account, and no access is gained that the browser does not already hold. The root cause is that logout does not end access tokens in other tabs (up to `ACCESS_TOKEN_TTL_SEC=900`), which lets the cookie change while another tab still runs: fixed by A10–A11 (user chose to include it in this PR).

### e2

```text
Verdict: APPROVED
Summary: **[Certain]** Delta memperbaiki ketiga temuan round 2 yang dicakup slice dan tidak menambah defect yang terlihat. File target di HEAD `262f9ab09` tidak berbeda dari commit `9b4f2b263`.

Round 2 findings:
- r2-d3-F1: fixed — [tracking-form.schema.ts](/Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/PO-Tracking/apps/web/src/features/purchase/tracking/tracking-form.schema.ts:62) menurunkan kedua form dengan `.omit().extend().strip()`. Base schema berbagi field dan refinements request tetap diterapkan di [tracking.schema.ts](/Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/PO-Tracking/packages/shared/src/purchase/tracking/tracking.schema.ts:133).
- r2-d3-F2: fixed — [use.tracking.ts](/Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/PO-Tracking/apps/web/src/features/purchase/tracking/use.tracking.ts:60) dan baris 73 memberi alasan spesifik pada masing-masing cast.
- r2-d4-F1: fixed — [tracking-shipment-form.test.tsx](/Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/PO-Tracking/apps/web/src/test/purchase/tracking/tracking-shipment-form.test.tsx:568) mengisi metode dan kuantitas sebelum `pending = true`, lalu mengirim form valid setelah render ulang.

Findings:
- none

Coverage: Lima file slice yang disebutkan, seluruh isi dalam batas bacaan perintah; plan bagian A7–A9; temuan dan disposisi terkait pada catatan round 2; bukti keamanan FE; katalog frontend dan backend yang berlaku; testing policy; checklist frontend-code-review, frontend-security-review, frontend-auth Checklist B, serta frontend-forms.

Limitations: Tes dan gate tidak dijalankan sesuai instruksi. Perilaku dan pesan schema ditinjau dari kode dan assertion yang ada, tanpa eksekusi tes.
```


## Follow-up found during the disposition

- Logout does not end access tokens: `apps/api/src/middleware/auth.ts` checks only the PASETO signature and expiry, so after a logout, a refresh reuse, an OIDC logout, or a role change (`rbac/account/account.service.ts:74`) the earlier access tokens stay valid up to 900 s. User decision 2026-11-20: fix in this PR as A10 (backend revocation) and A11 (cross-tab signal). Issue: [#387](https://github.com/mandalikaitdeveloper/erp-mwsh/issues/387).

## Approval binding

| Slice | Round | Reviewed commit | Later changes |
|---|---|---|---|
| e2 (A8, A9) | 3 | `9b4f2b263` | none yet |
| e1 (A7) | 3 | `9b4f2b263` | A11 touches the same auth files |
