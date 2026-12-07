# Frontend security evidence — item master data guards (F3 unit name rule, track fe, T9, T19, T10)

Skill: frontend-security-review
Scope: apps/web, diff `git diff e5005de1c..HEAD -- apps/web` (track fe, T9, T19, T10): `apps/web/src/features/master/unit` (`unit.service.ts`, `use.unit.ts`, `unit-messages.ts`, `components/unit-form-dialog.tsx`, `components/index.tsx`), `apps/web/src/lib/utils/conflict-details.ts` (moved, no content change), `apps/web/src/features/forecast/settings/components/buffer-form-dialog.tsx` and `anchor-group-form-dialog.tsx` (import path only). The route `apps/web/src/app/(application)/master/unit/index.tsx` is unchanged and was read for the guard.

Section result: PASS (one section, no open finding).

Findings:
1. Info — `apps/web/src/features/master/unit/components/index.tsx` (`onCheckData`) and `apps/web/src/features/master/unit/components/unit-form-dialog.tsx` (`onCheck`) (FS11): "Periksa Data" writes the sent unit name into the list search, which lives in the URL search param. A unit name is master data (for example `Box`), not personal data. FS11 allows filters and search text of this kind.
   Disposition: rejected, with evidence: `unit-check-data.test.tsx` asserts that only the sent unit name reaches `setSearch`. The value goes through the existing debounced URL input; it adds no new URL parameter.
2. Info — `apps/web/src/features/master/unit/use.unit.ts` (`useFormInventoryUnit`, FS10, FS12): the unit contract has no `idempotency_key` (BR9), so a resend of a lost answer gives no server replay proof. The hook keeps a client attempt key that the service never sends. A resend sends the same payload. The uniqueness guard is the backend name rule (BR5, 409 `UNIT_NAME_TAKEN`), not the browser.
   Disposition: rejected for the frontend, with evidence: `use.unit.test.tsx` asserts the exact call list of a resend (same body), that a resend 409 `UNIT_NAME_TAKEN` stays uncertain with the name-taken flag, and that a resend 403 stays uncertain. Verify after the be merge: `POST` and `PUT /api/app/master/unit` answer 409 `UNIT_NAME_TAKEN` for a case-insensitive duplicate (BR5, AC1 to AC8).
3. Info — `apps/web/src/features/master/unit/use.unit.ts` (FS12, owner of the pending attempt): the attempt slot lives in `UnitFormDialog`, which stays mounted while the unit list is mounted. A route change during an uncertain state drops the attempt. A new "Simpan" then sends a new request. The backend name rule (BR5) stops a second row.
   Disposition: rejected, with evidence: no money or stock value is at risk, and the contract has no key, so no key is lost. The list shows the saved unit after the user returns.

Remediation: none needed. No finding needs a code change. Findings 1 to 3 are information records with the backend as the guard.

Re-review: done on `df79409fb` (T9, T19, T10 commits `4d0177af8`, `e561457f4`, `df79409fb`) plus this evidence commit. `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/web gate`: exit 0 (605 logic test files, 6062 tests). `bun run --cwd apps/web test:ui src/test/master-unit`: exit 0 (6 files, 68 tests). `bun .agents/skills/frontend-verify/scripts/verify-greps.ts --include-ui`: exit 0, no hit. The `check:security` scan runs at the orchestrator step after the commit (it needs `git fetch origin main staging`, not run in this launch).

### Checklist

