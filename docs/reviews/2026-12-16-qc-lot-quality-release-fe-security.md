# Security review: fe track of the QC lot quality and release plan (T27–T36, T49)

Date: 2026-12-16
Branch: feature/qc-lot-inspection
Plan: docs/plans/2026-12-16-qc-lot-quality-release.md
Position: FE
Checkpoint: T38

Scope: apps/web (apps/web/src/features/qc/incoming decision, HOLD, documents, prints; apps/web/src/features/qc/penyerahan; apps/web/src/features/qc/attachment; apps/web/src/features/purchase/po reject follow-up photos; apps/web/src/features/forecast/rm hint; apps/web/src/app/(application)/qc/penyerahan; sidebar and permission scopes)
Skill: frontend-security-review
Findings: none in the first walk. Severity count: High 0, Medium 0, Low 0.
Remediation: the CODE review round 1 found FS10 and FS12 gaps that this walk missed; all are fixed (see "Second walk").
Re-review: `bun run check:security` on the merge base with `origin/main` (result in the plan ledger, row T38).
Status: PASS

## Scope of the walk

| Entry point | Hook → service | Backend route | Keys |
|---|---|---|---|
| Keputusan Kualitas | `useIncomingDecide` → `incoming-decision.service.ts` `decide` | `POST /qc/incoming/:slug/decisions` | `qc:incoming:decide` + category `read` |
| Foto cacat (Incoming) | `useDefectPhotoLink` → `defectPhotoLink` | `GET /qc/incoming/:slug/defect-photos/:photoSlug` | `qc:incoming:read` + category `read` |
| Foto cacat (PO detail) | `useRejectPhotoLink` → `po.service.ts` `rejectFollowupPhotoLink` | `GET /purchase/po/:slug/reject-followups/photos/:photoSlug` | PO read + category `read` |
| Unggah BA, Hapus BA | `useIncomingBaUpload`, `usePenyerahanBaUpload`, `useAttachmentDelete` with `DECISION` | `POST` and `DELETE /qc/attachment/DECISION/:slug…` | `qc:incoming:decide` + category `read` |
| Penyerahan lists and detail | `usePenyerahanLots`, `usePenyerahanList`, `usePenyerahanDetail` | `GET /qc/penyerahan…` | `qc:penyerahan:read`; the server filters the category |
| Serahkan | `usePenyerahanCreate` → `create` | `POST /qc/penyerahan` | `qc:penyerahan:submit` + category `read` |
| Batalkan Penyerahan | `usePenyerahanReverse` → `reverse` | `POST /qc/penyerahan/:slug/reverse` | `qc:penyerahan:reverse` + category `read` |
| Prints (SPK, BA, Laporan Kualitas, Label QC) | `useActionLotPrint`, `useCanPrintLot` | the Incoming detail that the page has already | `qc:incoming:read` + category `read` |

Both routes of `Penyerahan` have the guard `requirePermission`, the menu item has `perm`, and each write control checks its key.
No dependency and no `VITE_*` value is new.

### Coverage (owasp.md)

- Idempotency: not found. A decision and a `Penyerahan` keep one key and one body per attempt, owned by the page (FS10, FS12). The photos belong to the body of the attempt. So do a BA upload, a reversal, and the create and return of a Goods Issue.
- Race conditions: not found. The body holds the versions of the lots. While a save is uncertain, the menu "Dokumen" offers no upload, and the other writes of the Incoming wait.
- N+1: not found in the lists. After a refusal "Data lot berubah", the dialog "Serahkan" reads all its lots in one request (`lots`, at most 50).
- A01 Access control / API1 / API5: not found. Without the category key the names of photos and files are text. The server stays the boundary.
- A02 Misconfiguration / API8: n/a, no change of env or headers.
- A03 Supply chain: n/a, no dependency changed.
- A04 Cryptography: n/a.
- A05 Injection: not found. No `dangerouslySetInnerHTML`. Each print passes every value through `escapeHtml`; tests print a script tag as a reason, a batch, and a supplier name.
- A06 Insecure design / API6: not found. A count at or above Re offers only HOLD, and the server asks for it too.
- A07 Authentication / API2: not found. No token storage changed. A queued save is not sent for another account.
- A08 Data integrity: not found. The form sends no recommendation, warehouse, FG, BA number, or status (FS09).
- A09 Logging and alerting: n/a. No `console` call.
- A10 Exceptional conditions: not found. A lost answer is an unknown result (DS-M07). A failed refresh after a save says so.
- API3 Object properties: not found. The photo copy drops the place data of the phone, because the canvas keeps only the pixels.
- API4 Resource consumption: not found. The form stops at the limits of the shared schemas. A label print has at most 1.000 pages.
- API7 SSRF: not found. A file link opens only with `https:`, or with `http:` on a local `http:` page (`lib/file-url.ts`).
- API9 Inventory, API10 Third-party APIs: n/a.

## Element rows of this slice (L230)

Each row of both `ui.md` files that belongs to this plan has its component and its key: Incoming detail, Keputusan Kualitas, HOLD, Unggah BA,
Foto cacat, Goods Issue, PO reject follow-up, Penyerahan with both tabs, Serahkan, detail, Cetak Label QC, and the hint of "Di QC".

- The Incoming list keeps "Menunggu keputusan QC" under "Dalam QC". That sum also holds lots on HOLD, so "Belum diputuskan" would be wrong there.

## Second walk, after T37 and the CODE review round 1

- FS10, FS12: `useQCCommand` keeps the key, the payload, the files, the versions, and the session of a save without an answer, also after
  the dialog closes. A resend of another account is not sent, also when the request waited offline.
- FS12: only a refusal that the server gives after its replay check ends the uncertainty. `VALIDATION_ERROR` and 429 do not.
- FS12: while one save of an Incoming is uncertain, its other writes are closed: count, decision, BA, Goods Issue, attachments, corrections.
- Known deviation: settlement and reversal of a Goods Issue, and the delete of an attachment, still use the old path (`docs/DESIGN.md`, DS-M07).
- The visual check of T37 is done (plan ledger).
