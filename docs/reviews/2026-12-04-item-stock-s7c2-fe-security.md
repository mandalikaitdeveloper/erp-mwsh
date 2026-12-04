# Frontend security evidence — item stock S7c2

Skill: frontend-security-review
Scope: apps/web
Findings:
1. High — `apps/web/src/features/warehouse/stock-opname/components/detail/upload-dialog.tsx:89` and `components/detail/index.tsx:140` (FS10, FS12): returned-count corrections allow payload changes or closing after an uncertain response. Reopening the upload generates a new key. A committed correction can be sent again. Fix: retain an identity-bound outcome and frozen payload across closing; replay the same key until resolved.
   Disposition: Fixed in ad85115b8. Returned-round count saves retain an identity-bound attempt and replay its frozen payload and key.
2. High — `apps/web/src/features/warehouse/stock-opname/use.stock-opname.ts:68` (FS10, FS12): create rotates its key when the payload changes, including after an uncertain response. Fix: retain the identity-bound attempt and freeze the form until replay resolves it.
   Disposition: Fixed in ccb6f3bc4 (decision v). Plan create and edit use the FS12 outcome layer (`useActionCreateStockOpnamePlan`, `useActionUpdateStockOpnamePlan`). The attempt slot keeps the key and the frozen payload after an uncertain answer. The form is read-only and "Kirim Ulang" resends the same key and payload. A close keeps the attempt. A 4xx answer releases the key. `useFormStockOpname` and its `resolveKey` rotation are removed.
Remediation: F1 fixed in ad85115b8 (returned-round saves use the FS12 outcome layer). F2 fixed in ccb6f3bc4 (plan create and edit use the FS12 outcome layer).
Re-review:
- `bun run --cwd apps/web test:logic src/test/warehouse` — exit 0; 58 files, 629 tests passed.
- `bun run --cwd apps/web test:ui src/test/warehouse` — exit 0; 55 files, 763 tests passed.
- `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/web gate` — exit 0 (conventions, arch, typecheck, 558 logic files).
- Backend permission and integrity enforcement require verification after the BE merge.

### Checklist

- Authorization: list and detail routes require opnameRead; write controls use permission gates and server-provided can_act. BR60 PJ approval is UX only. Verify backend requirePerm and actor scope after merge.
- Integrity: hold, freeze, available quantity, and system quantity are server-owned. Blind count columns are masked in the UI. Backend masking and enforcement require verification after merge.
- Idempotency: add-item, correction, returned-round save, and plan create and edit outcome hooks preserve key and payload for replay. Plan create no longer rotates its key on a changed payload.
- Rendering and errors: no dangerous HTML found in the diff. Server slugs use router parameters. Unknown upload errors use generic messages.
- Session, transport, redirects, environment, downloads, dependencies: no relevant changes found in the diff.
- Coverage: backend authorization, race enforcement, resource limits, and route inventory require verification after merge. No new per-row HTTP request identified.

Status: PASS
