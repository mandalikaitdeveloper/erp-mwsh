# Frontend security evidence — Product Trash toolbar and tooltip

Skill: frontend-security-review
Scope: apps/web/src/features/inventory/fg, apps/web/src/components/ui
Findings: none
Remediation: not needed
Re-review: Checked permissions, cleanup confirmation, restore, and tooltip rendering. `security-quality: PASS (16 changed files, 1 security scope(s))`
Status: PASS

- Authorization: The Product list requires `inventory:fg:read`. Cleanup requires `inventory:fg:delete`. Restore requires `inventory:fg:write`.
- Integrity: The cleanup dialog states that deletion covers all Trash. Confirmation calls the existing cleanup mutation without filters.
- Rendering: Tooltip content uses the existing React children. The change adds no raw HTML or URLs.
- Session and configuration: The change adds no requests, token handling, storage, redirects, dependencies, or environment variables.
