# Code review branch r1 — wo-signature

- Reviewed SHA: fc1988632a6d21b06fc1c5165ade4355e1657a46 (diff from merge base `0202c218f`)
- Reviewer: codex:gpt-6-luna, effort medium, read-only, 4 slices (contract, BE-FE integration, fe delta after track review, docs vs code)
- Date: 2026-11-24
- Result: REVISE (b2: 1 medium, docs); b1, b3, b4 APPROVED

## Slice b1

Verdict: APPROVED  
Summary: [Certain] Slice b1 sesuai dengan invariant database di `data.md` dan kontrak shared di `api.md`. Pemeriksaan skenario sign paralel, replay, dan pemetaan RM tidak menemukan temuan high atau medium.

Findings:
- id: -
  severity: low
  rule: -
  path: -
  evidence: Tidak ada temuan.
  fix: -

Coverage: Slice diff dan setiap file slice; migrasi, model Prisma, shared schemas, enum, serta test migrasi; kontrak `data.md` dan `api.md`; plan dan flow terkait; kode pemanggil sign-off untuk concurrency, idempotency, dan N+1; delta seluruh branch dengan merujuk caller; review FE/BE terdahulu. Partial unique index menangani dua sign bersamaan pada unit yang sama; update bersyarat mengakhiri sign-off stale; replay sign menghasilkan konflik dan replay revoke tidak mengakhiri baris dua kali; pemetaan grup RM dilakukan dalam batch.  
Limitations: Tidak menjalankan test atau gate sesuai instruksi. Tidak melakukan pemeriksaan ulang penuh atas tiap bagian branch yang sudah tercakup review track terdahulu.

## Slice b2

Verdict: REVISE  
Summary: **[Certain]** Path, method, query/body names, permissions, and success statuses in the reviewed routes and services match the API docs. The error table misstates the act-as error code.

Findings:
- id: F1
  severity: medium
  rule: -
  path: docs/modules/forecast/wo-signature/api.md:45
  evidence: The table documents act-as requests as `403 FORBIDDEN`; `forbidActAs` throws `403 ACT_AS_BLOCKED` at `apps/api/src/middleware/act-as.ts:11-12`. The frontend also recognizes `ACT_AS_BLOCKED` in `apps/web/src/features/forecast/rm/sign-off/sign-off.errors.ts:4-13`.
  fix: Document `ACT_AS_BLOCKED` for act-as requests and keep `FORBIDDEN` for missing permissions.

Coverage: Read the requested slice diff first, then all nine listed slice files individually. Compared route paths, methods, query/body schemas, permissions, status codes, and error handling with `api.md`, `ui.md`, and the plan’s contract-lock notes. Followed the success envelope through `apiFetch`. Reviewed S11 idempotency, D12–D14 race handling, and D09 N+1 evidence in the plan and recorded track reviews; the sign and revoke replay behavior and the parallel-sign case are covered there. No N+1 scenario applies to the listed route/service slice.

Limitations: Did not run tests or gates, as requested. Reviewed the supplied diffs and worktree files; did not independently reproduce database race behavior.

## Slice b3

Verdict: APPROVED  
Summary: [Certain] Tidak ada temuan high atau medium yang masih terbuka. Perbaikan deteksi cetak parsial dan pemisahan folder sign-off sesuai kontrak serta perilaku yang ditetapkan.

Findings:
- Tidak ada.

Coverage: Membaca diff b3 terlebih dahulu, lalu setiap file slice satu perintah dan satu file. Memeriksa caller terkait, tes perubahan dan cakupan kasus visibility, aturan backend/frontend dan checklist keamanan, `docs/DESIGN.md`, plan, dokumentasi modul, serta review sebelumnya. Menilai idempotensi berdasarkan guard server, race tanda tangan berdasarkan fingerprint dan constraint unik, serta N+1 berdasarkan jumlah panggilan tetap tanpa loop per baris.

Limitations: Tidak menjalankan tes atau gate sesuai instruksi. Tidak memverifikasi ulang implementasi backend yang sudah ditinjau pada track BE.

## Slice b4

Verdict: APPROVED  
Summary: [Certain] Saya tidak menemukan temuan high atau medium pada slice b4 yang diperiksa. Alur fingerprint, snapshot approver, transisi sign-off, dan N+1 yang ditinjau sesuai dengan dokumentasi.

Findings:
- id: -
  severity: low
  rule: -
  path: -
  evidence: Tidak ada temuan.
  fix: -

Coverage: Membaca slice diff dan file sumber serta dokumen yang ditetapkan, termasuk aturan D09, D12–D14, S11, dan checklist backend/frontend. Memeriksa skenario tanda tangan paralel, edit WO saat sign, revoke berulang, dan pembacaan kelompok approver.  
Limitations: Tidak menjalankan tes atau gate sesuai instruksi. Review ini tidak memverifikasi hasil tes yang disebut dokumen atau memeriksa setiap file dalam full branch diff.

## Dispositions

- b2 F1 (medium): accepted. api.md now lists `403 FORBIDDEN` for a missing key and `403 ACT_AS_BLOCKED` for act-as (`act-as.ts:11-12`). Docs only; the code and the web error map already use `ACT_AS_BLOCKED`.
