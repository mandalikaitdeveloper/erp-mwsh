# DESIGN review r1 — item slice S10 Outlet on items

- Reviewed commit: `87d54413f`
- Reviewer: Codex (Orca worker, `--agent codex`), model `gpt-6-luna`, effort `low` (user, 2026-12-16)
- Slices: S1 README 1–130, S2 README 131–259, S3 ui.md + api.md, S4 data.md + flow.md (L513)
- Orca run: `run_fe3431f1f47c`
- Result: S2 APPROVED; S1, S3, S4 REVISE. Fixes in the next commit; r2 reviews the delta.

## Dispositions

| Slice | ID | Severity | Disposition | Evidence or fix |
|---|---|---|---|---|
| S1 | F1 | medium | accepted | Outcome now names the Trash rule per reader (BR1, BR3, BR4) |
| S1 | F2 | low | accepted | Weak point 5 recounted: 41 files (8 routes, 19 feature and layout, 14 tests) plus `routeTree.gen.ts` |
| S2 | – | – | APPROVED | – |
| S3 | F1 | high | rejected | The docs describe the planned removal (api.md Status `planned`; flow.md removal steps; plan T8, T16). The current mount `outlet.route.ts:46` and key `permissions.ts:175` are the state the slice changes. Integration `outlet-stock` is a separate module with its own base path and keys (`apps/api/src/modules/integration/integration.routes.ts:11`); api.md now says so |
| S3 | F2 | high | rejected | Same cause: the current routes and sidebar are the "before" state (README Codebase findings). ui.md now states the order (old FG route and feature leave first, then the move) and what `/outlet/item-stock/*` returns (not-found page) |
| S3 | F3 | medium | accepted | ui.md names the guard change (any of `outlet:read`, `outlet:stock:read` → `outlet:read`) and the Trash field `headerSource.isTrashed` from `deleted_at` |
| S3 | F4 | medium | accepted | ui.md lists the API calls each moved route keeps (list, options, report, adjust, condition, reverse, card, transfer, sales import) |
| S3 | F5 | medium | rejected | The mount is `/api/app/warehouse/stock/outlet` (`app.routes.ts:32` → `warehouse.route.ts` → `stock/stock.route.ts:18`; web `outlet.service.ts:25-26`). The `outlet` slug filter exists (`packages/shared/src/warehouse/stock/outlet/outlet.schema.ts:44`) |
| S3 | F6 | medium | accepted | ui.md states the category lookup: typed search, at most 100 per answer (`use-item-categories.ts`) |
| S3 | F7 | low | accepted as risk | The kept limits are unchanged code; api.md names the validator status. No new round for a low |
| S4 | F1 | medium | accepted | flow.md names the kept locks (session lease, period lease, file mutex, `upload.service.ts:207-230`) and the bounded item-to-Trash race |
| S4 | F2 | medium | rejected | `item-stock-s7f.migration.test.ts:10` reads and runs the S7f SQL file itself on fixture roles; the new migration never runs inside that test, so its expectation stays true |
| S4 | F3 | low | accepted | data.md uses full paths and adds the upload query lines |
| S4 | F4 | low | accepted | flow.md points to the plan N3 inventory for the full caller list |

Candidate lessons: none new (the S3 high findings came from reading current code as a contradiction; the spec named the slice as planned).

## Raw replies

### S1

