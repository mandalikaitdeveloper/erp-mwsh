# CODE branch review r7 — Recommendation approval (T85)

- Reviewed commit: 4774048336 (delta c560c0ac76..4774048336: fix6 `616a9f2173`)
- Reviewer: Codex CLI, model gpt-6.2-sol, effort high, `codex exec -s read-only`, 1 slice
- Scope: check of the round 6 fixes only (user decision 2026-12-26 "r7 cek fix saja")
- Codex account: `CODEX_HOME=~/.codex` (promax), as the user chose (L658)
- Verdict: APPROVED (0 high, 0 medium, 1 low)
- Round: 7
- Review checkout: detached scratch checkout at 4774048336; `git status --short` empty before and after

## Slice S

Verdict: APPROVED
Summary: [Certain] Fix6 menutup bug peringatan lintas dialog dan memperbaiki tipe helper JSON. Satu temuan low tersisa pada asersi tes pengecualian refresh.

Findings:
- id: R7-F1
  severity: low
  rule: FQ08
  path: apps/web/src/test/forecast/recommendation/recommendation-sheet.test.tsx:1407
  evidence: Asersi di baris 1407 dan 1487 memeriksa kunci yang wajib dibaca. Jika request tambahan membaca kunci terlarang tanpa memicu peringatan di Hasil, kedua tes masih bisa lulus.
  fix: Setelah refresh selesai, periksa bahwa request baru mengecualikan semua kunci yang memuat Januari pada tes pertama dan kunci `1-2027,2-2027` pada tes kedua.

Round 6 status:
- R6-F1: fixed. `recommendation-sheet.tsx:180`, `:277`, dan `:324` mengosongkan `lastSave` saat membuka, menutup, atau membuka kembali dialog. Callback lama kemudian gagal mencocokkan referensi di `:292`.
- R6-F2: partly fixed. `recommendation-sheet.test.tsx:1363` memeriksa retry Januari dengan filter `ALL` saat Sheet menampilkan Februari. Kedua tes pengecualian masih memerlukan asersi negatif atas kunci terlarang.
- R6-F3: fixed. `recommendation-sheet.test.tsx:79` mengembalikan `unknown`, dan `:81` menghapus anotasi DTO dari `unitsAnswer`.

Coverage: Seluruh delta fix6 untuk T85 ronde 7, termasuk siklus dialog, callback refresh, kunci retry dan pengecualian, serta bentuk JSON mock.
Limitations: Pemeriksaan statis berdasarkan delta dan sumber lokal. SHA checkout dan perilaku runtime belum diverifikasi. Git, `team:whoami`, tes, dan gate tidak dijalankan sesuai instruksi.
## Dispositions (orchestrator, ARC)

- R6-F1 fixed, R6-F3 fixed; R6-F2 partly fixed, the open part is R7-F1.
- R7-F1 (low, test detail): kept as an accepted low. The fix6 worker reported that the generic invalidation of the units key refetches the cached reads of the
  excluded months, so a negative assertion on the sent requests would fail on correct code. The tests assert the refresh keys that the save sends and a "Hasil" dialog
  that stays open without the notice. No behavior is unproved for the user: the notice decision reads only the keys of `refreshQueryKeys`.
  Decisions "Lewati ronde low-only" (2026-12-25) and "r7 cek fix saja" (2026-12-26) apply: no further round. The CODE branch review T85 is APPROVED on 4774048336.
