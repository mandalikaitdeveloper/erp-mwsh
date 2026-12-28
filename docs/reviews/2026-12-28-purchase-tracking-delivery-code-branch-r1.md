# CODE review r1 (whole branch) — purchase-tracking-delivery

- Reviewed commit: `39134b1e6f` (diff `dd81b1b4e2..39134b1e6f`)
- Reviewer: Codex CLI `codex exec -s read-only`, model gpt-6-luna, effort high (detached review worktree, slices in parallel)
- Author: claude:sonnet (Orca workers), merges by the orchestrator

## Reply — pu4-branch-c1-s1b

Verdict: APPROVED

Summary: **[Certain]** Builder output fields align for persisted date inputs, and the ETA writers match the migration and read paths. **[Likely]** The merged service retains its functions and route registrations match the documented endpoints and contracts.

Findings:
- None.

Coverage: Diff dan implementasi file fokus, schema Prisma, migrasi, blok ETA, import serta deklarasi fungsi di service, controller, route, dan `docs/modules/purchase/tracking-simplify/api.md`. Tes tidak dijalankan. `team:whoami` gagal karena `origin/staging` tidak terjangkau, sehingga posisi tim tidak dapat diverifikasi.

## Reply — pu4-branch-c1-s2

Verdict: REVISE  
Summary: [Certain] The ETA detail can show a false explanation to read-only users because `can_revise` is also false when they lack the write permission. No tests or gates were run, as requested.

Findings:
- id: pu4-branch-c1-s2-F1
  severity: low
  rule: DS-W03
  path: apps/web/src/features/purchase/tracking/components/tracking-eta-section.tsx:35-36
  evidence: `allShipped` is defined as `!eta.can_revise && OPEN_STATUSES.includes(status)`, but the API sets `can_revise` false both when the PO has no unshipped quantity and when the actor lacks the tracking write key. A read-only user viewing an open PO with unshipped quantity can therefore see “ETA PO tidak dapat diubah: semua kuantitas sudah dikirim.”
  fix: Base the message on the actual unshipped quantity, or provide a distinct server field for the all-shipped condition.

Coverage:
- Idempotency: not found: reviewed the ETA replay path and the attachment upload replay path; no issue found in those paths.
- Race conditions: not found: reviewed the ETA PO lock and version guard, plus attachment owner locking and version checks; no issue found in those paths.
- N+1: not found: reviewed the monitor statement and detail read; no per-row query or API call found in the checked paths.
- A01 Access control / API1 / API5 / API7: not found: checked the ETA write permission calculation and attachment owner authorization; no new user-supplied URL found in the checked files. Tenant isolation: n/a (S09).
- A02 Misconfiguration / API8: n/a: no configuration or security-header changes in the reviewed focus.
- A03 Supply chain: n/a: no dependency changes in the reviewed focus.
- A04 Cryptography: n/a: no cryptographic or credential handling changes in the reviewed focus.
- A05 Injection: not found: checked the monitor and ETA history SQL snippets; they use tagged Prisma SQL and static identifiers.
- A06 Insecure design / API6: not found: checked ETA eligibility and server-computed revision handling; no issue found in the reviewed paths.
- A07 Authentication / API2: n/a: no authentication or credential flow changes in the reviewed focus.
- A08 Data integrity: not found: checked ETA revision recording and attachment transaction/audit handling; no issue found in the reviewed paths.
- A09 Logging and alerting: not found: checked attachment audit writes; no alerting change was present in the reviewed focus.
- A10 Exceptional conditions: not found: checked attachment cleanup and ETA error paths; no issue found in the reviewed paths.
- API3 Object properties: not found: the reviewed UI consumes typed response fields; no client-set owner, status, or price found.
- API4 Resource consumption: not found: checked ETA history paging and the monitor’s single-statement read; no unbounded behavior found in those paths.
- API9 Inventory: n/a: no public route or integration inventory change reviewed.
- API10 Third-party APIs: not found: checked attachment S3 upload cleanup; no changed third-party response parsing path found.

