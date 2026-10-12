# Changelog

## Unreleased

### Added

- Purchase Order correction proposals are now anchored to real PO rows. The
  approver's **Minta Koreksi** dialog lists the PO's items, payment terms and
  charges and lets them suggest a new item qty / unit price, term percent / due
  date, or charge amount / percent, each with an optional note; the general
  reason stays mandatory. The server snapshots the previous value itself and
  rejects unknown rows, unchanged values and fields that do not fit the charge
  type (`PURCHASE_CORRECTION_ANCHOR_NOT_FOUND`, `PURCHASE_CORRECTION_NO_CHANGE`,
  `PURCHASE_CORRECTION_FIELD_MISMATCH`, all 400). The creator sees a
  "Koreksi dari Approver" panel and inline suggestions with a **Terapkan**
  button in Edit Draft and in the Termin / Biaya drawers; resubmitting freezes
  an outcome per suggestion (`Diterapkan`, `Diubah berbeda`, `Tidak diubah`,
  `Baris dihapus`) that the approver sees in the detail page and in both
  approval dialogs. Migration `20261012170000_po_correction_rate_lock`.

- Approving a Purchase Order locks currency, unit price and the latest master
  exchange rate for the PO currency and recomputes every amount in PO currency
  and IDR (items, charges, payment terms, totals). New
  `GET /purchase/po/:slug/approval-preview` (approve permission) shows the rate
  and final totals in the **Setujui PO** dialog; `POST /purchase/po/:slug/approve`
  now requires `expected_exchange_rate_history_id` and answers 409
  `PURCHASE_EXCHANGE_RATE_CHANGED` when the rate moved after the preview (400
  `PURCHASE_EXCHANGE_RATE_UNAVAILABLE` when no rate exists). PO items store
  `unit_price_idr`, `line_total` and `line_total_idr` (existing rows
  backfilled), and the PO response exposes `exchange_rate_history_id` and
  `rate_locked`.

- Forecast RM Recommendation: "Horizon kebutuhan" and "Horizon Open PO" are now
  stored per planning group (FFO / FP Import / FP Local) in the new
  `rm_recommendation_settings` table (migration
  `20261012160000_rm_recommendation_settings`, seeded with the previous page
  defaults 4 / 3) instead of living only in the page URL, so they no longer
  reset to the defaults on every reload or navigation and every user sees the
  same periods. New endpoints `GET /forecast/rm/settings` (`forecast:rm:read`)
  and `PUT /forecast/rm/settings/:group` (new permission
  `forecast:rm:horizon-settings`, granted by the migration to every position
  holding `forecast:rm:adjust`). Holders of the new key change the two
  dropdowns on the Recommendation page in place (auto-save, activity-logged);
  everyone else sees them disabled. The API overrides the
  request's `horizon` / `po_months` with the stored values whenever a `group`
  is queried (list, bulk-material scope, CSV export, print/CSV reports), so
  exports and prints match the screen. Master RM keeps its URL horizon.

- Approving an RM Work Order now locks the latest valid master exchange-rate
  snapshot available at approval time (`rm_work_orders.exchange_rate_history_id`, migration
  `20261011220000_rm_work_order_rate_lock`, which backfills already-approved
  rows with the snapshot in force at `approved_at`). Only snapshots with all
  four rates above zero are locked; a quantity edit that returns the Work
  Order to DRAFT clears the lock. Candidate estimates, the Detail sheet and the
  Cetak / PDF report use the locked rate for APPROVED rows and label it
  `kurs terkunci <tanggal>`; DRAFT rows keep the live rate labelled
  `kurs live <tanggal>`, and an APPROVED row without a usable snapshot reads
  `belum terkunci`. The candidate bucket response adds `locked_rate`. Add to PO
  is unchanged (it still takes the live rate on the day of adding).

- Purchase Draft candidates: "Cetak / PDF" on the "Kandidat RM Work Order"
  card prints the current category/period list in a popup (browser Save as
  PDF), following the legacy consolidation report layout in the ERP print
  palette: header with period and print date, zebra table (`#`, RM / Barcode,
  Supplier, Kuantitas WO, MOQ, Harga/Unit, Estimasi with `≈ Rp` for non-IDR,
  Status WO), a dark grand-total row per currency with "Setara IDR" and the
  master rate used, and the three-signature block (Dibuat Oleh = logged-in
  user). The bucket endpoints add `min_buy` (preferred supplier MOQ).

