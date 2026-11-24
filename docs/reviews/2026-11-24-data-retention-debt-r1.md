# Debt close-out review r1 — data-retention (WB7 test, CI concurrency, L282, L283)

Reviewed commit: 3e05ba404 · Reviewer: Codex CLI, gpt-6-luna, effort high, read-only

## Reply

Verdict: APPROVED
Summary: [Likely] Delta ini tidak menunjukkan temuan high atau medium. Saya menemukan beberapa ketidaksesuaian low pada judul lesson, cakupan aturan test, dan dokumentasi.

Findings:
- id: F1
  severity: low
  rule: Lessons learned template
  path: docs/lessons/L282-next-round-prompt-from-heredoc.md:1; docs/lessons/L283-ci-draft-run-cancels-ready-run.md:1
  evidence: Template membatasi judul lesson hingga lima kata. Judul L282 dan L283 masing-masing berisi sembilan kata.
  fix: Ringkas setiap judul menjadi lima kata atau kurang, lalu sesuaikan nama file dan indeks lesson.

- id: F2
  severity: low
  rule: frontend-testing
  path: apps/web/src/test/activity-log/clean-dialog.confirm-guard.test.tsx:53-56
  evidence: Test memakai satu `QueryClient` tingkat modul dan `JotaiProvider` tanpa store baru. Skill mensyaratkan `QueryClient` dan jotai store baru untuk setiap test.
  fix: Buat `QueryClient` dan store baru di wrapper setiap test.

- id: F3
  severity: low
  rule: -
  path: docs/testing/ci.md:22
  evidence: Dokumentasi menyatakan satu concurrency run per PR, tetapi workflow kini memisahkan group draft dan ready. Kedua group dapat memiliki run aktif bersamaan.
  fix: Jelaskan bahwa concurrency dipisahkan berdasarkan status draft atau ready, sementara run dalam group yang sama saling membatalkan.

- id: F4
  severity: low
  rule: -
  path: docs/qa/2026-11-24-data-retention.md:57
  evidence: Baris WB7 menunjuk `clean-dialog.tsx:24-40`, tetapi guard `confirmOpen` berada di baris 86-87. Lokasi yang dicantumkan tidak mendukung klaim guard pada catatan QA.
  fix: Perbarui lokasi kode WB7 agar menunjuk guard yang diuji.

Coverage: Memeriksa diff yang diberikan; test baru terhadap implementasi dan mock import; sintaks serta hasil group concurrency untuk push, draft PR, ready PR, dan pembatalan; pencarian pemakaian nama group; lesson L282/L283 terhadap template; aturan guard dan aturan terkait di `.agents/prompt-review.md`, `docs/testing/ci.md`, serta `POLICY.md`; dan baris QA WB7.

Limitations: Tidak menjalankan tes atau gate sesuai instruksi. Bukti run PR #429 menunjukkan satu run dibatalkan dan run berikutnya melewati semua job, tetapi payload event tidak tersedia untuk memastikan edited event dibuat saat PR masih draft; penjelasan sebab di lesson L283 tepat diberi label `[Likely]`.
## Dispositions

- F1–F4 accepted: fixed in 680507cfd (F2 also applied to clean-dialog.test.tsx, same pattern).
