import { Hono } from "hono";
import rbacRoute from "./rbac/rbac.route.js";
import masterRoute from "./master/master.route.js";
import meRoute from "./me/me.route.js";
import userRoute from "./user/user.route.js";
import activityLogRoute from "./activity-log/activity-log.route.js";
import inventoryRoute from "./inventory/inventory.route.js";
import supplierRoute from "./suppliers/supplier.route.js";
import warehouseRoute from "./warehouse/warehouse.route.js";
import outletRoute from "./outlet/outlet.route.js";
import forecastRoute from "./forecast/forecast.route.js";
import purchaseRoute from "./purchase/purchase.route.js";
import integrationClientRoute from "./integration-client/integration-client.route.js";
import qcRoute from "./qc/qc.route.js";
import prodevRoute from "./prodev/prodev.route.js";
import itemRoute from "./item/item.route.js";
import productionRoute from "./production/production.route.js";
import { authenticate } from "../../middleware/auth.js";
import { requireActive } from "../../middleware/active.js";

// Chained so the typed Purchase registrations reach AppType; the other mounts keep their order and paths.
const appRoutes = new Hono()
    .use(authenticate)
    .use(requireActive)
    .route("/rbac", rbacRoute)
    .route("/master", masterRoute)
    .route("/me", meRoute)
    .route("/users", userRoute)
    .route("/activity-logs", activityLogRoute)
    .route("/inventory", inventoryRoute)
    .route("/suppliers", supplierRoute)
    .route("/warehouse", warehouseRoute)
    .route("/outlet", outletRoute)
    .route("/forecast", forecastRoute)
    .route("/purchase", purchaseRoute)
    .route("/integration-clients", integrationClientRoute)
    .route("/qc", qcRoute)
    .route("/prodev", prodevRoute)
    .route("/item", itemRoute)
    .route("/production", productionRoute);

export default appRoutes;
