# PLAN review r1: print popup on low-spec PCs

Reviewed commit: `af2df2b5ab8aab96a012fd2a4d84c1610e69e212`
Reviewer: Codex CLI 0.164.0, `gpt-6.1-sol`, effort high (`codex exec -s read-only`)
Reviewer choice: user, 2026-10-28 (roster question: "Inline + Codex")
Reviewer probe: pass on 0.164.0 in this worktree (write refused, `git log --output` refused, no file left)
Plan: `docs/plans/2026-10-28-print-popup-low-spec-render.md`

## Reviewer reply

Verdict: REVISE
Summary: [Certain] Protokol kegagalan belum menjamin host berhenti menunggu, dan perubahan trigger meluas ke Forecast FG/Others. Rencana juga perlu memperjelas kepercayaan pesan dan verifikasi kesetaraan laporan.

Findings:

- id: F1
  severity: medium
  rule: FD03, FU04, FQ01
  path: docs/plans/2026-10-28-print-popup-low-spec-render.md:92
  evidence: [Certain] Hanya pengiriman `report` yang menunggu `ready`. Skenario: request gagal sebelum host membuat kanal → `fail` terkirim tanpa penerima → kanal ERP ditutup → host tetap menampilkan “Menyiapkan laporan…”. BroadcastChannel memilih penerima yang sudah ada saat pengiriman. [HTML Standard](https://html.spec.whatwg.org/multipage/web-messaging.html#broadcasting-to-other-browsing-contexts).
  fix: Tentukan pengiriman kegagalan setelah handshake dan batas tunggu mandiri pada host. Tambahkan tes error sebelum ready, host terlambat, dan ERP ditutup.

- id: F2
  severity: medium
  rule: FS03
  path: docs/plans/2026-10-28-print-popup-low-spec-render.md:119
  evidence: [Certain] Kanal global `erp-print` menyiarkan id dan HTML kepada semua pendengar pada origin yang sama. Pendengar dapat memakai id dari `ready` untuk mengirim HTML pengganti sebelum laporan selesai. Pemeriksaan string tidak membuktikan bahwa HTML berasal dari renderer. [Dokumentasi BroadcastChannel](https://developer.mozilla.org/en-US/docs/Web/API/BroadcastChannel).
  fix: Gunakan kanal acak per pekerjaan. Perlakukan id sebagai capability yang tidak disiarkan melalui kanal global. Tambahkan tes isolasi dua pekerjaan dan pesan dari kanal lain.

- id: F3
  severity: medium
  rule: AGENTS.md — Coding guidelines §6
  path: docs/plans/2026-10-28-print-popup-low-spec-render.md:33
  evidence: [Certain] Rencana menyatakan trigger baru juga berlaku pada Forecast FG dan Forecast Others. Keputusan pengguna dalam permintaan review membatasi perubahan pada Forecast RM. Kode `renderForecastTableReport` memang memakai `render()` yang sama.
  fix: Batasi trigger baru pada jalur RM. Pertahankan trigger FG/Others, atau catat persetujuan eksplisit untuk perluasan tersebut.

- id: F4
  severity: low
  rule: FQ01
  path: docs/plans/2026-10-28-print-popup-low-spec-render.md:115
  evidence: [Certain] N4 menetapkan 12/46 halaman tanpa fixture, kolom, atau konfigurasi browser yang dapat direproduksi. Renderer juga memasukkan waktu cetak melalui `new Date()`. Perbandingan string sebelum/sesudah dapat gagal karena waktu berubah.
  fix: Tetapkan fixture dan kolom deterministik. Bekukan waktu serta konfigurasi browser. Bandingkan jumlah halaman kedua hasil dengan input identik.

- id: F5
  severity: low
  rule: FU04, FQ01
  path: docs/plans/2026-10-28-print-popup-low-spec-render.md:90
  evidence: [Certain] Rencana belum menetapkan browser minimum atau perilaku ketika BroadcastChannel tidak tersedia. Kegagalan host saat membuat kanal akan terlihat sebagai pesan popup diblokir setelah 10 detik. `randomUUID()` juga memerlukan secure context. [BroadcastChannel](https://developer.mozilla.org/en-US/docs/Web/API/BroadcastChannel), [randomUUID](https://developer.mozilla.org/en-US/docs/Web/API/Crypto/randomUUID).
  fix: Catat browser dan protokol yang didukung. Tambahkan pemeriksaan kemampuan sebelum membuka host, pesan kegagalan yang sesuai, serta tes kemampuan tidak tersedia.

- id: F6
  severity: low
  rule: FQ01; docs/conventions/discovery.md §5
  path: docs/plans/2026-10-28-print-popup-low-spec-render.md:133
  evidence: [Certain] Verifikasi produksi hanya memeriksa keberadaan `.output/public/print-host.html`. Pemeriksaan itu belum membuktikan URL mengembalikan host. Klaim inline script berjalan di produksi pada baris 55 hanya bersumber dari “grep of apps/web”.
  fix: Tambahkan pemeriksaan HTTP terhadap server hasil build: status, Content-Type, dan penanda host. Nyatakan kebijakan header produksi sebagai asumsi sampai tersedia bukti.

Coverage: Plan lengkap: Change brief, Codebase findings, T1–T5, N1–N6, Ownership, Execution Context, dan Ledger. Seluruh 17 berkas konteks yang diminta dibaca sesuai rentang khusus. Checklist frontend-code-review, frontend-security-review, print-report, serta testing-policy diterapkan. Vite config dan package.json diperiksa. Ownership, dependency, REQUIRED SKILL, pending execution mode, default printer, escaping, zoom, dan pengungkapan perubahan footer diperiksa.

Limitations: Implementasi host belum tersedia, sesuai tahap PLAN. Artefak probe N1 tidak tersedia untuk memverifikasi angka secara independen. Tidak ada berkas diubah; tes, gate, dan browser tidak dijalankan.
## Dispositions

| Finding | Severity | Disposition | Change |
|---|---|---|---|
| F1 | medium | Accepted. A `fail` sent before the host opens its channel has no receiver | N2: the ERP tab sends `report` and `fail` only after `ready`; host timeout 90 s (API timeout 60 s, `apps/api/src/app.ts:76`); tests for an error before `ready`, a late `ready`, and the host timeout |
| F2 | medium | Accepted. A global channel shares the id and the HTML with every listener | N2: one channel per job, `erp-print:<job id>`; no message carries the id; a two-host isolation test; N5 updated |
| F3 | medium | Accepted. The user limited the scope to Forecast RM | Scope and T4: `render()` selects the new trigger only for RM prints (`materialReport`); a test shows FG and Others keep the current trigger |
| F4 | low | Accepted | N4: fixed fixture with its 35 columns, fixed clock, the base commit against the head, one Chrome run, equal page counts |
| F5 | low | Accepted | N2: supported browsers, a capability check, and a fallback to the current `printTableReport` path with its test |
| F6 | low | Accepted | Branch gates: HTTP check of `/print-host.html` on the built server; the production header policy is an ASSUMPTION with evidence and a UIT case |
