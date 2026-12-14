# QA: remove the QC handover (Penyerahan RM)

Date: 2026-12-14 · Branch: `refactor/remove-qc-handover` · Plan: [2026-12-14-remove-qc-handover](../plans/2026-12-14-remove-qc-handover.md)
Modules: [qc/handover-to-fg](../modules/qc/handover-to-fg/README.md), [purchase/receipt-flow](../modules/purchase/receipt-flow/README.md)
Head commit: see the ledger (docs-only commits may follow) · Team mode: team · QA holder: Mikael Aditya N
Result: PASS · Sign-off: QA holder 2026-12-14; black box sign-off pending (user)

## Environment

- API `localhost:3000`, web `localhost:3001` on this branch. Database `flamboyan_rh_qa`: a clone of the recording database (`flamboyan_qafull`), migrated with this branch (the role migration ran on it). Redis 6393 index 3, MinIO 9100 (shared). Never production.
- Account: the signed-in developer account (super admin). A second role was not needed: the change adds no permission.
- Tools: Orca browser driven by a Sonnet subagent; the main session read the screenshots' report and the database. Evidence: `.design-board/qa/rh/shots/R-*.png` (gitignored).
- D2 on the clone: roles with a `qc:handover:*` key were 1 before `migrate deploy` and 0 after.

## Black box

| ID | AC | Type | Steps | Expected | Actual | Result | Evidence |
|---|---|---|---|---|---|---|---|
| BB1 | AC2 | main | Open the sidebar group QC | Incoming, Goods Issue & Pinjaman, Standar Sampling; no Penyerahan RM | As expected | PASS | `R-R1.png` |
| BB2 | AC1, AC2 | negative | Open `/qc/handover` | Not found, no handover list | "404 Halaman tidak ditemukan", URL unchanged | PASS | `R-R2.png` |
| BB3 | BR5 | main | Open the QC incoming list | No column `Diserahkan` | Columns: Nomor, PO, SJ, Supplier, Gudang QC → Tujuan, Pemeriksaan, ETA, Diterima, Dalam QC, GOOD, REJECT, Pemakaian, Pinjaman, Sisa Supplier | PASS | `R-R3.png` |
| BB4 | AC2, BR5 | main | Open incoming `QCI-202612-00001` (Pemeriksaan selesai, 2 lots) | No card `Penyerahan ke gudang`, no `Buat draft penyerahan`, no `Lihat daftar penyerahan`, no row `Diserahkan`; Riwayat still shows | As expected | PASS | `R-R4.png`, `R-R4b.png` |
| BB5 | AC5, D2 | main | Open the role DEV · DEV, read its permission groups, save | No group `QC — Penyerahan RM`; the save succeeds with no "Permission key tidak valid" | Groups: QC — Incoming 7/8, Goods Issue 5/5, Standar Sampling 1/3. Toast "Hak akses jabatan diperbarui" | PASS | `R-R5a.png`, `R-R5a-editor.png`, `R-R5b.png` |
| BB6 | regression | main | Open `/qc/issue` | Page loads, no handover text | "Belum ada Goods Issue" | PASS | `R-R6.png` |
| BB7 | AC3 | main | Kertas Tester `Terima Fisik` posts FG GOOD at the FG destination | FG stock +50 at Gudang FG A | Not run live (no Kertas Tester PO in the clone) | Test only | WB2 |
| BB8 | AC4 | negative | Kertas Tester without an active FG pair at `Terima Fisik` | Refused, nothing posted | Not run live | Test only | WB2 |
| BB9 | AC6 | negative | Upload an attachment with owner `HANDOVER` | 422 | Not run live (needs a crafted request) | Test only | WB4 |

## White box

