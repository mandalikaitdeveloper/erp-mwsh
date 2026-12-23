# QC full inspection on main: CODE review FE, round 2

- Reviewed commit: 453795d5e (delta `git diff 18570b918..453795d5e`)
- Reviewer: antigravity:gemini-4-neon-high (Orca worker, detached review worktree, read-only; tree clean after the review). It replaces codex:gpt-6.3-astra (usage limit; user 2026-12-23)
- Author: claude:claude-opus-5-6
- Verdict: APPROVED (2 low)

## Dispositions

- F1: Accepted, low. The hint "Diisi dari pemeriksaan yang dikoreksi. Periksa lagi." can show without a copy when QC types the same reason. No entry changes. It goes with the next batch of web fixes; without one it is an accepted risk.
- F2: Accepted, low. Text of the evidence file, with the same batch.

## Reply

Verdict: APPROVED
Summary: [Certain] All six findings from round 1 (F1 to F6) are fixed in delta 18570b918..453795d5e with no high or medium defects added. The F3 behavior on an open dialog with no typed entries is consistent with BR20 and AB11, and the count dialog has no F1 defect. Two low findings remain: a heuristic reason match for the copied-lines hint in CheckDefectLines and a file-count typo in the FE security evidence file.

Findings:
- id: F1
  severity: low
  rule: BR20
  path: apps/web/src/features/qc/incoming/components/incoming-decision-lot.tsx:152-154
  evidence: [Certain] CheckDefectLines decides whether to show "Diisi dari pemeriksaan yang dikoreksi. Periksa lagi." by checking `start?.defects.some(({ reason }) => values.defects.some((line) => line.reason === reason))`. Scenario: device B saved a Release with 3 issues ("Lecet") and a corrector reversed it; device A had an older draft so the form opens empty (`withoutCopiedLines`). When QC on device A types Total Issue 1 and enters the same defect reason "Lecet", `before` becomes truthy and shows the copied-from-corrected-check hint even though nothing was copied. `incoming-decision-base.test.tsx:120` typed "Penyok", so this path was not exercised.
  fix: Track whether the form actually started with copied lines (for example, derive a boolean from `start.defects.length > 0` in `useIncomingDecisionForm` and pass it into `CheckDefectLines`) instead of matching defect reason strings.
- id: F2
  severity: low
  rule: -
  path: docs/reviews/2026-12-22-qc-full-inspection-main-fe-security.md:9
  evidence: [Certain] Line 9 states `Delta reviewed: git diff 18570b918..b36a5daa7 -- apps/web, the fixes of the CODE review round 1. 14 files, 7 source files.`, whereas `git diff --stat 18570b918..b36a5daa7 -- apps/web` contains 14 files consisting of 8 source files (`full-inspection-move-card.tsx`, `incoming-decision-dialog.tsx`, `incoming-decision-lot.tsx`, `incoming-final-dialog.tsx`, `incoming-decision-forms.ts`, `use.incoming-count.ts`, `use.incoming-decision-form.ts`, `use.qc-draft.ts`) and 6 test files.
  fix: Update `7 source files` to `8 source files` on the next edit to the evidence file.

Coverage: [Certain] Verified HEAD `453795d5e` and reviewed the full round-2 delta `18570b918..453795d5e` (commits `2513b0a23`, `370797739`, `618b338c9`, `b36a5daa7`, `aa0df1ce6`, `453795d5e`; all 15 changed files read in full: 8 source files, 6 test files, and `docs/reviews/2026-12-22-qc-full-inspection-main-fe-security.md`). Also read `AGENTS.md`, `CLAUDE.md`, `docs/product-context.md`, `docs/DESIGN.md`, `docs/conventions/testing-policy.md`, frontend rules and review/security checklists, `owasp.md`, round-1 review `docs/reviews/2026-12-23-qc-full-inspection-main-code-fe-r1.md`, newest `docs/modules/qc/full-inspection/{README,ui}.md` and `docs/plans/2026-12-22-qc-full-inspection-main.md` on `feature/qc-full-inspection`, and supporting files (`count-done-dialog.tsx`, `incoming-count-dialog.tsx`, `count-lot-dialog.tsx`, `incoming-count-correction-dialog.tsx`, `lot-dialog-frame.tsx`, `lot-draft-notice.tsx`, `incoming-decision-actions.tsx`, `incoming-decision-status.tsx`, `incoming-detail.tsx`, `use.incoming-decision-recovery.ts`, `use.lot-command-recovery.ts`, `use.qc-command.ts`, `use-command-outcome.ts`, `use-command-key.ts`, `use-command-attempt-slot.ts`).
- Round-1 F1: fixed in `incoming-final-dialog.tsx` (keeps sent lot A across sending, failure, and replay; shows `leftList(lot_code)` on the next lot or `CountDoneDialog`; transitions cleanly to B via `key={row.lot.slug}` with B reading its own draft) and narrower F1 fixed in `incoming-decision-dialog.tsx` (`recovery.command.attempt ? draft : null` preserves A when reopened during the first send). Verified `incoming-count-dialog.tsx` and `count-lot-dialog.tsx` have no such defect: `sentLot` already keys on `attempt`, `kept` checks `lot.slug === live.slug`, and `if (!shown) return null` unmounts `CountLotDialog` before mounting the next lot.
- Round-1 F2: fixed in `incoming-final-dialog.tsx:204` (`draft.restored && !uncertain && !busy`), matching `incoming-decision-dialog.tsx:136` and `count-lot-dialog.tsx:306`; covered by `incoming-sent-lot.test.tsx:154-187`.
- Round-1 F3: fixed in `incoming-decision-forms.ts:285-286`, `use.qc-draft.ts:75,133-136`, `use.incoming-decision-form.ts:175-179,188-190,249`, and `incoming-decision-lot.tsx:152-154`; covered by `incoming-decision-base.test.tsx:90-149`. Behavior judgment: when a new check arrives in an open dialog, starting empty even if QC typed nothing prevents silently injecting lines from another check (consistent with BR20), and a subsequent fresh open without a draft restores the AB11 copy (consistent with AB11). One low finding (F1 above) on the copied-line hint heuristic.
- Round-1 F4: fixed in `full-inspection-move-card.tsx:140` and `use.incoming-count.ts:83` (`discard()` on open only when no kept attempt exists); covered for move, count, and count correction in `incoming-full-inspection-move.test.tsx:298-376`.
- Round-1 F5: fixed in `incoming-decision-lot.tsx:260` (`sebelum sortir + ... sortir`), aligned with newest `ui.md` and updated tests (`incoming-decision-hold.test.tsx`, `incoming-full-inspection-quality.test.tsx`, `incoming-recheck-issues.test.tsx:125-132`).
- Round-1 F6: verified closed in the plan ledger on `feature/qc-full-inspection` with mutation proof recorded for AC42 and AC43.

