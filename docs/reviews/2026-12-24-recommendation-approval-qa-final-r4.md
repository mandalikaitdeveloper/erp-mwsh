# QA final review r4 — Recommendation approval (T88)

- Reviewed commit: b3d26a03f8
- Reviewer: Codex CLI, model gpt-6.2-sol, effort high, `codex exec -s read-only`, 1 slice, check of the round 3 fixes only (docs delta)
- Codex account: `CODEX_HOME=~/.codex` (promax), as the user chose (L658)
- Verdict: REVISE (2 medium)
- Round: 4
- Review checkout: detached scratch checkout at b3d26a03f8; `git status --short` empty before and after

## Slice S

Verdict: REVISE
Summary: [Certain] Tiga temuan ronde 3 sudah diperbaiki. BB64 masih mengklaim keterkaitan baris PO dengan WO, dan BB69 masih mengklaim identitas unit pada kedua log Tolak.

Findings:
- id: QA4-F1
  severity: medium
  rule: L379, AC28c
  path: docs/qa/2026-12-24-recommendation-approval.md:137
  evidence: Expected BB64 menyatakan PO memuat baris WO tersebut. `recommendation-approval.approve.test.ts:377` hanya memeriksa jumlah baris PO. Asersi `work_order_id` di `:396` berlaku untuk skenario pembuat WO.
  fix: Batasi Expected pada satu baris PO, atau tambahkan asersi `work_order_id` pada skenario Manager SC sebagai pengubah terakhir.
- id: QA4-F2
  severity: medium
  rule: L379, AC32, BR25
  path: docs/qa/2026-12-24-recommendation-approval.md:142
  evidence: Expected BB69 masih menyatakan setiap log memuat aktor dan unit. `recommendation.reject.routes.test.ts:213–215` mencari kedua log lewat ID sign-off. Baris `:216–218` memeriksa aktor, label unit, dan alasan hanya pada `firstLog`.
  fix: Batasi Expected Tolak sesuai asersi per log, atau tambahkan asersi aktor, unit `FP_LOCAL`, dan alasan `Ulang` pada `secondLog`.

Round 3 status:
- QA3-F1: partly fixed — BB70 membatasi PASS pada baris item X dan PO lama yang tetap sama (`approve.test.ts:410–413`). BB64 membatasi klaim `DRAFT` pada skenario pembuat WO (`:396`), tetapi klaim keterkaitan baris pada skenario pengubah terakhir masih melampaui asersi jumlah (`:377`).
- QA3-F2: fixed — BB43 membatasi klaim Konfirmasi Kosong pada tiga unit tanpa sign-off dan status `CONFIRMED_EMPTY` pada unit kontrol (`confirm-empty.routes.test.ts:248–251`).
- QA3-F3: partly fixed — Bukti BB69 kini membedakan pemeriksaan kedua ID dari pemeriksaan `firstLog`. Expected masih menggeneralisasi identitas unit ke kedua log (`reject.routes.test.ts:213–218`).
- QA3-F4: fixed — BB138 membatasi klaim Submit dan Konfirmasi Kosong pada sign-off serta action request (`submit.routes.test.ts:74–77`, `confirm-empty.routes.test.ts:66–69`).
- QA3-F5: fixed — BB95 menyebut payload campuran dan merujuk asersi 200 serta `CONFIRMED_EMPTY` di `approve.route.test.ts:122,124`. Bukti penyimpanan tetap merujuk `approve.test.ts:437,440–441`.

Coverage: Pemeriksaan statis delta `b3d26a03f8` untuk lima temuan ronde 3 pada BB43, BB64, BB69, BB70, BB95, dan BB138, termasuk baris asersi yang dikutip.

Limitations: Identitas commit mengandalkan delta yang diberikan. Git, tes, dan gate tidak dijalankan sesuai batas review.
## Dispositions (orchestrator, QA)

- QA4-F1, QA4-F2 accepted: the Expected cells of BB64 and BB69 now match the assertions per case (commit `c506d62da2`, no test change).
