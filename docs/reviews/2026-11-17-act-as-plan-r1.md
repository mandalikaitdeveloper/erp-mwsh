# PLAN review r1 — act-as

Reviewed commit: 068906bd4dd78e3e553757afdd90749de1a97d67
Reviewer: Codex CLI 0.169.0, model gpt-6-luna, effort high, `codex exec -s read-only`
Author: Claude Code (claude-opus-5-5)
Target: docs/plans/2026-11-17-act-as.md, docs/modules/act-as/ (flow.md delta since DESIGN r2), ADR 0007

## Reviewer reply

Verdict: REVISE  
Summary: [Certain] Rencana mencakup BR1–BR14, AC1–AC29, AB1–AB11, urutan contract lock, dan kepemilikan file yang saya periksa. Dua celah verifikasi masih terbuka: idempotensi transisi sesi dan N+1 pada daftar.

Findings:
- id: F1
  severity: medium
  rule: BR11, D14
  path: docs/plans/2026-11-17-act-as.md:60
  evidence: T13 menguji beberapa start paralel, tetapi tidak menetapkan hasil untuk end paralel atau end setelah TTL. Flow menyebut sesi yang gagal BR10 harus menulis satu entri end, sementara key Redis dapat sudah dihapus oleh TTL (`docs/modules/act-as/flow.md:20-22`) dan data hanya menetapkan satu key dengan operasi set/delete (`docs/modules/act-as/data.md:33-41`). Skenario: dua request bersamaan gagal BR10 dan membaca key sebelum penghapusan; keduanya dapat menulis entri end.
  fix: Tetapkan transisi sesi atomik berbasis `sid` dan verifikasi bahwa request end atau BR10 yang bersaing hanya menghasilkan satu entri end. Sertakan kasus end setelah TTL.

- id: F2
  severity: medium
  rule: D09, T09
  path: docs/plans/2026-11-17-act-as.md:59-60
  evidence: T12 hanya memverifikasi nilai `can_act_as` per baris, dan T13 memverifikasi perilaku daftar target. Flow menyebut helper eligibility dipakai untuk flag per baris (`docs/modules/act-as/flow.md:88-90`), tetapi verifikasi tidak menyatakan bahwa query dibatch atau N+1 ditinjau. D09 melarang query dalam loop; T09 meminta bukti atau pencatatan celah pemeriksaan.
  fix: Tambahkan pemeriksaan D09 yang eksplisit pada verifikasi T12 dan T13. Pastikan flag user, daftar target, dan pemeriksaan sesi per request tidak menjalankan query per baris.

Coverage: AGENTS.md, CLAUDE.md, `docs/ai-development-flow.md` §§5–7, skill `feature-plan`, katalog aturan backend dan frontend, seluruh plan, module docs, ADR 0007, serta delta `flow.md` yang diberikan. Saya memeriksa pemetaan BR/AC/AB ke verifikasi, dependensi, kepemilikan file §6.3, path sumber yang disebut, dan skrip serta konfigurasi pengujian paket.

Limitations: Saya tidak menjalankan tes atau gate, sesuai instruksi. Saya tidak memverifikasi perilaku implementasi yang belum dibangun.
## Dispositions

- F1 (medium): accepted. A TTL equal to `expires_at` left no key for the expiry end entry, and a plain delete let two parallel end paths both log. `data.md` → Session store: TTL is `expires_at` plus one day, validity reads `expires_at`, and every end path uses an atomic compare-and-delete on `sid`; only the winner logs. `flow.md` → Session lifecycle rows updated. Plan T7 and T13 Verification name the parallel and post-expiry cases.
- F2 (medium): accepted. Plan T7, T8, T12, and T13 Verification now state the D09 query shape (batched helper, fixed query set per request, the eligibility filter in the list `where`) and record the review in the security evidence file, because T09 has no statement-count helper.

Candidate lessons: none new. F1 is a session-store design gap found before code; F2 is a missing Verification line. Both are covered by the existing rules D09, D14, and T07.
