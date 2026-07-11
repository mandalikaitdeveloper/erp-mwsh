import { Hono } from "hono";
import { validate } from "../../../../lib/validator.js";
import { QuerySizeSchema } from "./size.schema.js";
import { listSizesHandler } from "./size.controller.js";

const sizeRoute = new Hono();
sizeRoute.get("/", validate("query", QuerySizeSchema), listSizesHandler);

export default sizeRoute;
