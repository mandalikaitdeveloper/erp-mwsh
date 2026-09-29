# Purchase P2 Closure & Permissions UI — Design

## 1. Status and authority

- Date: 2026-09-28.
- Branch: `bugfix/purchase-p2-closure`; base/PR target: `main`.
- Inspected base: `e13ee6dfa54063cc2aa7b9b496e1a3085768e028`.
- Design sections approved in conversation; the subsequent explicit request to
  apply `writing-plans` is the planning handoff for this written specification.
- One spec and one implementation plan, as explicitly requested by the user.
- Execution mode: `PENDING`; executor: `PENDING`. No implementation or database
  reset is authorized by spec authoring alone.
- Product authority: `docs/product-context.md`; lifecycle authority:
  `docs/ai-development-flow.md`; testing authority:
  `docs/conventions/testing-policy.md`.
- This document describes approved target behavior, not completed implementation,
  UAT evidence, or production readiness.

## 2. Problems and verified context

1. PO form Warehouse and RM lookups require `warehouse:read` and
   `inventory:rm:read`, but Purchase permissions alone currently expose a form
   whose lookups can fail. These are intentional master-data dependencies, not
   reasons to weaken master authorization.
2. Category-scoped PO form and list filters use the Purchase-owned
   `/purchase/po/supplier-options` endpoint. The approved replacement is existing
   Supplier master APIs, with explicit master permissions.
3. `AMENDED` records identical pre-update totals rather than the changed ETA.
   The mapper and shared timeline contract also need to change, not just the
   database write. Current UI displays reason/version, not ETA before/after.
4. PRD/business-flow still contain stale permission, approval, unpay, and deleted
   draft audit claims. Some lifecycle text has already been updated; reconcile
   the whole affected sections instead of blindly replacing historical wording.
5. `docs/testing/purchase-po-fe-uit.md` covers pay/unpay only, accepts API-only
   denial evidence, and includes an unexecuted browser check. No rollout runbook
   was found in the inspected docs.
6. Permissions dialog groups by catalog `group` or module, with Inventory-specific
   fallback labels. Supplier General/Fragrance and several Master scopes are
   mixed. It has global/group bulk selection but no hierarchical navigation,
   dependency explanation, or assignment diff. Background fresh-detail updates
   can reset local selection.
7. Existing Supplier registry separates `supplier:read` from
   `supplier:fragrance:read`, not Local from Import. LOCAL/IMPORT is a source
   filter, not an independent Supplier authorization boundary. FFO means
   Fragrance (`is_fragrance = true`).
8. `QuerySupplierSchema` currently has no `source` filter. Add an optional shared
   `source` enum and enforce it before pagination/count in the general master
   list. Do not rely on filtering a fetched page in the PO UI.
9. `Supplier` has individual source/family/active/name indexes, but an
   `EXPLAIN ANALYZE` for the combined general-list predicate and name ordering
   used a Seq Scan with broad composite B-tree indexes. Add a targeted PostgreSQL
   partial index on `(source, name)` where `is_fragrance = false` and
   `deleted_at IS NULL`; this path only serves the general active Supplier master.
   `PurchaseOrderChange.before/after` are JSON with existing PO timeline indexes;
   no new business table/column is needed for ETA audit.
10. `docs/DESIGN.md` is absent. Use the explicitly permitted provisional baseline:
    `apps/web/src/styles.css`, `frontend-ui-design`, and frontend SOP rules.

## 3. Goals and non-goals

### Goals

- Make Purchase master dependencies explicit, consistent, fail-closed in FE,
  documented, and verified with real non-system roles.
- Reuse master lookups without Purchase-specific Supplier read bypasses.
- Audit real ETA/term changes, reject no-op amendments, and show ETA differences.
- Make all existing permission scopes understandable through a hierarchical
  Permissions dialog without changing permission identity/enforcement.
- Close documentation drift, run real browser UAT, and deliver an actionable
  deployment/rollback runbook with honest readiness status.

