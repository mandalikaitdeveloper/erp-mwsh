# CODE review r1 — item issuance mode, track be (with the contract lock)

Reviewed SHA: b67e9d1eb (diff 62606960f..b67e9d1eb, 21 files) · Reviewer: codex:gpt-6-luna, effort medium, 5 parallel slices (Orca workers in a detached review worktree; slice b1 on the cli row after two incomplete Orca runs, L343) · Builder: claude:sonnet

Verdict: APPROVED — b2, b3, b5 APPROVED; b1 APPROVED on the cli rerun; b4 F1 rejected with evidence. No high or medium finding open.

## Slice b1-service-gate

  - apps/api/src/modules/application/item/issuance/issuance.service.ts
  - apps/api/src/modules/application/item/issuance/issuance-report.shared.ts
  - apps/api/src/modules/application/item/issuance/internal/rm-issuance-mode.shared.ts
  - apps/api/src/test/item/issuance/issuance.service.test.ts
  - apps/api/src/test/item/issuance/issuance-report.test.ts


### Orca run 1 (ctx_42838450e277, incomplete)

Verdict: REVISE (incomplete review, rerun)
Findings:
- id: F1
  severity: medium
  rule: BR3
  path: apps/api/src/modules/application/item/issuance/issuance-report.shared.ts:202
  evidence: Removing eligibleClause(type) makes the RM report include every live item, including non-Others.
  fix: Make the report eligibility match README BR1-BR6.
  disposition: rejected. README BR1 (docs/modules/item/issuance-mode/README.md, Business rules): "With FG Forecast inactive, RM item issuance lists, rekap, report, CSV export, picker, entry, and import template include every live RM item; is_others has no effect." The removal is the requirement; issuance-report.test.ts covers it (T7).
Coverage (reviewer): diff of the report and service only; docs, rules, and checklists not read.
Limitations (reviewer): review incomplete; command output truncated.

### Orca run 2 (ctx_de3bedafbb59): BLOCKED — stopped before reading the slice files

### cli run (codex exec -s read-only, gpt-6-luna medium)

Verdict: APPROVED  
Summary: [Certain] Tidak ditemukan temuan high atau medium pada lima file slice ini. Eligibility RM mengikuti BR1; gate tulis RM pada save dan lock memakai pre-check mode serta `FOR SHARE` sebagai pernyataan pertama transaksi.

Findings:
- Tidak ada temuan.

Coverage: `issuance.service.ts`, `issuance-report.shared.ts`, `internal/rm-issuance-mode.shared.ts`, `issuance.service.test.ts`, `issuance-report.test.ts`; BR1–BR3, jalur eligibility/report/save/lock, FG tetap tanpa gate, D09, D12–D14, S01, S11, A02, A08; kebijakan tes; checklist backend-code-review, backend-security-review, backend-auth, backend-jobs; evidence keamanan dan tugas T7–T11. OWASP: Idempotency — tidak ditemukan; slice tidak mengubah posting stok, uang, atau dokumen; Race conditions — tidak ditemukan pada save/lock, gate `FOR SHARE` menjadi pernyataan pertama transaksi; N+1 — tidak ditemukan, review tangan atas list, rekap, report; A01 Access control / API1 / API5 / API7 — tidak ditemukan; route tidak berubah pada slice; API7 n/a, tidak ada URL eksternal; isolasi tenant n/a (S09); A02 Misconfiguration / API8 — tidak ditemukan pada file slice; A03 Supply chain — tidak ditemukan, tidak ada dependensi berubah; A04 Cryptography — n/a, tidak menyentuh kredensial atau kriptografi; A05 Injection — tidak ditemukan, SQL bertag dan kolom sort memakai map kode; A06 Insecure design / API6 — tidak ditemukan pada slice; A07 Authentication / API2 — n/a, autentikasi tidak berubah; A08 Data integrity — tidak ditemukan pada slice; A09 Logging and alerting — tidak ditemukan pada slice; A10 Exceptional conditions — tidak ditemukan pada helper gate; API3 Object properties — tidak ditemukan, kontrak tidak berubah di slice; API4 Resource consumption — tidak ditemukan pada jalur yang diperiksa; API9 Inventory — n/a, tidak ada route berubah; API10 Third-party APIs — n/a, tidak ada panggilan pihak ketiga.  
Limitations: Tes dan gate tidak dijalankan sesuai instruksi. Review dibatasi pada slice ini; implementasi worker, route, serta tugas slice lain tidak dinilai kecuali konteksnya dibutuhkan.
## Slice b2-mode-tests

  - apps/api/src/test/item/issuance/issuance-mode.service.test.ts
  - apps/api/src/test/item/issuance/issuance-mode.routes.test.ts
  - apps/api/src/test/item/issuance/issuance-mode.fixture.ts
  - apps/api/src/test/item/issuance/issuance.routes.test.ts


