# Remove the QC handover (Penyerahan RM) feature

Branch: `refactor/remove-qc-handover` · Tier: Full (shared contract, permission keys, several modules, 20 module files) · Date: 2026-12-14

## Discovery

### Problem and impact

- Problem: the QC handover (Penyerahan RM, `/qc/handover`) moves GOOD lots from the QC warehouse to the destination warehouse. Since [arrival-document](../modules/qc/arrival-document/README.md) BR15 and BR20, `Terima Fisik` posts GOOD on the destination at once. The user says Penyerahan RM is no longer used (2026-12-14) and QC will only calculate the result.
- Who: every developer who keeps the unused module, its tests, its permission keys, and its screens; users who still see a menu entry that has no job.
- Outcome: no handover code remains in `apps/` and `packages/` except the dormant Prisma schema (BR7). The Kertas Tester (KT) pairing stays, because `Terima Fisik` uses it.
- Success signal: AC1 to AC7 pass; `grep -ri handover` over `apps` and `packages` lists only the allowed paths of AC7.
- Non-goals: no DB migration, no table or column drop (user decision); no change to `Terima Fisik`, count, decision, issue, or the REJECT follow-up; no change to a posted stock row.
- Affected modules: qc (handover, incoming, issue, attachment), forecast (stock helpers), warehouse (archive guards), purchase (coverage comment), shared (contract, enums, permissions), web (routes, sidebar, labels), docs, skills, Postman.

### Codebase findings (Practice: in-repo, checked 2026-12-14 on `origin/main`)

- Handover files: API `modules/application/qc/handover/` (20 files incl. `internal/fg-pair.shared.ts`), shared `packages/shared/src/qc/handover/`, web `features/qc/handover/` and `app/(application)/qc/handover/`, tests under `apps/api/src/test/qc/handover` (9) and `apps/web/src/test/qc/handover` (10). 195 files in all mention the word (`/tmp/remove-handover/files.txt`), most of them docs, history, and tests.
- **`resolvePairedFgs` is still live.** `qc/internal/direct-stock.shared.ts:4` and `qc/incoming/incoming.service.ts:69` import it from `handover/internal/fg-pair.shared.ts`. It maps a Kertas Tester lot to its paired FG at `Terima Fisik`. It must move to `qc/internal/` before the folder goes. This answers the user's question about KT: the plain receive path already carries it.
- Other live couplings: `qc.route.ts:5,13` mounts `/handover`; `qc.shared.ts` (number sequence `QCH`, `handover_id` on the audit owner and event); `attachment.service.ts:49,55,72` (owner `HANDOVER`, permission pair, table); `warehouse.service.ts:93,135` (archive and delete guards read `qCHandover`); `issue.service.ts:272` (free quantity: GOOD reserved by an active handover); `incoming.service.ts:214,341,373` (`handed_over_qty` in lot and total responses), `:1307` (count guard comment); `forecast.stock.shared.ts:96-122` (comments and "Di QC" rules that name the handover); `packages/shared`: `enums.ts:137-151,237`, `qc/incoming/incoming.schema.ts:63-82,413`, `qc/attachment/attachment.schema.ts`, `rbac/permissions.ts`, `permission-levels.ts`, `permission-dependencies.ts`, `po.schema.ts` and the frozen compat copies; web: `sidebar.config.ts`, `permission-scopes.ts`, `qc-labels.ts`, `incoming-*` components, `attachment-*`, `planning-report.ts`, `po-line-editor.tsx`, `issue-forms.ts`.
- Prisma: `QCHandover`, `QCHandoverItem`, enums `QCHandoverStatus` and the audit event kinds, `QCLot.handed_over_qty`, `qc_audit_events.handover_id` stay (BR7). The dev database holds 0 handovers and 0 handover items. The production count is unknown: see BR8.
- `bun scripts/check-parity.ts --strict` compares Prisma enums with `@erp/shared`. Removing a shared enum whose Prisma twin stays can fail it. Design item D1 decides it.
- The RBAC is table-driven: a removed registry key can still sit in role rows. Design item D2 checks how the registry and the role rows meet.
- Recommendation: remove the code and the contract in one PR with no migration; move `fg-pair.shared.ts` first (own task); keep Prisma-mirrored shared enums until the later DB cleanup, and list them in AC7.

### Weak points of the request (challenge)

1. **[Likely]** Old incomings may still hold GOOD in the QC warehouse that only a handover could move. Without the screen, that stock has no exit path. The dev database cannot tell; production can. This becomes the rollout note BR8, not a code task (the user owns deploy).
2. **[Certain]** The handover screens create audit events (`HANDOVER_*`). After removal, old audit rows stay readable only in the database. No screen shows them today (the audit list is per incoming and per issue).
3. No other weak point found: KT is covered (finding 1), and the schema stays.

### Business rules