- Purchase Draft candidates: every "Kandidat RM Work Order" row now shows an
  estimate (`work_order_quantity × preferred supplier unit price`, original
  currency) and the list ends with an "Estimasi Pembayaran" block per Draft
  category, one amount per currency plus `≈ Rp` via the exchange-rate snapshot
  when any supplier is non-IDR ("Kurs X belum tersedia" when the rate is
  missing). Non-IDR amounts carry their currency code (`$25,00 USD`,
  `¥100,00 CNY`) and rows show the original currency followed by `≈ Rp`, and the Detail sheet's Work Order panel shows the same "Estimasi Harga"
  (original currency, `≈ Rp`, unit price) even while the Work Order is still
  DRAFT. Converted amounts print the master rate they used (`USD 1 =
  Rp17.979 · kurs master <date>`), and unit prices keep up to 4 decimals
  (`Rp0,09/ML`) in the Detail line and the supplier compare table instead of
  rounding to `Rp0`. The bucket endpoints (`GET /purchase/po/candidates/{fragrance,
  general/local,general/import}`) add `unit_price` and `currency` from the
  preferred `SupplierMaterial`; no permission or migration change.

- Recipes (BOM) list filters: both tabs get a Filter dialog for FG
  category/type and size (`category_slug`, `size` on the list, export and
  table-report queries, kept per tab in the URL), and the search box now also
  matches the recipe's RM name or barcode besides FG code/name.

- Purchase Candidates: a correction proposal on a DRAFT Work Order can now be
  deleted. `DELETE /purchase/po/candidates/<bucket>/:rm_slug/correction`
  (`purchase:po:<category>:candidate-correction`, body
  `{ month, year, expected_version }`) hard-deletes the proposal row, records
  `CORRECTION_CLEARED` (`after.deleted = true`) in Work Order history, and
  returns 404/409 when the proposal is missing or stale. The candidate panel
  replaces "Kosongkan koreksi" with a confirmed "Hapus koreksi" action.


### Changed

- PO list rows expose `correction_requested` instead of `open_correction_count`;
  the **Perlu Koreksi** badge now appears for every draft returned for
  correction, including reason-only requests and drafts without items.
- The PO correction request contract no longer accepts `target_id`,
  `previous_value` or the `PO_HEADER` scope from clients.

- Forecast FG/Others CSV report: `TOTAL SAFETY STOCK` is now the plain total
  quantity (print keeps the `total (FC a + Toko b)` breakdown), and `SIZE`
  (e.g. `60 ml`) and `TYPE` (FG category) follow `NAMA FG` — or `KODE` when the
  name column is hidden. `SIZE`/`TYPE` are CSV-only, display-only columns
  (report column ids `fg_size`, `fg_category`); the report is not an import
  template.

- Import Stock RM now also accepts a wide CSV: `BARCODE` followed by one
  column per RM warehouse slug (e.g. `BARCODE,grm-kdn,grm-prd`), one row per
  material. Each non-empty cell becomes one preview row; empty cells are
  skipped and an explicit `0` is written only when it changes stock. Warehouse headers and the
  long-format `LOCATION` value are lowercased before matching, and an unknown
  warehouse header fails the upload with the list of valid RM slugs. The
  existing `BARCODE,LOCATION,QTY` format is unchanged.

- Import Stock FG accepts the same wide CSV: `CODE` followed by one column per
  FG warehouse slug or outlet code (e.g. `CODE,gfg-sby,PMS`), with the same
  empty-cell and explicit-`0` rules. Location codes in both formats match
  case-insensitively and are stored in their master form (warehouse slugs
  lowercase, outlet codes uppercase); an unknown location header fails the
  upload. `CODE,LOCATION,QTY` is unchanged.

- Imports skip empty and no-op zero quantities to avoid needless writes.
  Stock FG/RM, Issuance FG/RM: an empty QTY cell in any format is ignored
  instead of failing the row. A QTY of 0 is only written when it changes
  data: stock imports count it `unchanged` (resolved with one batched read,
  no per-row transaction) when the stock as of the period is already 0, and
  issuance imports skip it (reported as `skipped` with one summary warning)
  unless it overwrites a non-zero issuance. A 0 that corrects a non-zero
  value is still applied. Wide stock CSVs are capped at 50,000 cells (413).