### Coverage (owasp.md)
- Idempotency: not found (F4 fixed). Checked `full-inspection-move-card.tsx:138-143`, `use.incoming-count.ts:81-86`, `incoming-final-dialog.tsx:75`, `use.incoming-decision-form.ts:238`, `use-command-outcome.ts`, `use-command-key.ts`, and `incoming-full-inspection-move.test.tsx:298-376`; one key per dialog open, retry keeps key in same dialog, reopen after sure refusal gets a new key, uncertain outcome keeps key and payload (FS10, FS12).
- Race conditions: not found (F1 to F3 fixed). Checked detail updates during in-flight first send, refusal before/after reload, lost answer close/reopen, draft read vs reset, and stage/base changes across `incoming-final-dialog.tsx`, `incoming-decision-dialog.tsx`, `incoming-count-dialog.tsx`, `use.incoming-decision-form.ts`, and `use.qc-draft.ts`.
- N+1: not found. Delta adds no API call or per-row request; existing exact-call assertions are unchanged (FD06, FQ07).
- A01 Access control / API1 / API5 / API7: not found in delta. No route, guard, permission key, or outbound URL changed; existing `<Can>` and `usePermissions` gates remain intact. Tenant isolation n/a (S09).
- A02 Misconfiguration / API8: n/a, no config, headers, CORS, or env changed in delta. Known FS08 CSP gap remains unchanged.
- A03 Supply chain: n/a, no dependency or lockfile changed.
- A04 Cryptography: n/a, no crypto, secret, or token code changed.
- A05 Injection: not found. New user-facing text (`leftList(lotCode)` and `sebelum sortir` footer) renders as React text only; no `dangerouslySetInnerHTML` or print HTML changes in delta (FS03).
- A06 Insecure design / API6: not found in delta. Lot isolation during in-flight sends, form locking during pending saves, and check-base isolation for drafts are enforced; low finding F1 is display hint text only.
- A07 Authentication / API2: n/a, no auth, session, or token refresh code changed in delta.
- A08 Data integrity: not found in delta (F1 to F4 fixed). Lot A entries cannot leak into Lot B payload or draft; restored draft cannot be cleared mid-flight; stale base cannot copy corrected-check lines/photos. Outbox n/a (J02).
- A09 Logging and alerting: n/a, no server logging or alerting code touched; no `console.*` added in FE delta.
- A10 Exceptional conditions: not found in delta. Refusals, terminal errors, stale versions, and lost answers are handled cleanly across `incoming-final-dialog.tsx`, `incoming-decision-dialog.tsx`, and `incoming-count-dialog.tsx` (FS06, FS12).
- API3 Object properties: not found. No wire DTO or request payload fields added in delta; `origin` and `base` remain form-local (FD01, FS09).
- API4 Resource consumption: n/a, no new requests, limits, or unbounded loops in delta.
- API9 Inventory: n/a, no endpoints added or changed in delta.
- API10 Third-party APIs: n/a, no third-party integration touched.

Limitations: [Certain] Read-only static review of the FE round-2 delta only. No files were modified, and no tests, typecheck, conventions, arch, security scans, or browser checks were executed; verification relies on author evidence on `b36a5daa7` (web logic 1,262, UI 1,509, arch 11 pass; typecheck and conventions 0 errors) and `453795d5e` (`check:security` PASS). Backend authorization, transactions, activity logs, and visual/narrow-viewport rendering were not verified here.
