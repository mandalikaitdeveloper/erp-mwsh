# CODE review, whole branch, round 1: QC automatic SJ number

Reviewed commit: `cea6550cc` (diff `origin/main...cea6550cc`, `origin/main` = `0369fc96a`) · Reviewer: Antigravity, `gemini-4-neon-high` (Orca), the roster fallback after the usage limit of Codex · Date: 2026-12-23

Verdict: APPROVED
Summary: [Certain] The integrated branch hotfix/qc-auto-sj-number at cea6550cc satisfies BR63-BR71, AC89-AC101, AB32-AB36, I22-I23, and the unseen BE r3, FE r2, and origin/main focus-merge deltas with no high or medium defect. The migration is safe on old rows, backend and frontend contracts align across all error codes and optional lots callers, and three low-severity polish items remain.
Findings:
- id: C1
  severity: low
  rule: DS-M06, FF06
  path: apps/web/src/features/qc/incoming/components/receive-documents.tsx:100
  evidence: [Certain] Unchecking "Tidak ada nomor SJ" runs form.clearErrors(["sj_number", "sj_date", "sj_files"]) without clearing "internal_batch_number" (same in incoming-receive-dialog.tsx:148 when a stored SJ number arrives from the server). If the user submits with an empty Nomor internal (or gets QC_INTERNAL_BATCH_TAKEN), unchecks "Tidak ada nomor SJ", and checks "Tidak ada nomor SJ" again (or checks "Tidak ada batch"), suggestion.fill calls form.setValue("internal_batch_number", number) without clearing errors, so the remounted input displays a valid suggested number with aria-invalid="true" and the stale red error "Nomor internal wajib diisi" (or taken-number error).
  fix: Include "internal_batch_number" in form.clearErrors when unchecking "Tidak ada nomor SJ" (when no other mark keeps Nomor internal mounted) and in incoming-receive-dialog.tsx:148 when a stored SJ clears sj_number_absent.
  disposition: accepted; FE fix dispatch, then a delta review
- id: C2
  severity: low
  rule: API9, module-documentation
  path: apps/api/docs/postman/erp-flamboyan.postman_collection.json:20108
  evidence: [Certain] The new example "400 QC_SJ_NUMBER_INTERNAL (the real number equals the internal number)" copies the pre-2026-12-21 endpoint description into originalRequest.description ("changes only the supplier batch of open lots... A quantity, box line, item, or Surat Jalan field answers 422 (AB16)"), contradicting its own sj-only request body at line 20111 and the updated parent request description at line 19951.
  fix: Update originalRequest.description in the 400 QC_SJ_NUMBER_INTERNAL example to match the parent description (or omit the stale override as the 400 QC_INTERNAL_BATCH_TAKEN example does).
  disposition: accepted; fixed by ARC in the commit of this record
- id: C3
  severity: low
  rule: module-documentation
  path: docs/modules/qc/final-decision/data.md:116
  evidence: [Certain] Migration #9 still uses the placeholder `<ts>_qc_internal_sj` instead of the committed folder `20261222230000_qc_internal_sj`, and the top Status/Plans headers of docs/modules/qc/final-decision/{README,api,data,ui}.md (README.md:3,6; api.md:3-5; data.md:3; ui.md:3) omit the 2026-12-22 change even though each 2026-12-22 section body is marked implemented.
  fix: Replace `<ts>_qc_internal_sj` with `20261222230000_qc_internal_sj` in data.md:116 and add the 2026-12-22 implemented entry to the top Status headers (and Plans in README.md:6).
  disposition: accepted; fixed by ARC in the commit of this record
