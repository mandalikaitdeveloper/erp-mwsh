# Frontend Security Review — QC removal of the destructive special test (fe track)

Scope: apps/web/src/features/qc/incoming, apps/web/src/features/qc/issue, apps/web/src/features/qc/components/qc-labels.ts (diff c1f2f05ea..HEAD -- apps/web)
Skill: frontend-security-review
Findings: none
Remediation: none needed
Re-review: bun run check:security -- --base 8037fb5a6 (merge base of origin/main and HEAD) --head HEAD → security-quality: PASS (58 changed files, 1 security scope(s))
Re-review: after CODE review r1 F1–F4 (type, test, prop, and comment cleanup; no new request, storage, or rendering) → security-quality: PASS (61 changed files, 1 security scope(s))
Status: PASS

## Frontend Security Review — remove "Uji merusak sampel" (T14, plan 2026-12-22-qc-no-destructive-test)

Commits reviewed: `2e94403ef` (T12), `7bd3686f6` (T13), `6c895bf32` (fix). The change removes UI, fields, and texts. It adds no
API call, no route, no permission key, no storage access, no redirect, and no HTML rendering. A grep of the added lines for
`apiFetch`, `localStorage`, `sessionStorage`, `navigate(`, `window.location`, `dangerouslySetInnerHTML`, `import.meta.env`,
`console.`, `eval`, and `new Function` has no hit.

Entry points reviewed: 6
- Cek Kualitas dialog (`special-test-card.tsx`, `incoming-decision-lot.tsx`) → `useIncomingDecide` → `incoming-decision.service.ts`
  `decide` → `POST /api/app/qc/incoming/:slug/decisions` with `requirePerm(qc.incomingDecide)`.
- Tindak Lanjut Hold and Hasil Sortir (`decision-hold-panel.tsx`, `sort-result-form.tsx`) → the same decide chain.
- Pindahkan ke Sortir 100% (`full-inspection-move-card.tsx`, `<Can allOf={[qc.incomingRelease, PO read]}>`) → `useIncomingFullInspection`
  → `incomingService.orderFullInspection` → `POST /api/app/qc/incoming/:slug/full-inspections` with `requirePerm(qc.incomingRelease)`.
- Keputusan Akhir, Riwayat, lot quantities, BA print, Laporan Kualitas: read and print only; the data comes from the Incoming read.
- Goods Issue detail "Balik Pengeluaran" (`issue-detail.tsx`, `has(qc.issueReverse)`) → `useIssueReverseCommand` → `issueService.reverse`
  → `POST /api/app/qc/issues/:slug/reverse` with `requirePerm(qc.issueReverse)`.
- Goods Issue list (`issue-list-table.tsx`): read only.

### 🔴 Must fix
None.

### 🟡 Should fix
None.

### Coverage (owasp.md)
- Idempotency: not found — the move card still sends through `command.submit` of its page-owned command. One key per attempt, and a
  resend reuses the key and the body (FS10, FS12). The tests "Kirim Ulang sends the same move" and "a kept attempt still sends its
  own body again" pass. The decide and reverse commands keep their key lifecycle.
- Race conditions: not found — `expected_version` and `expected_lot_version` are sent as before. The backend owns the lot lock.
- N+1: not found — no API call added. No call per row or in a loop (FD06). The hook tests assert exact call lists (FQ07).
- A01 Access control / API1 / API5 / API7: not found — no guard, `<Can>`, or sidebar entry changed. "Balik" is now on for an answer
  with `LOT_DECIDED`, but this is UX only. The backend refusal and the lot lock are the boundary. Verify after merge: T8 refuses only
  `LOT_SORTED` and keeps stock integrity.
- A02 Misconfiguration / API8: n/a — no config, env, or header change.
- A03 Supply chain: n/a — no dependency change.
- A04 Cryptography: n/a — no token, cookie, or storage change.
- A05 Injection: not found — the prints lose a row and three columns. Every value they still show passes `renderDocumentPrintHtml`
  escaping; the FS03 tests of the BA and Laporan Kualitas pass. `purpose_detail` renders as React text.
- A06 Insecure design / API6: not found — the browser computes totals for display only. The server computes `held_qty`, REJECT, and
  the totals (FD09).
- A07 Authentication / API2: n/a — no auth flow touched.
- A08 Data integrity: not found — `parseDecisionDraft` reads the browser draft as `unknown`. It removes only the key `destructive` from
  each card (own keys copied with `Object.fromEntries`, so no prototype write), then runs the strict Zod parse (FT03). The request
  sends `destructive: false` as a constant. The UI has no way to send `true`, and the backend writes its own constant (N2).
  Verify after merge: T7.
- A09 Logging and alerting: n/a — no logging added.
- A10 Exceptional conditions: not found — the move card maps every refusal to a card message (`showQCApiError(..., () => null)`).
  The post-replay lists lose `QC_SPECIAL_TEST_DESTRUCTIVE_REFUSED` and `QC_SPECIAL_SAMPLE_LOT_DECIDED`. If an older server still sends
  one of them after a lost answer, the command stays uncertain and keeps its key, so it never sends a new key (FS12).
- API3 Object properties: not found — the requests lose fields (the move `reason`) and send no new field.
- API4 Resource consumption: n/a — no list, upload, or export changed.
- API9 Inventory: n/a — no route added or removed in apps/web.
- API10 Third-party APIs: n/a — no third-party call.

### ✅ Checked, no issue
- Authorization: the 2 write controls keep their gates. The move uses `qc.incomingRelease` and the reversal uses `qc.issueReverse`,
  the same keys as the backend `requirePerm`. No new screen.
- Tokens: no Web Storage access added; the draft storage holds form entries only; no server-side store writes.
- Integrity: no authority field in a request; the idempotency key lifecycle is unchanged; no personal data in URLs.
- Rendering: no `dangerouslySetInnerHTML`; the print builders escape every interpolated value (FS03 tests pass).
- Uploads and downloads: unchanged; the defect photos keep their existing upload path.
- Dependencies: no package change, so `bun run check:audit` is not needed.
