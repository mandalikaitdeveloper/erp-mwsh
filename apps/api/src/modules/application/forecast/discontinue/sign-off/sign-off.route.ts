import { Hono } from "hono";
import { validate } from "../../../../../lib/validator.js";
import { forbidActAs } from "../../../../../middleware/act-as.js";
import { requireAnyPerm, requirePerm } from "../../../../../middleware/permission.js";
import type { RequestUser } from "../../../../../types/index.js";
import { QueryDiscontinueSignOffSchema, RequestDiscontinueRevokeSchema, RequestDiscontinueSignOffSchema } from "./sign-off.schema.js";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import { approverRevokeHandler, approverSignHandler, revokeHandler, signHandler, viewHandler } from "./sign-off.controller.js";

// Mounted at /sign-off in discontinue.route.ts. Sign and revoke refuse act-as (BR16): the key, then forbidActAs, then validate.
const signOffRoute = new Hono<{ Variables: { user: RequestUser } }>();

signOffRoute.get("/", requirePerm("forecast:rm:read"), validate("query", QueryDiscontinueSignOffSchema), viewHandler);
signOffRoute.post("/", requirePerm("forecast:rm:finalize"), forbidActAs, validate("json", RequestDiscontinueSignOffSchema), signHandler);
signOffRoute.post("/revoke", requirePerm("forecast:rm:finalize"), forbidActAs, validate("json", RequestDiscontinueRevokeSchema), revokeHandler);

// Approver "Diketahui" (BR26, A6): any of the three candidate-approve keys signs or revokes a Discontinue unit.
const approverKeys = [PERMISSIONS.purchase.fragranceCandidateApprove, PERMISSIONS.purchase.localCandidateApprove, PERMISSIONS.purchase.importCandidateApprove] as const;
signOffRoute.post("/approver", requireAnyPerm(...approverKeys), forbidActAs, validate("json", RequestDiscontinueSignOffSchema), approverSignHandler);
signOffRoute.post("/approver/revoke", requireAnyPerm(...approverKeys), forbidActAs, validate("json", RequestDiscontinueRevokeSchema), approverRevokeHandler);

export default signOffRoute;