```text
Verdict: REVISE
Summary: [Certain] S1 findings reveal two claims that overstate confidence or mismatch implementation. The design should account for FG item soft deletion in matching and should correct the URL occurrence count before planning.

Findings:
- id: F1
  severity: medium
  rule: -
  path: docs/modules/outlet/items/README.md:28-30
  evidence: Outcome says upload, grids, and Safety Stock match codes to the SKU of an FG item, without limiting this to live/non-trashed items. Existing behavior explicitly considers  in upload () and safety-stock (), while the view preserves historical rows but name lookup includes deleted finish goods ().  has  (), so the intended match/name behavior for trashed FG items is unspecified and could change grid history semantics.
  fix: State whether matching and labels use live FG items only, and specify how historical grid rows resolve names when an item is trashed, consistent across upload, grids, and Safety Stock.
- id: F2
  severity: low
  rule: -
  path: docs/modules/outlet/items/README.md:62-64
  evidence: The claim says  appears in 8 route files, sidebar, 17 component/state files, and 3 test files, totaling about 30 files. The actual tracked source grep has 42 unique files and 169 matches (apps/web/src/app/(application)/outlet/item-stock/$itemId.tsx:11:export const Route = createFileRoute("/(application)/outlet/item-stock/$itemId")({
apps/web/src/app/(application)/outlet/item-stock/condition/$slug.tsx:7:export const Route = createFileRoute("/(application)/outlet/item-stock/condition/$slug")({
apps/web/src/app/(application)/outlet/item-stock/index.tsx:10:export const Route = createFileRoute("/(application)/outlet/item-stock/")({
apps/web/src/app/(application)/outlet/item-stock/sales-import/$slug.tsx:10:export const Route = createFileRoute("/(application)/outlet/item-stock/sales-import/$slug")({
apps/web/src/app/(application)/outlet/item-stock/sales-import/new.tsx:7:export const Route = createFileRoute("/(application)/outlet/item-stock/sales-import/new")({
apps/web/src/app/(application)/outlet/item-stock/transfer/$slug/edit.tsx:8:export const Route = createFileRoute("/(application)/outlet/item-stock/transfer/$slug/edit")({
apps/web/src/app/(application)/outlet/item-stock/transfer/$slug/index.tsx:8:export const Route = createFileRoute("/(application)/outlet/item-stock/transfer/$slug/")({
apps/web/src/app/(application)/outlet/item-stock/transfer/new.tsx:6:export const Route = createFileRoute("/(application)/outlet/item-stock/transfer/new")({
apps/web/src/components/layout/sidebar.config.ts:597:        url: "/outlet/item-stock",
apps/web/src/features/warehouse/stock/card/components/card-columns.tsx:38:            <Link to="/outlet/item-stock/sales-import/$slug" params={{ slug: reference.slug }} className="font-mono text-xs font-bold text-primary hover:underline">
apps/web/src/features/warehouse/stock/outlet-sales/components/outlet-sales-columns.tsx:24:                <Link to="/outlet/item-stock/sales-import/$slug" params={{ slug: row.original.slug }} className="font-mono text-xs font-bold text-primary hover:underline">
apps/web/src/features/warehouse/stock/outlet-sales/components/outlet-sales-detail.tsx:42: * One sales import as an object page (ui.md S7g, `/outlet/item-stock/sales-import/$slug`; BR96): the header facts and totals, and the
apps/web/src/features/warehouse/stock/outlet-sales/components/outlet-sales-detail.tsx:91:                backLink={<Link to="/outlet/item-stock" search={OUTLET_SALES_IMPORT_TAB_SEARCH}><ObjectPageBackLink>Kembali ke Stok Item Outlet</ObjectPageBackLink></Link>}
apps/web/src/features/warehouse/stock/outlet-sales/components/outlet-sales-import-page.tsx:28:            <Link to="/outlet/item-stock" search={OUTLET_SALES_IMPORT_TAB_SEARCH}>
apps/web/src/features/warehouse/stock/outlet-sales/components/outlet-sales-result-section.tsx:68:                        <Link to="/outlet/item-stock/sales-import/$slug" params={{ slug: status.slug }}>Lihat Impor</Link>
apps/web/src/features/warehouse/stock/outlet-sales/components/outlet-sales-tab.tsx:73:                        <Link to="/outlet/item-stock/sales-import/new">Impor Penjualan</Link>
apps/web/src/features/warehouse/stock/outlet-sales/outlet-sales-state.ts:24:// ─── Wizard (the URL state of `/outlet/item-stock/sales-import/new`) ─────
apps/web/src/features/warehouse/stock/outlet-sales/outlet-sales-state.ts:33:// ─── Import page, section "Baris" (the URL state of `/outlet/item-stock/sales-import/$slug`) ─
apps/web/src/features/warehouse/stock/outlet-sales/use.outlet-sales.ts:118:    const search = useSearch({ from: "/(application)/outlet/item-stock/sales-import/new" });
apps/web/src/features/warehouse/stock/outlet-sales/use.outlet-sales.ts:119:    const navigate = useNavigate({ from: "/outlet/item-stock/sales-import/new" });
apps/web/src/features/warehouse/stock/outlet/components/outlet-adjust-panel.tsx:74:    const checkData = () => { window.open(`/outlet/item-stock/${encodeURIComponent(row.item.id)}?outlet=${encodeURIComponent(row.outlet.slug)}`, "_blank", "noopener,noreferrer"); };
apps/web/src/features/warehouse/stock/outlet/components/outlet-card-screen.tsx:88:            <Link to="/outlet/item-stock" search={LIST_SEARCH}><ArrowLeft aria-hidden="true" className="size-4" />Kembali ke Stok Item Outlet</Link>
apps/web/src/features/warehouse/stock/outlet/components/outlet-card-screen.tsx:174: * The Kartu Stok of an outlet (ui.md S7f, `/outlet/item-stock/$itemId`): the movements of one item at one outlet and one
apps/web/src/features/warehouse/stock/outlet/components/outlet-columns.tsx:28:        <Link to="/outlet/item-stock/$itemId" params={{ itemId: row.item.id }} search={{ outlet: row.outlet.slug }} className={SKU_LINK_CLASS}>
apps/web/src/features/warehouse/stock/outlet/components/outlet-columns.tsx:43:                <Link to="/outlet/item-stock/$itemId" params={{ itemId: row.item.id }} search={{ outlet: row.outlet.slug }}>Kartu Stok</Link>
apps/web/src/features/warehouse/stock/outlet/components/outlet-columns.tsx:64:                    <Link to="/outlet/item-stock/$itemId" params={{ itemId: row.item.id }} search={{ outlet: row.outlet.slug }}>Kartu Stok</Link>
apps/web/src/features/warehouse/stock/outlet/components/outlet-condition-detail-screen.tsx:29:            <Link to="/outlet/item-stock" search={LIST_SEARCH}><ArrowLeft aria-hidden="true" className="size-4" />Kembali ke Stok Item Outlet</Link>
apps/web/src/features/warehouse/stock/outlet/components/outlet-condition-detail-screen.tsx:44: * One outlet condition document (ui.md S7f, `/outlet/item-stock/condition/$slug`): the facts, the balances of GOOD and RETURN,
apps/web/src/features/warehouse/stock/outlet/components/outlet-condition-detail-screen.tsx:157:                        <Link key={ref.slug} to="/outlet/item-stock/condition/$slug" params={{ slug: ref.slug }} className="text-sm text-primary hover:underline">{ref.document_number}</Link>
apps/web/src/features/warehouse/stock/outlet/components/outlet-condition-panel.tsx:87:    const checkData = () => { window.open(`/outlet/item-stock/${encodeURIComponent(row.item.id)}?outlet=${encodeURIComponent(row.outlet.slug)}`, "_blank", "noopener,noreferrer"); };
apps/web/src/features/warehouse/stock/outlet/components/outlet-stock-screen.tsx:120:                        void navigate({ to: "/outlet/item-stock/condition/$slug", params: { slug: response.document.slug } });
apps/web/src/features/warehouse/stock/outlet/components/outlet-transfer-columns.tsx:23:                <Link to="/outlet/item-stock/transfer/$slug" params={{ slug: row.original.slug }} className="font-mono text-xs font-bold text-primary hover:underline">
apps/web/src/features/warehouse/stock/outlet/components/outlet-transfer-detail.tsx:128:                backLink={<Link to="/outlet/item-stock" search={OUTLET_TRANSFER_TAB_SEARCH}><ObjectPageBackLink>Kembali ke Stok Item Outlet</ObjectPageBackLink></Link>}
apps/web/src/features/warehouse/stock/outlet/components/outlet-transfer-detail.tsx:137:                            {isReturnDraft && <Button size="sm" variant="outline" asChild><Link to="/outlet/item-stock/transfer/$slug/edit" params={{ slug }}>Ubah</Link></Button>}
apps/web/src/features/warehouse/stock/outlet/components/outlet-transfer-form.tsx:145:        await navigate({ to: "/outlet/item-stock/transfer/$slug", params: { slug: response.slug }, ignoreBlocker: true });
apps/web/src/features/warehouse/stock/outlet/components/outlet-transfer-form.tsx:170:        ? <Link to="/outlet/item-stock/transfer/$slug" params={{ slug: transfer.slug }}><ObjectPageBackLink>Kembali ke Detail Transfer</ObjectPageBackLink></Link>
apps/web/src/features/warehouse/stock/outlet/components/outlet-transfer-form.tsx:171:        : <Link to="/outlet/item-stock" search={OUTLET_TRANSFER_TAB_SEARCH}><ObjectPageBackLink>Kembali ke Stok Item Outlet</ObjectPageBackLink></Link>;
apps/web/src/features/warehouse/stock/outlet/components/outlet-transfer-form.tsx:239:                                ? <Link to="/outlet/item-stock/transfer/$slug" params={{ slug: transfer.slug }}>Batal</Link>
apps/web/src/features/warehouse/stock/outlet/components/outlet-transfer-form.tsx:240:                                : <Link to="/outlet/item-stock" search={OUTLET_TRANSFER_TAB_SEARCH}>Batal</Link>}
apps/web/src/features/warehouse/stock/outlet/components/outlet-transfer-tab.tsx:64:                        <Link to="/outlet/item-stock/transfer/new">Buat Retur</Link>
apps/web/src/routeTree.gen.ts:49:import { Route as applicationOutletItemStockIndexRouteImport } from './app/(application)/outlet/item-stock/index'
apps/web/src/routeTree.gen.ts:50:import { Route as applicationOutletItemStockItemIdRouteImport } from './app/(application)/outlet/item-stock/$itemId'
apps/web/src/routeTree.gen.ts:89:import { Route as applicationOutletItemStockConditionSlugRouteImport } from './app/(application)/outlet/item-stock/condition/$slug'
apps/web/src/routeTree.gen.ts:90:import { Route as applicationOutletItemStockSalesImportSlugRouteImport } from './app/(application)/outlet/item-stock/sales-import/$slug'
apps/web/src/routeTree.gen.ts:91:import { Route as applicationOutletItemStockSalesImportNewRouteImport } from './app/(application)/outlet/item-stock/sales-import/new'
apps/web/src/routeTree.gen.ts:92:import { Route as applicationOutletItemStockTransferNewRouteImport } from './app/(application)/outlet/item-stock/transfer/new'
apps/web/src/routeTree.gen.ts:130:import { Route as applicationOutletItemStockTransferSlugIndexRouteImport } from './app/(application)/outlet/item-stock/transfer/$slug/index'
apps/web/src/routeTree.gen.ts:131:import { Route as applicationOutletItemStockTransferSlugEditRouteImport } from './app/(application)/outlet/item-stock/transfer/$slug/edit'
apps/web/src/routeTree.gen.ts:361:    id: '/outlet/item-stock/',
apps/web/src/routeTree.gen.ts:362:    path: '/outlet/item-stock/',
apps/web/src/routeTree.gen.ts:367:    id: '/outlet/item-stock/$itemId',
apps/web/src/routeTree.gen.ts:368:    path: '/outlet/item-stock/$itemId',
apps/web/src/routeTree.gen.ts:600:    id: '/outlet/item-stock/condition/$slug',
apps/web/src/routeTree.gen.ts:601:    path: '/outlet/item-stock/condition/$slug',
apps/web/src/routeTree.gen.ts:606:    id: '/outlet/item-stock/sales-import/$slug',
apps/web/src/routeTree.gen.ts:607:    path: '/outlet/item-stock/sales-import/$slug',
apps/web/src/routeTree.gen.ts:612:    id: '/outlet/item-stock/sales-import/new',
apps/web/src/routeTree.gen.ts:613:    path: '/outlet/item-stock/sales-import/new',
apps/web/src/routeTree.gen.ts:618:    id: '/outlet/item-stock/transfer/new',
apps/web/src/routeTree.gen.ts:619:    path: '/outlet/item-stock/transfer/new',
apps/web/src/routeTree.gen.ts:846:    id: '/outlet/item-stock/transfer/$slug/',
apps/web/src/routeTree.gen.ts:847:    path: '/outlet/item-stock/transfer/$slug/',
apps/web/src/routeTree.gen.ts:852:    id: '/outlet/item-stock/transfer/$slug/edit',
apps/web/src/routeTree.gen.ts:853:    path: '/outlet/item-stock/transfer/$slug/edit',
apps/web/src/routeTree.gen.ts:985:  '/outlet/item-stock/$itemId': typeof applicationOutletItemStockItemIdRoute
apps/web/src/routeTree.gen.ts:1002:  '/outlet/item-stock/': typeof applicationOutletItemStockIndexRoute
apps/web/src/routeTree.gen.ts:1023:  '/outlet/item-stock/condition/$slug': typeof applicationOutletItemStockConditionSlugRoute
apps/web/src/routeTree.gen.ts:1024:  '/outlet/item-stock/sales-import/$slug': typeof applicationOutletItemStockSalesImportSlugRoute
apps/web/src/routeTree.gen.ts:1025:  '/outlet/item-stock/sales-import/new': typeof applicationOutletItemStockSalesImportNewRoute
apps/web/src/routeTree.gen.ts:1026:  '/outlet/item-stock/transfer/new': typeof applicationOutletItemStockTransferNewRoute
apps/web/src/routeTree.gen.ts:1071:  '/outlet/item-stock/transfer/$slug/edit': typeof applicationOutletItemStockTransferSlugEditRoute
apps/web/src/routeTree.gen.ts:1088:  '/outlet/item-stock/transfer/$slug/': typeof applicationOutletItemStockTransferSlugIndexRoute
apps/web/src/routeTree.gen.ts:1122:  '/outlet/item-stock/$itemId': typeof applicationOutletItemStockItemIdRoute
apps/web/src/routeTree.gen.ts:1139:  '/outlet/item-stock': typeof applicationOutletItemStockIndexRoute
apps/web/src/routeTree.gen.ts:1160:  '/outlet/item-stock/condition/$slug': typeof applicationOutletItemStockConditionSlugRoute
apps/web/src/routeTree.gen.ts:1161:  '/outlet/item-stock/sales-import/$slug': typeof applicationOutletItemStockSalesImportSlugRoute
apps/web/src/routeTree.gen.ts:1162:  '/outlet/item-stock/sales-import/new': typeof applicationOutletItemStockSalesImportNewRoute
apps/web/src/routeTree.gen.ts:1163:  '/outlet/item-stock/transfer/new': typeof applicationOutletItemStockTransferNewRoute
apps/web/src/routeTree.gen.ts:1208:  '/outlet/item-stock/transfer/$slug/edit': typeof applicationOutletItemStockTransferSlugEditRoute
apps/web/src/routeTree.gen.ts:1225:  '/outlet/item-stock/transfer/$slug': typeof applicationOutletItemStockTransferSlugIndexRoute
apps/web/src/routeTree.gen.ts:1262:  '/(application)/outlet/item-stock/$itemId': typeof applicationOutletItemStockItemIdRoute
apps/web/src/routeTree.gen.ts:1279:  '/(application)/outlet/item-stock/': typeof applicationOutletItemStockIndexRoute
apps/web/src/routeTree.gen.ts:1300:  '/(application)/outlet/item-stock/condition/$slug': typeof applicationOutletItemStockConditionSlugRoute
apps/web/src/routeTree.gen.ts:1301:  '/(application)/outlet/item-stock/sales-import/$slug': typeof applicationOutletItemStockSalesImportSlugRoute
apps/web/src/routeTree.gen.ts:1302:  '/(application)/outlet/item-stock/sales-import/new': typeof applicationOutletItemStockSalesImportNewRoute
apps/web/src/routeTree.gen.ts:1303:  '/(application)/outlet/item-stock/transfer/new': typeof applicationOutletItemStockTransferNewRoute
apps/web/src/routeTree.gen.ts:1348:  '/(application)/outlet/item-stock/transfer/$slug/edit': typeof applicationOutletItemStockTransferSlugEditRoute
apps/web/src/routeTree.gen.ts:1365:  '/(application)/outlet/item-stock/transfer/$slug/': typeof applicationOutletItemStockTransferSlugIndexRoute
apps/web/src/routeTree.gen.ts:1402:    | '/outlet/item-stock/$itemId'
apps/web/src/routeTree.gen.ts:1419:    | '/outlet/item-stock/'
apps/web/src/routeTree.gen.ts:1440:    | '/outlet/item-stock/condition/$slug'
apps/web/src/routeTree.gen.ts:1441:    | '/outlet/item-stock/sales-import/$slug'
apps/web/src/routeTree.gen.ts:1442:    | '/outlet/item-stock/sales-import/new'
apps/web/src/routeTree.gen.ts:1443:    | '/outlet/item-stock/transfer/new'
apps/web/src/routeTree.gen.ts:1488:    | '/outlet/item-stock/transfer/$slug/edit'
apps/web/src/routeTree.gen.ts:1505:    | '/outlet/item-stock/transfer/$slug/'
apps/web/src/routeTree.gen.ts:1539:    | '/outlet/item-stock/$itemId'
apps/web/src/routeTree.gen.ts:1556:    | '/outlet/item-stock'
apps/web/src/routeTree.gen.ts:1577:    | '/outlet/item-stock/condition/$slug'
apps/web/src/routeTree.gen.ts:1578:    | '/outlet/item-stock/sales-import/$slug'
apps/web/src/routeTree.gen.ts:1579:    | '/outlet/item-stock/sales-import/new'
apps/web/src/routeTree.gen.ts:1580:    | '/outlet/item-stock/transfer/new'
apps/web/src/routeTree.gen.ts:1625:    | '/outlet/item-stock/transfer/$slug/edit'
apps/web/src/routeTree.gen.ts:1642:    | '/outlet/item-stock/transfer/$slug'
apps/web/src/routeTree.gen.ts:1678:    | '/(application)/outlet/item-stock/$itemId'
apps/web/src/routeTree.gen.ts:1695:    | '/(application)/outlet/item-stock/'
apps/web/src/routeTree.gen.ts:1716:    | '/(application)/outlet/item-stock/condition/$slug'
apps/web/src/routeTree.gen.ts:1717:    | '/(application)/outlet/item-stock/sales-import/$slug'
apps/web/src/routeTree.gen.ts:1718:    | '/(application)/outlet/item-stock/sales-import/new'
apps/web/src/routeTree.gen.ts:1719:    | '/(application)/outlet/item-stock/transfer/new'
apps/web/src/routeTree.gen.ts:1764:    | '/(application)/outlet/item-stock/transfer/$slug/edit'
apps/web/src/routeTree.gen.ts:1781:    | '/(application)/outlet/item-stock/transfer/$slug/'
apps/web/src/routeTree.gen.ts:2057:    '/(application)/outlet/item-stock/': {
apps/web/src/routeTree.gen.ts:2058:      id: '/(application)/outlet/item-stock/'
apps/web/src/routeTree.gen.ts:2059:      path: '/outlet/item-stock'
apps/web/src/routeTree.gen.ts:2060:      fullPath: '/outlet/item-stock/'
apps/web/src/routeTree.gen.ts:2064:    '/(application)/outlet/item-stock/$itemId': {
apps/web/src/routeTree.gen.ts:2065:      id: '/(application)/outlet/item-stock/$itemId'
apps/web/src/routeTree.gen.ts:2066:      path: '/outlet/item-stock/$itemId'
apps/web/src/routeTree.gen.ts:2067:      fullPath: '/outlet/item-stock/$itemId'
apps/web/src/routeTree.gen.ts:2337:    '/(application)/outlet/item-stock/condition/$slug': {
apps/web/src/routeTree.gen.ts:2338:      id: '/(application)/outlet/item-stock/condition/$slug'
apps/web/src/routeTree.gen.ts:2339:      path: '/outlet/item-stock/condition/$slug'
apps/web/src/routeTree.gen.ts:2340:      fullPath: '/outlet/item-stock/condition/$slug'
apps/web/src/routeTree.gen.ts:2344:    '/(application)/outlet/item-stock/sales-import/$slug': {
apps/web/src/routeTree.gen.ts:2345:      id: '/(application)/outlet/item-stock/sales-import/$slug'
apps/web/src/routeTree.gen.ts:2346:      path: '/outlet/item-stock/sales-import/$slug'
apps/web/src/routeTree.gen.ts:2347:      fullPath: '/outlet/item-stock/sales-import/$slug'
apps/web/src/routeTree.gen.ts:2351:    '/(application)/outlet/item-stock/sales-import/new': {
apps/web/src/routeTree.gen.ts:2352:      id: '/(application)/outlet/item-stock/sales-import/new'
apps/web/src/routeTree.gen.ts:2353:      path: '/outlet/item-stock/sales-import/new'
apps/web/src/routeTree.gen.ts:2354:      fullPath: '/outlet/item-stock/sales-import/new'
apps/web/src/routeTree.gen.ts:2358:    '/(application)/outlet/item-stock/transfer/new': {
apps/web/src/routeTree.gen.ts:2359:      id: '/(application)/outlet/item-stock/transfer/new'
apps/web/src/routeTree.gen.ts:2360:      path: '/outlet/item-stock/transfer/new'
apps/web/src/routeTree.gen.ts:2361:      fullPath: '/outlet/item-stock/transfer/new'
apps/web/src/routeTree.gen.ts:2624:    '/(application)/outlet/item-stock/transfer/$slug/': {
apps/web/src/routeTree.gen.ts:2625:      id: '/(application)/outlet/item-stock/transfer/$slug/'
apps/web/src/routeTree.gen.ts:2626:      path: '/outlet/item-stock/transfer/$slug'
apps/web/src/routeTree.gen.ts:2627:      fullPath: '/outlet/item-stock/transfer/$slug/'
apps/web/src/routeTree.gen.ts:2631:    '/(application)/outlet/item-stock/transfer/$slug/edit': {
apps/web/src/routeTree.gen.ts:2632:      id: '/(application)/outlet/item-stock/transfer/$slug/edit'
apps/web/src/routeTree.gen.ts:2633:      path: '/outlet/item-stock/transfer/$slug/edit'
apps/web/src/routeTree.gen.ts:2634:      fullPath: '/outlet/item-stock/transfer/$slug/edit'
apps/web/src/test/layout/sidebar.permissions.test.ts:898:    it("links Stok Item Outlet to /outlet/item-stock with the read key", () => {
apps/web/src/test/layout/sidebar.permissions.test.ts:900:        expect(item).toEqual(expect.objectContaining({ url: "/outlet/item-stock", perm: PERMISSIONS.outlet.itemStockRead }));
apps/web/src/test/warehouse/stock/card/card-sales-import.test.tsx:36:        expect(link.getAttribute("href")).toBe("/outlet/item-stock/sales-import/ipo-202612-00001");
apps/web/src/test/warehouse/stock/item-stock-route-loaders.test.ts:12:import { Route as OutletListRoute } from "@/app/(application)/outlet/item-stock/index";
apps/web/src/test/warehouse/stock/item-stock-route-loaders.test.ts:13:import { Route as OutletCardRoute } from "@/app/(application)/outlet/item-stock/$itemId";
apps/web/src/test/warehouse/stock/outlet-sales/detail-route.test.ts:9:import { Route } from "@/app/(application)/outlet/item-stock/sales-import/$slug";
apps/web/src/test/warehouse/stock/outlet-sales/outlet-sales-tab.test.tsx:85:        expect(screen.getByRole("link", { name: "IPO-202612-00001" }).getAttribute("href")).toBe("/outlet/item-stock/sales-import/ipo-202612-00001");
apps/web/src/test/warehouse/stock/outlet-sales/outlet-sales-tab.test.tsx:106:        expect(screen.getByRole("link", { name: "Impor Penjualan" }).getAttribute("href")).toBe("/outlet/item-stock/sales-import/new");
apps/web/src/test/warehouse/stock/outlet-sales/wizard-page.test.tsx:94:    expect(back.startsWith("/outlet/item-stock?")).toBe(true);
apps/web/src/test/warehouse/stock/outlet-sales/wizard-page.test.tsx:180:    expect((await screen.findByRole("link", { name: "Lihat Impor" })).getAttribute("href")).toBe("/outlet/item-stock/sales-import/ipo-202612-00001");
apps/web/src/test/warehouse/stock/outlet-sales/wizard-route.test.ts:10:import { Route } from "@/app/(application)/outlet/item-stock/sales-import/new";
apps/web/src/test/warehouse/stock/outlet/outlet-card-screen.test.tsx:37:        expect(screen.getByRole("link", { name: /Kembali ke Stok Item Outlet/ }).getAttribute("href")).toContain("/outlet/item-stock");
apps/web/src/test/warehouse/stock/outlet/outlet-condition-detail.test.tsx:42:        expect(screen.getByRole("link", { name: /Kembali ke Stok Item Outlet/ }).getAttribute("href")).toContain("/outlet/item-stock");
apps/web/src/test/warehouse/stock/outlet/outlet-route-guards.test.ts:6:import { Route as ListRoute } from "@/app/(application)/outlet/item-stock/index";
apps/web/src/test/warehouse/stock/outlet/outlet-route-guards.test.ts:7:import { Route as CardRoute } from "@/app/(application)/outlet/item-stock/$itemId";
apps/web/src/test/warehouse/stock/outlet/outlet-route-guards.test.ts:8:import { Route as ConditionRoute } from "@/app/(application)/outlet/item-stock/condition/$slug";
apps/web/src/test/warehouse/stock/outlet/outlet-route-guards.test.ts:9:import { Route as NewReturnRoute } from "@/app/(application)/outlet/item-stock/transfer/new";
apps/web/src/test/warehouse/stock/outlet/outlet-route-guards.test.ts:10:import { Route as TransferRoute } from "@/app/(application)/outlet/item-stock/transfer/$slug/index";
apps/web/src/test/warehouse/stock/outlet/outlet-route-guards.test.ts:11:import { Route as EditReturnRoute } from "@/app/(application)/outlet/item-stock/transfer/$slug/edit";
apps/web/src/test/warehouse/stock/outlet/outlet-route-guards.test.ts:15:// CODE review fe r1, a-F1 (FQ04): each route under /outlet/item-stock has a guard test. The key follows the screen:
apps/web/src/test/warehouse/stock/outlet/outlet-stock-screen.test.tsx:74:        expect(screen.getByRole("link", { name: "GOR-30" }).getAttribute("href")).toBe("/outlet/item-stock/00000000-0000-4000-8000-000000000001?outlet=otl-tp");
apps/web/src/test/warehouse/stock/outlet/outlet-transfer-detail.test.tsx:95:        expect(screen.getByRole("link", { name: "Ubah" }).getAttribute("href")).toBe("/outlet/item-stock/transfer/trf-0007/edit");
apps/web/src/test/warehouse/stock/outlet/outlet-transfer-form.test.tsx:98:        await waitFor(() => expect(navigate).toHaveBeenCalledWith({ to: "/outlet/item-stock/transfer/$slug", params: { slug: "trf-0007" }, ignoreBlocker: true }));
apps/web/src/test/warehouse/stock/outlet/outlet-transfer-tab.test.tsx:74:        expect(screen.getByRole("link", { name: "TRF-2612-0007" }).getAttribute("href")).toBe("/outlet/item-stock/transfer/trf-0007");
apps/web/src/test/warehouse/stock/outlet/outlet-transfer-tab.test.tsx:83:        expect(screen.getByRole("link", { name: "Buat Retur" }).getAttribute("href")).toBe("/outlet/item-stock/transfer/new");); the 8 route files, sidebar and the stated component/test split omit other direct references such as  and additional tests/components.
  fix: Recount with a definition of which references are in scope, or remove the precise breakdown and keep only a verified approximate impact statement.

Coverage: Read AGENTS.md, skimmed docs/product-context.md, reviewed README.md lines 1-130; checked upload, grid and safety-stock behavior, shared safety-stock query, preference/schema and scope panel, Item/ItemCategory/ItemStatus schema, outlet stock route/service, outlet router, item-stock routes, permission registry and migrations, integration stock-document writer, slices-todo S10 decisions, ADR 0029 and Forecast S8 precedent.
Limitations: Did not check ui.md, api.md, data.md, flow.md, later README sections, tests or gates because this dispatch is limited to S1 and tests/gates are explicitly out of scope; the requested integration source path was wrong, so I used the actual file under apps/api/src/modules/integration/stock-document/.
```