Coverage: Checked HEAD cea6550cc, the full diff origin/main...cea6550cc (93 files excluding docs/reviews and docs/plans), both security records (be-security.md, fe-security.md), prior review rounds (be r1-r3, fe r1-r2) to avoid repeating closed or accepted items, and the dated 2026-12-22 design and plan. Specifically verified: (1) unseen BE delta df98d8af3..23fe06c94 (receiveActivity 3-tier fallback max 247<=255 chars and supplierBatchActivity 4-tier fallback exact fit 255 at 27-char target with 100 lots and 188<=255 at 100-char target, tests, and A09 evidence); (2) unseen FE delta 867348324..2353745dc (DatePickerForm React.useId errorId and two-form test; dateTouchField 44 px clear target and 48 px right padding on max-sm); (3) origin/main merge 0369fc96a in incoming-receive-dialog.tsx (a26962638) and 4 new focus tests (14d5c1fb5) with useFocusFirstError, previewHeld, and onInvalid; (4) BE-FE seams across POST /receive and PATCH /supplier-batches request bodies, all error codes/paths, post-replay code lists, sj_number_internal and timeline[].sj_change reads/formatters/prints, and all repository callers of optional lots; (5) migration 20261222230000_qc_internal_sj on existing rows (metadata-only NOT NULL DEFAULT false, CHECK I22 valid for all old rows under ACCESS EXCLUSIVE scan matching repo precedent, trigger I23 WHEN clause + I17 regex + status guards, zero dropped indexes); (6) module docs, PRD, Postman examples, and lessons L610 and L611.
### Coverage (owasp.md)
- Idempotency: not found; checked receive and supplier-batch request hashes (additive sj_number_absent and sj keys, S11), locked replay lookups before guards, single final storeResult, and FE FS10/FS12 attempt retention with SUPPLIER_BATCH_POST_REPLAY_CODES and RECEIVE_POST_REPLAY_CODES.
- Race conditions: not found; checked lock ordering (PO -> shipment -> Incoming -> advisory lock on receive; Incoming -> lots on batch/SJ change), AB33/AB35 concurrent tests, and DB trigger qc_incomings_sj_guard + CHECK qc_incomings_internal_sj_check (D12-D14).
- N+1: not found; checked all 4 BE readers add sj_number_internal to existing selects (D09), N4-accepted conditional withSjChanges single lookup, statement-count tests in incoming.internal-sj.read.test.ts, and exact apiFetch call assertions in FE tests (FD06, FQ07).
- A01 Access control / API1 / API5 / API7: not found; checked requirePerm(qc:incoming:receive) and PO category read+receive checks on both routes, AB36 401/403 tests, FE useReceiveAllowed gating, and no outbound URL fetch. Tenant isolation n/a (S09).
- A02 Misconfiguration / API8: not found; checked body limits (multipartFilesBodyLimit, RECEIVE_MAX_PAYLOAD_BYTES, incomingBodyLimit) retained and no CORS, header, or VITE_* env changes.
- A03 Supply chain: n/a, no dependency or lockfile changes.
- A04 Cryptography: n/a, no token, secret, cookie, or Web Storage changes.
- A05 Injection: not found; checked no new raw SQL, static PL/pgSQL trigger without dynamic SQL or SECURITY DEFINER, withoutControlChars across incoming.controller.ts, React text rendering, and escapeHtml in print builders (FS03).
- A06 Insecure design / API6: not found beyond accepted BE-SEC-01 (low, BR68/BR71 user decision); checked server-computed SJ number/date on marked receive, AB32/AB34 refusals, and client never deriving sj_number_internal from text equality.
- A07 Authentication / API2: n/a, no changes to auth, tokens, or sessions.
- A08 Data integrity: not found; checked I22 CHECK and I23 trigger on old/empty/padded/cancelled/replaced rows, transactional atomicity of combined sj+lots writes (AC101), and immutable history event QC_SJ_NUMBER.
- A09 Logging and alerting: not found; checked receiveActivity and supplierBatchActivity never clip up to 100-char act-as emails, preserve label and lot count, sanitize control chars, and skip replay logs; no console.* added; alerting has no repo rule.
- A10 Exceptional conditions: not found; checked AppError codes/paths on BE, fail-safe mutation outcome handling on FE (saved-but-stale notice, generic 422 stays uncertain), and S3 cleanup on receive service refusal.
- API3 Object properties: not found; checked strict schemas (RequestQCIncomingSchema, QCSupplierBatchSjInputSchema, RequestQCIncomingSupplierBatchSchema), no client-set sj_number_internal, and additive DTO fields only.
- API4 Resource consumption: not found; checked 1-100 char bounds, NUL rejection, 200-lot and 100-item caps, 128 KiB payload limit, and bounded single-event timeline payload read.
- API9 Inventory: found C2 (low, stale originalRequest.description on Postman example); no new endpoint added.
- API10 Third-party APIs: n/a, no third-party API changes.
Limitations: Read-only static review per task instructions; no tests, builds, typechecks, convention/arch/security gates, or browser/screen-reader checks were executed, and node_modules is absent in this review worktree so react-hook-form internals and runtime test passes rely on static code inspection and the author-reported verification evidence.
