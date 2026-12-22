# QC category scope keys (QC without Purchase Order access)

Status: implemented (branch `feature/item-s12d-followups`, plan d of 4, tier Full; [plan](../../../plans/2026-12-22-qc-category-scope.md))
Owner modules: backend `apps/api/src/modules/application/qc/`; contract `packages/shared/src/rbac/`; frontend `apps/web/src/features/qc/`; migration `apps/api/prisma/migrations/`
Base path: `/api/app/qc`
Plans: pending (`feature-plan`)
Issue: [#1026](https://github.com/mandalikaitdeveloper/erp-mwsh/issues/1026) (decision: option 1)

## Purpose

A QC user needs the Purchase Order category read key today to open an Incoming QC, its Packing List, and the QC lists.
That key also opens the Purchase Order module with item prices. This change gives QC its own category scope keys, so QC
keeps the category isolation (AB5) without access to the Purchase Order module.

## Problem and impact

- **Problem.** `assertPurchaseCategory` (`apps/api/src/modules/application/qc/internal/qc.shared.ts:78-83`) checks
  `purchase:po:<category>:read` for every QC action, also for receive and reverse. To let QC work, an admin gives the QC
  role the Purchase Order read key. `GET /purchase/po/:slug` admits that key (`purchase/po/po.route.ts:101`), and its
  lines carry `unit_price` and `unit_price_idr` (`packages/shared/src/purchase/po/po.schema.ts:384-402`).
- **Who has it.** QC staff and Kepala QC (Incoming, Goods Issue, Penyerahan), administrators (role grants),
  Purchasing (price confidentiality).
- **Outcome.** A QC role with QC keys and the QC category scope of a category reads and decides the QC documents of
  that category. It gets 403 on the Purchase Order module.
- **Success signal.** A user with only `qc:*` keys opens an Incoming of category X, previews its Packing List, saves a
  check, and gets 403 on `GET /purchase/po/:slug`.
- **Non-goals.** QC receive, count, cancel, edit, and correction of a receipt keep the Purchase receive or reverse key
  (user 2026-12-22, accepted risk R1). The quantity-difference notification keeps its Purchase recipients
  (`incoming/internal/quantity-difference-notification.shared.ts:9-19`). The removal of Purchase keys from existing
  roles (an administrator task). Organization or tenant isolation.
- **Affected.** `@erp/shared` permission registry, dependencies, and levels; the QC category helper and its callers in
  Incoming, decisions, final decisions, corrections, attachments, Goods Issue, and Penyerahan; one data migration; the
  QC web gates; the QC module docs that state the old rule.

## Codebase findings

- Helper (`qc/internal/qc.shared.ts`): actions `read | receive | reverse` (`:62`); key map per category (`:65-69`);
  category of a supplier (`:71-72`: fragrance flag → FRAGRANCE, `source` IMPORT → IMPORT, else LOCAL); receive and
  reverse check `[read, action]` (`:78-83`); `readablePurchaseCategories` (`:88`), `readsEveryPurchaseCategory` (`:92`),
  `supplierCategoryWhere` (`:95`), `assertLotCategories` (`:520`); replay check `incoming/internal/incoming-lock.shared.ts:113-119`.
- READ paths with action "read": Incoming list and detail (`incoming.service.ts:77`, `:80`, `:124`), sampling plans
  (`incoming.decision.service.ts:124`), defect photos (`:151`, `:168`), attachment download (`attachment.service.ts:121`,
  `:298-306`), Goods Issue list and detail (`issue.service.ts:339-344`, `:371`), Penyerahan list, lots, and detail
  (`penyerahan.service.ts:142-149`, `:299-313`; warehouse-receiver bypass `:292`).
- WRITE paths with action "read": check (`incoming.decision.service.ts:200`, replay `:227`, lock
  `incoming-lock.shared.ts:76`), final decision (`incoming.final-decision.service.ts:76-79`), correction kind DECISION
  (`incoming.service.ts:235`, `:245`), attachment upload and delete except COUNT (`attachment.service.ts:121`), Goods
  Issue create, return, settle, reverse (`issue.service.ts:287`, `:409`, `:458`, `:559`, `:628`), Penyerahan create
  and reverse (`penyerahan.service.ts:396`, `:427`, `:560`).
- Paths with receive or reverse (unchanged second key): internal batch suggestion (`incoming.service.ts:144`), edit
  (`:158`), cancel (`:179`, `:185`), corrections COUNT and RECEIVE (`:235`), receive (`incoming.receive.service.ts:156`,
  `:203`, `:211`), counts (`incoming.count.service.ts:64`, `:71`), supplier batches (`incoming.supplier-batch.service.ts:135-136`).
- Registry: Purchase category keys `packages/shared/src/rbac/permissions.ts:151-189`; QC keys `:196-218` with the rule
  comment `:193`; dependencies `permission-dependencies.ts:162-190` (Purchase receive and reverse depend on read,
  `:130`, `:142`, `:154`); levels `permission-levels.ts:191-211`. Tests count keys: `permissions.test.ts:344-361`
  (21 QC keys), `:71` (39 `purchase:po:` keys).
- Grants: `roles.permissions String[]` (`apps/api/prisma/schema.prisma:242-258`). Migration precedent:
  `20261021090000_rm_anchor_group_permission` (`array_append ... WHERE '<old>' = ANY(...) AND NOT ('<new>' = ANY(...))`);
  multi-key condition `20261210090100_qc_sampling_standard_simplify/migration.sql:222-232`. The seed grants no QC role
  (`prisma/seed.ts:143-176`).
- Dev data (`flamboyan`, 2026-12-22): 12 roles, 16 active accounts; one role (`dev`, 2 accounts) holds
  `qc:incoming:read` and all three Purchase category read keys.
- Web: `features/qc/incoming/components/incoming-detail.tsx` (`categoryRead` `:79`, rule comment `:77-80`, PO link
  `:186-187`, download and preview `:281`, `:297-298`, decide and final permissions `:373-374`),
  `incoming-batch-part.tsx:28-34`, `:106`, `incoming-decision-history.tsx:41`, `lot-documents-menu.tsx:41`,
  `use.lot-print.ts:14`. Route guards use QC keys only (`app/(application)/qc/**`); sidebar QC entries use QC keys
  (`components/layout/sidebar.config.ts:400-424`).
- Docs that state the old rule: `docs/modules/qc/arrival-sj-document/README.md:104-107` (AB5 `:179`),
  `count-decision-ux/README.md`, `final-decision/README.md`, `lot-inspection/README.md`, `lot-release/README.md`,
  `arrival-document/README.md`, `sampling-standard-simplify/README.md`, `special-test/README.md:128-129`, and their
  `api.md`, `ui.md`, and `flow.md`.
- Practice: role-based access control separates duties by role-owned permissions; a QC role needs the receiving
  documents, not the purchase prices (NIST RBAC project, least privilege,
  [NIST RBAC](https://csrc.nist.gov/projects/role-based-access-control)) `[Likely]`.

## Actors and permissions

| Actor | Can | Permission key | Scope (S05) | Status |
|---|---|---|---|---|
| QC staff | Read Incoming, lots, files, Goods Issue, Penyerahan of category X | `qc:*:read` + `qc:category:<x>:read` | PO category X | implemented |
| QC staff | Save a check, upload a file, Goods Issue, Penyerahan of category X | the QC action key + `qc:category:<x>:read` | PO category X | implemented |
| QC receiver | Receive, count, cancel, correct a receipt of category X | the QC action key + `qc:category:<x>:read` + `purchase:po:<x>:receive` or `:reverse` | PO category X | implemented |
| Administrator | Grant the new keys in the role editor | `rbac` keys | all | implemented |

## Scope

In scope:
- Three keys, their registry, dependency, and level entries.
- Every QC category check with action "read", and the read part of the receive and reverse checks.
- One data migration that grants the new keys.
- The QC web gates that use the Purchase read key; the PO link on the Incoming detail.
- The QC module docs that state the old rule.

Out of scope:
- A QC-owned receive or reverse key (R1). Removing Purchase keys from roles. The Purchase module itself.

## Business rules

| ID | Rule | Source | Enforced in | Status |
|---|---|---|---|---|
| BR1 | `@erp/shared` adds `qc:category:fragrance:read`, `qc:category:import:read`, and `qc:category:local:read` in the group "QC — Kategori PO". They depend on no other key. | Issue #1026 option 1; user 2026-12-22 | `@erp/shared` | implemented |
| BR2 | Every QC category check that requires `purchase:po:<category>:read` today requires `qc:category:<category>:read` instead: lists, details, downloads, sampling plans, photos, checks, final decisions, DECISION corrections, attachment writes, Goods Issue, and Penyerahan. | User 2026-12-22 | QC services | implemented |
| BR3 | A QC receive or reverse path requires `qc:category:<category>:read` and the Purchase receive or reverse key of the category. | User 2026-12-22 (R1) | QC services | implemented |
| BR4 | A QC list returns only the rows of the categories whose QC key the actor holds. Without any QC category key, the list is empty. | AB5; `incoming.service.ts:77-80` | QC services | implemented |
| BR5 | A data migration adds `qc:category:<category>:read` to each role that holds `purchase:po:<category>:read` and at least one `qc:` key. It removes no key. A second run changes nothing. | User 2026-12-22 | migration | implemented |
| BR6 | The Incoming detail shows the PO number as a link only when the actor holds `purchase:po:<category>:read` of that PO; otherwise as plain text. | Issue #1026 AC4 | web | implemented |
| BR7 | The QC web gates (file preview and download, lot print, decision history, receive permissions) use `qc:category:<category>:read` where they use the Purchase read key today. | User 2026-12-22 | web | implemented |
| BR8 | `GET /purchase/po/:slug` and the Purchase screens keep their rule: a user without a Purchase category key gets 403. | `purchase/po/po.route.ts:101` | Purchase route | unchanged |
| BR9 | The Penyerahan warehouse-receiver bypass (`penyerahan.service.ts:292`) and the quantity-difference notification recipients stay as they are. | Findings | QC services | unchanged |

## Acceptance criteria

| ID | Rule | Given / when / then | Screen | Covered by |
|---|---|---|---|---|
| AC1 | BR1 | Given the role editor, when an admin opens group "QC — Kategori PO", then it lists the three keys | role editor | shared test, UI test |
| AC2 | BR2 | Given user Q with `qc:incoming:read`, `qc:category:fragrance:read`, and no `purchase:po:` key, when Q opens a Fragrance Incoming, then the detail answers 200 and its Packing List downloads | `/qc/incoming/$slug` | API test, QA black box |
| AC3 | BR2, BR8 | Given user Q of AC2, when Q calls `GET /purchase/po/:slug` of that PO, then the answer is 403 | – | API test |
| AC4 | BR2 | Given user Q of AC2 with `qc:incoming:decide`, when Q saves a check of a Fragrance lot, then the answer is 201 | `/qc/incoming/$slug` | API test |
| AC5 | BR2 | Given user R with `qc:incoming:read` and `purchase:po:fragrance:read` only, when R opens a Fragrance Incoming, then the answer is 403 | – | API test |
| AC6 | BR4 | Given user Q of AC2 and one Incoming per category, when Q opens the Incoming list, then it shows only the Fragrance Incoming | `/qc/incoming` | API test |
| AC7 | BR4 | Given user Q of AC2, when Q downloads a file of an Import Incoming, then the answer is 403 or 404 as AB5 does now | – | API test |
| AC8 | BR3 | Given user S with `qc:incoming:receive`, `qc:category:local:read`, and `purchase:po:local:receive`, when S receives a Local Incoming, then the receive succeeds; without `qc:category:local:read` it is 403 | – | API test |
| AC9 | BR5 | Given role A with `purchase:po:import:read` and `qc:issue:read`, role B with `purchase:po:import:read` only, and role C with `qc:incoming:read` only, when the migration runs, then only A gains `qc:category:import:read`; a second run changes nothing | – | migration test |
| AC10 | BR6 | Given user Q of AC2, when Q opens the Incoming detail, then the PO number is plain text; a user with `purchase:po:fragrance:read` sees a link | `/qc/incoming/$slug` | UI test |
| AC11 | BR7 | Given user Q of AC2, when Q opens the Incoming detail, then the Packing List preview and download show | `/qc/incoming/$slug` | UI test |
| AC12 | BR9 | Given a warehouse receiver without QC category keys, when the receiver opens a Penyerahan addressed to its Warehouse, then it shows as today | `/qc/penyerahan` | existing test |

QA scope: report needed (joint QA of the branch): black box AC1–AC12, white box BR1–BR9.

## Abuse cases

| ID | Case | Attack | Expected result | Rule | Test | Status |
|---|---|---|---|---|---|---|
| AB1 | Cross-category read | A user with only `qc:category:fragrance:read` requests a Local Incoming id, file, or Goods Issue | 403 or 404; not in the list | BR2, BR4, S05 | API test | implemented |
| AB2 | Price leak through QC | A QC-only user calls the Purchase Order detail | 403 | BR8 | API test | implemented |
| AB3 | Over-grant | The migration gives the QC key to a Purchasing-only role | Not granted (AC9) | BR5 | migration test | implemented |
| AB4 | Replay across scope | A user replays an idempotent QC write after losing the QC category key | 403 on replay (`incoming-lock.shared.ts:113-119`) | BR2 | API test | implemented |

## Coverage

| # | Category | Status | Source |
|---|---|---|---|
| C1 | Problem and outcome | Clear | issue #1026 |
| C2 | Actors, permissions, scope | Clear | BR1–BR5; user 2026-12-22 |
| C3 | Scope and non-goals | Clear | user 2026-12-22; R1 |
| C4 | Rules and examples | Clear | BR1–BR9, AC1–AC12 |
| C5 | Data, lifecycle, delete strategy | Clear | role keys only; no new table |
| C6 | States and transitions | N/A | no state change |
| C7 | UX flow and list mode | Clear | existing screens; BR6, BR7 |
| C8 | Edge, failure, and abuse cases | Clear | AB1–AB4 |
| C9 | Integrations and background work | Clear | notification unchanged (BR9); the integration PO API has its own scopes |
| C10 | Non-functional | Clear | least privilege; no price in QC responses |
| C11 | Impact on modules and the contract | Clear | registry, QC services, web gates, migration |
| C12 | Terminology | Clear | "Kategori PO" (Fragrance, Import, Local) |
| C13 | Completion signal | Clear | AC1–AC12 |

## Clarifications

### Session 2026-12-22

- Q: Which option of issue #1026? → A: Option 1, QC category scope keys (user, issue comment).
- Q: Which checks move? → A: Every QC check with action "read", the QC-owned writes included. Receive and reverse need the
  QC category key and the Purchase receive or reverse key (user). Applied: BR2, BR3.
- Q: How do existing roles get the keys? → A: A data migration grants them to roles with `purchase:po:<category>:read`
  and at least one `qc:` key; no key is removed (user). Applied: BR5.
- Q: The role editor adds `purchase:po:<category>:read` when the receive key is ticked
  (`permission-dependencies.ts:130`). QC receivers keep Purchase Order access. → A: Accept the risk (user). Recorded as R1.
- R1 (accepted risk): a QC role with a Purchase receive or reverse key keeps Purchase Order read access through the
  dependency. QC roles without those keys lose it. A follow-up can add QC-owned receive keys.

### Session 2026-12-22 (build)

- The "Batal" button of the Incoming detail needs `qc:incoming:cancel`, the QC category read key, and the Purchase
  receive key, as the server cancel does (ui.md → Permission matrix). The 403 messages still name the missing key
  (pre-existing, accepted as risk F2).

## Ready

Ready: 2026-12-22, user (Mikael).

### SA hand-off note (2026-12-22)

- SA executor: claude:claude-opus-5-5 (this session, orchestrator).
- Self-review SA: every BR1–BR9 has an AC (BR8, BR9 unchanged rules with AC3, AC12); AC5, AC7, AC8 are negative
  examples; AB1–AB4 cover scope, price leak, over-grant, and replay. Result: pass.
- Open for ARC: (1) the helper split: a QC category read check and the receive/reverse check (BR3); (2) the data
  migration SQL and its test (BR5, AC9); (3) the registry, dependency, and level entries and the key count tests;
  (4) the doc rows of every QC module that state the old rule.
- SA part A (`ui.md`, 2026-12-22): Screen flow, Screen design decisions, Elements, and Permission matrix written; every
  Elements row names its data and AC; no empty matrix cell. Result: pass.
- Next: ARC (Mikael).