### Non-goals

- New permission keys, Supplier Local/Import RBAC split, implicit grants, or
  automatic dependency selection/assignment.
- Changes to auth/token persistence, revocation semantics, organization/tenancy,
  approval business rules, Purchase numbering, stock formulas, or money rules.
- Amending supplier, currency, notes, line quantities, or prices after ordering.
- A generic new permission workflow engine or UI design system.
- Production reset, production seed, production data extraction, deployment, or
  fabricated production sign-off.
- Legacy `AMENDED` compatibility/backfill. Non-production reset permits a strict
  new audit shape; production legacy data is a rollout blocker, not disposable.

## 4. Permission dependency contract

All requirements within a row use **AND**, not any-of.

| FE capability | Purchase requirements | Master requirements |
| --- | --- | --- |
| Fragrance list/detail/filter | `purchase:po:fragrance:read` | `supplier:fragrance:read` |
| Import list/detail/filter | `purchase:po:import:read` | `supplier:read` |
| Local list/detail/filter | `purchase:po:local:read` | `supplier:read` |
| Create/edit Fragrance draft | Category `read` + `write` | `supplier:fragrance:read`, `warehouse:read`, `inventory:rm:read` |
| Create/edit Import/Local draft | Matching category `read` + `write` | `supplier:read`, `warehouse:read`, `inventory:rm:read` |

- Submit/amend/cancel use matching `order`; approve/request-correction use
  matching `approve`; receive/reverse/pay/unpay retain existing action keys.
  Dependencies above do not imply any other action permission.
- Use one typed, pure dependency definition in `@erp/shared` alongside RBAC
  permission definitions. FE PO guard/action checks and Permissions dependency
  checklist consume the same source. It is capability metadata, not a grant
  engine, wire schema mirror, or new permission registry.
- Missing permission reporting returns exact registered keys and readable labels.
  The resolver accepts held permissions and an explicit bypass flag; consumers
  obtain bypass from existing auth mechanisms rather than re-derive role logic.
- System bypass remains unchanged. Denial tests must use `is_system: false`.
- Buttons and form routes fail closed before master queries execute; route denial
  identifies missing permissions. A disabled action may explain missing keys;
  do not silently expose a partially broken form.
- List/detail routes, category landing selection, and relevant sidebar leaves
  use the same capability requirements. Prune empty branches normally.
  Existing sidebar permission arrays are any-of: never put an AND dependency
  bundle into such an array and mistake it for all-of. Add a narrowly scoped
  supported all-of/capability mechanism where necessary, preserving existing
  any-of behavior for unrelated navigation.
- Generic routes normalize to a permitted category; category checks remain exact.
  Approval queue permission behavior is preserved, including approver-only
  scenarios. Opening the ordinary PO detail still uses its read requirements;
  do not accidentally turn approve into write or require Warehouse/RM for review.
- BE master endpoints retain their own `requirePerm` checks; BE PO routes/services
  retain category, status, and mutation authorization. FE conjunction is UX
  capability gating, not an additional promise that direct PO API calls require
  all master reads. Document this boundary explicitly in the matrix.
- Role assignments remain manual through existing RBAC. Permission changes are
  token-embedded and become effective after refresh/re-login, not immediately.

## 5. Master lookups and endpoint retirement

### Supplier

- Fragrance/FFO uses the existing Fragrance master list/query factory, including
  either source when `is_fragrance = true`.
- Local/Import uses the general Supplier list/query factory with explicit
  `source: LOCAL | IMPORT`; general list remains non-fragrance.
- Add optional `source` to canonical `QuerySupplierSchema`/DTO and transport
  serialization. Apply source + active + search in the service `where` before
  both `findMany` pagination and `count`. Omitting source preserves existing
  master behavior. Reuse the enum from shared.
- PO consumers request active records, bounded pagination, and stable name sort;
  source/search must participate in query keys. Keep selected edit options and
  supplier-derived currency behavior correct across pagination/search.