### S2

```text
Verdict: APPROVED
Summary: [Certain] Reviewed the S2 README scope, business rules, acceptance criteria, abuse cases, SOP decisions, coverage, clarifications, and Ready section against cited code and related module docs. No high or medium findings remain.

Findings:
- none

Coverage: AGENTS.md and docs/product-context.md skimmed; README.md lines 131–259; cited upload validation/revalidation and error classes, RBAC permission validation, outlet trash guard, outlet Safety Stock filtering and ordering, shared outlet stock schema, plus related ui.md, api.md, data.md, flow.md and docs/DESIGN.md.
Limitations: Read-only review only; no tests or gates run, as instructed.
```

### S3

```text
Verdict: REVISE
Summary: [Certain] UI/API design docs contain material claims contradicted by the reviewed code. The old stock route and UI routes are still live, and several permission/data claims need correction.

Findings:
- id: F1
  severity: high
  rule: H06
  path: docs/modules/outlet/items/api.md:19-22,32
  evidence: The spec says /api/app/outlet/stock and its shared contract are removed and return 404, with no integration clients, but apps/api/src/modules/application/outlet/outlet.route.ts:46 still mounts createStockRoute(), and stock.route.ts:14-25 serves GET / and /:slug behind outlet:stock:read. The permission registry still defines outlet:stock:read in packages/shared/src/rbac/permissions.ts:175. The doc itself lists integration outlet-stock as unchanged at line 41.
  fix: Resolve the in-place removal scope with the live API and integration client. Document actual removal/compatibility behavior and H06 impact, or update the claim and endpoint list to retain the API.
- id: F2
  severity: high
  rule: H06
  path: docs/modules/outlet/items/ui.md:23,29-31,42-44,72
  evidence: The spec says old /outlet/item-stock/* URLs leave and /outlet/stock/* are the new screens, but web file routes still exist at apps/web/src/app/(application)/outlet/item-stock/index.tsx and its subroutes. sidebar.config.ts:591-601 still has both Stok Outlet mapped to /outlet/stock under PERMISSIONS.outlet.stockRead and Stok Item Outlet mapped to /outlet/item-stock under PERMISSIONS.outlet.itemStockRead. The new /outlet/stock route files import the old FG outlet stock feature and @erp/shared/outlet/stock/stock.schema.
  fix: Align the route/sidebar migration specification with the actual routes and permission ownership; state which routes/features are moved or removed and what legacy URLs return.
- id: F3
  severity: medium
  rule: -
  path: docs/modules/outlet/items/ui.md:31,44,57-60
  evidence: The detail route currently requires [outlet:read, outlet:stock:read] (apps/web/src/app/(application)/outlet/$slug/index.tsx:17-18), while the detail component renders the FG stock card under PERMISSIONS.outlet.stockRead (detail.tsx:171). The proposed matrix says the page opens with only outlet:read, that the new action requires both outlet:read and outlet:item-stock:read, and that stock subroutes read with the latter. It also gives Trash field deleted_at, while detail.tsx consumes isTrashed from mapped outlet state. Specify the target route guard, data loading, and action visibility for each permission combination.
  fix: Define target permission behavior and a complete matrix for outlet:read and outlet:item-stock:read; name the Trash field available to the component or its mapping.
- id: F4
  severity: medium
  rule: -
  path: docs/modules/outlet/items/ui.md:11,16-19,30
  evidence: The flow lists only /outlet/stock/$itemId, transfer, and sales-import destinations. The actual warehouse outlet API route is / (list), /options, /report, /adjust, /condition, /condition/:slug, /:slug/reverse, and /:itemId/card (apps/api/src/modules/application/warehouse/stock/outlet/outlet.route.ts:53-90); the current web screen path is /outlet/item-stock/$itemId. The promised full move leaves condition, adjustment, report, and options mappings unspecified.
  fix: Enumerate all moved screen URLs and map each to API operations, including condition, adjustment, options/report, and reverse actions.
- id: F5
  severity: medium
  rule: -
  path: docs/modules/outlet/items/ui.md:44, api.md:39
  evidence: UI specifies GET /api/app/warehouse/stock/outlet?outlet=<slug>, but apps/api/src/modules/application/warehouse/stock/outlet/outlet.route.ts:53 registers the list at / and the feature mount path is not /api/app/warehouse/stock/outlet as cited. The query key outlet is also not verified as a supported filter by this route's QueryItemStockOutletSchema.
  fix: Cite the actual mount path and list query schema, and verify that outlet=<slug> is supported before specifying the action URL.
- id: F6
  severity: medium
  rule: -
  path: docs/modules/outlet/items/ui.md:47
  evidence: useItemCategories calls itemCategoryQueries.list({ take: 100, search }) (apps/web/src/features/item/category/use-item-categories.ts), but the category picker does not specify the 100-row cap or search behavior. A list exceeding 100 categories will not be fully represented by the stated “lists the item categories” behavior.
  fix: Specify the bounded searchable lookup behavior and acceptance criteria for categories beyond the first 100.
- id: F7
  severity: low
  rule: -
  path: docs/modules/outlet/items/api.md:4-5
  evidence: It says permissions, rate limits, body limits, and validation status stay, but gives no values or identifies preserved route middleware. Since endpoints are marked planned, the unchanged claims are not reviewable from this document.
  fix: Add concise references or values for retained route limits and middleware, or narrow the claim to behavior established elsewhere.

Coverage: Read AGENTS.md and skimmed docs/product-context.md. Checked all of ui.md and api.md, outlet/outlet route mounts, upload, view, safety-stock, legacy stock, item category, and warehouse outlet routes; checked current outlet web routes/sidebar/detail, item status labels/category hook, H06 claims, and DS-B, DS-M, DS-W context in DESIGN.md.
Limitations: Read-only design review only; did not run tests or gates as instructed.
```

