# Plan: Pisah Draft fills the rest by itself and explains a refused split

Date: 2026-12-30 · Branch: `bugfix/po-draft-split` (flow §2.0) · Tier: Bug · Job: bugfix
Modules: [purchase/draft-flexibility](../modules/purchase/draft-flexibility/README.md)

## Brief

- Goal: the split page accepts a quantity above "Awal", and a refused split names a PO that does not exist.
- Expected result: the columns always add up to "Awal", and a refusal says why the item cannot be divided and what to do.
- Non-goals: the rule "one active PO per item per month" stays (S4-1 BR11, BR19). No contract, permission, or migration change.

## Design

- Symptom 1: "Draft asal" 30,000 of 19,500 is valid. Cause: `split-form.schema.ts` checks only the sign and the precision.
- Symptom 2: a split of an old Work Order line (no sign-off) into 10,000 and 9,500 answers "sudah masuk PO aktif po-…; hapus draft PO tersebut dulu". That PO has 0 rows in the database.
- Cause 2: `split.service.ts:290` runs the rule after it creates the new draft. The origin meets its own new draft, the transaction rolls back, and the message keeps the lost slug. The preview shows no blocker.
- The refusal is intended (README BR19, AC29, line 599 "kept"; recommendation BR26 skips only Recommendation lines). Decision: user, 2026-12-30, "tambahkan keterangan aja".
- Fix 1 (user, 2026-12-30): an edit of a part changes "Draft asal"; an edit of "Draft asal" changes "Bagian 1". Other parts stay. A value above the free quantity becomes the maximum. A removed part goes back to "Draft asal". The column "Sisa" goes away.
- Fix 2: `planSplit` finds an item without sign-off in two or more non-`MANUAL` result drafts. The preview and the write both refuse with `ONE_ACTIVE_PO_PER_MONTH` before any write, and `details` stays `{ message }`.
- Text 2: "<item> tidak bisa dibagi ke beberapa draft: satu item hanya boleh ada di satu PO aktif per bulan. Pindahkan seluruh jumlahnya ke satu draft." The action label loses the word "manual".
- A conflict with a real other PO keeps the present message, which names a PO that exists.

## Tasks

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Verification | Depends |
|---|---|---|---|---|---|---|---|
| T1 | fe | FE | form | `apps/web/src/features/purchase/po/split/split-form.schema.ts`, `apps/web/src/features/purchase/po/split/components/{split-body,split-line-table}.tsx`, `apps/web/src/features/purchase/po/po-blocker-text.ts`, `apps/web/src/test/purchase/po/split/`, `apps/web/src/test/purchase/po/po-blocker-text.test.ts`, `docs/modules/purchase/draft-flexibility/{README,ui}.md` (BR11, AC17, Pisah Draft) | `frontend-forms`, `frontend-ui`, `frontend-testing` | Fails first: 10,000 in "Draft asal" of 19,500 gives 9,500 in "Bagian 1"; 30,000 becomes 19,500; "Bagian 2" 2,000 changes only "Draft asal". `bun run --cwd apps/web test:logic src/test/purchase/po`; `bun run --cwd apps/web test:ui src/test/purchase/po/split`; visual: Pisah Draft | – |
| T2 | be | BE | service | `apps/api/src/modules/application/purchase/po/split/split.service.ts`, `apps/api/src/test/purchase/po/split/split.service.test.ts`, `docs/modules/purchase/draft-flexibility/{README,api}.md` (BR19, AC29, blocker row) | `backend-endpoint`, `backend-testing` | Fails first: the split of an old Work Order line names no PO, the preview returns the same blocker, and nothing is written; a Recommendation line still splits; a real other PO is still named. `bun run --cwd apps/api test:serial src/test/purchase/po/split` | – |
| T3 | qa | QA | review, hand-off | `docs/reviews/`, `docs/qa/` | `frontend-security-review`, `backend-security-review`, `frontend-verify`, `backend-verify` | Security evidence per track, CODE review `APPROVED`, QA sign-off; hand-off to the user | T1, T2 |

## Execution Context

- Plan approved: user, 2026-12-30 (Plan stop, flow §5); one branch and one PR for both tracks
- Execution mode: 1 (after the Plan stop; flow §5)
- Transport: inline
- fe executor: claude:claude-opus-5-6
- be executor: claude:claude-opus-5-6
- Code reviewer: codex:gpt-6-luna high
- Review cap: 5
- Finish: push + PR to `staging` when the gates pass (user, 2026-12-30)
- Team mode: team
- Positions: SA=n/a; ARC=n/a; BE=Kujangga; FE=Kujangga; QA=Kujangga

## Ledger

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| repro | T1 | claude:claude-opus-5-6 | `c1a997f0fd` (scratch) | vitest probe of `SplitFormSchema` | 1 | "Draft asal" 30,000 of 19,500 passes the schema |
| repro | T2 | claude:claude-opus-5-6 | `c1a997f0fd` (scratch) | `bun run test:serial … -t PROBE` | 0 | Old Work Order line: refused, the named slug has 0 rows, preview `blockers: []`. Recommendation line: the split works |
| build | T2 | claude:claude-opus-5-6 | `c2744d2159` → `519b7a9529` | `bun run --cwd apps/api test:serial src/test/purchase/po/split` | 0 | RED 3 fail; GREEN 39 pass |
| build | T1 | claude:claude-opus-5-6 | `519b7a9529` → `46e08b61d1` | `test:logic src/test/purchase/po`; `test:ui` split, draft-action, merge, supplier-change | 0 | RED 10 and 3 fail; GREEN 1,403 pass and 122 pass |
| security, self-review BE, FE | T3 | claude:claude-opus-5-6 | `46e08b61d1` | `check:security` | 0 | PASS (16 files, 2 scopes); `docs/reviews/2026-12-30-po-draft-split-{be,fe}-security.md` |
| review CODE r1 | T3 | codex:gpt-6-luna high | `225589a488` | `codex exec -s read-only`, 2 slices | APPROVED | `docs/reviews/2026-12-30-po-draft-split-code-branch-r1.md` |
| verify | T3 | claude:claude-opus-5-6 | `46e08b61d1` | API build; `typecheck:heap` api, web; `check:conventions` api, web; `check:arch` api, web; parity | 0 | arch api 130 pass, arch web 13 pass; conventions 0 error |
| skipped | T1, T3 | – | – | visual check in the browser; full API suite; full `test:ui`; web build | – | Not run on this 8 GB machine; the full suites run in CI |

## Record

Bug: the split page accepts more than "Awal", and a refused split names a PO that does not exist.
Root cause: `split-form.schema.ts` had no upper bound. `split.service.ts` ran the one-active-PO rule after it created the new draft, so the rule found that draft and the rollback removed it.
Fix: `balanceLine` fills the rest and caps the value (`46e08b61d1`); `dividedItemRefusal` refuses in the plan, in the preview and in the write (`519b7a9529`).
Test: `split.service.test.ts` "an old Work Order line divided over two drafts …" and `split-form.schema.test.ts` "balanceLine …" failed before and pass after.
Security: none — checked: permission and scope, integrity, response data, client trust, request body.
Review: `docs/reviews/2026-12-30-po-draft-split-code-branch-r1.md`, APPROVED, 0 findings
Related risks: the preview does not show a conflict with another real PO; the write refuses it and names that PO, as before.

QA report: n/a — Bug tier (`docs/qa/README.md` → When a report is required)

Lessons: L695, L696. Fold due: 135 active lessons
