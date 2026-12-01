import { Hono } from "hono";
import type { RequestUser } from "../../../types/index.js";
import recipeRoute from "./recipe/recipe.route.js";

// The production module (S3a-1): the recipe (BOM) of FG items. T9 adds the reads to the recipe route.
const productionRoute = new Hono<{ Variables: { user: RequestUser } }>();

productionRoute.route("/recipe", recipeRoute);

export default productionRoute;
