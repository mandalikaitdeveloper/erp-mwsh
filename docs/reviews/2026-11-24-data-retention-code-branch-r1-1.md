# CODE review branch r1 slice 1 — data-retention

Reviewed commit: 4b037897f (slice 1 of git diff 59e347b2e..4b037897f, `/tmp/data-retention/review-branch-1.diff`) · Reviewer: Codex CLI 0.172.0, gpt-6-luna, effort high, read-only

## Reply

Verdict: APPROVED
Summary: [Certain] Integrasi kontrak dan frontend tetap kompatibel; caller aktif memakai kontrak baru, dan bukti O7 mencatat seluruh gate utama lulus. Ada dua temuan rendah: batas maksimum belum diterapkan di validasi lokal form, dan tanggal pemeriksaan Stack tidak mencakup perubahan pin Bun.

Findings:
- id: F1
  severity: low
  rule: FF02, FU10
  path: apps/web/src/features/activity-log/components/clean-dialog.tsx:34
  evidence: `FormSchema` mengganti field `days` tanpa `.max(36500)`, dan input di baris 149–155 hanya menetapkan `min`. Nilai di atas 36500 lolos validasi form lalu ditolak server; error server dipetakan ke field melalui `handleApiFormError`.
  fix: Pertahankan batas maksimum 36500 pada schema form dan tambahkan `max={36500}` pada input.

- id: F2
  severity: low
  rule: -
  path: AGENTS.md:127
  evidence: Judul menyatakan Stack diperiksa pada 2026-10-19, tetapi nilai Bun di tabel diperbarui menjadi 1.4.5 berdasarkan perubahan pin pada 2026-11-24.
  fix: Perbarui tanggal pemeriksaan Stack atau beri tanggal khusus untuk perubahan pin Bun.

Coverage: Commit `4b037897f`; diff slice; seluruh 11 file slice; `AGENTS.md`, `CLAUDE.md`, plan bagian Change brief, Tasks, Notes, Ownership, dan Ledger; docs activity-log, docs SSO untuk BR31, AC57–AC60, AB18, dan ADR 0011; aturan backend dan frontend, checklist backend/frontend code review dan security review, serta `testing-policy.md`. H06: schema bersama menolak `mode: "all"`, hari di bawah 365, dan hari di atas 36500; caller API dan web aktif diperiksa; web memakai pesan minimal 365 dan meneruskan error validasi server ke field. Pin Bun konsisten pada `package.json`, Stack, README API, dan `dependencies.md`; CI memakai `bun-version-file: package.json`; sisa 1.3.14 yang ditemukan berada pada catatan historis atau probe bertanggal. Idempotency: kunci S11 tidak berlaku untuk pembersihan log; lock backend menolak clean paralel, dan ConfirmDialog mencegah klik ulang. Race: pada skenario job harian dan clean manual bersamaan, lock memberi satu pemilik dan permintaan manual lain menerima 409; bukti security mencatat pengujian lock. N+1: perubahan ini tidak menambah query per baris; service web diuji dengan assertion panggilan API yang tepat. OWASP: A01/API1/API5/API7 tidak ditemukan pada perubahan; tiga route activity-log memakai izin eksplisit dan tidak menerima URL pengguna; isolasi tenant n/a (S09). A02/API8 tidak ditemukan pada perubahan konfigurasi. A03 n/a, tidak ada dependensi berubah. A04 n/a, tidak ada perubahan kriptografi atau kredensial. A05 tidak ditemukan; judul dialog dirender sebagai teks React. A06/API6 tidak ditemukan; konfirmasi mendahului penghapusan. A07/API2 n/a, autentikasi tidak berubah. A08 tidak ditemukan pada slice; job memakai lock dan validasi server. A09 tidak ditemukan; deskripsi log hanya menyebut rentang hari. A10 tidak ditemukan; error validasi dipetakan ke form. API3 tidak ditemukan; body hanya berisi `mode` dan `days`. API4 tidak ditemukan pada perubahan; schema membatasi rentang dan query list membatasi `take`. API9 n/a, tidak ada endpoint baru. API10 n/a, tidak ada konsumsi API pihak ketiga.

Limitations: Tes dan gate tidak dijalankan sesuai instruksi. Saya mengandalkan bukti O7 yang diberikan untuk commit induk `e7cece82d`, yang disebut berisi kode sama; hasil tidak saya reproduksi. Browser juga tidak dijalankan.
## Dispositions

- F1 (low): ACCEPTED. Fix dispatch to the fe owner: `max(36500)` with its message in the form schema, `max={36500}` on the input, and a UI test.
- F2 (low): ACCEPTED. `AGENTS.md` Stack heading names the pin date (orchestrator, T23 owner).
