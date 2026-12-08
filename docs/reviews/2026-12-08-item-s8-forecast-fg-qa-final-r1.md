# QA final review r1 — item S8 Forecast FG on items

Reviewed commit: 5ff9d723d
Reviewer: Codex gpt-6-luna, effort medium, cli row `codex exec -s read-only`
Review worktree `git status` before and after: clean

## Reply

Verdict: REVISE

Summary: **[Certain]** QA report belum memenuhi syarat hasil PASS: BB7 untuk AC5 berstatus NOT TESTED, tetapi checklist menyatakan semua BB PASS. **[Certain]** Coverage dan sign-off juga tidak lengkap untuk commit yang ditinjau.

Findings:

- id: F1
  severity: medium
  rule: `docs/qa/README.md` — Black box testing; Findings and result
  path: `docs/qa/2026-12-08-item-s8-forecast-fg.md:17`
  evidence: BB7 berstatus `NOT TESTED` dan BB58 hanya menyebut automated test sebagai bukti alternatif. Namun bagian Sign-off mencentang “Every BB and WB row is PASS” dan report menyatakan `Result: PASS`. QA README mensyaratkan setiap BB PASS untuk hasil PASS.
  fix: Ubah BB7 agar merujuk bukti yang benar-benar menguji AC5 dan menyatakan PASS, atau tandai FAIL/PENDING sesuai aturan; selaraskan hasil dan checklist.

- id: F2
  severity: medium
  rule: `docs/qa/README.md` — Black box testing
  path: `docs/qa/2026-12-08-item-s8-forecast-fg.md:17`
  evidence: BB1 masih berisi placeholder (`AC`, “request”, “expected”, “actual”, “result”) dan tidak membuktikan AC mana pun. Target menyebut AC20b sebagai satu-satunya AC yang sengaja dijatuhkan.
  fix: Hapus placeholder BB1 atau lengkapi dengan kasus AC, langkah, hasil, dan bukti.

- id: F3
  severity: medium
  rule: `docs/qa/README.md` — tiap BB harus punya bukti; sign-off head
  path: `docs/qa/2026-12-08-item-s8-forecast-fg.md:8`
  evidence: Banyak bukti BB mengarah ke `/tmp/item-s8-forecast-fg/qa/...`, sedangkan aturan menyimpan screenshot dan harness di `.design-board/qa/<topic>/`. Selain itu, QA report dan ledger menyebut head `cd278f0f0`, sementara commit yang ditinjau `5ff9d723d` menambahkan report, review records, dan ledger rows; tidak ada self-review QA pada commit `5ff9d723d`.
  fix: Gunakan bukti yang tersimpan sesuai aturan, dan tambahkan self-review QA pada commit yang ditinjau.

Coverage: `docs/qa/README.md`, QA report, module README (BR1–BR18 dan AC rows), plan/ledger, serta review-record search. **[Certain]** BB mencakup AC1–AC22 kecuali AC20b secara nominal; WB mencakup BR1–BR18.

Limitations: Tidak menjalankan git, tes, atau gate sesuai instruksi. Tidak dapat memastikan nama lokasi/baris source dan test untuk tiga WB rows melalui pembukaan file serta `rg -n "<title>"`; verifikasi spot-check tersebut belum dilakukan. Review records juga belum diperiksa satu per satu.

## Dispositions

- F1 (medium): accepted. The API row for AC5 that said NOT TESTED is removed; AC5 is covered by its automated test row (now BB56); the report says why.
- F2 (medium): accepted. BB1 was the header of the agent's table parsed as a row; removed; rows renumbered (61 BB rows).
- F3 (medium): part 1 accepted — the evidence now lives in `.design-board/qa/item-s8-forecast-fg/` (README line 35, L208) and the report links it.
  Part 2 rejected with evidence: `docs/qa/template.md:8` says "Head commit: the last code commit that QA tested. The report commit is always a later commit (L384)";
  the head is cd278f0f0 and 5ff9d723d adds only the report, review records, and ledger rows. The `self-review QA` ledger row names cd278f0f0.