- Outlet Safety Stock now follows the Outlet Safety Stock spreadsheet: per outlet
  × product `ROUND(sample SD of weekly Sales × Z)` instead of `CEIL`, so small
  outlets no longer round up to 1 (the spreadsheet's PW110P-GOR example drops
  from 93 to 76 at the same Z; its 71 uses a rounded Z of 0.8). The Outlet
  Safety Stock page and Forecast FG/RM/BOM share the one calculation. Forecast's
  `Toko` part uses the weekly Sales of M−1 (owned Monday–Sunday weeks) with Z
  from `forecast_settings.outlet_service_level`; the interim 3-month monthly
  basis is withdrawn.

- Forecast FG Safety Stock stays one column but now spells out its parts: the
  table cell shows the total with `FC <forecast SS> + Toko <outlet SS>` beneath
  it, and print/CSV emit `total (FC a + Toko b)` under `TOTAL SAFETY STOCK`.

- Work Order approval and correction move from Forecast RM to Purchase
  Candidates. Forecast RM keeps create/edit/reset (`forecast:rm:workorder-write`)
  and history; the Recommendation table no longer shows the Koreksi column and
  the Work Order dialog no longer offers Approve. Migration
  `20261010130000_candidate_approval_permissions` grants positions holding
  `forecast:rm:workorder-approve` / `workorder-correction` the matching Purchase
  keys for all three buckets, then removes the retired keys.

- Outlet Sales/BARDAT grid reads enforce independent Redis sliding-window limits
  of 30 requests per minute per connection IP after permission checks. Excess
  requests return 429 before snapshot reads and master lookups.
  Sales Safety Stock detail/summary share an additional 30/minute IP budget.

- Position permission dialogs identify inventory FG/RM Forecast permissions as
  Master data parameters and explain their read/write scopes. Explicit planning
  parameter writes now require both Master and Forecast write permissions across
  create/edit, builder and imports. Unauthorized form defaults are omitted;
  ordinary Master edits preserve existing parameters. Permission keys and saved
  assignments remain compatible.

- Product Size displays use lowercase `ml` consistently across FG, Forecast,
  size selectors, retained filters, builder review, import preview and FG print
  reports, independently of UOM or product category. Stored/API/CSV numeric size
  values and calculations remain unchanged.

- Position access dialogs use a scrollable module navigator with selection counts,
  readable permission cards, clear search/reset controls, and a persistent save
  footer. Permission selection and self-lockout confirmation retain existing rules.

- Inventory RM follows the compact Finished Goods layout: one create action,
  search/filter/action toolbar, compact row actions, and responsive create/edit
  forms grouped into material identity, suppliers, and settings. Supplier tables
  retain native currency, MOQ, lead time, and preferred-supplier editing.

### Fixed

- The old correction dialog could not be submitted after clearing the target
  input, accepted a `field` longer than the 100-character column, and showed
  corrections twice on the detail page with raw scope codes; all replaced by the
  anchored flow.
- Resubmitting a PO no longer marks every correction as handled when nothing
  changed; the frozen outcome records what actually happened.

- Forecast RM Recommendation: Hide RM / Tampilkan RM no longer requires a Work
  Order. Visibility moves from `rm_work_orders.hidden_at` to the new
  `rm_planning_visibilities` table (one row per RM × period = hidden; migration
  `20261012080000_rm_planning_visibility` carries existing hidden Work Orders
  over and drops the column). The bulk Hide/Tampilkan picker now uses the full
  filtered scope (all pages) with search, like Bulk horizon, instead of the
  current page's RMs with a Work Order; `PATCH /api/app/forecast/rm/planning/visibility` returns
  the number of RMs processed.

- Stock FG/RM import and manual adjust now open a month without its own row
  at the latest earlier month's quantity (carry-forward, as the monthly stock
  design and the stock list already assume) instead of 0. Before, importing
  `0` for an item that had stock last month was counted `unchanged` and the
  list kept showing the old stock, and a first import/adjust of the month
  recorded the movement and `qty_before` against 0 rather than the carried
  quantity.

- Purchase Candidates correction proposals keep a monotonic version across a
  delete: a hard-deleted proposal no longer restarts at version 1 when it is
  recreated, so a stale tab holding the pre-delete `expected_version` gets 409
  `STALE_RM_CORRECTION` instead of overwriting or deleting the new proposal.
  The next version is one above the highest version recorded in the period's
  `CORRECTION_*` Work Order history (timestamp order is not relied on).

