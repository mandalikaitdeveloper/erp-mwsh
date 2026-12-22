# Item S12f — QA final review (r1–r3)

- Reviewed: `docs/qa/2026-12-22-item-s12f.md` (BB15 AC61, BB17 AC62, WB10 BR39, Environment, Result) on head `4492cf376` plus the uncommitted report change; evidence under `/tmp/item-s12f/qa/` (not committed).
- Reviewer: `codex:gpt-6-luna` high, `cli` read-only (`codex exec -s read-only`, `CODEX_HOME=$HOME/.codex`), plan task T21.
- r1: REVISE, QF1 medium: the sweep claim "no permission error on every GET route" was not proven for routes that answered 404 with placeholder path values. Accepted: sweep round 2 with real path and query values (177 × 200); the 69 routes that clone data cannot reach are listed by reason, with `frozen-legacy-tables.arch.test.ts` as their proof (QA finding Q3, lesson L622).
- r2: REVISE, QF2 medium: the BB15 counts did not reconcile with `sweep-result.json`. Accepted: BB15 now lists all statuses (sum 252) and splits them into reached and not reached.
- r3: **APPROVED**, no findings.

## Reviewer reply r1

Verdict: REVISE  
Summary: **[Certain]** BB17 dan kedua hasil gate didukung oleh bukti yang diperiksa. BB15/WB10 belum membuktikan perilaku izin untuk seluruh GET route: sapuan memakai fallback ID, dan 53 respons 404 tidak menunjukkan bahwa handler mencapai pembacaan tabel.

Findings:
- id: QF1
  severity: medium
  path: /tmp/item-s12f/qa/sweep.ts; /tmp/item-s12f/qa/sweep-result.json
  evidence: `sweep.ts` memakai `FALLBACK` saat parameter route tidak dapat diresolusi (baris 7, 35–36). Hasil mencatat 53 respons 404; empat route status impor memakai fallback UUID, termasuk `/api/app/item/fg/import/status/...` (hasil JSON baris 223–225). Maka klaim BB15 bahwa sapuan membuktikan “no permission error” pada setiap GET belum terbukti untuk route yang 404 sebelum membaca data.
  fix: Catat 404 secara terpisah dan buktikan route tersebut tidak membaca tabel beku, atau sediakan ID data valid agar pemeriksaan izin benar-benar mencapai pembacaan. Sesuaikan klaim BB15/WB10 dengan cakupan yang terbukti.
## Reviewer reply r2

Verdict: REVISE
Summary: [Certain] BB15’s response counts do not match the sweep evidence. The mismatch leaves the revised sweep claim unverified.

Findings:
- id: QF2
  severity: medium
  path: docs/qa/2026-12-22-item-s12f.md (BB15)
  evidence: The report says 400 ×6, 422 ×5, and 404 ×6. `/tmp/item-s12f/qa/sweep-result.json` counts are 400 ×6, 422 ×8, and 404 ×55. The report also groups 25 job routes, 9 attachment routes, and 18 empty-source detail routes; those 52 routes do not reconcile with the 69 non-200 responses.
  fix: Reconcile BB15’s route categories and status counts against `sweep-result.json`; explain the remaining responses and cite supporting evidence.
## Reviewer reply r3

Verdict: APPROVED  
Summary: QF1 is addressed by separating runtime-tested routes from the 69 routes the clone could not reach and naming the source check for those paths. QF2 is reconciled: `apply.log` has 95 `OK` control totals, and both gate reports show 0 GAP.

Findings:
- None