- Master response DTOs do not expose `is_fragrance`. The query's endpoint family
  determines this presentation category; adapt only the FE picker view model,
  never assert missing wire fields or add a local response schema.

### Warehouse and RM

- Warehouse master: active warehouses including `RAW_MATERIAL` type only.
- RM master: active, supplier-filtered options. Preserve supplier-transition
  submit blocking, selection preservation, pricing, and duplicate-line guards.
- Reuse existing master query factories/hooks, not cross-feature service imports.
  Inactive/unauthorized query functions must not run, including manual refetch.
- A PO list/detail must not fetch Warehouse/RM master merely because the form
  does; do not add unrelated master requirements for non-form views.

### Retirement

- Migrate form, filter dialog, tests, and every other executable consumer first.
- Remove Supplier-options transport/query/service/controller/shared exports once
  consumer inventory proves unused. Do not remove historical design documents.
- Keep a specific authenticated 404 tombstone for `/supplier-options` before
  `/:slug`, following existing retired PO collection patterns, so it cannot be
  interpreted as a PO slug. It returns no master data.
- Reverify shared exports, parity checks, route ordering, and consumer builds.

## 6. Amend semantics and audit

### Comparison under lock

- Preserve current row lock, category `order`, status ORDERED/PARTIALLY_RECEIVED,
  reason, and expected-version checks before business mutation.
- ETA omitted retains old value; explicit null clears it. Normalize valid dates
  through established shared date semantics and compare canonical instants,
  not strings. Null-to-null and equivalent date representations are unchanged.
- Omitted terms retain existing terms. For provided terms, resolve server-side
  Decimal amounts and compare ordered effective terms: identity, sort order,
  percent, due date, amount, and IDR amount. Unchanged submissions retaining
  existing slugs are no-ops. A new/missing identity constitutes replacement,
  not a hidden identity rewrite of an allegedly identical term.
- Paid-term presence, percent/date, and effective amount protections remain.
  Validate before writes; do not delete/recreate unchanged terms.
- If ETA and terms are both unchanged, throw the existing 422 `ValidationError`
  with `Tidak ada perubahan ETA atau termin pembayaran`. No data write, version
  increment, timeline event, or controller activity log is allowed.

### Event contract

| Effective change | Timeline events | PO version |
| --- | --- | --- |
| ETA only | `AMENDED` | Increment once |
| Terms only | `PAYMENT_TERMS_AMENDED` | Increment once |
| Both | Both events with the same before/after versions | Increment once |
| Neither | None; 422 | Unchanged |

New `AMENDED.before/after` require exactly the meaningful business snapshot:

```text
{ version: positive integer, expected_delivery_date: ISO date-time | null }
```

- Persist ISO/null in JSON; canonical shared response schema uses the existing
  date boundary helper for date parsing. BE internal persisted snapshot parsing
  must match this shape; remove obsolete total-only snapshot handling.
- Event reason, actor, and timestamp remain. Total/subtotal values do not change
  and are not advertised as the changed field.
- Terms audit retains full before/after snapshots, including actual generated
  slugs of newly persisted terms. Generate identity once and reuse for writes
  and audit; do not produce null audit identities for real stored terms.
- Mutation, version change, and events remain one transaction. Conflicts or paid
  guard failures leave no partial terms/audit changes.
- UI `AMENDED` entry displays ETA before/after, reason, actor, timestamp, and
  version; null is shown as not specified/cleared, never an invented historical
  ETA. Other timeline rendering stays intact.
- FE surfaces no-op validation without dismissing the dialog or pretending to
  succeed; stale-version recovery still requires explicit reload.

## 7. Permissions dialog

### Hierarchy and catalog coverage

Keep existing keys and assignment payload. Group all catalog entries exactly
once using explicit scope classification and stable IDs, not loose label-only
prefix matching. Use the most-specific matching scope; unknown/new entries
remain visible under an explicitly labeled fallback scope.

