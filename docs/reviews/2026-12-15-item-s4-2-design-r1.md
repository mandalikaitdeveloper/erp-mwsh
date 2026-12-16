# DESIGN review r1 — item S4-2 (QC Warehouse, main mark, Penyerahan)

- Stage: DESIGN, round 1
- Reviewed commit: 910bd139d (branch `feature/item-s4-2-qc`)
- Slices: 4 (s1 data, s2 api and permissions, s3 README rules and AC, s4 warehouse supply)
- Reviewer: codex, model gpt-6-luna, effort high
- Author and fixer: claude-opus-5-5 (ARC and SA, team mode, one holder)
- Scope: `docs/modules/purchase/po-qc-items/{README,api,data,flow,ui}.md`,
  `docs/modules/warehouse/supply/{README,api,data,flow,ui}.md`

Verdict r1: REVISE (3 high, 2 medium). All findings are accepted. No code changed.

## Findings

| ID | Severity | Rule | Finding | Disposition |
|---|---|---|---|---|
| D1-s1-F1 | high | D13 | po-qc-items `data.md`: the `Penyerahan` line CHECK pairs `qty` with `posting_group_id` only. It cannot make a line state match its header (DRAFT, POSTED, REVERSED), and it cannot make a POSTED header have a line | Accepted — `data.md` adds the section "Penyerahan state guard (S4-2)": the deferred constraint trigger `qc_penyerahan_state_guard` on `qc_penyerahan` and `qc_penyerahan_lines` checks the line state per header status at COMMIT, and requires at least one line for POSTED and REVERSED. It enforces read committed (L460), takes an advisory lock per document (L321), and has `WHEN` clauses (L236), after the precedent `qc_sampling_standards_default_exists`. New CHECK `qc_penyerahan_lines_reverse_check`; new `BEFORE DELETE` trigger `qc_penyerahan_delete_guard` for POSTED and REVERSED rows. Lines keep their own posting groups (reason: the ledger key, BR32). The Invariants and Delete strategy tables name the guards. The service check (submit and reverse in one transaction under the incoming lock) and the tests (M2 migration test per broken state, held-lock race test) are named |
| D1-s2-F1 | high | S01, S05 | po-qc-items `api.md`: six new keys are not in `permissions.ts` yet | Accepted — `api.md` → Permission keys (S4-2): the contract lock adds each key to `permissions.ts`, `permission-dependencies.ts`, and `permission-levels.ts` in one commit (L339), with the registry name, the UI description, the group, the dependency (submit, reverse → `qc:penyerahan:read`; release → `qc:issue:read`; RM dispose, approve-dispose → `warehouse:item-stock:rm:read`), and the level (dispose: manage override as FG; others default). New table "Category scope": the category action per route (`read` for reads and release, `receive` for the submit, `reverse` for the reverse), from `permissions.ts:219,223` and `qc.shared.ts:71-81,454`. `qc:handover:*` is never reused (AB16). `ui.md` Permission matrix rows for submit, reverse, and release show their category keys |
| D1-s2-F2 | high | D12, S01 | po-qc-items `api.md`: only the FG disposal paths are named, but the UI disposes FG and RM items at the QC Warehouse | Accepted — `api.md` adds "RM disposal contract (S4-2, P4)", checked against `disposal.route.ts`, `disposal.service.ts`, `disposal-write.shared.ts`, and the shared disposal schema: nine routes with method, path, key, request, response, and status; RM schemas with `RMStockQuantitySchema` and `RMStockBalanceQuantitySchema`; validation order (Q only, RM items only, REJECT not reserved, opname freeze); the REJECT reservation at Q (BR50); the idempotency scope per item type; the error list. The FG disposal row lists the four validation changes at Q (location role, item options, REJECT reservation, FG-only reads) |
| D1-s2-F3 | medium | H06 | warehouse supply `api.md`: the main mark contract is incomplete | Accepted — supply `api.md` → Main mark (S4-2) rewritten: `POST /api/app/warehouse/:slug/main` with the route chain, the existing key `warehouse:update` + `warehouse:read` (all scope) and the reason for no new key, the strict body `{ main_kind }`, no `expected_version` or `idempotency_key` (idempotent by state), the response, the activity log, and the validation order. `PUT` lists the type and role guards (`WAREHOUSE_MAIN_LOCKED`), the relation guard from either side (`WAREHOUSE_SUPPLY_INVALID`), and the role guard (`WAREHOUSE_QC_INCOMING_EXISTS`); `DELETE` has the trash guard. New row: the two destination-warehouse endpoints return the main holders only. The error table has status, code, message, and case for each code. Supply `flow.md` relation-save guard covers both sides |
| D1-s3-F1 | medium | – | po-qc-items README BR34 requires a main Warehouse for `Terima Fisik`, but BR14, AC13, and AC40 post the receipt at the QC Warehouse | Accepted — BR34 now names two saves only: the shipment save (destination) and the `Penyerahan` submit; `Terima Fisik` needs the live QC Warehouse (BR35), and a destination change that names no holder gets 422 by BR13. AC41 adds the case "no main FG": a receive without a change passes, and a change to F1 gets 422 `QC_DESTINATION_NOT_ALLOWED`, never 409 `WAREHOUSE_MAIN_NOT_SET`. `api.md` (receive row, error table), supply `api.md` (error table), and supply `flow.md` (cross-module readers) follow |

## Leftover check

Grep of the ten files after the fixes: `WAREHOUSE_MAIN_NOT_SET` appears only for the shipment save and the
`Penyerahan` submit; the six new keys have one meaning in README, `api.md`, and `ui.md`; `qc:handover:*` appears only
as the removed or forbidden name.

## Round 2 (delta `910bd139d..588231bef`, slices s1, s2, s3)

| ID | Severity | Finding | Disposition |
|---|---|---|---|
| s3 | – | APPROVED | – |
| D2-s2-F1 | medium | The Warehouse create and edit forms have no mapping for 409 `WAREHOUSE_QC_INCOMING_EXISTS` | Accepted. supply ui.md: field error on "Peran stok" with "Gudang QC sudah ada"; the form stays open |
| D2-s1-F1 | high | The disposal scope `ITEM_STOCK_DISPOSAL:<item type>:<actor id>` exceeds `item_stock_disposals.idempotency_scope VARCHAR(64)` | Rejected. The actor id is a UUID of 36 characters (`Account.id @default(uuid())`); the longest scope `ITEM_STOCK_DISPOSAL:RM:` + 36 = 59 characters, under 64 (`schema.prisma:4859`; current scope `disposal-write.shared.ts:15`) |

## Round 3 (delta `588231bef..b8124d3e3`, slices s1, s2)

- s1: APPROVED (agrees with the D2-s1-F1 rejection: the current scope `ITEM_STOCK_DISPOSAL:<actor id>` is 57 characters,
  the new one 59, under VARCHAR(64)).
- s2: APPROVED (D2-s2-F1 fixed).

Closed: APPROVED (all four slices) at `b8124d3e3`.
