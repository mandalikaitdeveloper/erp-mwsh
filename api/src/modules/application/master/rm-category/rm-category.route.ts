import { Hono } from "hono";
import { validate } from "../../../../lib/validator.js";
import { QueryRMCategorySchema } from "./rm-category.schema.js";
import { listRMCategoriesHandler } from "./rm-category.controller.js";

const rmCategoryRoute = new Hono();
rmCategoryRoute.get("/", validate("query", QueryRMCategorySchema), listRMCategoriesHandler);

export default rmCategoryRoute;
