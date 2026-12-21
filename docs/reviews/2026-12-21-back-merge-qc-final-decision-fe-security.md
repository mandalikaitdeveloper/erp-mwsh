# Security review: fe track of the back-merge of the QC final decision (T15, T15b, T16)

Date: 2026-12-21
Branch: feature/qc-back-merge-items-fe
Plan: docs/plans/2026-12-21-back-merge-qc-final-decision.md (task T16)
Position: FE (self-review; the builder reviews its own work, so the CODE review of another model family still runs)
Diff reviewed: 013311696..614daf5a2 (`git diff 013311696..HEAD -- apps/web`: 128 files, 58 production files modified, 10 deleted)

Scope: apps/web/src/features/qc, apps/web/src/features/purchase/tracking, apps/web/src/features/purchase/po, apps/web/src/app/(application)/qc/penyerahan, apps/web/src/components/layout/sidebar.config.ts, apps/web/src/test/qc
Skill: frontend-security-review
Findings: none (security). Two non-security gate findings are listed in "Gate result" with their fixes.
Remediation: none needed for security. Gate findings G1 and G2 need a fix before T17.
Re-review: HEAD 722c03c7a (G1 and G2 fixed, imports and the F002 baseline only; security conclusion unchanged). `bun run check:security` on the merge base runs at the orchestrator after this evidence is committed (result goes to the plan ledger).
Status: PASS

## Gate result (T16 command)

Command: `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/web gate`. Exit code: 1.
The gate stops at `check:conventions` (132 errors, 6 warnings). Arch, typecheck, and logic tests did not run, because `check` fails first.

Section result: FAIL (conventions only; no security rule).

- G1 (medium, FA05): 129 errors "Import '../../x' goes up two folders or more". Files: `apps/web/src/features/qc/penyerahan/components/*.tsx`
  (hand-over-dialog, history-tab, index, list-panel, penyerahan-detail, ready-tab), `features/qc/sampling-standard/components/*`, and more under `features/qc`.
  Cause: main's QC web code, ported by the merge, uses `../../` imports. T15b did not touch the import lines.
  Proposed fix: replace each `../../<x>` with the `@/features/qc/<x>` alias in the same files, no behavior change. Run `gate` again.
- G2 (low, F002 baseline): 3 stale entries in `apps/web/scripts/conventions/f002-baseline.ts`:
  `src/features/qc/incoming/use.incoming.ts#useIncomingCount`, `src/features/qc/issue/use.issue.ts#useIssueCreate`, `src/features/qc/issue/use.issue.ts#useIssueReturn`.
  Proposed fix: delete the three entries (the hooks no longer violate or no longer exist).
- Warnings (no action): F003 file length on `incoming-detail.tsx` (420) and four non-qc files; F005 on `integration-client-form.schema.ts` (old debt).

## Entry points reviewed

Entry points reviewed: 4

| Screen | Component → hook → service | Backend route | Keys |
|---|---|---|---|
| Penyerahan list and detail | route `penyerahan/index.tsx`, `penyerahan/$slug/index.tsx` → `use.penyerahan.ts` → `penyerahan.service.ts` | `GET /qc/penyerahan`, `/:slug` | `qc:penyerahan:read` (`beforeLoad`, sidebar `perm`) |
| Terima (receive) | `PenyerahanActions` → `ReceiveDialog` → `useForm*` receive (`use.penyerahan.ts:133`) → service | `POST /qc/penyerahan/:slug/receive` | `qc:penyerahan:receive`, gated by `has(...)` and `document.can_receive` |
| Batalkan / Serah (reverse, create) | `PenyerahanActions`, `HandOverDialog` → `use.penyerahan.ts:85,148` → service | `POST /qc/penyerahan`, `/:slug/reverse` | `qc:penyerahan:reverse`, create key unchanged |
| QC item display (incoming, issue, tracking) | components read `item.sku/name/unit/item_unit` instead of `rm`, `fg`, `paired_fg` | read routes, unchanged | unchanged |

Route-side items marked "verify after merge": `requirePerm` with `qc:penyerahan:receive` and warehouse access (BR39) on the receive route comes from the be track.

## Checklist

### 1. Authorization (FS01)
- Penyerahan screens keep all three layers: route `beforeLoad` with `requirePermission(..., PERMISSIONS.qc.penyerahanRead)`, a `has(PERMISSIONS.qc.penyerahanReceive|penyerahanReverse)` gate on each write button (`penyerahan-actions.tsx:22-23`), and the sidebar entry `perm: PERMISSIONS.qc.penyerahanRead` (`sidebar.config.ts:418`).
- "Terima" also needs `document.can_receive === true` from the server. The button is UX only; the backend decides.
- All keys come from `PERMISSIONS`. No raw key string and no inline super-admin logic in the added lines.
- The release UI (issue detail release section and dialog) is removed. The removed `<Can>` on `penyerahanRead` only wrapped a text fallback in a deleted file.
- The permission scope table keeps the `qc:penyerahan:` prefix (`permission-scopes.ts:39`).

### 2. Tokens and session (FS02, FA07)
- Added lines hold no `localStorage`, `sessionStorage`, `window.location`, `navigate(`, or `import.meta.env` use. No token or user data touches storage or a URL.

### 3. Transport (FS07, FS08)
- All calls stay in `*.service.ts` through `apiFetch`. No new `fetch` and no new `Authorization` header.

### 4. Env and bundle (FS05)
- No new `VITE_*` value.

### 5. Rendering (FS03)
- No `dangerouslySetInnerHTML`, `eval`, `new Function`, or `target="_blank"` in added lines. Item names and codes render as React text. Print builders were not changed in a way that adds an interpolation.

### 6. Redirects (FS04)
- No new redirect target or `next` param.

### 7. Errors (FS06)
- No `console.*` and no `error.stack` rendering in added lines.

### 8. Client trust and integrity (FF05, FS09, FS10, FS12)
- Receive, reverse, and create keep `idempotency_key` out of the form payload type (`Omit<..., "idempotency_key">`) and add it in the shared command hook (`use.penyerahan.ts:85,133,148`). This is the existing FS12 recovery path, not a per-click key.
- No owner, status, or total goes to the API as an authority. The receive dialog sends `received_qty` per item and a `reason`; the backend checks them.
- Search params and paths hold slugs only.

### 9. Uploads and downloads
- No change. `exportToCSV` has no new use.

### 10. Dependencies
- `package.json` and `bun.lock` of `apps/web` are not in the diff. No new package.

## Coverage (owasp.md)

- Broken access control: covered (section 1); backend key check "verify after merge".
- Injection and XSS: no HTML sink added.
- Idempotency and race conditions: one key per command through the shared recovery hook; the uncertain state keeps the key (FS12).
- N+1: no API call per row and none in a loop in the added code (FD06).
- Sensitive data: no personal data in URL, storage, or logs.

## Visual check not run (N6, needs the user's yes, FQ06)

Browser at 1440×900 with seed data, one screenshot per state:
1. Penyerahan list: row with status `SENT` shows "Menunggu diterima gudang".
2. Penyerahan detail: sent and received quantity per lot.
3. Receive dialog: reason required when received < sent.
4. Detail without `qc:penyerahan:receive`: no "Terima" button.
5. Issue detail: no release section.
6. Incoming detail and lots, Hand-over dialog: item name and unit display.
7. Tracking item and shipment cards, PO reject follow-ups: item fields.
