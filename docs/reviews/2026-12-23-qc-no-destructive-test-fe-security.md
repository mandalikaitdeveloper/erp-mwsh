# Frontend Security Review — QC removal of the destructive special test (fe track)

Scope: apps/web/src/features/qc/incoming, apps/web/src/features/qc/issue, apps/web/src/features/qc/components/qc-labels.ts (diff c1f2f05ea..HEAD -- apps/web)
Skill: frontend-security-review
Findings: none
Remediation: none needed
Re-review: bun run check:security -- --base 8037fb5a6 (merge base of origin/main and HEAD) --head HEAD → security-quality: PASS (58 changed files, 1 security scope(s))
Re-review: after CODE review r1 F1–F4 (type, test, prop, and comment cleanup; no new request, storage, or rendering) → security-quality: PASS (61 changed files, 1 security scope(s))
Re-review: `6c895bf32..7d0cf658c` for apps/web (`8a740f7df`, `6919fa684`, `7d0cf658c`; section below), findings none → `bun run check:security -- --base 8037fb5a6 --head HEAD` on `7d0cf658c`: exit 0, security-quality: PASS (122 changed files, 2 security scope(s))
Re-review: `7d0cf658c..27e978b90` for apps/web, the merge `9fd2981bc` of PR #1078 (form templates) and the fix `27e978b90` (section below), findings none → `bun run check:security -- --base c7995607e --head HEAD` on `27e978b90`: exit 0, `security-quality: PASS (129 changed files, 2 security scope(s))`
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
- A01 Access control / API1 / API5 / API7: not found — no guard, `<Can>`, or sidebar entry changed. "Balik" is on unless the answer
  says `LOT_SORTED`; this is UX only. The backend refusal and the lot lock are the boundary. Verified after merge: the API refuses only
  `LOT_SORTED` and keeps stock integrity (be record, late reversal). Since `8a740f7df` the contract knows only `LOT_SORTED`, so an answer
  with `LOT_DECIDED` fails the parse.
- A02 Misconfiguration / API8: n/a — no config, env, or header change.
- A03 Supply chain: n/a — no dependency change.
- A04 Cryptography: n/a — no token, cookie, or storage change.
- A05 Injection: not found — the prints lose a row and three columns. Every value they still show passes `renderDocumentPrintHtml`
  escaping; the FS03 tests of the BA and Laporan Kualitas pass. `purpose_detail` renders as React text.
- A06 Insecure design / API6: not found — the browser computes totals for display only. The server computes `held_qty`, REJECT, and
  the totals (FD09).
- A07 Authentication / API2: n/a — no auth flow touched.
- A08 Data integrity: not found — `parseDecisionDraft` reads the browser draft as `unknown`. It removes only the key `destructive` from
  each card (own keys copied with `Object.fromEntries`, so no prototype write), then runs the strict Zod parse (FT03). Since `8a740f7df`
  the request sends no tick, and the API refuses one with 422 (AB13); the API writes no tick either.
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

## Re-review of 6c895bf32..7d0cf658c

Reviewer: claude:claude-opus-5-5 (ARC, Orca task `task_d7f49871f0c1`, QA finding Q2). This model built the three commits.
Commits for apps/web after the fe track:

- `8a740f7df`: `toSpecialTest` sends no `destructive`; the card schema drops the `omit` key; `ISSUE_REVERSAL_BLOCKED` is keyed by
  `QCIssueReversalBlockedDTO` (only `LOT_SORTED`), and `issue-detail.tsx` loses its narrowing; the tests follow.
- `6919fa684`: `specialTestField` (`incoming-decision-forms.ts:588`) maps the bare card path to Standar only for
  `QC_SPECIAL_DEFAULT_MISSING`; any other refusal there is the form message (F2).
- `7d0cf658c`: one UI test (Q3), no source change.

The added lines have no `apiFetch`, `localStorage`, `sessionStorage`, `navigate(`, `window.location`, `dangerouslySetInnerHTML`,
`import.meta.env`, `console.`, `eval`, or `new Function`. No route, guard, `<Can>`, sidebar entry, or permission key changed.

Checked:

- **Request** [Certain, read and run]. The card request holds the name, the plan key, the chosen version and its reason, Total Issue,
  and the lines; no tick and no quantity (AB1). The move request holds the versions, the key, the lot, and the check; no reason. The
  idempotency key lifecycle of both commands is unchanged (FS10, FS12).