Limitations: I reviewed the requested focus files and selected ETA integration code, plus the plan entries and module API references surfaced during inspection. I did not open every listed changed file or the saved diff in full, so this is not a complete whole-branch review.

## Reply — pu4-branch-c1-s3b

Verdict: APPROVED  
Summary: [Certain] Bidang dan enum yang dipakai daftar, kartu, status, dan tindakan cocok dengan kontrak `@erp/shared`; saya tidak menemukan sisa field lama pada tampilan PO terbuka. [Certain] Form, dokumen, dan kartu konsisten dengan aturan Packing List, termasuk pill `PL Belum Ada` untuk shipment lama yang mengirim `missing_packing_list`.  
Findings:
- None.  
Coverage: Membaca kesepuluh file fokus beserta diff terhadap `dd81b1b4e2`, lalu memeriksa referensi `README`, `api.md`, `ui.md`, catatan merge N2 dan ledger, serta tipe kontrak terkait di `@erp/shared`. Tidak menjalankan tes.

## Reply — pu4-branch-c1-s4

Verdict: APPROVED  
Summary: [Certain] I found no open high or medium findings in the reviewed contract and ETA implementation. The ETA detail and history builders duplicate some calculations; the reviewed integration evidence reports a test comparing `can_revise`.

Findings:
- None.

Coverage: Reviewed the required repository guidance and product context, tracking-simplify module docs, full plan including ownership and ledger context, focus files, applicable backend and frontend rules, review checklists, testing policy, and the saved diff. Integrity and OWASP coverage:

- Idempotency: not found; checked the ETA request contract and form conversion.
- Race conditions: not found; checked the ETA builder inputs and the documented integration test for revision eligibility.
- N+1: not found; checked the ETA history query and its bounded page/count reads.
- A01 Access control / API1 / API5 / API7: not found; checked the applicable rules and reviewed route evidence.
- A02 Misconfiguration / API8: n/a; no security configuration changes in the focus scope.
- A03 Supply chain: n/a; no dependency changes in the focus scope.
- A04 Cryptography: n/a; no credential or cryptographic changes in the focus scope.
- A05 Injection: not found; checked reviewed SQL uses tagged Prisma templates and no user-controlled identifiers.
- A06 Insecure design / API6: not found; checked the ETA form and shared contract behavior.
- A07 Authentication / API2: n/a; no authentication implementation changes in the focus scope.
- A08 Data integrity: not found; checked ETA history and version semantics.
- A09 Logging and alerting: not found; checked the reviewed mutation and activity-log requirements.
- A10 Exceptional conditions: not found; checked reviewed validation and error-mapping rules.
- API3 Object properties: not found; checked shared request and response schemas.
- API4 Resource consumption: not found; checked request bounds and paginated history contract.
- API9 Inventory: n/a; no route inventory changes in the focus scope.
- API10 Third-party APIs: n/a; no third-party response handling changes in the focus scope.

Limitations: I did not run tests or gates, as instructed.

## Dispositions

- Slice 4: APPROVED, 0 findings.
- Slice 2: one low, accepted: pu4-branch-c1-s2-F1 (DS-W03), the all-shipped ETA message showed to a read-only actor. Fixed in cbf85fbf62 (message needs the tracking write key; two UI cases, RED then GREEN; orchestrator rerun tracking-detail 103 pass). Lows only, no new round.
- Slices 1 and 3: no verdict (scope too wide for one run). Replaced by narrow cross-track slices s1b (backend core: both ETA builders give the same fields, merged service intact, writers match the migration, routes match api.md) and s3b (frontend list, cards, shipment card, Packing List rule): both APPROVED, 0 findings.
- check:security after the fix: the fe-list evidence lacked its Findings summary line; the orchestrator added it (format only). Result: security-quality PASS (158 changed files, 2 scopes).
Whole-branch CODE review APPROVED.