```text
Inventory
  Finished Goods (FG)
    Master Barang Jadi
    Stok FG
    Parameter Forecast FG
    Pengeluaran FG
  Raw Materials (RM)
    Master Bahan Baku
    Stok RM
    Parameter Forecast RM
    Pengeluaran RM
  Konfigurasi Bersama
    Channel Pengeluaran
Supplier
  Umum — LOCAL & IMPORT
  Fragrance / FFO
Purchase
  Purchase Order
    Fragrance / FFO
    Import
    Local
Master
  Unit
  Kurs
  User Selector
Forecast
  Forecast FG
  Forecast RM
  Resep / BOM
  Konfigurasi dan aksi khusus sesuai scope key
System / RBAC
  Divisi
  Posisi & Permissions
  Assignment Akun
Warehouse / Outlet / User / Activity Log
  Scope masing-masing berdasarkan katalog, bukan digabung ke Master
```

Forecast operational permissions stay distinct from Inventory forecast-parameter
permissions. Supplier Local/Import share the General authorization scope; labels
must not suggest they are independently assignable. Shared Channel permissions
appear once, explicitly labeled shared, not duplicated as FG/RM grants.

### Navigation and selection

- Desktop: module/family/scope navigation left; one active scope panel right.
- Mobile: cascading module/family/scope selectors above content. Do not require
  a nonexistent family level for a simple scope.
- Breadcrumb, scope explanation, and selected/total counts make context explicit.
  Display readable action/description first, technical key as secondary text.
- Search spans description, key, and hierarchy labels, showing breadcrumbs on
  each result. Search and navigation never reset the selected assignment Set.
- Scope tri-state checkbox and bulk action affect the **full active scope** only,
  regardless of search. Remove the ambiguous global select-all control. Search
  results from other scopes retain individual checkboxes; never silently bulk
  grant all matched results or an entire FG/RM family.
- Header identifies position; footer remains visible with Cancel/Save.

### Dependencies and change review

- The same shared capability metadata from §4 powers a Purchase dependency
  checklist, including missing Purchase read/master requirements.
- Show complete/missing status and link to the exact related scope. Links change
  navigation only; never auto-check permissions.
- Incomplete bundles are valid assignments and may be saved with a warning
  explaining which FE capability will fail closed. Warning is not a new BE
  position-validation rule or a required auto-grant.
- Show added and revoked permissions relative to initial fresh detail, with
  counts and breadcrumbs. No changes means Save disabled.
- Initialize from fresh detail on open/position change. Never render/save the
  previous position's assignment while the next position loads. Background
  refetch must not overwrite a dirty local edit; no silent conflict merge.
- Catalog/detail errors show Retry and disable saving; distinguish empty catalog
  from loading/error. Unknown held keys remain visible/preserved rather than
  disappearing merely due to search/classification, subject to existing BE
  registry validation on save.
- Save failure preserves selections and displays the error. Disable duplicate
  submits while pending and retain existing cache invalidation.
- Preserve self-lockout warning and explicit confirmation when revoking own
  `system:position:manage`; preserve system bypass explanation. System position
  checkbox contents are not an effective restriction on bypass access.
- Auth permission refresh/re-login behavior is explained and tested in UAT.

### Visual and accessibility baseline

- Light-only, Poppins, semantic styles.css tokens, compact bordered shadcn
  primitives; no named palette classes, hardcoded colors, dark-mode feature, or
  decorative elevation. Dialog width may be bounded; main pages remain full-width.
- Accessible labels/tri-state controls, keyboard-operable tree/navigation, focus
  management, and meaningful errors. At 390px no horizontal overflow of actions,
  keys, breadcrumbs, or diff. Use bounded scrolling within the dialog.
- Extract state/logic and subcomponents as needed; keep component files under
  400 lines. Do not create a generic RBAC framework for this single dialog.

## 8. Local reset and UAT preparation

User explicitly approved **full reset of the local non-production database**.
This is scheduled execution work, not something performed while writing spec.

