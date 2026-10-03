# FG category and size filters

Design chosen by the user: category uses its slug; size uses its actual numeric
value. Master response IDs are not added. Toolbar presentation is already
implemented separately: bounded search with result count beside it; Filter,
Aksi, Refresh on the right; secondary tools inside Aksi.

## Contract and behavior

Extend canonical `QueryFGSchema` with optional `category_slug` (trimmed,
nonempty, at most 100 characters) and `size` (validated URL number, positive
integer). Example: `/inventory/fg?category_slug=parfum&size=50`.
Keep existing category_id, size_id and all other query fields compatible.
Provided filters combine with AND; incompatible values produce an empty
result rather than ignoring a filter. Missing category/size filters preserve
existing results. Unknown valid values return empty results; invalid values
return existing schema validation errors.

Use the existing master FG-category and size selector hooks. Category options
use slug/name; size options use numeric size. Request up to the existing
500-option maximum; preserve selected URL values even when not in that batch.
No master mutation, new endpoint, new permission or database migration.
Category/type and size appear beside status/gender inside Filter, not as extra
toolbar buttons. Draft changes apply together and reset page to 1. Reset clears
both new fields. Filter badge counts all four active fields. Values survive
reload via canonical route validation and remain in request/query keys.
Loading/error/retry states remain visible for option loading.

## Backend consistency

Both Prisma `buildFGWhere` and parameterized `fgFilterSql` receive equivalent
category relation slug and size relation numeric predicates. The paged ID
query, total count, CSV and print/export rows must agree. SQL uses subqueries
against existing unique `finish_good_categories.slug` and
`finish_good_sizes.size`; no extra join, schema change or index is needed.
Services remain pure; controllers/routes continue using existing query
validation, permission guards and response wrappers.

## Acceptance and verification

Shared RED/GREEN: URL number conversion, trim and invalid boundaries.
Backend RED/GREEN: category alone, size alone, combined, unknown values,
pagination/count agreement and export/print parity on real fixtures.
Frontend RED/GREEN: URL filter propagation/reset, query/request parameters,
draft apply/cancel and option value mapping. Existing FE logic/UI and backend
regressions remain required; typecheck, conventions, architecture and build
must pass. Browser is skipped by explicit user choice; component/API evidence
does not certify rendered desktop/mobile geometry.

## SOP compliance

| Backend rule | Application |
| --- | --- |
| R005 / CS1 canonical schema and four pairs | Extend existing shared Query pair; BE continues re-exporting it. |
| R002 mutation activity log | N/A: read-only filtering. |
| R003 transactions / R007 mutation errors | N/A: no write. |
| R004 / R006 HTTP adapters | Existing wrappers and route exports unchanged. |
| D1 DB isolation | Only FG service uses Prisma. |
| L1-L3, N1/N2, B1, C1/C2, S1 | Existing module paths; no cross-feature service import or reverse layer dependency. |
| Index design | Existing unique slug and size indexes cover predicates. |
| Raw SQL safety | Tagged parameters and typed existing rows; no unsafe SQL. |
| HTTP status | Existing 200 reads and 422 validation remain. |
| R001 type safety | Existing QueryFGDTO and Prisma relation/SQL types. |
| R009/F007 no coercion | Shared zQueryNumber boundary, no z.coerce. |
| Backend tests | Real service/route fixtures and export parity regression. |
| Import pipeline | N/A: no import change. |
| CSV | Existing CSV format/header unchanged; only result filtering changes. |

| Frontend rule | Application |
| --- | --- |
| F001/F006 types | Typed QueryFGDTO and option values; no unsafe cast. |
| F002/F004 mutations | N/A: no new mutation hook. |
| F003 component size | Existing filter/list remain below 400 lines. |
| F005 canonical contracts | Direct shared types; no wire mirror. |
| F007 strict boundary | Convert selected size to number before applying URL patch. |
| FS1 cross-feature services | Reuse master hooks, not their services in FG components. |
| FL1-FL3 / FN1 | Existing hook/component direction and naming retained. |
| Palette / presentation | Semantic tokens and shadcn controls; existing layout intent retained. |
| Auth/security | No new route/gate/token/env/HTML behavior. |

Self-review: contract names, existing ID compatibility, backend count/export
parity, URL reset and selected-value preservation are explicit. No unresolved
business rule or migration dependency.
