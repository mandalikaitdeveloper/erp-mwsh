# Purchase simplify — API

Contract source: `packages/shared/src/purchase/`. Routes: `apps/api/src/modules/application/purchase/**/*.route.ts`.
Every remaining endpoint keeps its path, permission, success code, and response shape.

| Method | Path | Permission | Change | Status |
|---|---|---|---|---|
| GET | `/discrepancy` | any `purchase:po:<category>:read` | Removed with its shared schema (H06 breaking; no external client) | removed |
| GET | `/po/supplier-options`, `/po/candidates`, `/po/open-lines`, `/po/open/by-rm/:rm_slug` | read keys | Explicit 404 stubs removed; the router 404 replaces them | removed |
| POST | `/po/:slug/submit`, `/po/:slug/approve`, `/po/:slug/request-correction`, GET `/po/:slug/approval-preview` | unchanged | Moved to `po/approval/approval.route.ts`, same paths | implemented |
| PATCH | `/po/:slug/payment-terms/:term_slug/{pay,unpay}` | unchanged | Moved to `po/payment-term/`, same paths | implemented |
| DELETE | `/po/:slug`; GET `/po/deleted-drafts`, `/po/deleted-drafts/:id` | unchanged | Moved to `po/deleted-draft/`, same paths | implemented |
| any | purchase endpoints | unchanged | User-facing error messages become Indonesian; error `code` unchanged | implemented |
| POST | candidates create, receipt reversal | unchanged | Idempotency conflict 409 message unified | implemented |

Route order matters: `/po/deleted-drafts` and `/po/approvals` mount before `/po/:slug`.

Postman: remove the discrepancy folder and the four stub items; no other item changes.