- **Draft parse of the old tick** [Certain, read and run]. `parseDecisionDraft` and `withoutTick` (`incoming-decision-form.schema.ts:74`)
  are unchanged. A kept card with the tick, true or false, opens without it and saves without it (AC58 tests).
- **Error mapping of F2** [Certain, read and run]. The 422 `Unrecognized key: "destructive"` at `decision_items.0.special_tests.0` maps
  to no field, so `showQCApiError` puts it in the root error. `QCFormError` (`qc-ui.tsx:39`) renders it as React text, not HTML. The
  Q3 test proves the form message, no error under Standar, the open dialog, and every entry. A mutation back to Standar fails it.
  `QC_SPECIAL_DEFAULT_MISSING` still reaches Standar. `QC_SPECIAL_TEST_NOT_ALLOWED` and `QC_SPECIAL_SAMPLE_ABOVE_LOT` keep the notice
  above "Simpan". `SAMPLING_PLAN_CHANGED` has no path and keeps "Tampilkan Rencana Terbaru".
- **No value echoed unsafely** [Certain, read]. The message names a key that the browser sent. It reaches the page as text only, and
  no log, URL, or storage holds it (FS03, FS06, FS11).
- **Reversal text** [Certain, read]. `ISSUE_REVERSAL_BLOCKED[issue.reversal_blocked]` reads a value that the strict enum parse already
  allows, so no unknown key reaches the lookup.

Findings: none. Severity count: High 0, Medium 0, Low 0.
Coverage changes against the first review: A01 and A08 as corrected above; A03 n/a (no package change); every other line unchanged.

Checks of this re-review (head `7d0cf658c`):

- `bun run --cwd apps/web test:ui src/test/qc/incoming/incoming-special-test.test.tsx`: 43 pass, exit 0. The mutation run failed the
  Q3 test (exit 1), and the code was restored.
- `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/web gate`: exit 0 (arch 11, logic 5625 pass).
- `bun run check:security -- --base 8037fb5a6 --head HEAD` on `7d0cf658c`: exit 0, `security-quality: PASS (122 changed files, 2 security scope(s))`.

## Re-review of 7d0cf658c..27e978b90

Reviewer: claude:claude-opus-5-5 (ARC, Orca task `task_5fd887b481ad`). This model made the merge and the fix.
Scope: the integration only. PR #1078 itself has its own evidence on main: `docs/reviews/2026-12-22-qc-hold-texts-fe-security.md` and
`docs/reviews/2026-12-22-qc-hold-texts-be-security.md`.

Commits:

- `9fd2981bc`: two of the four resolved source conflicts are on this side.
  - `decision-hold-panel.tsx`: against our parent `560160baf`, it takes main's props (`incoming`, `ba`, `uncertain`) and main's
    `LotBaSection` call with the BA texts. Against main, it drops `sortMoveNeedsReason`, the warning of a destructive sort, and the
    `uom` prop of `StoredSpecialTests`.
  - `ba-hold-print.ts`: against our parent, it takes main's `baForm({ item, lot, check, ... })`. Against main, it drops `destroyedQty`
    and its row "Unit rusak karena uji".
- `27e978b90`: test fixtures only for apps/web (`inspection-form-print.test.ts` loses `destructive` and `issue`).

No added line in apps/web has `apiFetch`, `localStorage`, `sessionStorage`, `navigate(`, `window.location`, `dangerouslySetInnerHTML`,
`import.meta.env`, `console.`, `eval`, or `new Function`. No route, guard, `<Can>`, sidebar entry, or permission key changed against
main or against our parent.

Checked:

- **BA write gates** [Certain, read]. `LotBaSection` and the BA text dialog are main's code, unchanged. The writes go to the PATCH
  hold-action routes, which keep `requirePerm` (`qc.incomingDecide`, `qc.incomingCount`) and the version and key checks of main.
- **Escaping in both prints** [Certain, read and run]. Both prints render through `renderDocumentPrintHtml`. It escapes section titles
  (`print-report.ts:439`) and the text of part IV (`print-report.ts:396-397`). Tests: the BA texts `ba-hold-print.test.ts:301` (AB5 a), the
  special-test name in the BA `ba-hold-print.test.ts:205`, and the special-test name, note, and reason in the inspection form
  `inspection-form-print.test.ts:195` (AB5 b). Web `test:ui src/test/qc` on this content: 1733 pass, exit 0 (task `task_e020fa7adc8f`).
- **No removed field shown** [Certain, read]. The BA print has no destroyed-unit row; the inspection form shows each special test with
  its name and result only (form-templates BR16-BR18).

Findings: none. Severity count: High 0, Medium 0, Low 0.
