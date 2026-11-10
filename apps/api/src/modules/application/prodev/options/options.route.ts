import { Hono } from "hono";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import { validate } from "../../../../lib/validator.js";
import { requirePerm } from "../../../../middleware/permission.js";
import type { RequestUser } from "../../../../types/index.js";
import {
    adoptableGroupsHandler, fgOptionsHandler, referenceBomHandler, referenceGroupsHandler, referenceMembersHandler, rmOptionsHandler,
} from "./options.controller.js";
import {
    ParamProdevReferenceBomSchema,
    ParamProdevReferenceGroupSchema,
    QueryProdevAdoptableGroupSchema,
    QueryProdevFgOptionSchema,
    QueryProdevReferenceGroupSchema,
    QueryProdevReferenceMemberSchema,
    QueryProdevRmOptionSchema,
} from "./options.schema.js";

// Lookups for the Projection modal (step 1 to 3). Mounted at the module root in prodev.route.ts.
const optionsRoute = new Hono<{ Variables: { user: RequestUser } }>();

optionsRoute.get("/fg-options", requirePerm(PERMISSIONS.prodev.manage), validate("query", QueryProdevFgOptionSchema), fgOptionsHandler);
optionsRoute.get("/adoptable-groups", requirePerm(PERMISSIONS.prodev.manage), validate("query", QueryProdevAdoptableGroupSchema), adoptableGroupsHandler);
optionsRoute.get("/reference-groups", requirePerm(PERMISSIONS.prodev.manage), validate("query", QueryProdevReferenceGroupSchema), referenceGroupsHandler);
optionsRoute.get(
    "/reference-groups/:id/members",
    requirePerm(PERMISSIONS.prodev.manage),
    validate("param", ParamProdevReferenceGroupSchema),
    validate("query", QueryProdevReferenceMemberSchema),
    referenceMembersHandler,
);
optionsRoute.get(
    "/reference-fg/:fg_slug/bom",
    requirePerm(PERMISSIONS.prodev.manage),
    validate("param", ParamProdevReferenceBomSchema),
    referenceBomHandler,
);
optionsRoute.get("/rm-options", requirePerm(PERMISSIONS.prodev.manage), validate("query", QueryProdevRmOptionSchema), rmOptionsHandler);

export default optionsRoute;
