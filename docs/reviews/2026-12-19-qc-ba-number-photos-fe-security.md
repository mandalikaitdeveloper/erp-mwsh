# Security review: fe track of the QC BA number and defect photos (T13, T14)

Date: 2026-12-19
Branch: feature/qc-receiving-final-decision (PR 995; written on `feature/qc-receiving-final-decision-rh`, moved 2026-12-19)
Plan: docs/plans/2026-12-19-qc-ba-number-photos.md (task T15)
Position: FE (self-review; the builder reviews its own work, so the CODE review of another model family still runs)
Diff reviewed: T13 `0d3e94821`, T14 `ed4a5bba7` (files under `apps/web/src/features/qc/incoming/` and `apps/web/src/test/qc/`);
the CODE fe r1 and r2 fixes (sections "CODE fe r1 fixes" and "CODE fe r2 fixes"), which also change
`apps/web/src/lib/utils/print-report.ts`

Scope: apps/web/src/features/qc/incoming, apps/web/src/lib/utils/print-report.ts, apps/web/src/test/qc, apps/web/src/test/lib
Skill: frontend-security-review
Findings: none
Remediation: none needed
Re-review: the checklist again on the CODE fe r1 fixes (F1, F2, F3, F4), the CODE fe r2 fix of F4, the CODE fe r3 fixes, and the
CODE branch r1 and r2 fixes (sections "CODE fe r1 fixes" to "CODE branch r2 fixes"), no new finding. Scan
`bun run check:security -- --base 3a20e5205 --head HEAD` on `d6284dd7a` (after the CODE branch r3 approval and the QA report): `security-quality: PASS (653 changed files, 2 security scope(s))`.
Status: PASS

## Entry points reviewed

Entry points reviewed: 2

| Screen | Component → hook → service | Backend route | Keys |
|---|---|---|---|
| BA Hold print (Hold button, lot documents menu, decision dialog, Penyerahan) | `HoldBaButton`, `LotDocumentsMenu`, `IncomingDecisionDialog`, `use.penyerahan.ts` → `useBaHoldRender` → `incomingQueries.decisionPhotos` → `decisionPhotoLinks` | `GET /qc/incoming/:slug/decisions/:decisionSlug/defect-photos` | `qc:incoming:read` + PO category `read` (route `requirePerm`, service `assertPurchaseCategory`) |
| Cek Kualitas, photo rules | `DecisionDefectLines` → `useIncomingDecisionForm` (`decisionFormSchema`) → `useIncomingDecide` → `decide` | `POST /qc/incoming/:slug/decisions` | `qc:incoming:decide` + PO category `read` (unchanged) |

Both routes are on this branch (be track, T10 and T8). The read route calls `requirePerm(PERMISSIONS.qc.incomingRead)` and
`validate("param", ParamQCDecisionPhotosSchema)`; the service checks the PO category `read` key and scopes the decision to the
Incoming (`incoming.decision.route.ts`, `incoming.decision.service.ts` → `decisionPhotoLinks`).

## Checklist

### 1. Authorization (FS01)

- No new route, sidebar entry, `<Can>` gate, or permission key. The BA print buttons keep their gates; T13 changes only the data
  read behind `useBaHoldRender`. The decision form keeps its gates; T14 adds form checks only.
- The new read sends no key or role. The backend is the authority: a token without `qc:incoming:read` or without the PO category
  `read` key gets 403 (be route tests, F9 of CODE be r1).

### 2. Tokens and session (FS02, FA07)

- No token handling changed. The read goes through `apiFetch` with `isCurrent`. `scopedRead` drops an answer of another session,
  and the query key ends with the session scope (`qcIncomingKeys.decisionPhotos`), so no link leaks to the next user of the tab.
- `staleTime: 0` and `gcTime: 0`: a signed link is not kept in the cache after the print.

### 3. Transport and auth errors (FS07, FS08, FD03)

- The service uses `apiFetch` (FA02), parses the answer with the shared `ResponseQCDecisionPhotoLinksSchema` (`parseQCResponse`),
  and throws `ApiClientError` on a bad shape. The BA print reads with `retry: false` at its call site (CODE fe r1 F1): one read
  per print, so a refused link is not read again, and a later answer cannot print the BA.

### 4. Env and bundle (FS05)

- No `VITE_*` value added or read.