### S4

```text
Verdict: REVISE
Summary: [Certain] Saya meninjau data.md dan flow.md terhadap layanan aktual, aturan desain, migration, serta pencarian semua caller. Ada dua temuan medium: klaim lock yang tidak akurat dan penghilangan test S7f yang akan gagal setelah migrasi baru.

Findings:
- id: F1
  severity: medium
  rule: D13, D14
  path: docs/modules/outlet/items/flow.md:21-23
  evidence: Klaim “No lock is added: the check and the write are the same as today” mengesankan tidak ada penguncian upload.  execute sudah mengambil session Redis lease, period lease, dan filesystem mutex sebelum cek revision, revalidasi master () lalu atomic replace. D13/D14 menuntut desain menyatakan lock untuk pelaksanaan upload. Mutasi master items bisa terjadi setelah revalidate, jadi cek dan atomic file write sendiri bukan transaksi master/file.
  fix: Nyatakan lease/mutex yang dipertahankan dan jelaskan secara spesifik tidak ada lock baru atas master item atau kunci yang membatasi mutasi master.
- id: F2
  severity: medium
  rule: -
  path: docs/modules/outlet/items/data.md:38-39
  evidence: Rencana menghapus  dari seluruh roles, tetapi  menjalankan SQL grant S7f sesudah membuat role fixture dan mengharapkan permission lama tetap ada. Ketika migrasi penghapusan baru berjalan setelah S7f, test ini mengasumsikan tidak berlaku lagi dan akan gagal/hasil fixture berbeda.
  fix: Tambahkan update/hapus test S7f lama atau nyatakan urutan dan perubahan test yang memastikan skenario grant S7f tetap diuji tanpa mengharapkan key lama bertahan.
- id: F3
  severity: low
  rule: -
  path: docs/modules/outlet/items/data.md:24-25
  evidence: Referensi  dan  menunjuk path yang tidak ada. Kode aktual berada di  (CHUNK = 1000) dan  (offset loop), sedangkan upload uses lookup batch from its current distinct code list.
  fix: Gunakan path lengkap yang valid dan line yang mengacu pada deklarasi serta loop batching aktual.
- id: F4
  severity: low
  rule: -
  path: docs/modules/outlet/items/flow.md:42-43
  evidence: Daftar migrasi menyebut hanya  sebagai pemakai , tetapi  adalah pemanggil lain yang tercantum terpisah sebagai old stock read; grep juga menemukan caller lain seperti test sidebar, FE outlet stock, , shared permission tests, migration S7f, serta old stock route/service tests yang perlu ditangani sebelum schema/permission removal.
  fix: Lengkapi daftar semua caller yang akan diubah/dihapus atau batasi pernyataan sebagai contoh dan rujuk langkah inventaris menyeluruh sebelum kontrak dihapus.

Coverage: docs/modules/outlet/items/data.md seluruhnya (lookup, chunking, old rows, role migration, browser storage); docs/modules/outlet/items/flow.md seluruhnya (master lookup, no-lock, urutan removal, cross-module edits, jobs); AGENTS.md, docs/product-context.md, backend/frontend rule catalogs dan docs/DESIGN.md skim; outlet upload/view/safety-stock service, migration S7f dan handover, model Role migration, git grep seluruh apps/packages/shared, serta migration test S7f dan penghapusan role.
Limitations: Review bersifat read-only; tidak menjalankan test/gate sesuai instruksi. Tidak memeriksa README.md, ui.md, atau api.md selain rujukan konsistensi yang diperlukan.
```

