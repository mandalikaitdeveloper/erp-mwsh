# Frontend security evidence — Kertas Tester anchor columns

Skill: frontend-security-review
Scope: apps/web/src/features/forecast/rm/components/{recommendation-columns,planning-columns,columns,index}.tsx, apps/web/src/features/forecast/rm/anchor-role.labels.ts
Findings: none
Remediation: not needed
Re-review: The change removes six display columns from the TESTER Recommendation tab. It adds no request, permission check, route, redirect, or HTML rendering. The Grup and Yield cells stay unchanged and render server values as plain text. A follow-up removes the unreachable TESTER branch of `getPlanningColumns`, the unused `group` option, and two unused label helpers; no guard or request changes.
Status: PASS
