import { Hono } from "hono";
import exchangeRateRoute from "./exchange-rate/exchange-rate.route.js";
import masterUserRoute from "./user/user.route.js";
import sizeRoute from "./size/size.route.js";
import fgCategoryRoute from "./fg-category/fg-category.route.js";
import unitRoute from "./unit/unit.route.js";
import rmCategoryRoute from "./rm-category/rm-category.route.js";
import chargeCategoryRoute from "./charge-category/charge-category.route.js";
import unitConversionRoute from "./unit-conversion/unit-conversion.route.js";

const masterRoute = new Hono();

masterRoute.route("/exchange-rates", exchangeRateRoute);
masterRoute.route("/users", masterUserRoute);
masterRoute.route("/size", sizeRoute);
masterRoute.route("/fg-category", fgCategoryRoute);
masterRoute.route("/unit", unitRoute);
masterRoute.route("/unit-conversion", unitConversionRoute);
masterRoute.route("/rm-category", rmCategoryRoute);
masterRoute.route("/charge-category", chargeCategoryRoute);

export default masterRoute;
