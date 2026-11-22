# Purchase Order Tracking — CODE audit r4 (PR #378)

- Stage: CODE, audit round 4, delta only (round 4 of the cap of 5)
- Reviewed commit: `64c6abacc`; last reviewed: `9b4f2b263`; delta A10–A12 and evidence
- Reviewer: Codex CLI `gpt-6-luna`, effort `high`, `codex exec -s read-only`, 2 slices (f1 backend, f2 frontend)
- Builder: Claude Code `sonnet`; coordinator and security gate Claude Code `opus`

| Slice | Verdict | Findings |
|---|---|---|
| f1 | REVISE | r4-f1-F1 high, r4-f1-F2 high, r4-f1-F3 medium, r4-f1-F4 medium |
| f2 | APPROVED | - |

## Reviewer replies and dispositions

### f1

```text
Verdict: REVISE  
Summary: [Certain] Delta leaves two ways for revoked access to remain usable: a logout retry can skip the Redis write, and act-as tokens can outlive the revocation key. The act-as issuance path also does not order its token time under the account lock, and the race tests rely on fixed delays.

Findings:
- id: r4-f1-F1
  severity: high
  rule: S25 / A07 / API2
  path: apps/api/src/modules/auth/auth.service.ts:304
  evidence: If logout commits the refresh-token revocation but `revokeFamilyAccess` fails, the first request returns 503. A retry sees the revoked row, returns at line 306, and never retries the Redis write at lines 333–335. The controller then returns success. The old access token remains valid until expiry.
  fix: Make logout retries repair the family marker even when the refresh row is already revoked, or persist a retryable revocation intent and verify it completes before reporting success.

- id: r4-f1-F2
  severity: high
  rule: S25 / A07 / API2
  path: apps/api/src/lib/auth-revocation.ts:12
  evidence: Account revocation keys expire after `ACCESS_TOKEN_TTL_SEC + 60`, while act-as tokens can expire 60 minutes after issuance (`act-as-session.ts:9`, `act-as.service.ts:53–60`). An act-as token issued before a password reset is rejected while the key exists, then can be accepted again after the key expires and before the act-as session expires.
  fix: Keep account revocation entries longer than the longest access token, including act-as tokens, or cap act-as token expiry to the revocation-key lifetime.

- id: r4-f1-F3
  severity: medium
  rule: D14 / S25
  path: apps/api/src/modules/application/me/act-as/act-as.service.ts:53
  evidence: `issueResponse` calls `encryptAccess` without `issuedAt`; `paseto.ts:44` therefore sets it to the current time outside `lockAccountSessions`. A request that passed authentication before a password reset can finish starting or resuming act-as afterward. Its token then has an `iat` later than the account revocation marker, so the check at `auth.ts:89` accepts it.
  fix: Carry the originating access token’s issue time into act-as issuance and revalidate that credential under the account-session ordering before minting the token.

- id: r4-f1-F4
  severity: medium
  rule: T07
  path: apps/api/src/test/auth/auth.access-revocation.test.ts:213
  evidence: Both held-lock tests use fixed `Bun.sleep` delays to assume refresh or login queued before the role change. They do not synchronize on either waiter reaching the lock, and they do not assert that the returned token contains the old role before expecting 401.
  fix: Synchronize on both operations reaching the lock wait, then assert the issued token has the old role and is rejected after the role change.

Coverage: Read plan A10–A12, both security evidence files, r3 follow-up, the full delta, all ten requested files at HEAD, and act-as, account-lock, and OIDC token callers. Checked backend rules D12–D14, S20, S25, T01, T04, T07; backend auth and security review checklists; and testing policy. Frontend rules and checklists are n/a for this backend-only slice. OWASP coverage: Idempotency n/a; race conditions found; N+1 not found; A01/API1/API5/API7 not found; A02/API8 not found; A03 n/a; A04 not found; A05 not found; A06/API6 not found; A07/API2 found; A08 not found; A09 not found; A10 not found; API3 not found; API4 not found; API9 n/a; API10 n/a.

Limitations: Tests and gates were not run, per instruction. I did not inspect browser behavior; no frontend files are in this slice.
```

Disposition r4-f1-F1: Accepted (high). Confirmed at `auth.service.ts:306`: a retry after a failed `revokeFamilyAccess` returns early on the revoked row and reports success without the Redis entry. Fix: A13.
Disposition r4-f1-F2: Accepted (high). Confirmed: act-as tokens expire with their session (`ACT_AS_SESSION_MAX_MS` 60 min, `act-as.service.ts:53`) while revocation keys expire after `ACCESS_TOKEN_TTL_SEC + 60`. Fix: A13 keeps every revocation key at least as long as the longest access token, act-as included.
Disposition r4-f1-F3: Accepted (medium). Confirmed: `issueResponse` mints without `issuedAt` outside the account lock. Fix: A13 carries the authenticating token's `iat` into act-as issuance.
Disposition r4-f1-F4: Accepted (medium). Confirmed: fixed `Bun.sleep` delays at lines 214–239, no assertion of the old Role in the minted token. Fix: A13 synchronizes on the lock waiter and asserts the old Role.

### f2

```text
Verdict: APPROVED  
Summary: [Certain] Tidak ditemukan defect baru pada delta f2. Perilaku act-as, login akun yang sama, logout lintas-tab, dan penolakan pesan malformed sesuai spesifikasi A11.

Findings:
- None.

Coverage: Plan A10–A12; bukti security BE/FE; diff f2; keenam file target di `HEAD`; D12–D14, T07, L168; OWASP A01, A07, API2, API4, API5.  
Limitations: Tes, gate, dan pemeriksaan browser tidak dijalankan sesuai instruksi. Backend A10/A12 hanya ditinjau melalui bukti security karena berada di luar delta ini.
```


## Candidate lessons

- A revocation key TTL must cover the longest token it guards, act-as tokens included (r4-f1-F2).
- A revocation that writes to Redis after a commit must be repairable by a retry of the same request (r4-f1-F1).
- Every path that mints an access token takes its issue time under the account session ordering (r4-f1-F3, L168).

## Approval binding

| Slice | Round | Reviewed commit | Later changes |
|---|---|---|---|
| f2 (A11) | 4 | `64c6abacc` | none yet |
| f1 (A10, A12) | 4 | `64c6abacc` | A13 |