### 5. Rendering untrusted content (FS03)

- Each link must pass `isSafeFileUrl` (`https:`, or `http:` on an `http:` page). One unsafe link refuses the whole read with 502
  "Tautan foto tidak aman." (service test).
- The print builder passes each link through `renderDocumentPrintHtml`, which prints an image only for an `http(s):` source and
  escapes `src` and the caption with `escapeHtml` (`apps/web/src/lib/utils/print-report.ts:350-358`).
- The hook refuses a duplicate or a missing link: "Foto BA tidak lengkap. Muat ulang halaman, lalu cetak lagi." A BA never prints
  with a photo of another decision.
- A document with a photo part prints only when every photo loaded (CODE fe r1 F4, r2 F4). It starts with the print button off,
  and a manual print shows only the fixed note "Foto belum termuat. Tunggu sebentar, lalu cetak lagi." After the load, a photo that
  did not load (a link that answers 404) shows "Foto tidak termuat. Tutup halaman ini, lalu cetak lagi.", and the button stays off.
  The load script reads `complete` and `naturalWidth` of each `.photo img`; it adds no value from data.
- T14 shows only fixed Indonesian texts ("Foto wajib untuk Hold", "Paling banyak 5 foto per keputusan"). No
  `dangerouslySetInnerHTML`.

### 6. Redirects (FS04)

- No redirect or `next` value changed.

### 7. Errors (FS06)

- New errors show fixed messages or the backend message. No stack and no request body in the UI or in `console`.

### 8. Client trust and integrity (FF05, FS09, FS10, FS11, FS12)

- The photo rules in the form are UX only. The server runs the same shared function under the locks after the replay lookup
  (`assertDecisionPhotoRules`, BR50, BR53, L578); a direct request gets 422 (be tests AB23, AC71, AC72).
- The cap is checked again before each copied file is added, so two lines that copy at once stay at 5. The server refuses a sixth
  photo in any case.
- Idempotency (FS10, FS12): the request body and its key are unchanged by T14. `QC_HOLD_PHOTO_REQUIRED` and `QC_DEFECT_PHOTO_LIMIT`
  are post-replay codes: the server sends them only after its replay check under the locks, so the first attempt did not commit and
  the form may unlock. A structural `QC_DEFECT_PHOTO_INVALID` keeps the uncertain state with its key and body (hook tests). A page
  loaded before the change treats the codes as uncertain on a resend until a reload (README SOP "Old pages during the change").
- The URL holds only the Incoming slug and the decision slug (FS11). No personal data.

### 9. Uploads and downloads

- No upload path changed. Photos are still picked through the hidden file input behind "Tambah Foto" and copied to JPEG before the
  multipart send; the server checks size and type (S19).

### 10. Dependencies

- No package added or changed; `bun run check:audit` not needed.

## Coverage (owasp.md)

- Idempotency: not found — one `idempotency_key` per dialog open is unchanged; the two new codes unlock only as post-replay
  refusals; a structural refusal stays uncertain with the same key and body (FS10, FS12; `use.incoming-decide.test.tsx`).
- Race conditions: not found — double submit is still guarded by the outcome layer and the backend key; two photo copies at once
  stay at 5 (UI test "two lines that copy at once stay at 5"); the server refuses any sixth photo.
- N+1: not found — the BA print reads every link of its decision in one call instead of one call per photo (FD06; hook test asserts
  one read for 6 photos).
- A01 Access control / API1 / API5 / API7: not found — UI gates unchanged; the backend read checks `qc:incoming:read`, the PO
  category `read` key, and the decision scope; the browser fetches no URL from a user beyond the signed links it displays.
- A02 Misconfiguration / API8: n/a — no config, header, or env change.
- A03 Supply chain: n/a — no dependency change.
- A04 Cryptography: n/a — no token or secret handling change.
- A05 Injection: not found — every printed value is escaped; image sources must be `http(s):`; links must pass `isSafeFileUrl`.
- A06 Insecure design / API6: not found — the form rules mirror the server rules; the server stays the authority.
- A07 Authentication / API2: n/a — no session or refresh change.
- A08 Data integrity: not found — the browser sends no computed authority; photos and lines are user input checked by the server. A
  BA prints only with every photo loaded (F4).