1. Verify sanitized host/database identity and explicit non-production local
   ownership before any destructive command. If uncertain, stop. Do not print
   the full connection URI or access secrets. Identify processes using the DB.
2. Capture a local backup/restore point where available and disclose that data
   outside committed fixtures is not restored by seed. Never use production
   extraction or `seed-data/extract-production.ts`.
3. Reset the verified local DB, reapply all migrations, generate client as
   required, and run committed `apps/api/prisma/seed.ts`.
4. Verify master/accounts/stock-history prerequisite counts and relationships.
   Seed does not create Purchase transactions, Forecast, safety stock, or RM
   issuance. Generate needed Forecast/WO through existing workflows.
5. Seed overwrites Purchasing role assignments without master dependencies.
   Keep seed behavior unchanged; configure UAT positions explicitly **after**
   seed via RBAC. Do not use production role changes or seed auto-grants.
6. Prepare separate non-system buyer, approver, read-only, missing-action, and
   missing-master roles/accounts. Add pay/receive/reverse only to roles for
   scenarios that require them. Use distinct actors for approval/SoD.
7. Identify fresh PO/WO fixtures and exact mutation scope in the browser matrix.
   Reset/token/cache handling must prevent stale sessions and queued work from
   targeting deleted IDs; stop/restart relevant local workers as needed. Never
   blanket-flush a shared Redis database without verified isolated scope.
8. Automated BE tests use separate `.env.test` PostgreSQL/Redis targets, not the
   freshly seeded browser dev DB. Never override connection URLs inline to make
   a destructive test run succeed.

## 9. Documentation and UAT closure

### Domain docs

- Update `docs/App/purchase/PRD.md` and `business-flow.md` to 8 actions × 3 PO
  categories (24 keys), master dependencies, submit/approval/SoD, correction and
  resubmit, actual unpay support, deletion audit, and new amend semantics.
- Preserve verified current rules: pending approval reservations and numbering
  at approval; no invented lifecycle/state/money changes.
- Separate implemented behavior from future decisions. Verification metadata
  names date and inspected commit; do not label unverified target as current.
- Correct affected references and misleading legacy capability statements while
  leaving historical approved specs/plans intact as historical artifacts.

### Mandatory browser matrix

Expand `docs/testing/purchase-po-fe-uit.md` into a complete Purchase/RBAC UIT
matrix or explicitly link its historical payment evidence to the new complete
matrix. Historical PASS does not prove the current submitted content.

| Group | Required cases |
| --- | --- |
| Master/role | Each category positive; Supplier scope isolation; source filtering before page limit; each missing Supplier/Warehouse/RM permission; create/edit hidden or disabled and direct route denied before lookup; direct master API 403 |
| Read/navigation | Read-only category+Supplier role; missing Supplier denies FE read capability; landing/sidebar agreement; non-form views do not require/fetch Warehouse/RM; cross-category denial |
| Draft/approval | Create/edit; submit to pending without number; pending reservations; queue; approve by different actor; self-approval denial; correction, edit, resubmit and approval |
| Amend | ETA null-to-date/date-to-date/date-to-null; omitted ETA; terms-only; both; equivalent payload no-op; 409 recovery; PAID protections; version/events and before/after reload persistence |
| Operations | Cancel outstanding; pay/unpay/re-pay; missing action 403; receipt/reversal regression and receipt-history mobile check |
| Permissions UI | Full hierarchy coverage; FG/RM isolation; shared channel once; search breadcrumb; active-scope bulk even during search; selection preservation; incomplete bundle warning without auto-select; added/revoked diff; save/reopen persistence; error/pending/retry; dirty edit not overwritten; own-position confirmation |
| Accessibility | Desktop and 390px mobile; keyboard navigation/focus; loading/error/empty/pending; light-only visual review |

- Write the full matrix and flow before opening browser or starting servers.
  Each case identifies actor/permission snapshot, exact fixture, read/write
  boundary, actions, expected UI/API/data effects, viewport, capture and cleanup.
