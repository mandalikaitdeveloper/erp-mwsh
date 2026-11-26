import { Hono } from "hono";
import { validate } from "../../../../lib/validator.js";
import { QueryItemCategorySchema } from "./category.schema.js";
import { listItemCategoriesHandler } from "./category.controller.js";

const categoryRoute = new Hono();

// Global lookup read (S01 exception, owner decision N2): any active account reads the category list.
categoryRoute.get("/", validate("query", QueryItemCategorySchema), listItemCategoriesHandler);

export default categoryRoute;
