# CODE review branch r1 — rm-supplier-currency

- Reviewed commit: 922043795ac5e826d088165cc2000813535a2cc6 (feature/supplier-material-currency; diff 3f282785..922043795ac5e826d088165cc2000813535a2cc6; 98 files, 0 deleted)
- Reviewer: codex-cli 0.167.0, gpt-6-luna, effort medium, read-only, 4 new sessions in parallel (slices w1 contract + API src 15 files, w2 API tests 20, w3 web 29, w4 docs 17; records not reviewed: 17 files in docs/reviews/)

## Slice w1

Verdict: APPROVED  
Summary: **[Certain]** Saya tidak menemukan temuan high atau medium pada slice w1. Implementasi yang ditinjau memasangkan harga dengan currency tautan, mempertahankan urutan lock yang didokumentasikan, dan mengikuti kontrak final.

Findings:
- -

Coverage: Membaca AGENTS.md, CLAUDE.md, product context, dokumen modul, plan, aturan backend dan frontend yang tersedia, DESIGN.md, testing policy, checklist review/auth/security, dan catatan review terkait. Meninjau diff w1 per bagian maksimal 150 baris serta berkas perubahan slice. Idempotency: tidak relevan untuk perubahan ini; alur kandidat yang ada tetap memakai idempotency. Race conditions: memeriksa urutan lock supplier → RM → link dan race evidence yang tersedia. N+1: memeriksa lookup dan penulisan batch `syncSuppliers`, import, serta reader yang berubah. OWASP: Idempotency—tidak ditemukan; Race conditions—tidak ditemukan pada inspeksi dan bukti yang tersedia; N+1—tidak ditemukan; A01/API1/API5/API7—tidak ada route atau permission baru, tenant n/a (S09), tidak ada URL eksternal; A02/API8—n/a, tidak ada perubahan konfigurasi; A03—n/a, tidak ada perubahan dependensi; A04/API2/A07—n/a, autentikasi dan kriptografi tidak berubah; A05—tidak ditemukan, SQL menggunakan parameter terikat; A06/API6—tidak ditemukan; A08—tidak ditemukan, penulisan harga dan currency berpasangan; A09—tidak ditemukan, logging tidak berubah; A10—tidak ditemukan; API3—tidak ditemukan, field respons sesuai kontrak; API4—follow-up batas array yang sudah tercatat, di luar perubahan ini; API9—n/a, tidak ada route berubah; API10—n/a, tidak ada integrasi eksternal berubah.

Limitations: Tidak menjalankan tes atau gate sesuai instruksi. Pemeriksaan race, SQL, dan cakupan OWASP bersifat statis; tidak memverifikasi perilaku runtime.
## Slice w2

Verdict: APPROVED  
Summary: [Certain] Tidak ada temuan high atau medium pada slice w2. Pengujian mencakup currency per link, batas transaksi PO, migrasi, idempotency yang terkait, race, dan N+1 sesuai spec dan plan.

Findings:
- Tidak ada.

Coverage: Membaca AGENTS.md, CLAUDE.md, product context, dokumen modul, plan T1–T16/N1–N7/Ledger, diff w2, serta catatan review backend dan frontend sebelumnya. Memeriksa katalog backend dan frontend, OWASP, DESIGN.md, testing policy, dan checklist review/security/auth yang relevan. Integrity: Idempotency—tidak ditemukan regresi pada alur kandidat yang mempertahankan replay/key; Race—tidak ditemukan, test held-lock mencakup urutan race dalam flow.md; N+1—tidak ditemukan, tes `syncSuppliers` membandingkan jumlah query untuk satu dan tiga supplier. OWASP: A01/API1/API5/API7—n/a, slice hanya mengubah tes; A02/API8—n/a, tidak ada konfigurasi atau route berubah; A03—n/a, tidak ada dependency berubah; A04—n/a, tidak ada kriptografi; A05—tidak ditemukan pada SQL parametrik dan fixture yang diperiksa; A06/API6—tidak ditemukan pada skenario abuse yang diuji; A07/API2—n/a, autentikasi tidak berubah; A08—tidak ditemukan, pengujian memeriksa pasangan harga-currency dan constraint migrasi; A09—n/a, tidak ada logging atau alerting berubah; A10—tidak ditemukan pada skenario error yang diuji; API3—tidak ditemukan pada pengujian kontrak; API4—n/a, tidak ada permukaan resource baru; API9—n/a, tidak ada route atau inventory API berubah; API10—n/a, tidak ada integrasi pihak ketiga berubah.

Limitations: Tidak menjalankan tes atau gate sesuai instruksi. Tidak meninjau perilaku produksi di slice lain; merujuk hasil review dan bukti sebelumnya hanya untuk konteks.
## Slice w3

Verdict: APPROVED  
Summary: [Likely] Saya tidak menemukan temuan high atau medium pada slice w3. Perubahan form membawa mata uang per link ke request, dan PO membandingkan mata uang harga master per baris.

