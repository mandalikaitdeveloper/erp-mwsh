# Security review: QC full inspection on main, fe track (T21)

Date: 2026-12-23
Branch: feature/qc-full-inspection-fe
Plan: docs/plans/2026-12-22-qc-full-inspection-main.md (T21)
Position: FE (self-review, team mode; holder Kujangga). The CODE review by another model family is still due.
Diff reviewed: `git diff 87439ca0d..8e1707240 -- apps/web` (T15 1dcbc94ab, T16 277278a4d, T17 303d52ebb, T18 640f001f6, T19 0c4ba605a,
T20 8e1707240). 86 files, 42 source files.
Delta reviewed: `git diff 18570b918..b36a5daa7 -- apps/web`, the fixes of the CODE review round 1. 14 files, 8 source files. See section 11.
Delta reviewed: `git diff 453795d5e..ed4854dda -- apps/web`, the focus of a refused save and F1 of the CODE review round 2. 16 files, 9 source files. See section 12.

Scope: apps/web/src/features/qc (incoming, issue, components, use.qc-draft.ts)
Skill: frontend-security-review
Findings: 0 (0 high, 0 medium, 0 low)
Remediation: none needed. The fixes of F1 to F5 of the CODE review are in 2513b0a23, 370797739, 618b338c9, and b36a5daa7. The fix of F1 of round 2 is in ed4854dda.
Re-review: 2026-12-23, `bun run check:security -- --base 63743280d7640829f851947529e5c608770386fb --head HEAD` on the commit of this file → `security-quality: PASS (140 changed files, 1 security scope(s))`.
Re-review: 2026-12-23, the delta 18570b918..HEAD after the CODE review fixes, `bun run check:security -- --base 0369fc96a --head HEAD` on the commit of this file → `security-quality: PASS (141 changed files, 1 security scope(s))`.
Re-review: 2026-12-23, the delta 453795d5e..HEAD (focus of a refused save, r2 F1), `bun run check:security -- --base 0369fc96a --head HEAD` on the commit of this file → `security-quality: PASS (145 changed files, 1 security scope(s))`.
Status: PASS

The review of the first build (`feature/qc-full-sorting-fe`) was an input only. Its F1 was checked again on this code, see section 8.

## Entry points reviewed

Entry points reviewed: 7

| Screen | Component → hook → service | Backend route (api.md) | Keys in the UI |
|---|---|---|---|
| Move of a HOLD (new) | `FullInspectionMoveButton` → `FullInspectionMoveCard` → `useIncomingFullInspection` → `orderFullInspection` | `POST /qc/incoming/:slug/full-inspections` | `qc:incoming:release` + PO category `read` (`full-inspection-move-card.tsx:75`) |
| Cek Kualitas: "Sortir 100%", its result, "Cek ulang" (changed) | `IncomingDecisionDialog` → `useIncomingDecisionForm` → `useIncomingDecide` → `decide` | `POST /qc/incoming/:slug/decisions` | `qc:incoming:decide` + PO category `read` (`incoming-detail.tsx:64`) |
| Keputusan Akhir with the issues of a "Cek ulang" (changed) | `IncomingFinalDialog` → `useIncomingDecide` → `decideFinal` | the final decision route, unchanged | `qc:incoming:release` + PO category `read` (`incoming-detail.tsx:65`) |
| Cek Kuantitas: "Hitung 100%" and its result (changed) | `CountLotDialog` → `useIncomingCountCommand` → `count` | `POST /qc/incoming/:slug/counts` | `qc:incoming:count` + PO category `read` and `receive` (`incoming-detail-view.tsx:80`) |
| Koreksi Hitung (changed) | `IncomingCountCorrectionDialog` → `useIncomingCountCommand` → `correctCount` | `POST /qc/incoming/:slug/corrections` | the count keys, and `qc:incoming:release` while "Hitung 100%" waits (`incoming-count-history.tsx:84`) |
| Goods Issue: Balik Pengeluaran, Pengembalian (changed) | `IssueDetailView` → `useIssueReverseCommand`, `useIssueReturn` | the reverse and return routes, unchanged | unchanged |
| Riwayat, BA, Laporan Kuantitas, Laporan Kualitas (changed, read only) | history components, `prints/` | `GET /qc/incoming/:slug` | `qc:incoming:read` + PO category `read` (`use.lot-print.ts:14`) |

## Checklist

### 1. Authorization (FS01)

- No new route, sidebar entry, or permission key. Every key comes from `PERMISSIONS` or `poPermission`. No super-admin logic was added.
- The move never asks for `receive` (AC16).
- BR18: `correctionNeedsRelease` adds the release key to "Koreksi". An open dialog without the key closes its form
  (`incoming-count-correction-dialog.tsx:45`). An unknown attempt stays visible.
