import { Hono } from "hono";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import { validate } from "../../../../../lib/validator.js";
import { requireAnyPerm } from "../../../../../middleware/permission.js";
import type { RequestUser } from "../../../../../types/index.js";
import { ParamPurchaseOrderSignedDocumentSchema } from "./signed-document.schema.js";
import { downloadSignedDocumentHandler, listSignedDocumentsHandler } from "./signed-document.controller.js";

const signedDocumentRoute = new Hono<{ Variables: { user: RequestUser } }>();
// The three read keys; the service checks the category of the PO before the lookup (S05, AB4).
const readPermissions = [PERMISSIONS.purchase.fragranceRead, PERMISSIONS.purchase.importRead, PERMISSIONS.purchase.localRead] as const;
const listParams = ParamPurchaseOrderSignedDocumentSchema.pick({ slug: true });
const documentParams = ParamPurchaseOrderSignedDocumentSchema;

// N8: the literal path mounts (through approval.route.ts) before the `/:slug` handlers of po.route.ts. Reads only: no activity log.
signedDocumentRoute.get("/:slug/signed-documents", requireAnyPerm(...readPermissions), validate("param", listParams, 400), listSignedDocumentsHandler);
signedDocumentRoute.get("/:slug/signed-documents/:document_slug/download", requireAnyPerm(...readPermissions), validate("param", documentParams, 400), downloadSignedDocumentHandler);

export default signedDocumentRoute;