- `PUT`/`DELETE .../:rm_slug/correction` now lock the period's Work Order in
  the same transaction and require it to be DRAFT (400 once APPROVED, 404 when
  the period has no Work Order), matching the DRAFT-only rule the candidate
  panel already enforces.

### Added

- Forecast FG toolbar gains a Filter dialog (category, size, gender) backed by
  new `GET /forecast` query params `category_slug`, `size`, `gender`; the same
  filters scope report rows, print and CSV. Values live in the URL like search
  and status.

- Forecast setting `outlet_service_level` (Pengaturan Forecast → Target Layanan
  Safety Stock Outlet): one global service level whose Z drives the Outlet
  Safety Stock used by Forecast FG, RM planning and BOM. Default 80%; accepts
  the shared Outlet Safety Stock levels. Snapshots in config history include it.

- Purchase Candidates detail now owns Work Order approval and the correction
  proposal: `POST /purchase/po/candidates/{fragrance|general/local|general/import}/:rm_slug/work-order/approve`
  and `PUT .../:rm_slug/correction`, gated by the new category-scoped keys
  `purchase:po:<category>:candidate-approve` / `candidate-correction`. Bucket
  rows carry the current `correction`, and the detail sheet shows Work Order
  status/quantity with Approve (DRAFT only) plus the correction form; once
  APPROVED the correction step is hidden and the sheet goes straight to
  supplier selection. Forecast RM shows the Purchasing correction read-only as
  a marker under the Work Order action and as a reference in the Work Order
  dialog.

- Read-only Outlet Sales and BARDAT pages display uploaded monthly JSON as FG
  grids with URL filters, FG pagination, explicit page totals and filtered totals.
  Separate read permissions protect each dataset; upload success invalidates its
  view cache. Historical rows remain visible when master names are unavailable.

- FG Issuance imports support one wide CSV with `SKU` and active channel-code
  columns. Blank cells preserve quantities; explicit zero replaces them. Preview
  and results show channel-level write counts, while legacy `CODE,QTY` imports
  retain their single-channel selection. Wide files exclude `ALL`, validate
  channel headers and cap expansion at 50,000 entries; locked quantities remain
  protected by the existing bulk-write guard.

- Finalize Forecast FG freezes the finalized period view without a new table or module: `forecasts.is_others_snapshot` captures the General/Others tab, `safety_percentage_snapshot` is captured for every model, and `need_produce` is rewritten to the displayed value. A finalized FG keeps showing in its captured tab even after Discontinue/PENDING/soft-delete or an `is_others` change, and new FGs or reruns cannot insert M1 rows into a finalized month (per-month advisory locks; no lock table). Unfinalize clears the snapshot and returns the period to live behavior. M2–Mn stay live forecasts; opening stock and Sales History remain live reads by design.
- Cleaning FG trash keeps FGs that own a FINALIZED forecast and reports `{ count, skipped_count }`, so a purge can no longer cascade-delete finalized period rows.

### Removed

- `PATCH /forecast/rm/workorder/approve`, `PUT /forecast/rm/correction/:rm_slug`
  and the permission keys `forecast:rm:workorder-approve` /
  `forecast:rm:workorder-correction` (replaced by the Purchase Candidates
  endpoints and keys above).

### Security

- Candidate Work Order approval and correction prove the RM's bucket scope with
  an exclusive RM row lock in the same transaction as the write, so an RM cannot
  change bucket between the check and the approval.
- Finalize/unfinalize and Forecast/Safety writers serialize on a transaction-scoped PostgreSQL advisory lock per month (exclusive for finalize/unfinalize, shared for writers), with a fixed lock order (advisory → finish_goods → forecasts → fg_safety_stocks), so a late Run or manual edit cannot enter a finalized period.
- Purchase candidate add-to-draft proves the RM/Supplier category scope and the
  approved Work Order before loading the Supplier's draft PO, so a cross-category
  request is rejected with 403 `Candidate access is not permitted` without
  reading another bucket's draft.

### Fixed

