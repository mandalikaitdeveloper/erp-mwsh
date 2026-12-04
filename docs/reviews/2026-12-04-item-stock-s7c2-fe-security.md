# Frontend security evidence — item stock S7c2

Skill: frontend-security-review
Scope: apps/web
Findings:
1. High — `apps/web/src/features/warehouse/stock-opname/components/detail/upload-dialog.tsx:89` and `components/detail/index.tsx:140` (FS10, FS12): returned-count corrections allow payload changes or closing after an uncertain response. Reopening the upload generates a new key. A committed correction can be sent again. Fix: retain an identity-bound outcome and frozen payload across closing; replay the same key until resolved.
   Disposition: Fixed in ad85115b8. Returned-round count saves retain an identity-bound attempt and replay its frozen payload and key.
2. High — `apps/web/src/features/warehouse/stock-opname/use.stock-opname.ts:68` (FS10, FS12): create rotates its key when the payload changes, including after an uncertain response. Fix: retain the identity-bound attempt and freeze the form until replay resolves it.
   Disposition: Rejected for S7c2. The create key rotation in `resolveKey` predates S7c2. `git show 033a8bb17:apps/web/src/features/warehouse/stock-opname/use.stock-opname.ts` shows lines 57–68 unchanged by this track. S7c2 applies FS12 to add item and corrections only (stock-opname api.md S7c2 decision D11; S7c1 decision m). Other opname actions remain backlog B5 in `docs/plans/2026-11-25-mutation-outcome-states.md`.
Remediation: F1 fixed in ad85115b8 (returned-round saves use the FS12 outcome layer). F2 rejected for S7c2 (pre-existing; backlog B5).
Re-review:
- `bun run --cwd apps/web test:logic src/test/warehouse/stock-opname` — exit 0; 35 tests passed.
- `bun run --cwd apps/web test:ui src/test/warehouse/stock-opname` — exit 0; 81 tests passed.
- `bun run --cwd apps/web typecheck` — exit 0.
- Backend permission and integrity enforcement require verification after the BE merge.

### Checklist

- Authorization: list and detail routes require opnameRead; write controls use permission gates and server-provided can_act. BR60 PJ approval is UX only. Verify backend requirePerm and actor scope after merge.
- Integrity: hold, freeze, available quantity, and system quantity are server-owned. Blind count columns are masked in the UI. Backend masking and enforcement require verification after merge.
- Idempotency: new add-item and correction outcome hooks preserve key and payload for replay; returned-round count saves now use the outcome layer.
- Rendering and errors: no dangerous HTML found in the diff. Server slugs use router parameters. Unknown upload errors use generic messages.
- Session, transport, redirects, environment, downloads, dependencies: no relevant changes found in the diff.
- Coverage: backend authorization, race enforcement, resource limits, and route inventory require verification after merge. No new per-row HTTP request identified.

Status: PASS