- Tests: `incoming-full-inspection-move.test.tsx` → "the permission matrix of the full inspection on the Incoming page", "AC16 …",
  "FQ04 …", and "AC35 …".
- The hidden buttons are no guard. The be branch was read at b7ffe71ff and is not merged here:
  - `/full-inspections` has `requirePerm(PERMISSIONS.qc.incomingRelease)`, and its service checks the category `read` key.
  - `/corrections` asserts the release key for a count with an open order, before any write.
  - A full count or a sort result without an open order needs the release key.
- Verify after merge: the 403 tests of these three rules.

### 2. Tokens, session, and browser storage (FS02, FA07)

- No token handling changed. No new `localStorage`, `sessionStorage`, or cookie use.
- Drafts stay in the present store with one key per account, form, and lot (`use.qc-draft.ts:10`). Zod parses each stored draft.
- `origin` and `base` are form-only. The converters build the request field by field, so neither goes into a body.
- BR20: a form takes no entry before its draft is read. Entries of another check or HOLD fill nothing (AC45, AC47).
- The page remounts when the user, the grants, or act-as changes (`incoming-detail.tsx`, key `session.revision`).

### 3. Transport and auth errors (FS07, FS08, FD03)

- The new call goes through `incoming.service.ts:95` and `apiFetch`. `incomingPath` encodes the slug.
- No new `fetch` or refresh call. The 401, 403, and 429 handling did not change.
- A lost access hides the lot and the dialog. The unknown move keeps its notice without a resend.

### 4. Env and bundle (FS05)

- No `VITE_*` or `import.meta.env` use added.

### 5. Rendering untrusted content (FS03)

- No `dangerouslySetInnerHTML`, `eval`, `new Function`, `href`, or `target="_blank"` added.
- Reasons and account names render as React text. `renderDocumentPrintHtml` escapes the new print fields, cells, titles, and blocks.

### 6. Redirects (FS04)

- No `navigate`, `window.location`, or `window.open` added.

### 7. Errors (FS06)

- No `console.*` or stack added. Refusals show `ApiClientError.message` or a fixed Indonesian text.

### 8. Client trust and integrity (FF05, FS09–FS12)

- The move sends both versions, the lot, the check, and the reason. It sends no account, time, BA number, or quantity.
- `checked_qty` and `full_count` are claims of QC. The server compares them with the locked lot.
- Hidden entries stay out of the request (`toDecisionCommand` in `incoming-decision-forms.ts`).
- The question above 110% keeps the checked request. Its answer adds only `confirm_over_tolerance`. A changed version, HOLD, or stage ends it.
- FS10: the page owns each attempt. The same input keeps its key after a refusal in the same dialog. Another input, or a new open without a
  kept attempt, gets a new key.
- FS12: the added post-replay codes equal api.md → Lost answers. On the be branch, each one is raised after the second replay lookup:

| Command | Added codes | Place |
|---|---|---|
| Quality check | `QC_FULL_INSPECTION_NOT_OFFERED`, `QC_DOWNSTREAM_EXISTS` | `use.incoming-decide.ts:16` |
| Count, count correction | `QC_FULL_INSPECTION_NOT_OFFERED` | `use.incoming-count.ts:33` |
| Move | `STALE_VERSION`, `QC_STATE_INVALID`, `QC_FULL_INSPECTION_NOT_OFFERED` | `use.incoming.ts:333` |
| Reversal, loan return | `QC_LOT_SORTED` | `use.issue.ts:89`, `:62` |

- A 422 without a listed code and a 429 stay uncertain with the same key and body. An account change stops a waiting resend.
- One unknown write at a time: an unknown move locks the other writes of the Incoming, and each of them locks the move.
- F1 of the first build does not occur here. The sent 0 of an unknown Release goes away when a refusal unlocks the form. Test: "FS12 a move
  behind an unknown Release: …".
- No personal data in a URL or a query key.

### 9. Uploads and downloads

- No new upload, download, or CSV export. The photo picker did not change its limits.

### 10. Dependencies

- No package or lockfile changed, so `check:audit` is not required.

### 11. Delta of the CODE review round 1 (18570b918..b36a5daa7)

- F1: a sent final decision keeps its lot until the refusal shows. Entries of lot A never fill lot B, and B opens on its own draft
  (`incoming-final-dialog.tsx`). A quality dialog that opens again while its save runs shows the sent lot (`incoming-decision-dialog.tsx`).
