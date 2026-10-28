# CODE review r4 (extra round, r3 fix diff): print popup on low-spec PCs

Reviewed commit: `7bda4bfe547ecccc4c9102b77e8261a20eedf665` (fix diff `4796c2c2..7bda4bfe`)
Reviewer: Codex CLI 0.164.0, `gpt-6.1-sol`, effort high (`codex exec -s read-only`), new session
Scope: verification of r3 F2 and F4 and of the changed code; the user approved this round over the cap
Earlier record: `docs/reviews/2026-10-28-print-popup-low-spec-render-code-branch-r3.md`

## Reviewer reply

Verdict: REVISE
Summary: [Certain] Skenario regresi F2 sudah diperbaiki, dan koreksi utama F4 sudah sesuai. Namun, pemeriksaan baru dapat membatalkan host yang terbuka pada jendela terpisah. Ada satu temuan medium dan satu low.

Findings:
- id: F5
  severity: medium
  rule: FQ01; testing-policy; plan N7
  path: apps/web/src/features/forecast/components/print-host.ts:38
  evidence: "[Certain] Jika ERP tetap visible tetapi kehilangan fokus, hidden tetap false. Tanpa ready pada detik 1,5, kode menutup channel sebagai blocked. Kode r3 menunggu karena hasFocus() bernilai false. [Likely] Ini terjadi ketika Shift+klik membuka host lambat pada jendela terpisah, sementara ERP masih terlihat. Kebijakan tersebut didukung tes ShiftLeftClick pada [sumber Chromium](https://chromium.googlesource.com/chromium/src/%2B/916c12f8dabe24c951bb6b306580f7d408f95049/third_party/blink/renderer/core/loader/navigation_policy_test.cc). Ready pada detik ketiga kemudian diabaikan. Tes baru hanya mencakup ERP yang pernah hidden."
  fix: "Pertahankan riwayat hidden. Hindari keputusan blocked dini ketika ERP kehilangan fokus. Tambahkan regresi visible sepanjang waktu, hasFocus=false, ready pada detik ketiga."
- id: F6
  severity: low
  rule: plan N2/N7
  path: docs/plans/2026-10-28-print-popup-low-spec-render.md:157
  evidence: "[Certain] Daftar kasus N2 masih menetapkan 'Focus kept for 1.5 s without ready' sebagai kondisi blocked. Ini bertentangan dengan N7 dan tes regresi F2: fokus kembali, tetapi riwayat hidden mempertahankan cetak."
  fix: "Ubah kriteria kasus N2 agar memakai riwayat visibility dan kondisi deteksi akhir yang disepakati."

Closure: F2: closed untuk skenario hidden → visible → ready yang diterima pada r3. Bukti: apps/web/src/features/forecast/components/print-host.ts:27 dan apps/web/src/test/forecast/components/print-host.test.ts:131, tes “prints a slow print tab after the user went back to the ERP tab before 1.5 s (CODE r3 F2)”. F4: closed untuk dua ketidaksesuaian asal. Bukti: docs/plans/2026-10-28-print-popup-low-spec-render.md:126 dan :132 sesuai konstanta print-host.ts:13. Teks timeout ditegaskan tes “stops on expired from the host and never posts the late report” pada print-host.test.ts:164. Sisa dokumentasi dicatat terpisah sebagai F6.

Coverage: Seluruh diff serta semua kode dan tes berubah dibaca penuh. N2/N7, host flow, UIT, security evidence, katalog frontend, dan testing policy diperiksa. Listener dilepas melalui stop saat ready atau timer 1,5 detik selesai. Nilai hidden awal membaca visibility saat pemasangan. Pemasangan terjadi dalam click task sebelum await pertama. Ready yang diproses sebelum timer membatalkan pemeriksaan; setelah keputusan blocked, channel ditutup. Tidak ditemukan perburukan false unresponsive; batas F3 tetap diterima dan tidak dibuka kembali.

Limitations: Tes, gate, dan browser tidak dijalankan. Skenario jendela terpisah merupakan inferensi sumber dan analisis kode, belum reproduksi browser. Tes belum memeriksa cleanup listener secara langsung, visibility awal hidden, atau urutan task tepat pada batas 1,5 detik. Tidak ada berkas diubah.
## Dispositions

| Finding | Severity | Disposition | Planned change |
|---|---|---|---|
| F5 | medium | Accepted (`print-host.ts:38`). A Shift+click opens the print tab as a window; the ERP tab stays visible but loses the focus, and a slow window is cancelled as blocked | Opened = the ERP tab became hidden OR lost the focus (`blur`) since the click; blocked only when neither happened within 1.5 s, and the tab had the focus at the click. Regression test: visible all the time, `blur` at 100 ms, `ready` at 3 s → prints. User go-ahead 2026-10-28 (round 5 over the cap). **Fixed in `87328b56`**: RED 2 cases on the r4 code, GREEN 456 tests; Chrome: real Shift+click, window held 3 s, ERP visible and blurred → printed, no toast |
| F6 | low | Accepted. **Fixed in `87328b56`** | N2 case list uses the same history criterion as N7 |
