# CODE review r3 (extra round, plan N7 / T6): print popup on low-spec PCs

Reviewed commit: `4796c2c21203721c8636a6a403d7a9aae4d3e0ba` (diff `b70f55b6..4796c2c2`)
Reviewer: Codex CLI 0.164.0, `gpt-6.1-sol`, effort high (`codex exec -s read-only`), new session
Scope: plan N7 and task T6 (error texts, 15 s deadlines, focus check). Round 3 is over the cap of 2;
the user approved it on 2026-10-28.

## Reviewer reply

Verdict: REVISE
Summary: [Certain] Pada commit 4796c2c21203721c8636a6a403d7a9aae4d3e0ba, heuristik fokus dapat membatalkan tab cetak yang sebenarnya berhasil terbuka. Ada satu temuan medium dan dua low.

Findings:
- id: F2
  severity: medium
  rule: FQ01; testing-policy; plan N7
  path: apps/web/src/features/forecast/components/print-host.ts:26
  evidence: "[Certain] Skenario: host terbuka tetapi lambat; pengguna kembali ke ERP sebelum detik 1,5; ready baru datang pada detik 3. Pemeriksaan fokus memenangkan race, lalu finally menutup channel. Cetak gagal meskipun host siap sebelum tenggat 15 detik. Hal serupa terjadi jika pembukaan host mempertahankan fokus ERP. Tes print-host.test.ts:114 hanya mencakup ready pada 500 ms. Skenario terlambat dengan fokus ERP belum diuji. UIT RM-PH-05 mengemulasikan fokus melalui CDP, sehingga tidak membuktikan asumsi perpindahan fokus."
  fix: "Gunakan fokus sebagai indikasi sementara. Pertahankan channel dan kesempatan menerima ready sampai tenggat 15 detik. Tambahkan regresi dengan fokus ERP tetap aktif dan ready pada detik 3. Selaraskan N7, host flow, dan UIT."
- id: F3
  severity: low
  rule: "-; plan N7"
  path: apps/web/src/features/forecast/components/print-host.ts:69
  evidence: "[Certain] Skenario: browser memblokir popup, lalu pengguna berpindah aplikasi sebelum pemeriksaan 1,5 detik. blockedPopup tidak menyelesaikan promise. Pada detik 15, pesan menyatakan tab cetak tidak merespons dan meminta pengguna menutup tab yang tidak pernah terbuka. Tes timeout memakai hasFocus=false, tetapi tidak menguji pemulihan popup terblokir saat fokus hilang."
  fix: "Jangan perlakukan hilangnya fokus sebagai bukti bahwa popup terbuka. Dokumentasikan ambiguitas ini dan sediakan arahan pemulihan untuk kedua kemungkinan. Tambahkan tes popup terblokir disertai perpindahan fokus; revisi teks memerlukan persetujuan karena string sudah disetujui."
- id: F4
  severity: low
  rule: "-; task T6"
  path: docs/plans/2026-10-28-print-popup-low-spec-render.md:126
  evidence: "[Certain] N2 masih menetapkan timeout ERP sebagai 'Waktu menyiapkan laporan habis. Coba lagi.' N7 dan print-host.ts:13 memakai tambahan 'Persempit filter atau coba lagi.' N2:132 juga masih menyatakan missing ready menunjukkan popup terblokir, sedangkan kode membedakan dua hasil melalui fokus."
  fix: "Samakan teks timeout N2 dengan N7. Perbarui penjelasan deteksi popup sesuai perilaku dan keterbatasan heuristik."

Coverage: Seluruh diff dibaca. Semua kode dan tes berubah dibaca penuh. Plan, catatan r1/r2, host flow, UIT, security evidence, katalog frontend, dan testing policy diperiksa.

- Fokus: false blocked berisiko medium pada F2; false unresponsive berisiko low pada F3. Keduanya belum memiliki tes skenario lengkap.
- Race ready/pemeriksaan: ready pada 500 ms membatalkan timer dan sudah diuji. Kedatangan sekitar 1,5 detik belum diuji; dampaknya tercakup F2.
- Cleanup: risiko low; tidak ditemukan timer aktif tertinggal setelah penyelesaian normal atau timeout. Tes memeriksa penutupan channel, tetapi tidak menghitung timer tersisa.
- Tenggat 15 s: risiko low; keduanya dimulai pada peristiwa berbeda. Host yang mengirim ready pada detik 14 masih dapat menerima ack segera. Expiry tetap menghasilkan penolakan melalui expired/receipt. Tes mencakup tenggat terpisah dan host kedaluwarsa, bukan integrasi tepat dekat batas.
- Busy ref: risiko low; finally pada use-table-report-actions.ts:32 melepaskannya setelah penolakan. Tes membuktikan pending pulih setelah blocked dan klik baru berhasil setelah host expired. Klik ulang setelah timeout ready belum diuji langsung.
- Dokumentasi: host flow dan teks kode sesuai N7, dengan masalah asumsi fokus pada F2/F3. Ketidaksesuaian N2 tercatat sebagai F4.

- Idempotency: n/a — operasi membaca laporan; busy guard diperiksa.
- Race conditions: found — F2.
- N+1: not found — helper memanggil load sekali; tidak ada panggilan per baris.
- A01 Access control / API1 / API5 / API7: n/a — diff tidak mengubah otorisasi atau URL tujuan; isolasi tenant tidak dinilai.
- A02 Misconfiguration / API8: n/a — konfigurasi tidak berubah; header produksi belum diverifikasi.
- A03 Supply chain: n/a — dependency tidak berubah.
- A04 Cryptography: n/a — mekanisme UUID tidak berubah.
- A05 Injection: not found pada diff — teks tetap; sink HTML tidak berubah.
- A06 Insecure design / API6: found — F2.
- A07 Authentication / API2: n/a — autentikasi tidak berubah.
- A08 Data integrity: n/a — tidak ada perubahan data bisnis.
- A09 Logging and alerting: n/a — logging tidak berubah.
- A10 Exceptional conditions: found — F2/F3; tidak ada stack trace baru.
- API3 Object properties: n/a — kontrak tidak berubah.
- API4 Resource consumption: not found pada diff — timer terbatas dan channel ditutup.
- API9 Inventory: not found — host tercatat dalam dokumentasi.
- API10 Third-party APIs: n/a — tidak ada integrasi baru.

Limitations: Tes, gate, dan browser tidak dijalankan sesuai instruksi. Bukti RED/GREEN dan browser berasal dari catatan penulis. FakeBroadcastChannel memakai microtask, sehingga tidak membuktikan urutan task browser dekat tenggat. Tidak ada berkas diubah.
## Dispositions

| Finding | Severity | Disposition | Planned change |
|---|---|---|---|
| F2 | medium | Accepted (`print-host.ts:26`). A slow print tab plus a user back on the ERP tab within 1.5 s turns a working print into "Pop-up diblokir" | Replace the focus check with a visibility check: the ERP tab records whether it became hidden after the click; only "never hidden for 1.5 s" means blocked. Regression test: hidden at 100 ms, visible again at 1 s, `ready` at 3 s → prints. Chrome check without focus emulation. User go-ahead 2026-10-28. **Fixed in `9b1613fa`**: the regression test failed on the focus code and passes now; Chrome: blocked text at 1.6 s without emulation; print tab held about 11 s with the user back on the ERP tab → printed, no toast |
| F3 | low | Rejected by user decision (2026-10-28: keep the approved text) | Recorded as a known limit in plan N7 |
| F4 | low | Accepted. **Fixed in `9b1613fa`** | N2 now has the N7 timeout text and points to the visibility check |
