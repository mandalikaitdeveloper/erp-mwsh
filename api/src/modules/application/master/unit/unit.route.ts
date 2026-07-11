import { Hono } from "hono";
import { validate } from "../../../../lib/validator.js";
import { QueryUnitSchema } from "./unit.schema.js";
import { listUnitsHandler } from "./unit.controller.js";

const unitRoute = new Hono();
unitRoute.get("/", validate("query", QueryUnitSchema), listUnitsHandler);

export default unitRoute;