- Purchase pages no longer demand master-data keys the backend never checks.
  The frontend `read` capability required `supplier:read` /
  `supplier:fragrance:read` on top of `purchase:po:<category>:read`, so a
  position holding only Purchase keys (e.g. the seeded Kepala Purchasing with
  read + approve) lost the PO/Draft sidebar entries, hit 403 on every PO page
  and detail link, and could not approve POs or candidate Work Orders. `read`
  now equals the PO category key; supplier lookups inside the filter dialog and
  draft editor gate themselves on `purchaseSupplierReadPermission(category)`,
  and the `draft` bundle (read + write + Supplier + Warehouse + RM) keeps gating
  only Create/Edit Draft. The position permission summary warns about an
  incomplete draft bundle only for categories the position reads. The seeded
  `staff-purchasing` position now also holds `supplier:read`,
  `supplier:fragrance:read`, `warehouse:read` and `inventory:rm:read` because
  the draft editor's lookups call those master endpoints.

- Recipes BOM browsing, counts, direct detail and CSV/print exports exclude
  New Launching FG alongside Discontinue. Existing live Forecast FG and BOM
  sources for RM/Recommendation already exclude these statuses; stored recipes
  and finalized Forecast membership retain their existing behavior.

- Local migration test guards accept the configured database account and default PostgreSQL port while retaining explicit test-environment and development-database isolation checks.

- Module parity recognizes shared Forecast cache helpers as a deliberate FE utility surface, avoiding a false missing-backend-module warning.

- Finalize forwards selected horizon and RM PO window, returns captured context, and accepts zero-engine-row FG_BOM archives. Regular RM supplier LT/MOQ and run Safety ignore deleted preferred suppliers. Raw provenance preserves persisted engine values without inventing model/status; archive PO provenance retains cancellation and net missing quantities.

- Forecast archives clear protected caches when account or permissions change; General FG historical tables and PDF use captured Forecast mode.

- Forecast FG consumes opening stock once across consecutive months, keeping
  operational demand, Need Produce, stock coverage and newly generated
  PERCENTAGE Safety consistent. Recipes and FG-active RM recommendations share
  the same allocation helper while retaining BOM rounding and RM engine behavior.
- RM sidebar shows "Rekomendasi" when FG
  Forecast is active, and retains "Forecast RM" when inactive.
- Grouped RM recommendation quantities display rounded whole numbers; source
  calculation precision and purchasing-status decisions remain unchanged.
- RM bulk controls align to the right inside the filter panel, with visibility
  navigation on the left and contextual selected actions above the table.
- RM bulk horizon/reset and Hide/Show RM are available without table selection
  through an explicit current-page material picker; selected-row actions remain.
  Hide RM follows Legacy's existing-period Work Order visibility and explains
  why materials without a Work Order cannot be hidden. Removed list-count banner.
- RM pages follow Forecast FG page framing: actions beside the heading, one
  filter/table card, aligned filter labels and compact centered table cells.
  Master and recommendation filters retain their distinct supported controls.
- Master RM removes Total Need, recommendation, work order, Net Stock and all
  Open PO columns from its table and PDF/CSV, including stale column preferences.
  Related planning actions and the Open PO horizon filter remain grouped-only.
- Master RM, FFO, FP Import and FP Local PDF reports reuse Forecast FG document
  framing with category titles, compact month columns, material identity and
  preparer signatures. Master prints engine values; recommendations retain
  effective backend needs, overrides and row horizons. All four PDFs display
  rounded whole numbers with dot thousands separators, preserving calculation precision.
- Ungrouped `/forecast/rm` restores its original independent-engine table instead
  of planning overlay cells. Its sidebar/page label is now Master RM; grouped
  recommendations retain their separate table and FG-active visibility rules.
- RM Total Need displays its amount and horizon on one line; the first-two-month
  comparison moves into an explanatory tooltip instead of stacking in every row.
- RM Sales History, Needs Buy and monthly Open PO show month labels once in
  table headers, with aligned quantity cells and preserved period-specific actions.
- RM Needs Buy tooltips use bounded width, padding, separated source/status
  details and a wrapping shortage message.
- RM recommendation quantities retain two decimal places on screen. Page actions
  and filters occupy separate rows; recommendation columns use consistent cells
  independent of the Master Forecast renderer. Work Order defaults preserve
  fractional quantities; cumulative coverage avoids floating-point shortages.
- Horizon Total Need identifies the selected material, offers quick month choices
  and previews its period range, including year rollover. Override dialogs group
  source/effective quantities with input guidance and clearer action placement.
- FG-active RM monthly buy flags follow effective FG needs and Safety Stock.
  RM list/detail/report/CSV reads use a bounded consistent database snapshot.

