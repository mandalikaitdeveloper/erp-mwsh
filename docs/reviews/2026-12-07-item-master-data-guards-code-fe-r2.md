# Review CODE fe r2 — item master data guards

Reviewed commit: `dd581ae06` (delta `cf3b095f3..dd581ae06`) · Reviewer: Codex CLI `codex exec -s read-only`, gpt-6-luna, effort medium

```text
Verdict: REVISE  
Summary: [Certain] Ronde ini menutup jalur FQ08 yang diterima dan menambah hand-off AC12 melalui “Kirim Ulang”. Namun, tes penolakan resend menyatakan resend berikutnya bisa dilakukan tanpa benar-benar mengirim ulang atau membuktikan payload dan key tetap sama.

Findings:
- id: F1
  severity: medium
  rule: FQ08, FQ07
  path: apps/web/src/test/master-unit/use.unit.test.tsx:296
  evidence: Tes 429 dan 422 memeriksa status uncertain serta payload di `attempt`, tetapi tidak mencoba resend lagi. Karena itu, tes tidak membuktikan resend tetap dapat dilakukan setelah penolakan atau mengirim payload dan key yang sama.
  fix: Setelah penolakan, panggil `resend()` sekali lagi dengan respons sukses, lalu tegaskan panggilan layanan memakai payload dan idempotency key yang sama.

Coverage: [Certain] Memeriksa diff tes ronde 2, tes hook dan UI yang berubah, kriteria FQ08, serta temuan ronde 1. Menilai jalur 429, 422, perubahan identitas sebelum resend dan saat offline, refresh paused, serta AC12 lewat resend. Reset mock dibaca; reset antar-tes tidak menyembunyikan kegagalan dalam tes baru.  
Limitations: Tidak menjalankan tes atau gate sesuai instruksi. Tidak memeriksa implementasi di luar delta.```

## Dispositions

- F1 (medium, FQ08/FQ07): accepted. Sent to the fe worker: resend again after the 429 and 422 rejections, same payload, unchanged client attempt key (no server key, BR9). Cap 2 reached: one scope-limited round 3 on the fix diff (`.agents/prompt-review.md` rule 5).
