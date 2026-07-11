import { Hono } from "hono";
import { validate } from "../../../../lib/validator.js";
import { QueryCategorySchema } from "./fg-category.schema.js";
import { listCategoriesHandler } from "./fg-category.controller.js";

const fgCategoryRoute = new Hono();
fgCategoryRoute.get("/", validate("query", QueryCategorySchema), listCategoriesHandler);

export default fgCategoryRoute;
