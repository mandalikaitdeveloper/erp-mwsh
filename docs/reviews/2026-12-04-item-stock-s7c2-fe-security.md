# Frontend security evidence — item stock S7c2

Skill: frontend-security-review
Scope: apps/web
Findings:
1. High — `apps/web/src/features/warehouse/stock-opname/components/detail/upload-dialog.tsx:89` and `components/detail/index.tsx:140` (FS10, FS12): returned-count corrections allow payload changes or closing after an uncertain response. Reopening the upload generates a new key. A committed correction can be sent again. Fix: retain an identity-bound outcome and frozen payload across closing; replay the same key until resolved.
2. High — `apps/web/src/features/warehouse/stock-opname/use.stock-opname.ts:68` (FS10, FS12): create rotates its key when the payload changes, including after an uncertain response. Fix: retain the identity-bound attempt and freeze the form until replay resolves it.
Remediation: Open; coordinator must dispatch fixes. This review does not change code.
Re-review: Pending remediation and integration. Backend permission and integrity enforcement require verification after the BE merge.

### Checklist

- Authorization: list and detail routes require opnameRead; write controls use permission gates and server-provided can_act. BR60 PJ approval is UX only. Verify backend requirePerm and actor scope after merge.
- Integrity: hold, freeze, available quantity, and system quantity are server-owned. Blind count columns are masked in the UI. Backend masking and enforcement require verification after merge.
- Idempotency: new add-item and correction outcome hooks preserve key and payload for replay; the two open findings cover other changed paths.
- Rendering and errors: no dangerous HTML found in the diff. Server slugs use router parameters. Unknown upload errors use generic messages.
- Session, transport, redirects, environment, downloads, dependencies: no relevant changes found in the diff.
- Coverage: backend authorization, race enforcement, resource limits, and route inventory require verification after merge. No new per-row HTTP request identified.