Verdict: APPROVED
Summary: Slice tests cover the RM issuance gate, FG behavior, and held-lock ordering cases. No high or medium finding in the four files.
Findings:
- None
Coverage: AGENTS.md, issuance-mode docs, backend rules, testing policy, backend checklists; all four slice files in full.
Limitations: OWASP block not completed row by row; no tests run.

## Slice b3-import-preview

  - apps/api/src/modules/application/item/issuance/import/import.service.ts
  - apps/api/src/modules/application/item/issuance/import/bulk/bulk.upsert.ts
  - apps/api/src/test/item/issuance/import/import.routes.test.ts
  - apps/api/src/test/item/issuance/import/import.template.test.ts
  - apps/api/src/test/item/issuance/import/import.bulk.test.ts


Verdict: APPROVED
Summary: Slice b3 reviewed at b67e9d1eb with no findings. The RM Others eligibility removal is consistent with the updated issuance behavior.
Findings:
- None
Coverage: AGENTS.md, module docs, rules, policy, import service, batch upsert, three tests; lock order, batch shape, idempotency, status/worker semantics, route auth tests, OWASP mappings.
Limitations: no tests run.

## Slice b4-worker-contract

  - apps/api/src/modules/application/item/issuance/import/queue/issuance-import.worker.ts
  - apps/api/src/test/item/issuance/import/import.worker.test.ts
  - packages/shared/src/item/issuance/import/import.schema.ts
  - packages/shared/src/item/issuance/import/import.schema.test.ts


Verdict: REVISE
Summary: RM import progress writes a status that omits accumulated counters and warnings.
Findings:
- id: F1
  severity: medium
  rule: J04
  path: apps/api/src/modules/application/item/issuance/import/queue/issuance-import.worker.ts:121
  evidence: On each scheduled RM progress update, it writes { ...emptyStatus(...), processed }, resetting written, unchanged, skipped_locked, failed, and warnings.
  fix: Persist a progress snapshot that retains the current counters and warnings while the transaction is running.
  disposition: rejected. The approved design says so: docs/modules/item/issuance-mode/flow.md:65-66 (RM import worker step 3) "During the transaction the status shows `processed` only; the result counts (written, unchanged, skipped_locked, failed) and the warnings go to the status after the commit." Counts of an uncommitted transaction can roll back; showing them would report writes that never happen. The worker comment (issuance-import.worker.ts:116-117) and the T9 worker tests follow it. J04 governs job payloads, not status content.
Coverage: four slice files and diffs; README, ui, api, flow; plan; rules; testing policy; worker gate/transaction/idempotency/lock semantics.
Limitations: no tests run.

## Slice b5-role

  - apps/api/src/modules/application/rbac/role/role.service.ts
  - apps/api/src/test/rbac/role.service.test.ts


Verdict: APPROVED
Summary: [Certain] The new prefix handling preserves stored item RM Issuance keys while FG Forecast is active and allows submitted keys while inactive.
Findings:
- None
Coverage: role.service.ts and role.service.test.ts in full; README, ui, api, flow; plan T4, T7-T11; backend rules and checklists.
Limitations: no tests run; route/controller outside this slice.

Candidate lessons: an Orca reviewer that reads many docs first can stop before the slice files; put the business rules and the slice diff first in the reading order (b1 runs 1-2).
