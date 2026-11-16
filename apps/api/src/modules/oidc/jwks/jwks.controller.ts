import type { Context } from "hono";
import { oidcJson } from "../../../lib/oauth.response.js";
import { publicJwks } from "./jwks.service.js";

export const jwksHandler = (_c: Context) => oidcJson(publicJwks(), 200, { "Cache-Control": "public, max-age=300" });
