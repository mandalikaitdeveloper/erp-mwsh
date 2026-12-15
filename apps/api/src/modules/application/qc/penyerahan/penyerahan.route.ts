import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import { PayloadTooLargeError } from "../../../../lib/errors.js";
import { validate } from "../../../../lib/validator.js";
import { forbidActAs } from "../../../../middleware/act-as.js";
import { requirePerm } from "../../../../middleware/permission.js";
import type { RequestUser } from "../../../../types/index.js";
import {
    ParamQCPenyerahanSchema,
    QueryQCPenyerahanSchema,
    RequestQCPenyerahanReverseSchema,
    RequestQCPenyerahanSubmitSchema,
} from "./penyerahan.schema.js";
import { detailHandler, listHandler, printHandler, reverseHandler, submitHandler } from "./penyerahan.controller.js";

// Mounted at /penyerahan in qc.route.ts. The system creates and syncs the DRAFT (BR40), so no create or line edit route exists.
// The service checks the PO category key of the document (read; receive for the submit; reverse for the reverse, N12).
const penyerahanRoute = new Hono<{ Variables: { user: RequestUser } }>();

// The largest submit body holds 200 lines of about 100 bytes each; the reverse reason may hold 500 escaped control characters.
const PENYERAHAN_MAX_BODY_BYTES = 256 * 1024;
const penyerahanBodyLimit = bodyLimit({
    maxSize: PENYERAHAN_MAX_BODY_BYTES,
    onError: () => { throw new PayloadTooLargeError("Body permintaan melebihi 256 KB"); },
});

// S14: "Ajukan" and "Balik" store the actor on the document, so both refuse an act-as session after the key and before validate.
// Body errors answer 400 at the route (plan T17); the DRAFT line check answers 422 in the service.
penyerahanRoute.get("/", requirePerm(PERMISSIONS.qc.penyerahanRead), validate("query", QueryQCPenyerahanSchema), listHandler);
penyerahanRoute.get("/:slug", requirePerm(PERMISSIONS.qc.penyerahanRead), validate("param", ParamQCPenyerahanSchema), detailHandler);
penyerahanRoute.get("/:slug/print-data", requirePerm(PERMISSIONS.qc.penyerahanRead), validate("param", ParamQCPenyerahanSchema), printHandler);
penyerahanRoute.post(
    "/:slug/submit",
    requirePerm(PERMISSIONS.qc.penyerahanSubmit),
    forbidActAs,
    validate("param", ParamQCPenyerahanSchema),
    penyerahanBodyLimit,
    validate("json", RequestQCPenyerahanSubmitSchema, 400),
    submitHandler,
);
penyerahanRoute.post(
    "/:slug/reverse",
    requirePerm(PERMISSIONS.qc.penyerahanReverse),
    forbidActAs,
    validate("param", ParamQCPenyerahanSchema),
    penyerahanBodyLimit,
    validate("json", RequestQCPenyerahanReverseSchema, 400),
    reverseHandler,
);

export default penyerahanRoute;