- A09 Logging and alerting: n/a — no client logging added.
- A10 Exceptional conditions: not found — a failed or partial link read stops the print with a fixed message, without a retry
  (F1); a photo that does not load stops the print (F4); a refused save keeps the entries.
- API3 Object properties: not found — the shared response schema is strict; the UI reads `slug`, `url`, and `expires_at` only.
- API4 Resource consumption: not found — one read per print, also after a failure (`retry: false`, F1); at most 5 photos per new
  decision, 30 for an older one.
- API9 Inventory: n/a — no new frontend route.
- API10 Third-party APIs: n/a — the signed storage links are displayed, not consumed as data.

## CODE fe r1 fixes

Review record: `docs/reviews/2026-12-19-qc-ba-number-photos-code-fe-r1.md` (8 findings, all accepted). The security view of each fix:

1. F1 (FS07, API4): `use.ba-hold-print.ts` passes `retry: false` to `client.query` (L165: not in the shared factory). Test with the
   app client (`MakeQueryClient`): a 502 and then a valid answer give one read and no print.
2. F2 (FU05, DS-O04): the save gives the focus to the line message when its "Tambah Foto" is disabled
   (`[aria-invalid=true]:not(:disabled), [data-field-error]`). Presentation only; no data or permission change.
3. F3 (DS-M01): a line shows "Foto wajib untuk Hold" before the file problem. Fixed texts only; no rendered user input.
4. F4 (A08, A10): `renderDocumentPrintHtml` prints only when every `.photo img` loaded; else the fixed note. The note and its CSS are
   in a document with a photo part only, so the other prints keep their HTML. No `innerHTML` of data and no new script input.
5. F5, F6, F7: tests only (AC73 photo source, AC71 photo identity, AB26 older request shapes).
6. F8: this file, `Re-review:` holds the actual scan output.

Findings of this re-review: none. Status stays PASS.

## CODE fe r2 fixes

Review record: `docs/reviews/2026-12-19-qc-ba-number-photos-code-fe-r2.md` (4 findings, all accepted). The security view:

1. F4 (A08, A10): the print gate now covers the manual paths too. The page starts as `photo-pending` with the print button
   `disabled`, and the print CSS shows only the waiting note. The load script enables the button only after every photo loaded.
   The markup holds fixed texts only; no data reaches a script or an attribute.
2. F7: tests only (AB26 fixture files with JPEG magic bytes).
3. F9: tests only (exact focus target).
4. F10: plan Ownership only.

Findings of this re-review: none. Status stays PASS.

## CODE fe r3 fixes

Review record: `docs/reviews/2026-12-19-qc-ba-number-photos-code-fe-r3.md` (APPROVED, 2 low findings, both accepted).

1. F11 (A08): tests only. The print gate test now reads the computed display of a print view, so a deleted rule that shows the
   waiting note or hides the BA fails the test. No product code changed.
2. F12: plan Handoff only.

Findings of this re-review: none. Status stays PASS.

## CODE branch r1 fixes

Review record: `docs/reviews/2026-12-19-qc-ba-number-photos-code-branch-r1.md`, slice 2 (REVISE, 2 medium and 3 low findings, all
accepted). The security view:

1. S2-01 (A08, A10): the BA print stops on an extra link too. The decision of the BA has exactly the printed photos, so the answer,
   its link map, and the printed set must have one size.
2. S2-02 (A08, A10): a link that parses as https but has no literal `https://` (`https:/host/…`) is refused by the service with the
   predicate of the renderer (`isPrintableImage`). The print page counts its images against `data-photos`; fewer images stop the
   print. No address reaches an attribute without `escapeHtml`, and the predicate allows only http(s).
3. S2-03: focus only (FU05). S2-04: tests only. S2-05: the unsafe-link message names the next step.

Findings of this re-review: none. Status stays PASS.

## CODE branch r2 fixes

Review record: `docs/reviews/2026-12-19-qc-ba-number-photos-code-branch-r2.md` (REVISE, R2-01 high, R2-02 and R2-03 low, all accepted).

1. R2-01 (FS03, A05): the photo count in `data-photos` passes through `escapeHtml`, as every interpolated value of a print builder.
   The value was an array length, so no markup could enter; the output is the same.
2. R2-02, R2-03: tests and their evidence only.

Findings of this re-review: none. Status stays PASS.