- FFO/FP recommendations now use the legacy operational table order, combined
  material identity, compact Sales/Needs Buy/Open PO tiles and per-material
  Total Need horizon editing. Engine diagnostics remain in the master layout.
  Recommendation table preferences are stored separately from master settings.

- RM recommendations use category-specific headings and compact legacy-inspired
  controls. Redundant group tabs and visibility dropdown are removed; selection
  actions appear only for selected RM. FG-active mode hides the master view and
  its sidebar item while retaining all three recommendation categories.
- Global Forecast settings can be read with `forecast:rm:read` as well as
  `forecast:read`, allowing RM-only users to resolve FG mode. Write and FG group
  permissions remain unchanged.

- Forecast RM exposes supplier-priority groups as visible tabs and dedicated
  sidebar entries. Group navigation preserves the selected period and filters,
  resets pagination, and highlights only the selected sidebar entry.

- Bun runtime checks enforce the repository's 1.3.14 pin. CI reads its runtime from
  root `package.json`; `check:bun`, root installation/gate and API tests reject
  mismatched versions before unsupported runner flags execute.

- RM Recommendation CSV now uses the same effective safety and available stock
  as the table/PDF, with historical Open PO periods across every exported row
  and the selected future horizon. FG-active Need Produce sorting honors monthly
  overrides, including zero, before pagination. Valid large two-decimal RM
  quantities no longer fail validation because of floating-point multiplication.

- Pin React Query and its devtools to the tested 5.104.0 versions so frozen
  Bun 1.3.14 CI installs do not resolve a newer `latest` release.

- Recipes BOM list groups Sales/Forecast/Safety and expanded material Needs Buy like legacy ERP.
  Opening FG stock is consumed chronologically once. Production booking deduction remains
  unavailable because Flamboyan has no reservation model.

### Added

- Forecast RM planning frontend adds supplier-priority groups, period visibility,
  selected-material horizons, separate monthly need overrides and two-month
  comparison. Table CSV/PDF honors filters, selection and visible column order.
  FG-active planning consumes backend FG/BOM projections; independent RM engine
  controls remain available when FG Forecast is inactive. Requires the matching
  RM planning backend endpoints and shared contract.

- Recipes BOM integrates forecast-driven calculations with Recipes. `GET /forecast/recipe`
  accepts optional `start_month`/`start_year`/`horizon` and enriches paged items with an
  optional `calculation` projection (four issuance-history months, operational Forecast,
  Safety Stock, and per-ingredient requirements). `GET /forecast/recipe/materials/:rm_slug`
  returns RM stock, known total requirement, stock gap, coverage completeness and one
  allocation row per eligible FG; supplier/price metadata requires `inventory:rm:read`.
  Legacy BOM rounds net Forecast, floors each ingredient line, normalizes horizons to
  at least four months, treats missing Forecast as zero and derives Safety from three
  actual issuance months. Exact-month RM stock is clamped to zero. Contracts live in
  `@erp/shared`; no new migration is required.

- Percentage Forecast captures per-period ACUAN, EDAR and SAFETY history at Run.
  Finalized rows and Safety Stock remain protected across MODEL/PERCENTAGE reruns.
  Unlocked rows display current Master; finalized legacy rows without snapshots
  show unavailable parameters in table/CSV/PDF;
  deploy the additive nullable snapshot migration and regenerate Prisma Client.

- Forecast FG and Others CSV exports offer Pure Forecast (pre-stock gross demand)
  and Forecast Sesuai Tampilan (stock-allocated values with Need Produce).
  Existing exports default to display mode; Pure preserves MODEL adjustments
  and PERCENTAGE distribution/Growth while omitting production fields. All numeric
  CSV cells are rounded to integers without thousands separators; stored values
  retain precision.

- Finished Goods supports `DISCONTINUE` and `NEW_LAUNCHING` statuses across
  forms, status changes, filters, badges, CSV and print. Deploy the additive
  PostgreSQL enum migration before using these values.
- FG Create/Edit can create forecast groups inline and select the returned
  group immediately, preserving product drafts. Existing Settings permissions
  and validation apply; group creation blocks competing product saves and
  explains that groups persist independently until the product is saved.
- Edit FG supports searchable forecast group and mirror-source controls with
  versioned attach, role/source changes, moves and detachment. Product and
  grouping changes save atomically; stale versions, mirror cycles and removing
  sources still used by other members are rejected.
