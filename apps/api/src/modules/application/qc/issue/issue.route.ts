import { Hono } from "hono";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import { validate } from "../../../../lib/validator.js";
import { requirePerm } from "../../../../middleware/permission.js";
import type { RequestUser } from "../../../../types/index.js";
import { forbidActAs } from "../../../../middleware/act-as.js";
import {
    ParamQCIssueSchema,
    QueryQCIssueSchema,
    RequestQCIssueReleaseReverseSchema,
    RequestQCIssueReleaseSchema,
    RequestQCIssueSchema,
    validateQCIssueRequest,
} from "./issue.schema.js";
import {
    createHandler,
    detailHandler,
    listHandler,
    releaseHandler,
    returnHandler,
    reverseHandler,
    reverseReleaseHandler,
    reverseReturnHandler,
    reverseSettlementHandler,
    settlementHandler,
} from "./issue.controller.js";

const issueRoute = new Hono<{ Variables: { user: RequestUser } }>();

// Routes pick and require the fields of one operation from the shared base, then apply the cross-field helper.
const CreateIssueSchema = RequestQCIssueSchema
    .pick({
        type: true, purpose: true, purpose_detail: true, occurred_on: true, recipient_name: true, custodian_location: true,
        due_date: true, reason: true, notes: true, idempotency_key: true, items: true,
    })
    .required({ type: true, purpose: true, occurred_on: true, recipient_name: true, items: true })
    .superRefine(validateQCIssueRequest);
const ReturnIssueSchema = RequestQCIssueSchema
    .pick({ expected_version: true, idempotency_key: true, notes: true, event_items: true })
    .required({ expected_version: true, event_items: true })
    .superRefine(validateQCIssueRequest);
const SettleIssueSchema = RequestQCIssueSchema
    .pick({ expected_version: true, idempotency_key: true, reason: true, event_items: true })
    .required({ expected_version: true, reason: true, event_items: true })
    .superRefine(validateQCIssueRequest);
const ReverseIssueSchema = RequestQCIssueSchema
    .pick({ expected_version: true, idempotency_key: true, reason: true })
    .required({ expected_version: true, reason: true });
const ParamIssueSchema = ParamQCIssueSchema.pick({ slug: true });
const ParamIssueEventSchema = ParamQCIssueSchema.required({ event_slug: true });

issueRoute.get("/", requirePerm(PERMISSIONS.qc.issueRead), validate("query", QueryQCIssueSchema), listHandler);
issueRoute.post("/", requirePerm(PERMISSIONS.qc.issueWrite), validate("json", CreateIssueSchema), createHandler);
issueRoute.get("/:slug", requirePerm(PERMISSIONS.qc.issueRead), validate("param", ParamIssueSchema), detailHandler);
issueRoute.post("/:slug/returns", requirePerm(PERMISSIONS.qc.issueReturn), validate("param", ParamIssueSchema), validate("json", ReturnIssueSchema), returnHandler);
issueRoute.post("/:slug/settlements", requirePerm(PERMISSIONS.qc.issueSettle), validate("param", ParamIssueSchema), validate("json", SettleIssueSchema), settlementHandler);
issueRoute.post("/:slug/reverse", requirePerm(PERMISSIONS.qc.issueReverse), validate("param", ParamIssueSchema), validate("json", ReverseIssueSchema), reverseHandler);
issueRoute.post(
    "/:slug/returns/:event_slug/reverse",
    requirePerm(PERMISSIONS.qc.issueReverse),
    validate("param", ParamIssueEventSchema),
    validate("json", ReverseIssueSchema),
    reverseReturnHandler,
);
issueRoute.post(
    "/:slug/settlements/:event_slug/reverse",
    requirePerm(PERMISSIONS.qc.issueReverse),
    validate("param", ParamIssueEventSchema),
    validate("json", ReverseIssueSchema),
    reverseSettlementHandler,
);

// S4-2c (BR48, S14): "Lepas ke Good" and its reversal store the actor on the release row, so both refuse an act-as session after
// the key and before validate. Body errors answer 400 at the route; the quantity checks against the line answer 422 in the service.
issueRoute.post(
    "/:slug/releases",
    requirePerm(PERMISSIONS.qc.issueRelease),
    forbidActAs,
    validate("param", ParamIssueSchema),
    validate("json", RequestQCIssueReleaseSchema, 400),
    releaseHandler,
);
issueRoute.post(
    "/:slug/releases/:event_slug/reverse",
    requirePerm(PERMISSIONS.qc.issueReverse),
    forbidActAs,
    validate("param", ParamIssueEventSchema),
    validate("json", RequestQCIssueReleaseReverseSchema, 400),
    reverseReleaseHandler,
);

export default issueRoute;