- Run a real browser against local web/API using one healthy server/browser
  lifecycle. Browser auth uses real accounts, not injected system tokens.
- Capture screenshot or equivalent UI evidence, sanitized method/path/status,
  console/page errors, commit/content under test, actual result, and fixture IDs.
  Denial must be visible in UI and independently verified at API as applicable.
- Publish an inspectable evidence report at
  `docs/testing/purchase-p2-permissions-ui-verification.md`; durable sanitized
  artifacts must survive temporary browser-cache cleanup.
- Do not substitute API PASS for browser PASS. Mark unavailable cases
  `NOT RUN`/`BLOCKED`, with reason. Required missing evidence blocks UAT closure.
- Never commit credentials, tokens, cookies, authorization headers, unrelated
  personal data, or raw DB URLs. No invented human acceptance/signatures.

## 10. Rollout and production boundary

Deliver `docs/runbooks/purchase-p2-permissions-ui-rollout.md` during execution.
It must include:

- Target/environment and release commit; responsible operator, RBAC admin, UAT
  owner, release approver, and actual sign-off record. Unassigned PIC/sign-off is
  an explicit deployment blocker, not a fabricated name.
- Preflight local/CI/review evidence, config/migration state, backup and tested
  restore procedure, and verified manual role dependency assignment.
- Read-only legacy-audit compatibility check. If any incompatible `AMENDED`
  snapshot exists at deployment target, stop for separately approved migration
  or compatibility strategy. Never infer missing ETA or delete production data.
- API/web coordinated deployment order and maintenance boundary: strict response
  change and endpoint retirement mean mixed old/new consumers are not assumed
  compatible. Verify backup first, restrict traffic during change, deploy matching
  API/web release, clear/version affected response caches, then smoke test before
  reopening. No rollback claim based solely on reverting UI files.
- Post-deploy role-scoped master/Purchase reads, approval, ETA audit, no-op and
  Permissions dialog smoke checks using approved safe fixtures.
- Observe 401/403/422/409/5xx rates, master lookup errors, audit validation errors,
  mutation failures, and logs; document where an operator finds these signals.
- Rollback triggers, application artifact rollback, database/audit compatibility
  handling and restore procedure with downtime/write-loss risks. New ETA-only
  audit rows cannot be presumed readable by old total-only mappers; a rollback
  with such rows requires a controlled compatible strategy or validated backup
  restore with acknowledged post-backup write loss. No silent destructive cleanup.
- Development reset/seed is explicitly forbidden in production. This task does
  not perform production commands/deploy, nor does local UAT confer production
  sign-off.

## 11. Delivery boundaries and skill routing

The single implementation plan contains small owned tasks, exact files,
dependencies, required skills, RED/GREEN or browser gates, and review evidence.

| Workstream | Primary existing locations | Required skill families |
| --- | --- | --- |
| Database prerequisite | `apps/api/prisma/schema.prisma`, migrations, seed | `backend-database`, `backend-type-safety` |
| Shared contract | `packages/shared/src/rbac/`, `suppliers/supplier.schema.ts`, `purchase/po/po.schema.ts` | `backend-schema-dto`, `frontend-schema-dto`, testing/type safety |
| BE | Supplier service/routes; PO service/controller/routes | `feature-context-load`, `backend-dev-flow`, `backend-service`, `backend-controller-routes`, `backend-testing`, `rbac-permissions` |
| FE Purchase | `features/purchase/po/`, `app/(application)/purchase/`, sidebar | `feature-context-load`, `frontend-dev-flow`, schema/service/query/UI/type/testing/RBAC skills |
| FE RBAC | `features/rbac/permission/use.permission.ts`, `position/components/permissions-dialog.tsx`, position hooks | Query/UI/type/testing/RBAC skills; `component-refactoring` when triggered |
| Browser/reset/evidence | Seed, UIT docs, new verification report | `frontend-testing`, `webapp-testing`; supported browser tooling and explicit local safety gates |
| Security/quality | Complete BE/FE and whole branch | Both security reviews, both code reviews, `requesting-code-review`, `verification-before-completion` |

