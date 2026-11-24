import { Hono } from "hono";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import { ParamProdevProjectionSchema } from "@erp/shared/prodev/projection.schema";
import { validate } from "../../../../lib/validator.js";
import { forbidActAs } from "../../../../middleware/act-as.js";
import { requireAnyPerm, requirePerm } from "../../../../middleware/permission.js";
import type { RequestUser } from "../../../../types/index.js";
import { QueryProdevSignOffSchema, RequestProdevRevokeSchema, RequestProdevSignOffSchema } from "./sign-off.schema.js";
import { approverRevokeHandler, approverSignHandler, revokeHandler, signHandler, viewHandler } from "./sign-off.controller.js";

// Mounted at /projections/:id in prodev.route.ts. Sign and revoke refuse act-as (BR16): the key, then forbidActAs, then validate.
const signOffRoute = new Hono<{ Variables: { user: RequestUser } }>();

signOffRoute.get("/sign-off", requirePerm(PERMISSIONS.prodev.read), validate("param", ParamProdevProjectionSchema), validate("query", QueryProdevSignOffSchema), viewHandler);
signOffRoute.post("/sign-off", requirePerm(PERMISSIONS.prodev.manage), forbidActAs, validate("param", ParamProdevProjectionSchema), validate("json", RequestProdevSignOffSchema), signHandler);
signOffRoute.post("/sign-off/revoke", requirePerm(PERMISSIONS.prodev.manage), forbidActAs, validate("param", ParamProdevProjectionSchema), validate("json", RequestProdevRevokeSchema), revokeHandler);

// Approver "Diketahui" (BR26, A6): any of the three candidate-approve keys signs or revokes a Prodev unit.
const approverKeys = [PERMISSIONS.purchase.fragranceCandidateApprove, PERMISSIONS.purchase.localCandidateApprove, PERMISSIONS.purchase.importCandidateApprove] as const;
signOffRoute.post("/sign-off/approver", requireAnyPerm(...approverKeys), forbidActAs, validate("param", ParamProdevProjectionSchema), validate("json", RequestProdevSignOffSchema), approverSignHandler);
signOffRoute.post("/sign-off/approver/revoke", requireAnyPerm(...approverKeys), forbidActAs, validate("param", ParamProdevProjectionSchema), validate("json", RequestProdevRevokeSchema), approverRevokeHandler);

export default signOffRoute;
