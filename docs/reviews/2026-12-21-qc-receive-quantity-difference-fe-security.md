# Security review: fe track of the QC receive quantity difference plan (T16–T18)

Date: 2026-12-21
Branch: feature/qc-receiving-quantity-fe
Plan: docs/plans/2026-12-21-qc-receive-quantity-difference.md
Position: FE
Checkpoint: T19

Scope: apps/web/src/features/qc/incoming, apps/web/src/features/me/notification
Skill: frontend-security-review
Findings: none. Severity count: High 0, Medium 0, Low 0.
Remediation: none needed.
Re-review: `bun run check:security -- --base ed062d6ffcab31fd7ddd37e3079fb702c8ebce69 --head HEAD` → `security-quality: PASS (49 changed files, 1 security scope(s))`. After the CODE fe r1 fixes (`0ee21156e`): `security-quality: PASS (57 changed files, 1 security scope(s))`; the fixes add no token, storage, redirect, HTML, or request field.
Status: PASS

## Entry points reviewed: 3

- `IncomingReceiveDialog` → `useIncomingReceive` → `incomingService.receive` → `POST /api/app/qc/incoming/:slug/receive`
  (`requirePerm(qc:incoming:receive)`; the be track keeps the route; verify after merge in the CODE branch review).
- `NotificationBell` → `useNotificationCount`, `useNotificationList` → `GET /api/app/me/notifications`, `/unread-count`
  (self-service, S01 exception).
- Bell row click → `useActionNotificationRead` → `POST /api/app/me/notifications/:slug/read` (self-service), then
  `/purchase/delivery/$poSlug` with the PO slug of the row.

## Checked, no issue

- Authorization (FS01): no new screen or route. The bell checks `PERMISSIONS.purchase.trackingRead` (BR9, UX only); the API
  returns own rows in readable categories. The receive button keeps its existing gate. Keys come from `PERMISSIONS`.
- Tokens (FS02): no Web Storage, no server-side store write, no token in a URL or a query key.
- Transport (FS07, FS08): every call goes through the existing services and `apiFetch`.
- Env (FS05): no `VITE_*` change.
- Rendering (FS03): the bell lines and the confirmation list render text through React; no `dangerouslySetInnerHTML`, no
  print builder change, no user-built `href`.
- Redirects (FS04): the row click navigates to a fixed route with the PO slug from the API.
- Errors (FS06): the 422 `QC_RECEIVE_CONFIRMATION_REQUIRED` body is parsed with a Zod schema; another refusal keeps the
  existing field and form mapping.
- Client trust (FF05, FS09): `confirm_over_tolerance` is a user answer, not an authority. The server still requires the
  reason and computes the reference, the difference, and the recipients. The dialog lists totals for display only.
- Idempotency (FS10, FS12): a confirmed save is another body, so it gets another key (test AC4). An uncertain save keeps
  its key and payload; a resend answered with the confirmation code unlocks the form and asks (test AC19,
  `RECEIVE_POST_REPLAY_CODES`).
- URLs (FS11): no personal data in a path or a search param.
- Uploads: unchanged. Dependencies: none added.

## Coverage (owasp.md)

- Idempotency / double submit: not found. One key per payload; the question stays busy until the answer; the server checks
  the key (S11).
- Race conditions: not found. The client sends one request per "Simpan"; the server serializes the receive.
- N+1 (HTTP): not found. The bell reads one page per request; no call per row.
- A01 / API1 / API5: not found (see Authorization). A02 / API8: n/a, no config change. A03: n/a, no dependency.
- A04: n/a, no secret. A05 Injection / XSS: not found (see Rendering). A06: not found, the confirmation is UX; the server
  enforces BR2 and BR3. A07 / API2: n/a, no auth change. A08: not found, no authority field. A09: n/a, no logging.
- A10: not found, unknown errors keep the generic message. API3: not found, the DTO is read only. API4: n/a.
- API6: not found, the confirmation flow cannot skip the server check. API7: n/a, no outbound URL. API9, API10: n/a.

## ui.md check (L230)

Each `Elements` row of `docs/modules/qc/receive-quantity-difference/ui.md` was checked against the component:

- Terima Fisik delta: the total "dari <reference>" and "… dari jumlah dikirim / dialokasikan" (`receive-item.tsx`), no 110%
  field error (`incoming-forms.ts`), the warning in `text-warning` (`receive-item.tsx`), the reason field unchanged, and
  "Terima ke Gudang QC" opening the question first (`incoming-receive-dialog.tsx`).
- Confirmation dialog: title, description with the basis, item list (name, Dikirim or Dialokasikan, Diterima), "Simpan"
  with the flags, "Batal" keeping the entries, the focus on "Batal", and the server 422 opening the same question
  (`receive-confirm-dialog.tsx`, `incoming-receive-dialog.tsx`).
- Bell: the row text, one line per item, "tidak datang (dikirim/dialokasikan …)", no transport part without a shipment, the
  click to `/purchase/delivery/$poSlug` tab `all` (`notification-list.tsx`, `notification-bell.tsx`).
- Permission matrix: the bell shows for `purchase:tracking:read`, not for `purchase:tracking:write` alone (tests BR9, AC21).
- States: busy question, refusal closes the question, item without a unit, Incoming without a shipment (tests).