- F2: "Mulai dari awal" is absent while a save runs or is uncertain, so the sent entries and their draft stay.
- F3: a form whose entries belong to another check starts without the lines, the quantity, and the photos of a corrected check.
- F4: a new open of the move, the count, and the count correction drops the key only without a kept attempt. An unknown result keeps its key and body.
- F5: a text of the footer only.
- Authorization, tokens, transport, env, redirects, uploads, and dependencies: no added line. The new message is React text with a lot code.
- Tests: `incoming-sent-lot.test.tsx`; `incoming-full-inspection-move.test.tsx` → "F4 one key for each open dialog"; `incoming-decision-base.test.tsx`
  → "a form that starts again after another check …".

### 12. Delta after the CODE review round 2 (453795d5e..ed4854dda)

- 18b18f85b: the count, quality, final, and batch dialogs move the focus of a refused save in an effect after the render of the errors. The
  focus reads the DOM of its own form only. It sends nothing and changes no value.
- The lock of the fields, the idempotency key, and the kept attempt did not change (FS10, FS12). The question above 110% still sends the
  checked request only after its own "Simpan".
- ed4854dda: a line that the form copied from another check has the form-only mark `copied`. The draft on the device keeps it, and Zod parses it.
  The converter builds each line field by field, so the mark is in no request. Test: `incoming-decision-form.schema.test.ts` → "AB11 a corrected
  first check …".
- Authorization, tokens, transport, env, rendering, redirects, uploads, and dependencies: no added line.

### Coverage (owasp.md)

- Idempotency: found and checked. One key per attempt on the outcome layer; a lost answer keeps the key and the body (FS10, FS12).
- Race conditions: checked. A move, count, or check by another user ends the open offer or empties entries that no longer fit. The lot lock and
  the versions of the server decide.
- N+1: not found. The move is one call, and no call runs per row. The sort result reads no sampling plan.
- A01 Access control / API1 / API5 / API7: the keys match api.md. The server tests are "verify after merge". No user-supplied URL.
- A02 Misconfiguration / API8: n/a, no config changed. The known FS08 gap (no CSP) stays.
- A03 Supply chain: n/a, no package changed.
- A04 Cryptography: n/a, no secret or crypto code changed.
- A05 Injection: checked. React text and escaped print HTML only.
- A06 Insecure design / API6: checked. Only the release key moves a HOLD. Staff cannot end an open "Hitung 100%" with a correction (BR18).
- A07 Authentication / API2: n/a, no change.
- A08 Data integrity: checked. The issues of a "Cek ulang" stay in REJECT (BR19). The server computes the stored quantities.
- A09 Logging and alerting: the server writes the activity log of the move (read on the be branch). Alerting has no rule.
- A10 Exceptional conditions: checked. A response that does not parse counts as an unknown result.
- API3 Object properties: checked. Strict shared schemas; no owner, status, or computed total in a body.
- API4 Resource consumption: checked. The shared schema bounds the reasons, and a KG lot above 500 boxes has no full count.
- API9 Inventory: the new endpoint is in api.md. The Postman collection belongs to the records task.
- API10 Third-party APIs: n/a, none used.

## Older than this change (no finding of this diff)

- The correction of a decision and the reversal of a loan return use `useQCMutation`, which has no uncertain state. The module README lists it
  as a follow-up.

## Track checks (on 8e1707240)

- `bun run --cwd apps/web test:logic src/test/qc` → exit 0, 1260 passed.
- `bun run --cwd apps/web test:ui src/test/qc src/test/purchase/po/po-reject-followups.test.tsx` → exit 0, 1469 passed.
- `bun run --cwd apps/web typecheck` → exit 0. `bun run check:parity` → exit 0.
- `bun run --cwd apps/web check:conventions` → exit 0, 0 error, 2 warn, both outside `features/qc`. `check:arch` → exit 0, 11 passed.
- `bun .agents/skills/frontend-verify/scripts/verify-greps.ts --include-ui` → exit 0, `no hit (6a-6i, 7597 added line(s))`.
- On b36a5daa7: `test:logic src/test/qc` → exit 0, 1262 passed. `test:ui` with the same paths → exit 0, 1509 passed. `typecheck` → exit 0.
  `check:conventions` → exit 0, 0 error, 2 warn. `check:arch` → exit 0, 11 passed. `verify-greps.ts --include-ui` → exit 0, no hit.
- On ed4854dda: `test:logic src/test/qc` → exit 0, 1262 passed. `test:ui src/test/qc/incoming` → exit 0, 1088 passed. `typecheck` → exit 0.
  `check:conventions` → exit 0, 0 error, 2 warn. `check:arch` and `verify-greps.ts` did not run on this commit.
- Not run: the web suites outside QC, `build`, and any browser check.
