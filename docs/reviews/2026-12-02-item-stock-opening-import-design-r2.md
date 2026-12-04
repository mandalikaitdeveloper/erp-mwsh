# DESIGN review r2 — item stock opening import (S7d)

Reviewed SHA: df03dfb28 · Reviewer: codex:gpt-6-luna, effort high (Orca worker, dispatch ctx_b0fdf32ff607, detached review worktree, `git status` clean before and after)
Stage: DESIGN · Round: 2 (full review; r1 coverage was partial) · Author: claude:sonnet (docs worker; SA and ARC)

## Reply (verbatim)

Verdict: REVISE
Summary: [Certain] Review lengkap menemukan endpoint polling status mendapat limiter 120/min, tetapi AC tidak menguji 429 status dan menyebut template/preview sebagai status coverage secara keliru. [Certain] Protokol status gagal/parsial perlu kasus uji untuk total posted+skipped+failed dan respons execute duplikat.

Findings:
- id: F1
  severity: medium
  rule: S15
  path: docs/modules/warehouse/item-stock/README.md:402
  evidence: AC70 membahas retry, execute dua kali, dan upload ulang; tidak menguji respons POST execute duplikat 202, batas polling status, atau 429. `api.md:246-250` menetapkan status poll 120/menit, sedangkan AC72 menguji permission dan ownership saja. Ini meninggalkan limiter status yang wajib pada requirement tanpa AC teruji.
  fix: Tambahkan kasus AC route untuk polling status sampai batas 120/menit dan 429, serta execute duplikat yang mengembalikan 202 tanpa membuat job kedua.
- id: F2
  severity: medium
  rule: J10 / D03
  path: docs/modules/warehouse/item-stock/README.md:413
  evidence: AC86 menetapkan gudang dihapus ke Trash sebelum execute menghasilkan semua baris gagal. `flow.md:230` menjanjikan error untuk chunk dan setiap chunk berikutnya. Namun AC86 tidak menguji retry setelah chunk sebelumnya commit, atau bahwa status akhir menjaga posted+skipped+failed=total; tanpa itu kegagalan tengah job dapat kehilangan akuntansi baris.
  fix: Tambahkan kasus job yang memaksa kegagalan gudang setelah satu chunk commit dan tegaskan posted/skipped/failed tetap mencakup semua baris, tanpa retry menggandakan posting.

Coverage: HEAD df03dfb28 dan diff d178e31a6..df03dfb28 serta delta r1; membaca AGENTS.md, CLAUDE.md, product-context, README seluruh baris S7d (BR41–BR47, AC64–AC77, AC84–AC88, AB16–AB19, SOP S7d, klarifikasi, weak points, ARC check), ui.md semua bagian S7d, data.md Import state, api.md endpoint import, flow.md seluruh Import S7d/lock; membandingkan live model, ADR 0023, aturan BE/FE, import-pipeline skill, DESIGN, dan sumber ledger/parser/schema/queue/worker/item import/issuance import/web yang dapat dibaca. Tidak menjalankan tes atau gate dan tidak mengubah berkas.
Limitations: Implementasi sumber yang hanya disebut dalam dokumen tetapi tidak dibaca per baris tidak diverifikasi secara menyeluruh.

## Dispositions (orchestrator)

- r1 F1 — fixed (the reviewer raised no finding on the fingerprint hash in this full round).
- F1 — accepted. Fix (SA, AC rows only; BR rows unchanged): AC70 adds the duplicate execute case (a second `POST execute` of the same `import_id` answers 202 with the stored state, and one job exists). The status poll limit goes to AC75 as a QA black box case (429 on the status read above its limit), because `rateLimiter` skips every request under `NODE_ENV=test` (L190), so an automated route test cannot see it.
- F2 — accepted. Fix (SA): a new or extended AC for a Warehouse that goes to Trash after the first chunk committed: the rows of the first chunk stay posted, every later row fails with "Gudang tidak dapat dipakai.", posted + skipped + failed = total, and a retry posts no row twice. Job test.

## Fix commits

- SA 140df823d: AC70 duplicate execute, AC75 status read 429 (QA black box), new AC89 (mid-job Warehouse trash).
- ARC 8af4171d3: SA found that AC89 failed under the old chunk order (Warehouse check before the key lookup). The key lookup with the hash check now runs first for every row of a chunk; only rows without a stored movement go on to the Warehouse check. Worker note: one no-op `sed -i` on /dev/null (rule break, no file change).
