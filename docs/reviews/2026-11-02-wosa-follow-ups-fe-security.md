# Frontend security evidence — wosa-follow-ups

Skill: frontend-security-review
Scope: apps/web/src/features/forecast/rm, apps/web/src/features/purchase/po
Tier: Fast security check (`docs/ai-development-flow.md` §2.1), branch `chore/wosa-follow-ups`, diff `origin/main...HEAD`.

Entry points reviewed: 4
- `features/forecast/rm/components/work-order-dialog.tsx` → class `text-warning-foreground` → `text-warning` on `bg-warning/10`. Markup only; no data, request, or permission change.
- `features/purchase/po/components/po-detail.tsx` → same class change on the pending-approval alert. Markup only.
- `features/purchase/po/components/form/po.form.schema.ts` → removes the client-only rule that asked `override_reason`
  for a WO quantity difference. The server still asks `override_reason` for a price override
  (`apps/api/src/modules/application/purchase/po/po.service.ts:982-987`) and the gate still asks `manual_reason`
  for a WO quantity difference (`apps/api/src/modules/application/purchase/po/approval/completeness.utils.ts:43`).
  The form is UX only (FF05); the request body and the error mapping are unchanged.
- `features/purchase/po/components/form/po-line-editor.tsx` → the override field shows for a price edit or a server error;
  label and placeholder text only.

Findings: none

Checked, no issue:
- Authorization (FS01): no new screen, route, guard, `<Can>`, or sidebar entry; no permission key changed.
- Tokens and session (FS02, FA07): no Web Storage, cookie, or store write in the diff (grep of the diff for
  `localStorage|sessionStorage|apiFetch|dangerouslySetInnerHTML|navigate(|window.location|import.meta.env|console.`: 0 hits).
- Transport (FS07, FS08, FD03): no new API call; no service change.
- Env and bundle (FS05): no `VITE_*` change.
- Rendering (FS03): no HTML rendering; text only. TanStack Start 1.168.54 → 1.168.61 removes the critical
  reflected XSS in server-function responses (GHSA-qx66-fv34-fjm8); seroval 1.7.7 removes the critical
  deserialization advisory (GHSA-p6vx-979v-rg4c).
- Redirects (FS04): none touched.
- Errors (FS06): none touched.
- Integrity (FF05, FS09, FS10, FS11): no authority field added to a request; no idempotency key change; no URL change.
  Removing a client rule widens nothing on the server: the server never had that rule.
- Uploads and downloads: none touched.
- Dependencies: `bun audit` 80 → 14 advisories (critical 4 → 0, high 30 → 7, moderate 40 → 7, low 6 → 0). The 7 high
  left are `brace-expansion` under `exceljs → archiver` and `googleapis-common → gaxios → rimraf → glob → minimatch`
  (archive and Google-client helpers; a fix needs nested overrides, which Bun 1.3.14 does not apply), and
  `deepmerge-ts` 7.1.5, which `@prisma/config` 7.9.1 pins exactly (an override to 8.x would cross the consumer's major;
  CODE review F1). All existed on `main`.

Coverage (owasp.md):
- Broken access control: no change. Injection: none. XSS: improved (TanStack Start, seroval). Idempotency: unchanged.
- Race conditions: none. N+1 (HTTP): no API call added. Sensitive data: none. Vulnerable components: reduced, see above.

Remediation: not needed

Re-review: `bun run check:security` → `security-quality: PASS (22 changed files, 1 security scope(s))`.

Status: PASS