| ID | BR / AC | Code location | Path or branch | Test that proves it | Result | Note |
|---|---|---|---|---|---|---|
| WB1 | BR1, AC1 | `qc/qc.route.ts` (mount removed) | 5 handover routes answer 404 for a token with every permission | `qc/qc.handover-removed.test.ts` "AC1" (5 cases) | PASS | |
| WB2 | BR2, AC3, AC4 | `qc/internal/fg-pair.shared.ts`, `direct-stock.shared.ts`, `incoming.service.ts` | Pair lookup moved; the missing-pair refusal at `Terima Fisik` | `incoming.direct-receive.test.ts` "AC33", "AC4 (remove-qc-handover)"; `incoming.fg.test.ts`; `tracking.paired-fg.test.ts` | PASS | The code `HANDOVER_FG_PAIR_INVALID` became `FG_PAIR_INVALID`; no consumer |
| WB3 | BR3, AC5 | `rbac/permissions.ts`, `permission-levels.ts`, `permission-dependencies.ts` | 9 keys removed (qc keys 25 → 16) | `permissions.test.ts`, `permission-levels.test.ts`, `permission-scopes.test.ts` (web), `sidebar.permissions.test.ts` (web) | PASS | |
| WB4 | BR4, AC6 | `shared qc/attachment/attachment.schema.ts`, `attachment.route.ts`, `attachment.service.ts` | Owner narrowed to INCOMING and ISSUE | `qc.handover-removed.test.ts` "AC6" (422), `attachment.schema.test.ts`, `attachment.service.test.ts`, `attachment.routes.test.ts` | PASS | The mirror array keeps HANDOVER for parity (D1) |
| WB5 | BR5 | `shared qc/incoming/incoming.schema.ts`, `incoming.service.ts`, web `incoming-*` | `handed_over_qty` left the lot and summary responses | `incoming.schema.test.ts` "BR5 (remove-qc-handover)", `incoming-detail.test.tsx` "has no handover entry" | PASS | The guard `hasDownstream` still reads the dormant column |
| WB6 | BR6, AC8 | `warehouse/warehouse.service.ts`, `qc/issue/issue.service.ts`, `qc.shared.ts` | Guards read no handover table | `warehouse.service.test.ts` archive tests, `issue.service.test.ts` allocation test | PASS | |
| WB7 | BR7 | `apps/api/prisma/schema.prisma` | No schema change | `qc-incoming.migration.test.ts`, `qc-destination-kind.migration.test.ts`, `purchase-receipt-flow.test.ts` (dormant schema still valid) | PASS | |
| WB8 | D2 | `prisma/migrations/20261214120000_remove_handover_role_permissions/migration.sql` | Data-only, ordered, idempotent | `remove-handover-role-permissions.migration.test.ts` (2) and BB5 on the clone | PASS | |
| WB9 | BR9, AC7 | docs, skills, Postman | No handover feature text outside the allowlist | grep of the plan N2; `postman:validate`; `check-workflow` | PASS | |
| WB10 | BR8 | rollout | Deploy prerequisite of the owner, not a code path | none (not an AC) | Rollout note | See below |

## Security review

| Track | Evidence file | High/medium open | Result |
|---|---|---|---|
| be | `docs/reviews/2026-12-14-remove-qc-handover-be-security.md` | 0 | PASS |
| fe | `docs/reviews/2026-12-14-remove-qc-handover-fe-security.md` | 0 | PASS |

CODE review (another model family): `codex:gpt-6-luna medium`, two slices, both APPROVED in round 1 (2 low findings fixed), record `docs/reviews/2026-12-14-remove-qc-handover-code-branch-r1.md`. DESIGN+PLAN review: 2 rounds, APPROVED (`docs/reviews/2026-12-14-remove-qc-handover-doc-r1.md`).

## Findings

| ID | Severity | Found in | Description | Owner position | Status |
|---|---|---|---|---|---|
| Q1 | info | BB5 | Saving the role DEV · DEV with no change dropped 4 keys `warehouse:create`, `warehouse:delete`, `warehouse:restore`, `warehouse:update` (database diff: 157 → 144 keys; 9 handover keys by the migration, 4 warehouse keys by the save). This branch changes no role code: its only role-editor edit removes the `qc-handover` scope. The editor's warehouse panel states the rule "Kelola master hanya untuk cakupan Semua gudang" (`warehouse-access-panel.tsx:24`, `use.permission-editor.ts:153`, role BR16 and BR17), so the drop is the designed lowering of master keys for a role whose warehouse scope is not "Semua gudang" [Likely]. Not verified on a baseline checkout | BE | accepted: outside this change; the user may want the editor to warn before it lowers keys |
| Q2 | info | Rollout | BR8: before the deploy, the owner confirms production has no handover other than RECEIVED, REJECTED, CANCELLED, REVERSED and no GOOD lot waiting in a QC warehouse. Also run `migrate deploy` once; it clears `qc:handover:*` from roles | deploy owner | open: user |
| Q3 | info | BB7, BB8, BB9 | Three black box cases run as tests only (no Kertas Tester PO in the clone; a crafted request) | QA | accepted |

## Sign-off

- [x] Every BB and WB row is PASS or a documented test-only row.
- [x] No high or medium finding is open. Q1 is informational and outside this change; Q2 is the owner's rollout note (BR8).
- [x] No password, token, cookie, or reset link appears in the evidence.

QA sign-off: Mikael Aditya N (QA), 2026-12-14. Black box sign-off: pending (user).
