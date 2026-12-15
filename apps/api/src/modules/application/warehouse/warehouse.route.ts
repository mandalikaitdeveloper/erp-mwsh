import { Hono } from "hono";
import { requirePerm } from "../../../middleware/permission.js";
import { validate } from "../../../lib/validator.js";
import { forbidActAs } from "../../../middleware/act-as.js";
import {
    RequestWarehouseSchema, UpdateWarehouseSchema, QueryWarehouseSchema, ParamWarehouseSchema, RequestWarehouseMainSchema,
} from "./warehouse.schema.js";
import {
    listHandler, detailHandler, createHandler, updateHandler,
    softDeleteHandler, restoreHandler, cleanHandler, setMainHandler,
} from "./warehouse.controller.js";
import stockOpnameRoute from "./stock-opname/stock-opname.route.js";
import createToleranceRoute from "./stock-opname/tolerance/tolerance.route.js";
import createOutletSupplyRoute from "./outlet-supply/outlet-supply.route.js";
import transferRoute from "./transfer/transfer.route.js";
import stockRoute from "./stock/stock.route.js";
import createItemStockTabRoute from "./stock/tab/tab.route.js";
import myTasksRoute from "./my-tasks/my-tasks.route.js";
import type { RequestUser } from "../../../types/index.js";

// Master actions (BR6, BR7): the action key plus the static `warehouse:read`, never a scoped read key.
// A Warehouse key never opens them, so the clean action needs no scope filter (AB8).
const warehouseRoute = new Hono<{ Variables: { user: RequestUser } }>();

// Specific paths — MUST come before /:slug
// The transfer route is a static path beside /:slug; the slug "transfer" is reserved (api.md).
warehouseRoute.route("/transfer", transferRoute);

// Item stock: the slugs "stock" and "item-stock" are reserved (RESERVED_WAREHOUSE_SLUGS), so no Warehouse shadows this path.
warehouseRoute.route("/stock", stockRoute);

warehouseRoute.delete("/clean",
    requirePerm("warehouse:read"),
    requirePerm("warehouse:delete"),
    cleanHandler,
);

warehouseRoute.patch("/restore/:slug",
    requirePerm("warehouse:read"),
    requirePerm("warehouse:restore"),
    validate("param", ParamWarehouseSchema),
    restoreHandler,
);

// Stock opname documents: /stock-opname/* (own keys; the slug `stock-opname` is reserved, so no Warehouse shadows it)
warehouseRoute.route("/stock-opname", stockOpnameRoute);

// Badge count of Perlu Tindakan Saya: GET /my-tasks/count (ux-flow C8). Static path, so it stays before /:slug.
warehouseRoute.route("/my-tasks", myTasksRoute);

// Detail Gudang tab "Stok" of item stock: GET /:slug/stock (static segment after :slug)
warehouseRoute.route("/", createItemStockTabRoute());

// Opname tolerance of one Warehouse: PUT /:slug/opname-tolerance (own key)
warehouseRoute.route("/", createToleranceRoute());

// Outlet supply of one Warehouse: PUT /:slug/outlet-supplies (own keys, ux-flow BR11)
warehouseRoute.route("/", createOutletSupplyRoute());

// Collection routes
warehouseRoute.get("/",
    requirePerm("warehouse:read", { scoped: true }),
    validate("query", QueryWarehouseSchema),
    listHandler,
);

warehouseRoute.post("/",
    requirePerm("warehouse:read"),
    requirePerm("warehouse:create"),
    validate("json", RequestWarehouseSchema),
    createHandler,
);

// Resource routes — /:slug last
warehouseRoute.put("/:slug",
    requirePerm("warehouse:read"),
    requirePerm("warehouse:update"),
    validate("param", ParamWarehouseSchema),
    validate("json", UpdateWarehouseSchema),
    updateHandler,
);

// Main mark (supply BR9–BR13): the only writer of main_kind. Not scoped: the move also changes the old holder, so the
// all scope is needed (AC19). An act-as session sets no mark (S14).
warehouseRoute.post("/:slug/main",
    requirePerm("warehouse:read"),
    requirePerm("warehouse:update"),
    forbidActAs,
    validate("param", ParamWarehouseSchema),
    validate("json", RequestWarehouseMainSchema),
    setMainHandler,
);

warehouseRoute.get("/:slug",
    requirePerm("warehouse:read", { scoped: true }),
    validate("param", ParamWarehouseSchema),
    detailHandler,
);

warehouseRoute.delete("/:slug",
    requirePerm("warehouse:read"),
    requirePerm("warehouse:delete"),
    validate("param", ParamWarehouseSchema),
    softDeleteHandler,
);

export default warehouseRoute;