- Finished Goods category/type and size filters use category slug and actual
  numeric size, persist in URL query parameters, and apply consistently to
  list totals, CSV and print rows. Existing ID filters remain compatible.

### Removed

- Removed FG count and Total Selisih M1 summary cards from Forecast FG print/PDF reports.

### Fixed

- Recipes BOM preserves supplier currency for native purchase prices, refreshes active list/material views on focus, and invalidates read caches after partially committed failed Forecast runs. Material metadata and calculations now share one transaction snapshot, including soft-delete checks.

- Recipes BOM API documentation now includes the current shared calculation/material
  schemas, material routing and error catalog, and period-aware frontend transport.

- Forecast Others PDF and CSV reports now follow visible table column order,
  include Safety Stock and Total Demand, and reuse the Forecast FG report mapper.
  PDF keeps the selected horizon, all rows' sales history, API totals, and the
  signed-in preparer identity.

- Stabilize FG Issuance integration tests by filtering their fixture FG while
  retaining default period-window and response-contract assertions. Crowded
  pagination regressions cover interference from other suite fixtures.
- Normalize Forecast percentage-history security evidence fields so the PR
  security gate validates the existing backend/frontend review.

- Finalize captures Master EDAR/ACUAN/SAFETY atomically for Percentage drafts,
  including rows created before snapshot support. Finalized retries remain no-ops.
  FG/Others buttons show disabled Sudah Finalized from whole-period metadata,
  independent of search/pagination. September snapshot-only recovery was verified
  for 14 local rows after the user confirmed Master parameters had not changed.
- Forecast group drafts retain their original version during background refresh;
  stale saves conflict instead of overwriting another user's changes. Global
  settings and late save/reload/delete callbacks preserve newer edits/selections.
- Forecast table search preserves deep-link pages and external navigation.
  Failed run-status polling supports retry/dismissal while retaining the same
  job; CSV exports handle failures and prevent duplicate clicks. Others PDF
  builds monthly columns from every row.
- Growth accepts at most two decimal places and serializes concurrent first
  saves with accurate before/after history; repeated equal saves remain no-ops.
- Forecast validates the entire generated period range before reads, writes or
  enqueueing. Global queue preflight failures release only their own lock.
- Others safety updates batch issuance/stock reads and guarded writes, retain
  FINALIZED protection, and recheck current quantities and soft-deleted FG under
  row locks. Export row limits are checked before fetching report data.
- Forecast/Settings documentation and safety formula explanations now match
  MODEL/PERCENTAGE behavior, persisted gross demand, projected stock allocation,
  permissions, concurrency and errors; superseded designs remain historical.
- Supplier Sheet resync regression now checks clearing starts after all published
  rows, preserving the assertion when shared test fixtures add other suppliers.
- Forecast FG print/PDF uses the signed-in user's name, position (or role),
  and division in Dibuat Oleh, matching BOM reports, including selected-column output.
- Destructive API test setup rejects non-test/development PostgreSQL targets and
  shared development Redis databases before reset/FLUSHDB. Test launchers must
  set `NODE_ENV=test` before Bun loads environment files.
- Percentage forecast consumers no longer deduct stock twice in FG Need
  Produce, print and CSV. Accuracy error remains null. Runs persist atomically
  across chunks and report retryable concurrent changes; inactive Percentage
  fallback explains MODEL execution.
- Seed percentage repair now previews all parameter/group changes, respects
  current lifecycle status and user-owned groups, applies one verified
  transaction, and preserves timestamps on repeated no-op application.
- Restored whole-group ACUAN diagnostics while retaining per-role EDAR checks.
  Run dialogs refresh settings on opening; Growth drafts cannot save values
  into a different year while that year's query is pending or failed. Clearing
  an edited Growth month now saves null without modifying untouched months.
- FG list toolbar now bounds search width, places result count beside it,
  separates actions without a 2xl-only breakpoint, and consolidates secondary
  tools into one Aksi menu. Reduced spacing brings the table closer to filters.
  Print/export retain column pickers and accessible compact mobile labels.
- FG Builder cancels the Next button's native click default before asynchronous
  validation, preventing an unintended product submission when navigation
  changes the button to Save. Added a regression test.
- Stabilized the PO unpay regression's activity ordering for timestamp ties;
  assertions remain intact.