Findings:
- Tidak ada.

Coverage: [Likely] Slice w3: seluruh 30 berkas dalam daftar slice ditinjau melalui diff; berkas implementasi dan konteks terkait dibaca dari worktree. Konteks: AGENTS.md, CLAUDE.md, product context, docs modul, plan T1–T16/N1–N7, katalog aturan BE/FE, DESIGN.md, testing policy, serta checklist review/security/auth yang berlaku. Integritas: idempotency n/a (slice tidak menambah POST dokumen/uang); race conditions n/a (tidak mengubah operasi backend); N+1 tidak ditemukan setelah memeriksa pemuatan opsi supplier dan query RM. OWASP: A01/API1/API5/API7 n/a (tidak menambah route atau panggilan URL); A02/API8 tidak berubah; A03 tidak ada dependency baru; A04 tidak menyentuh kriptografi; A05 tidak menambah jalur injeksi; A06/API6 tidak menambah alur bisnis berisiko; A07/API2 tidak menyentuh autentikasi; A08 tidak mengubah mutasi backend/log; A09 tidak mengubah logging; A10 penanganan submit dan error form diperiksa; API3 kontrak request dibentuk dari field form dan mata uang wajib dikonversi sebelum submit; API4 tidak menambah beban API; API9 n/a untuk slice frontend; API10 tidak mengubah konsumsi API pihak ketiga.

Limitations: Saya tidak menjalankan tes atau gate sesuai instruksi. Catatan hasil gate yang diberikan dalam konteks tidak saya verifikasi ulang.
## Slice w4

Verdict: APPROVED  
Summary: **[Certain]** Slice w4 tidak menambah temuan high atau medium. Saya menemukan satu ketidakakuratan dokumentasi berisiko rendah tentang lock migrasi.

Findings:
- id: F1
  severity: low
  rule: module-documentation
  path: docs/modules/inventory/rm-supplier-currency/data.md:48
  evidence: Dokumen menyatakan “migration needs no table lock”, tetapi migrasi menjalankan `UPDATE` lalu `ALTER TABLE ... SET NOT NULL`. Pernyataan itu dapat memberi kesan migrasi tidak mengambil lock.
  fix: Jelaskan bahwa migrasi tidak memakai perintah lock eksplisit, tetapi operasi SQL tetap mengambil lock; atau batasi klaim tersebut pada asumsi rollout yang menghentikan semua penulis.

Coverage: AGENTS.md, CLAUDE.md, docs/product-context.md, docs/DESIGN.md, docs/conventions/testing-policy.md, aturan module-documentation, seluruh plan T1–T16/N1–N7/Ledger, README/API/data/flow/UI modul, indeks modul dan PRD, Postman, lessons L119–L124, serta UIT diperiksa. Catatan review CODE dan security sebelumnya dibaca untuk konteks slice lain. Idempotency: tidak ada endpoint idempoten baru di slice ini; catatan review sebelumnya menyebut tes replay yang ada tetap dipertahankan. Race conditions: flow mendokumentasikan skenario dan tes held-lock; CODE review backend r3 menyetujui perbaikan lock order dengan satu risiko rendah yang diterima. N+1: plan mencatat pemeriksaan batch pada `syncSuppliers` dan pembaca; tidak ada kode pembaca baru di slice w4. A01/API1/API5/API7: tidak ada perubahan route atau otorisasi pada slice; tenant isolation n/a (S09). A02/API8: tidak ada perubahan konfigurasi keamanan. A03: tidak ada perubahan dependensi. A04: tidak ada perubahan kriptografi. A05: Postman hanya menambahkan `currency` pada tiga contoh RM; tidak ada perubahan query atau rendering. A06/API6: skenario penyalahgunaan tercantum pada README modul. A07/API2: tidak ada perubahan autentikasi. A08: README menyatakan aktivitas PO tercatat dan PO posted tidak diubah. A09: tidak ada perubahan logging atau alerting. A10: dokumentasi menyebut respons validasi dan skenario lock; tidak ada perubahan penanganan error. API3: kontrak dan perubahan properti dirujuk di `api.md`; kode kontrak diperiksa di slice sebelumnya. API4: follow-up batas panjang array supplier dicatat sebagai risiko yang sudah ada. API9: Postman diperbarui; ledger mencatat `postman:validate` lulus. API10: tidak ada konsumsi API pihak ketiga baru.

Limitations: Saya tidak menjalankan tes atau gate sesuai instruksi. UIT berstatus belum dijalankan. Review kode di luar slice w4 mengacu pada catatan review yang diberikan dan ledger plan.
## Dispositions

- All four slices APPROVED. w4 F1 (low, docs/modules/inventory/rm-supplier-currency/data.md:48 "needs no table lock" overstates: UPDATE and SET NOT NULL still take locks): accepted risk, not fixed, so the approval stays bound to 922043795ac5e826d088165cc2000813535a2cc6; offered to the user as a follow-up edit.
