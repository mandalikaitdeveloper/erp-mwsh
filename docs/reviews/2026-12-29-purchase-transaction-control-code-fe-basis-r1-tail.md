# CODE review r1 tail — purchase transaction control, fe basis

- Reviewed commit: `9b05ef0511`
- Why: the r1 readers of c1-s1 and c1-s2 stopped at diff lines 620 of 1148 and 610 of 1071 (log audit, L004), so their APPROVED covered only part of the diff. The tail slices read the rest; each log covers every line.
- Verdict: c1-s1t APPROVED; c1-s2t REVISE (F1 medium, accepted, fixed on fe-approval-doc in `d8e7580f3b`, closed by the fe-approval-doc delta review r2)

## c1-s1t

Verdict: APPROVED  
Summary: [Certain] Tidak ada temuan terbuka berseverity medium atau high pada T17 dan T20. Wording, kontrak enum, escaping print, serta tes untuk klausul AC yang ditinjau selaras.

Findings:
- Tidak ada.

Coverage: AGENTS.md (skim); `.agents/prompt-review.md`; rentang diff `/tmp/purchase-revision/PU3/review/c1-s1t.diff` 1–200, 201–400, dan 401–529; task plan T17 dan T20 dibaca utuh; seluruh README.md, ui.md, api.md, data.md, dan flow.md modul purchase/transaction-control; docs/DESIGN.md; seluruh file implementasi dan tes yang disentuh dalam slice; kontrak notifikasi dan revision serta enum yang relevan. Dicek wording blocker, history, timeline, bell, recommendation result; kecocokan enum dan label; setiap interpolasi dinamis pada print; tes AC; serta skenario idempotency, double submit, dan stale data untuk scope slice.

Limitations: Tidak menjalankan tes atau gate sesuai instruksi. Rute backend belum tergabung, sehingga integrasi frontend–backend belum dapat diverifikasi.

## c1-s2t

Verdict: REVISE  
Summary: [Certain] T19’s multipart submit test does not assert the exact service call or verify all submitted text values. That leaves a required FQ07 check incomplete.

Findings:
- id: c1-s2t-F1
  severity: medium
  rule: FQ07
  path: apps/web/src/test/purchase/po/po.service.test.ts:665
  evidence: The multipart submit test checks the path, selected options, FormData keys, file, and policy revision, but does not assert the full `apiFetchMock.mock.calls` list or the `expected_version` and `idempotency_key` values. FQ07 requires exact service-call assertions for mutations.
  fix: Assert the complete `apiFetchMock.mock.calls` value, including method, outcome options, and each FormData part’s value.

Coverage: Read AGENTS.md and `.agents/prompt-review.md`; CODE guidance in `.agents/skills/frontend-code-review/`, `.agents/skills/frontend-security-review/`, `.agents/skills/frontend-dev-flow/references/rules.md`, and `docs/DESIGN.md`. Read the full target diff in ranges 1–160, 161–320, and 321–462. Read plan rows T18, T19, and T21; module docs `README.md`, `ui.md`, `api.md`, `data.md`, and `flow.md`; inspected FileDropzone, term-document wrapper, command key, PO service, command hook, query factory, outcome hook, tracking callers, and multipart transport. Checked multipart headers, file validation and preview cleanup, accessibility and DS-N rules, key and retry behavior, query keys, `revision_outcome`, and security evidence.

Limitations: Backend routes are not merged, so route-side permission and validation behavior remains pending merge verification. I did not run tests or gates, as requested.

## Dispositions

- c1-s2t-F1 (medium, FQ07): accepted; fixed in `d8e7580f3b` on fe-approval-doc (basis owner).