- Stabilized the PO candidates error-state test by awaiting query notifications
  and cleaning up its client; added retry-success verification.
- Synchronized the lockfile's trusted dependencies with the existing manifest,
  restoring Bun 1.3.14 frozen installation without package-version changes.
- FG Builder now displays recipe-array validation errors and includes extra
  recipe materials in pairing-only Review. Paired quantities show the FG unit.

### Security

- Forecast FG CSV neutralizes formula-leading text while preserving numeric
  values, headers, UTF-8 BOM and RFC 4180 escaping. This report has no import
  endpoint; manual spreadsheet verification remains separate.

### Changed

- BOM material detail follows the legacy ERP layout: identity/supplier header, horizon and period range, paired requirement/gap cards, inventory callout and a separate allocation panel with monthly totals. Responsive layouts retain the Flamboyan semantic palette and authorized commercial fields.

- Forecast Others table matches Forecast FG period/history headers, compact
  quantity cells, computed-column order and Safety/Reset styling. It displays
  the existing Total Demand response field and preserves Others edit/lock rules.
- Agent instructions now bound incremental verification to affected scopes,
  retain valid unaffected evidence, and keep documentation-only work out of
  application suites. DB/Redis runners require the known working context,
  explicit Prisma CLI targets and confirmed child-process shutdown before retry.
- Agent guidance now requires explicit ownership of shared database/Redis test
  slots, dispatch-status checks, runtime preflight and evidence-based gate reruns
  to prevent duplicate verification while retaining mandatory quality gates.
- Forecast FG UI consumes the Percentage method from saved settings: run dialogs
  omit statistical model selection and explain group recalculation and draft
  replacement. FG/RM model choices use the statistical subset. Persisted
  Percentage rows expose gross/net meanings and prevent manual forecast/ratio
  and additional-safety edits; completed runs can display optional skip reasons.
  Percentage selection requires active FG Forecast, with visible validation
  errors when disabling FG while Percentage is selected.
- Forecast group bootstrap now reads bottle roles from the FG code first: codes
  starting `PP`, `PW` or `PU` are Main Bottles and codes starting `V` are
  Vials, each Vial mirroring the Main Bottle with the same family letter
  (`E`/`P`). Category is only a fallback, and `ext`, `parfume` and
  `perfume-intense` are now recognised bottle categories. The seed previously
  produced no Main Bottle or Vial at all (everything fell to Single); it now
  yields 37 Main Bottles and 41 Vials. Four vials (`V2E-MRF`, `V2P-MRF`,
  `V2E-THE`, `V2P-THE`) have no Main Bottle in their group and are flagged as
  ambiguous suggestions.
- **Breaking:** Forecast group member roles are renamed: `ANCHOR` is now
  `MAIN_BOTTLE`, `MIRROR` is `VIAL`, `FULL_ATOM` is `ATOMIZER`, and
  `INDEPENDENT` is `SINGLE`. UI labels are Main Bottle, Vial, Atomizer and
  Single, from one `FORECAST_ROLE_LABEL` map in `@erp/shared`. The migration
  `20261004000000_rename_forecast_roles` renames the Postgres enum values in
  place and rewrites role names inside stored `ForecastConfigHistory` snapshots
  so existing assignments and audit history stay valid. API clients sending the
  old names now receive a 422. Diagnostic code `NO_ANCHOR` and the
  `mirror_source_fg_slug` field keep their names; the source is now accepted only
  for `VIAL`.
- FG Create and Edit now share product fields, planning fields, dialog framing,
  and save controls. Create grouping occupies its own section, matching Edit.
  Product identity fields sit side by side on wider screens; required-field and
  code hints clarify entry. The form body scrolls separately from its header and
  footer, keeping actions accessible in the bounded dialog. Edit headers display
  product identifiers in uppercase.
- FG forecast-group and mirror-source selectors now reuse searchable selection
  dropdowns. Group search stays debounced/server-backed, pagination preserves
  the selected assignment, and mirror options search by FG code/name.

- Reconciled FG Builder specification and plan status with committed backend
  and frontend implementation. Verification reports distinguish historical
  evidence, current read-only browser results and verified isolated Save/grouping,
  paired RM/supplier persistence and issuance-to-forecast acceptance. Recorded
  forecast fixture prerequisites, whole-branch review closure and frozen-install
  diagnosis/fix; current PR CI remains a separate delivery gate.