- First verify models/indexes, then author/test the shared contracts and record
  the handoff commit (only commit when the user explicitly authorizes commits).
  The Supplier source/name lookup requires the partial-index migration in §1;
  no Purchase model or timeline-column migration is required. Record migration,
  Prisma-client, and index-plan evidence before consumers start. Missing required
  index evidence reopens the gate rather than being silently deferred.
- After prerequisites, disjoint BE and FE consumer tasks may run concurrently.
  Shared registry/helper/schema edits and same-file writers serialize. Contract
  changes reopen prerequisite verification and consumer handoff.
- Execution handoff asks mode only after written spec and plan approval. FULL
  still pauses after security/code-review findings; STEP pauses before each row
  and after review findings. No mode is inferred from this document.
- Do not implement unrelated refactors or introduce new tooling/frameworks.

## 12. SOP Compliance — Backend/shared

| Rule (ID) | Applies? | How the design satisfies it |
| --- | --- | --- |
| Shared schema only; BE re-exports (R005/CS1) | Yes | Supplier source and timeline authored in shared; BE imports/re-exports, no wire mirrors. |
| Schema pairs and Iron Law (R005) | Yes | Retain base schema/DTO pairs, remove unused Supplier-options pairs together, derivatives at consumers only. |
| Mutation handler activity (R002) | Yes | Successful amend retains controller activity after service success; no-op throws before log; RBAC update logging preserved. |
| Multiple mutations transaction (R003) | Yes | Effective term/ETA/version/audit changes occur in locked PO transaction. |
| Single mutation errors (R007) | Yes | Preserve guard/error mappings; document protected-row invariants where unreachable P2025 is already justified. |
| sendSuccess not raw JSON (R004) | Yes | Existing thin named-response controller pattern retained. |
| Route default export (R006) | Yes | Master/PO routes remain default-exported typed Hono instances. |
| Only service imports Prisma (D1) | Yes | Source filtering/comparison/audit persist in services, not route/controller/shared UI metadata. |
| Layer/naming/cycles (L1-L3,N1/N2,B1,C1/C2,S1) | Yes | Existing module locations; no repository layer or cross-feature BE service imports. |
| Index design | Yes | Inspected Supplier source/family/active/sort indexes and PO timeline JSON/indexes; database no-change gate verified before handoff. |
| Raw SQL safety | Yes | Preserve parameterized PO lock/query SQL and explicit row types; no unsafe dynamic SQL or new SQL reset helper. |
| HTTP statuses | Yes | Master reads 200; PO amend 200; auth 401/403; invalid boundary 400; effective no-op 422; stale 409; tombstone 404. |
| Type safety (R001) | Yes | Concrete shared DTOs, typed transaction/rows, narrowed errors; no any/lazy unknown/double casts. |
| Strict boundaries (R009/F007) | Yes | Strict enum/numeric/JSON contract; shared date/URL helpers, no coerce. |
| Unit and integration testing | Yes | Real isolated test DB/Redis, meaningful audit/no-op/race and master source/auth cases; RED/GREEN required. |
| Import pipeline | N/A | No import pipeline behavior modified; seed/reset not a new import endpoint. |
| Export CSV | N/A | No export feature change; verify query extension does not regress existing master consumers. |

## 13. SOP Compliance — Frontend