- Authorization (three layers, FS01): the diff adds no screen, no route, and no sidebar entry. `/master/unit` keeps `requirePermission(…, PERMISSIONS.master.unitRead)`. The create button stays inside `<Can perm={PERMISSIONS.master.unitCreate}>` and the row edit action stays inside `<Can perm={PERMISSIONS.master.unitUpdate}>` (`columns.tsx:65`). The side panel opens only from those two controls. These layers are UX only. Verify after the be merge: `POST` and `PUT /api/app/master/unit` call `requirePerm(master:unit:create)` and `requirePerm(master:unit:update)` (api.md). No raw permission string was added.
- Tokens and session (FS02): no `localStorage`, `sessionStorage`, cookie, or jotai-store write in the diff (grep of the changed unit files returned no hit). The identity reader uses `currentUserAtom` through `useStore`, read at each send, so a resend never goes out as another account.
- Transport (FA02): the unit writes still go through `unit.service.ts` and `apiFetch`. The two writes add `isCurrent` and `throwOnUnknownOutcome: true`; the exact call list is asserted in `unit.service.test.ts`. No new `fetch`.
- Env and bundle (FS05): no `import.meta.env` value added; `package.json` and the lockfile are unchanged.
- Rendering (FS03): no `dangerouslySetInnerHTML`, no print builder change, no `href` from user data. The unit name, the server message, and the DS-M07 text render as React text.
- Redirects (FS04): no `next` value, no `navigate`, no user-built URL in the diff.
- Errors (FS06): no `error.stack`. A confirmed failure without a field shows `ApiClientError.message` (backend text) or the fixed text "Unit belum tersimpan. Coba lagi." through `errorAtom`. A lost answer shows the uncertain notice and no error toast (tested). No console output was added.
- Client trust and integrity (FF05, FS09–FS12): the request body holds only `name`, as the shared `RequestUnitSchema` defines it. The `readOnly` field while uncertain is UX; the backend validates the name again. The write is on the outcome layer: first send, uncertain state, "Kirim Ulang" with the same payload, a refused changed payload while uncertain (outcome layer), a 403 on resend removes "Kirim Ulang". A refresh failure after the save never turns the success into a failure (tested).
- Uploads and downloads: none.
- HTTP N+1 (FD06): one request per save or resend. No call per row or in a loop (exact call lists asserted, FQ07).
- Dependencies: no package added or changed. `bun run check:audit` is not required.

### Coverage (owasp.md)

- Idempotency: not found. The unit contract has no `idempotency_key` (BR9). The guard is the backend name rule (BR5). The hook keeps a client attempt key that the service never sends (finding 2).
- Race conditions: not found in the browser. A resend and a rename race by another user end as 409 `UNIT_NAME_TAKEN` and stay uncertain (AC11).
- N+1: not found. One request per action (checked: service, hook, panel).
- A01 Broken Access Control: not found. No new route or screen; guards unchanged; the backend keys are marked "verify after merge".
- A02 Security Misconfiguration: n/a. No header, CORS, or env change.
- A03 Supply chain: n/a. No dependency change.
- A04 Cryptography: n/a. No token or key handling changed.
- A05 Injection: not found. No HTML, no URL, no query string built from user text except the existing search param.
- A06 Insecure design: not found. The uncertain state follows DS-M07; no new business rule in the browser.
- A07 Authentication: not found. No auth change; the identity is read at each send.
- A08 Data integrity: not found. The body holds the typed name only; the server owns the slug and the uniqueness.
- A09 Logging and alerting: n/a. No `console.*` added. The activity log is a backend rule.
- A10 Exceptional conditions: found, handled. A lost answer, a 5xx, a 403 on resend, and a refresh failure each have a tested path.
- API3 Object properties: not found. The request body has one field.
- API4 Resource consumption: not found. One request per action.
- API9 Inventory: n/a. No new endpoint.
- API10 Third-party APIs: n/a.

### Re-review: list refresh failure notice (AC12, T10 clause i)

Section result: PASS. Scope: `apps/web/src/features/master/unit/use.unit.ts` (`refreshQueryKeys`, `onRefreshResult`, `refetch` returns a boolean), `components/unit-form-dialog.tsx` (prop pass-through), `components/index.tsx` (`MutationOutcomeNotice` "Unit tersimpan. Data terbaru gagal dimuat." with "Muat Ulang"). Findings: none. The change adds no request, no storage, no URL value, and no HTML. The notice text is fixed; "Muat Ulang" refetches the active list through the existing query. A refresh failure never shows as a failed save and sets no error toast (tests `use.unit.test.tsx` and `unit-refresh-notice.test.tsx`). Remediation: none needed.

Status: PASS