| ID | Rule | Source |
|---|---|---|
| BR1 | The routes `/api/app/qc/handover/*`, the handover service, controller, schema files, the shared handover contract, the web feature, the web routes, and their tests do not exist after this change. | User 2026-12-14 |
| BR2 | The paired-FG lookup `resolvePairedFgs` lives in `qc/internal/` and behaves as before. `Terima Fisik` of a Kertas Tester lot still posts GOOD FG on the FG destination. | Finding 1; handover-to-fg BR2 |
| BR3 | The permission registry, the level map, the dependency map, the web permission scopes, and the sidebar have no handover key or entry. | User 2026-12-14 |
| BR4 | An attachment owner of kind `HANDOVER` is refused by the API (the request schema allows only `INCOMING` and `ISSUE`). | Finding on `attachment.service.ts` |
| BR5 | Lot and total responses of QC incoming have no `handed_over_qty`; the web shows no such column. The database column stays. | User 2026-12-14 (schema stays) |
| BR6 | Guards that read handover tables (warehouse archive and delete, issue free quantity, count guard) read no handover table. Their other conditions stay. | Finding on `warehouse.service.ts`, `issue.service.ts` |
| BR7 | No Prisma migration. `schema.prisma` keeps `QCHandover`, `QCHandoverItem`, `handed_over_qty`, and the handover enums as dormant objects. A later PR drops them after the production check. | User answer 2026-12-14: "Hapus kode saja, tabel dibiarkan" |
| BR8 | Rollout note, not code: before the deploy, the owner checks that production has no handover in a state other than `RECEIVED`, `REJECTED`, `CANCELLED`, `REVERSED`, and no GOOD lot waiting in a QC warehouse. | Weak point 1 |
| BR9 | Module docs, legacy API docs of the handover, skill references, and the Postman collection hold no handover feature text after the change. History (`docs/plans`, `docs/reviews`, `docs/qa`, `docs/superpowers`, migrations) stays. | User 2026-12-14 ("tidak ada lagi codebase") |

### Acceptance criteria

| ID | BR | Example | Check |
|---|---|---|---|
| AC1 | BR1 | Given an authenticated user with every permission, when `GET /api/app/qc/handover` is called, then 404. | api route test |
| AC2 | BR1, BR3 | Given the web build, when the route list and the sidebar are read, then no `/qc/handover` route and no `Penyerahan RM` entry exist. | web test, route tree |
| AC3 | BR2 | Given a PO whose item is a Kertas Tester RM with a paired FG, when QC does `Terima Fisik`, then FG GOOD is posted on the FG destination as before. | existing incoming and direct-stock tests |
| AC4 | BR2 (negative) | Given a Kertas Tester RM with no paired FG, when `Terima Fisik` runs, then the same refusal as today. | existing test |
| AC5 | BR3 | Given the registry, when the keys are listed, then none starts with `qc.handover`; the permission tests and the level and dependency maps agree. | shared tests |
| AC6 | BR4 | Given `POST` of an attachment with owner `HANDOVER`, then 422 from the request schema. | api route test |
| AC7 | BR5, BR9 | Given the final tree, when `grep -rli handover apps packages` runs (migrations and `prisma/schema.prisma` excluded), then every hit is in the allowed list recorded in the plan (Prisma-mirrored enums, if D1 keeps them). | grep in the plan Verification |
| AC8 | BR6 | Given a warehouse with no other use, when it is archived, then the call succeeds and reads no handover table. | existing warehouse tests |
| AC9 | all | Given the final commit, the API gate, the shared gate, the web gate, `test:ui`, the parity check, and the affected API tests pass. | `branch-finish` |

### Abuse cases

An old client that still calls `/api/app/qc/handover` gets 404 and no data. A role that still carries a removed key grants nothing (D2). No new input, so no new injection or access path.

### Coverage

| # | Status | Source |
|---|---|---|
| C1 | Clear | User 2026-12-14 |
| C2 | Clear | BR3: keys removed; no new actor |
| C3 | Clear | Non-goals above; DB stays (user) |
| C4 | Clear | BR1 to BR9, AC1 to AC9 |
| C5 | Clear | BR7: dormant tables, no drop |
| C6 | N/A | The handover state machine disappears; no new state |
| C7 | Clear | AC2: the screens and the menu entry go |
| C8 | Clear | Weak point 1 and BR8; abuse cases |
| C9 | N/A | No job, queue, or integration touched |
| C10 | Clear | Audit rows stay in the database (weak point 2) |
| C11 | Clear | Findings list every coupling; D1 and D2 are design items |
| C12 | Clear | Terms: `Penyerahan RM`, `Kertas Tester`, `Terima Fisik` exist in the product docs |
| C13 | Clear | AC1 to AC9 |

### Clarifications

#### Session 2026-12-14

- Q: Kertas Tester also moves through the handover to an FG warehouse. How does KT get received after removal? → A: Remove it too; KT follows the normal rule (the receive path already carries the pairing, finding 1).
- Q: What happens to the handover tables? → A: Remove the code only; leave the tables (a later PR drops them).
- Q: Run shape? → A: Inline, this session builds (claude sonnet-5.5), reviewer `codex:gpt-6-luna medium`, cap 5, finish `stop before push`, no GitHub tracking.
- User statement: "Penyerahan RM kan sudah tidak digunakan"; "QC akan calculate saja toh hasil QC jadi hapus saja pagenya dan code nya sehingga sudah tidak ada lagi codebase tersebut".

### Ready

Pending the Ready stop.

## Ledger
