import type { Context } from "hono";
import { oidcJson } from "../../../lib/oauth.response.js";
import { discoveryDocument } from "./discovery.service.js";

export const discoveryHandler = (_c: Context) => oidcJson(discoveryDocument(), 200, { "Cache-Control": "public, max-age=300" });