| Rule (ID) | Applies? | How the design satisfies it |
| --- | --- | --- |
| No any/cast escape hatches (F001) | Yes | Typed dependency/grouping/state helpers, validated shared DTOs, narrow ApiClientError. |
| Specific return DTO (F006) | Yes | Explicit master transport return types; pure UI hierarchy/diff types, no unknown result contract. |
| Mutation-hook names (F002) | Yes | Position save remains useForm; PO actions remain useAction. |
| Component size (F003, advisory) | Yes | Dialog orchestration/state/panels separated as needed; target under 400 lines. |
| Explicit mutation generics (F004) | Yes | Existing hooks retain response/error/input generics through changes. |
| No wire schema mirror (F005, blocking) | Yes | Direct shared imports; supplier picker view model is presentation only. |
| Strict contract conversion (F007) | Yes | FE number/date producers follow shared boundary; no coerce additions. |
| No cross-feature service import (FS1) | Yes | Reuse master query factories/hooks from PO components. |
| Layer direction (FL1-FL3) | Yes | Service → queries → hooks → components; shared dependency metadata contains no React/runtime imports. |
| Leaf-prefix names (FN1) | Yes | Preserve existing PO/RBAC/Supplier feature paths and leaf names. |

Security: no new token storage, auth refresh implementation, unsafe redirects,
HTML rendering, or secrets in VITE variables. Untrusted reasons/catalog/position
text is rendered as text. BE remains authorization boundary. Apply UI palette
and browser verification separately from typecheck/build success.

## 14. Acceptance and verification

- AC01: Every FE capability in §4 resolves the same dependency set in route,
  controls, landing/sidebar, and Permissions warning. Strip any required key and
  lookup is not executed; non-system master API denial remains 403.
- AC02: Fragrance includes either source; General Local/Import filtering occurs
  before pagination/count. Search/cache/edit selections and RM transitions work.
- AC03: No live consumer calls Supplier-options; specific retirement 404 does
  not fall through dynamic detail. Shared removal has no dangling exports.
- AC04: ETA snapshot contains actual before/after values; event emission follows
  effective changes. Terms snapshots contain actual persisted identities.
- AC05: No-op returns 422 and leaves complete PO/terms/events/activity snapshots
  unchanged. Stale/paid guards preserve atomicity; combined amend increments once.
- AC06: ETA diff survives response serialization/reload and displays clearly.
- AC07: Catalog hierarchy covers each registered key exactly once; FG/RM and
  shared scopes remain distinct; scope bulk/search never affect unrelated keys.
- AC08: Dirty draft selection survives navigation/search/background refetch;
  diff/save/error/self-lockout/system states match §7, without auto-grants.
- AC09: Verified local reset/seed and manual RBAC setup produce required fresh
  non-system UAT roles/fixtures without production access or test/dev DB mixing.
- AC10: PRD/business-flow accurately describe verified implementation and commit;
  historical target capability labels no longer misrepresent current features.
- AC11: All required real browser cases have current durable sanitized evidence;
  no required NOT RUN/BLOCKED row is called passed/closed.
- AC12: Production runbook includes backup/compatibility/rollback/observability
  and actual responsibility/sign-off blockers; no reset/seed production path.

Required verification during execution:

- Fresh baseline before implementation; stop/investigate failures.
- Shared schema/helper tests and typecheck; Supplier source and timeline boundary
  cases, complete registry coverage, dependency conjunction and bypass tests.
- API focused service/route tests (including 401/403 and no-op 422) against real
  isolated services, API conventions/architecture/typecheck, relevant full suite.
  Migration suite only if a migration is actually required.
- FE focused logic/tests plus existing UI tests; `bun run test:logic`,
  `bun run test:ui`, `bun run check`, palette architecture check, build, and
  applicable package/root gates, parity/workflow/tooling checks.
- Security reviews, specification-compliance and quality reviews, whole-change
  integration review, fixes/re-review, then fresh checks for submitted content.
- Docs/reference/placeholder checks and `git diff --check`; UAT matrix executed
  with browser evidence. Optional K6/TestSprite remain unrequested/skipped unless
  separately approved; never use them to replace required checks.

Readiness is reported separately as implementation complete, ready for PR,
ready to merge, or ready to deploy with evidence appropriate to each. A spec,
passing build, local UAT, or unsigned runbook alone cannot prove deployment
readiness.
