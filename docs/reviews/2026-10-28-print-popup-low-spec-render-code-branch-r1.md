# CODE review r1 (whole branch): print popup on low-spec PCs

Reviewed commit: `2a4d1e2cb7872c28f46b4685511b6e479b8a6271` (diff `191ffc3f..2a4d1e2c`, 20 files)
Reviewer: Codex CLI 0.164.0, `gpt-6.1-sol`, effort high (`codex exec -s read-only`), new session
Reviewer choice: user, 2026-10-28 (roster "Inline + Codex"); cap 2 rounds (Standard tier)
Note: a first launch on `f9cfe660` stopped without output when the previous session ended; this
run replaced it. `2a4d1e2c` only adds plan ledger rows after `f9cfe660`.

## Reviewer reply

Verdict: REVISE
Summary: [Certain] Ada satu temuan medium: host dapat kedaluwarsa, tetapi ERP tetap menyelesaikan operasi cetak sebagai sukses.

Findings:

- id: F1
  severity: medium
  rule: FD03, FU04, FQ01; plan N2
  path: apps/web/src/features/forecast/components/print-host.ts:60
  evidence: "[Certain] ERP langsung menyelesaikan operasi setelah postMessage, lalu menutup channel tanpa konfirmasi penerimaan. Skenario: laporan sudah tersedia, tetapi thread ERP tertahan enam detik setelah host mengirim ready. Host kedaluwarsa pada detik kelima (public/print-host.html:61), tanpa mengirim expired. ERP kemudian menerima ready sebelum batas sepuluh detik, mengirim ack/report ke channel tertutup, dan selesai tanpa error. Race serupa terjadi ketika render sinkron melintasi tenggat laporan 90 detik. Tes belum mencakup kedua skenario tersebut. BroadcastChannel mengantarkan pesan melalui task, sehingga pengiriman tidak membuktikan penerimaan. [HTML Standard](https://html.spec.whatwg.org/multipage/web-messaging.html#broadcasting-to-other-browsing-contexts)."
  fix: Tambahkan konfirmasi penerimaan laporan dari host sebelum ERP menyelesaikan operasi. Batasi waktu tunggunya. Kirim expired pada kedua tenggat host. Tambahkan tes kedua skenario dan selaraskan dokumentasi protokol.

Coverage: Seluruh 20 berkas berubah dibaca penuh, termasuk tes, skill, lessons, dokumentasi modul, plan, dan evidence security. Diff 1.096 baris diperiksa. Checklist frontend-code-review, frontend-security-review, print-report, katalog frontend, dan testing policy diterapkan. N2–N4, fallback, busy ref, footer tanpa hash, escaping, serta scope RM diperiksa. Delapan berkas pemanggil lain tetap memakai printer bawaan; FG/Others mempertahankan trigger lama. Penundaan rAF pada tab latar diperiksa terhadap [dokumentasi Chrome](https://developer.chrome.com/blog/background_tabs/).

- Idempotency: not found — klik kedua saat pending dihentikan busy ref; operasi tidak mengubah data bisnis.
- Race conditions: found — F1; keterlambatan ready dan render melintasi tenggat dapat membuang laporan diam-diam.
- N+1: not found — satu maupun 500 baris melewati satu pemanggilan report; renderer tidak memanggil API per baris.
- A01 Access control / API1 / API5 / API7: not found — permission endpoint tetap diperiksa; host tidak mengambil URL pengguna. Tenant: n/a, S09.
- A02 Misconfiguration / API8: not found pada diff — konfigurasi header tidak berubah; kebijakan produksi masih berupa asumsi terdokumentasi.
- A03 Supply chain: n/a — tidak ada perubahan dependency.
- A04 Cryptography: not found — UUID acak per pekerjaan; tidak ada kredensial dalam pesan atau URL.
- A05 Injection: not found — nilai laporan di-escape; nama channel berasal dari UUID tervalidasi.
- A06 Insecure design / API6: found — kegagalan koordinasi lifecycle pada F1.
- A07 Authentication / API2: not found — transport autentikasi tetap; host menerima HTML tanpa token.
- A08 Data integrity: not found — request tidak menambahkan field otoritatif atau perubahan data.
- A09 Logging and alerting: n/a — tidak ada perubahan logging atau alerting.
- A10 Exceptional conditions: found — F1 menyebabkan kegagalan host tidak diteruskan ke error atom.
- API3 Object properties: not found — kontrak dan validasi respons tetap.
- API4 Resource consumption: not found pada alur normal — channel ditutup dan tidak ada request per baris.
- API9 Inventory: not found — aset publik baru tercatat dalam dokumentasi.
- API10 Third-party APIs: n/a — tidak ada integrasi eksternal baru.

Limitations: Tidak ada berkas diubah. Tes, gate, dan browser tidak dijalankan. Paritas PDF dan N6 dinilai dari Ledger penulis. Header produksi serta perilaku tab latar belum diverifikasi langsung.
## Dispositions

| Finding | Severity | Disposition | Planned change |
|---|---|---|---|
| F1 | medium | Accepted (checked against `print-host.ts:56-66` and `print-host.html:61`). The ERP tab resolves after `postMessage` with no receipt, and the host's 5 s deadline sends nothing. A busy ERP thread or a long render can end in a silent success while the host shows a failure | Host sends `received` before the write and `expired` at both deadlines. The ERP tab resolves only on `received`; `expired` or no `received` within 10 s rejects with "Waktu menyiapkan laporan habis. Coba lagi." Tests for a late `ready` after the host expired and for a render past the host deadline. Plan N2 and `print-report` Host flow updated. User go-ahead 2026-10-28. **Fixed in `0de4f7ef`**: RED 2 host and 4 ERP tests, then GREEN (forecast 49 files, 451 tests; hook 4; tsc 0). Lesson L059 |
