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
import { authenticate } from "../../middleware/auth.js";
import { requireActive } from "../../middleware/active.js";

const appRoutes = new Hono().use(authenticate).use(requireActive);

appRoutes.route("/rbac", rbacRoute);
appRoutes.route("/master", masterRoute);
appRoutes.route("/me", meRoute);
appRoutes.route("/users", userRoute);
appRoutes.route("/activity-logs", activityLogRoute);
appRoutes.route("/inventory", inventoryRoute);
appRoutes.route("/suppliers", supplierRoute);
appRoutes.route("/warehouse", warehouseRoute);
appRoutes.route("/outlet", outletRoute);
appRoutes.route("/forecast", forecastRoute);
appRoutes.route("/purchase", purchaseRoute);
export default appRoutes;
