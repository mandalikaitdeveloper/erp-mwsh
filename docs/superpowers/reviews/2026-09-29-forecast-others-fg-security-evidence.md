# Forecast Others FG security evidence

Skills: backend-security-review, frontend-security-review, rbac-permissions
Scope: apps/api/src/modules/application/forecast/, apps/web/src/features/forecast/others/, apps/web/src/app/(application)/forecast/others.tsx
Findings: none. New API routes declare `forecast:adjust` or `forecast:finalize` explicitly and validate request payloads with shared schemas. The Others list/export filter uses the validated boolean and bound Prisma/SQL values; raw SQL identifiers are fixed. Manual/safety mutations use transactional service paths and reject regular-FG safety updates. The Others finalize path scopes rows to eligible `is_others=true` FGs, while the general FG finalize route is unchanged. Responses use existing shared DTOs and expose no new sensitive fields. The frontend uses the existing bearer-token service, introduces no redirects, HTML injection, credential storage, or `VITE_*` values; route/sidebar/action permissions align with backend `forecast:read`, `forecast:adjust`, and `forecast:finalize` gates.
Remediation: none required.
Re-review: manually checked the changed Forecast routes/controllers/services, scoped SQL predicates, shared validation, frontend route/actions/sidebar, and response mapping. Focused API integration tests passed (187 tests, 603 assertions); API conventions, architecture checks, and typecheck passed. Frontend logic/UI suites, typecheck, convention/architecture gates, and production build passed. A working-tree security scan reported zero code findings and validated this evidence. The independent code reviewer confirmed the ACTIVE/FAVOURITE mutation guard, transactional status re-check, and `updated_by` fix; no remaining finding in those areas.
Status: PASS

Owner: Codex
Mode: FULL EXECUTION
Base/contract commit: da17177c44ecd089e0b90d0921edeb7bb634a93d

Uploads, imports, workers, token persistence, user-controlled redirects, and HTML rendering were not introduced or changed by this feature.
