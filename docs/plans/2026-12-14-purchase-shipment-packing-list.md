# Plan: Packing List as the main document of a PO Tracking shipment (label change)

Date: 2026-12-14 · Branch: `feature/purchase-shipment-packing-list` (flow §2.0) · Tier: Fast · Job: feature
Modules: [purchase/shipment-arrival](../modules/purchase/shipment-arrival/README.md)

## Brief

- Goal: the shipment sheet of PO Tracking shows the Surat Jalan (SJ) as the main document. The user wants the Packing List as the main document, and the SJ as optional, because the warehouse can add the SJ later.
- Expected result: the document area is titled `Packing List`. The kind list shows `Packing List` first and defaults to it. `Nomor SJ` and `Tanggal SJ` read as optional, with a hint that the warehouse can add the SJ at `Terima Fisik`. The rules do not change.
- Non-goals: no API, contract, permission, or QC change. The save still needs at least one document of any kind (termin-tracking BR36). `Terima Fisik` still needs the SJ number, date, and file (arrival-document BR3, BR14). No migration. The delete guard stays.
- Discovery: user answers 2026-12-14. Required kind: "Packing List atau SJ, tetap seperti sekarang". SJ at the warehouse: still required at `Terima Fisik`. Purchasing may still attach an SJ. Old shipments are not migrated. Findings: `/tmp/purchase-packing-list/findings.md`.
- Coverage: problem Clear (user), scope Clear, rules Clear (no rule change), UX Clear, permissions N/A, data N/A, edge N/A.

## Design

Approach: change text and order in one component. The code already defaults new files to the kind Packing List (`tracking-shipment-documents.tsx:109`) and keeps the SJ number and date optional.
- `tracking-shipment-documents.tsx`: area title `Packing List (min. 1 dokumen untuk dikirim ke QC)`; hint says an SJ is optional and the warehouse can add it; labels `Nomor SJ (opsional)` and `Tanggal SJ (opsional)`; the kind menu lists `Packing List`, `Surat Jalan`, then the rest; `DOCUMENT_HINT` follows.
- Docs: a short delta in `docs/modules/purchase/shipment-arrival/ui.md` for the new wording.
- Reason: the user's wish is met by wording and order; a hard rule for the kind was declined.

## Tasks

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Verification | Depends |
|---|---|---|---|---|---|---|---|
| T1 | fe | FE | ui | `apps/web/src/features/purchase/tracking/components/tracking-shipment-documents.tsx`, `apps/web/src/test/purchase/tracking/tracking-shipment-documents.test.tsx`, `apps/web/src/test/purchase/tracking/tracking-shipment-sheet.test.tsx`, `docs/modules/purchase/shipment-arrival/ui.md` | `frontend-ui`, `frontend-testing` | `bun run --cwd apps/web test:ui --maxWorkers=2 src/test/purchase/tracking/tracking-shipment-documents.test.tsx src/test/purchase/tracking/tracking-shipment-sheet.test.tsx` (new wording and kind order fail first); `bun run --cwd apps/web typecheck` | – |

## Execution Context

- Plan approved: user, 2026-12-14 (Plan stop)
- Execution mode: 1 (after the Plan stop; flow §5)
- Transport: inline
- Main executor: claude:sonnet-5.5 (this session)
- Code reviewer: codex:gpt-6-luna medium
- Review cap: 2 (Fast, user may raise it)
- Finish: stop before push
- Team mode: team
- Positions: SA=Mikael Aditya N; ARC=Mikael Aditya N; BE=n/a; FE=Mikael Aditya N; QA=Mikael Aditya N

## Ledger

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| T1 | T1 | claude:sonnet-5.5 | fc9e65d6e → 26ca9a819 | `test:ui src/test/purchase/tracking` (499 passed), `typecheck` | 0 | RED 3 failed, then green; docs delta in shipment-arrival ui.md |
| security | T1 | claude:sonnet-5.5 | – | `bun run check:security` | 0 | `docs/reviews/2026-12-14-purchase-shipment-packing-list-fe-security.md`, Status PASS |
| review | – | codex:gpt-6-luna medium | → 26ca9a819 | CODE review r1 (REVISE, 1 finding fixed), r2 (APPROVED) | 0 | `docs/reviews/2026-12-14-purchase-shipment-packing-list-code-branch-r1.md` |
| verify | – | claude:sonnet-5.5 | 26ca9a819 | `bun run --cwd apps/web gate` (4894 logic tests), `test:ui` (4213) | 0 | all green |

## Record

Verify output: web gate passed (conventions, arch, typecheck, 4894 logic tests); `test:ui` 363 files, 4213 tests passed; `check:security` PASS. Not run: `build` (no route, config, or dependency change) and live QA (the change is wording and order; the user records the tutorial). Branch not pushed (finish: stop before push).
