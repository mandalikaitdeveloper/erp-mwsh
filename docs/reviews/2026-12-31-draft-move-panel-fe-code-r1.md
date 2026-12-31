# CODE review r1: draft move panel, track fe

Date: 2026-12-31 · Plan: `docs/plans/2026-12-31-draft-move-panel.md` · Reviewed commit: `d401e3b76` · Range: `origin/staging...d401e3b76 -- apps/web`
Builder: claude:claude-opus-5-6 · Reviewer: codex:gpt-6-luna high (`codex exec -s read-only`), chosen by the user
Result: REVISE. One medium finding (F1), accepted and fixed. Candidate lessons: L703, L704.

## Attempts

| Attempt | Slices | Result |
|---|---|---|
| 1 | 3 slices, files read by the reviewer | 3 × BLOCKED: the reviewer stopped before it read its files. No finding. Not counted as a review |
| 2 | 6 slices, files read by the reviewer | b1 APPROVED; 5 × BLOCKED for the same reason |
| 3 | the 5 blocked slices, every required file embedded in the prompt | 4 × APPROVED, a2 REVISE |

Slices: a1 = panel components of the supplier change; a2 = its schema, queries, hook, and the shared draft-action files; b1 = merge
panel; b2 = split page and routes; c1 = PO list and row menu; c2 = PO detail.

## Dispositions

- F1 (a2, medium, BR4 and U5): accepted. `startMoveRows` checked every line when the named line had left the draft. Now only a missing
  list means every line. Test first: `supplier-change-form.schema.test.ts` failed on the old code. `ui.md` U5 names the case.

## Reply, slice a1

Verdict: APPROVED  
Summary: [Certain] Tidak menemukan cacat berkeparahan tinggi atau sedang pada slice ini. Komponen mengikuti kontrak panel, pemetaan form, kontrol hasil mutasi, dan perilaku tutup yang ditetapkan dokumen.

Findings:
- Tidak ada.

Coverage: [Certain] Membaca `AGENTS.md`, `CLAUDE.md`, `docs/product-context.md`, seluruh module docs, plan, frontend rule catalog, OWASP list, testing policy, dan semua file slice yang disertakan. Memeriksa elemen serta state `ui.md` yang disentuh slice, aturan DS-F04, DS-G04, DS-O05, DS-B01, DS-M01, DS-M07, dan rule frontend terkait komponen, form, aksesibilitas, idempotensi, serta pengujian. Idempotency: not found; key dan pengiriman ulang dengan body yang sama diperiksa pada komponen dan tes. Race conditions: n/a untuk slice UI; penguncian dan tulis backend berada di track yang telah disetujui. N+1: not found; tidak ada panggilan API dalam loop pada slice. A01/API1/API5/API7: tidak ditemukan masalah pada slice UI; otorisasi backend bukan bagian slice. A02/API8: n/a, tidak ada konfigurasi keamanan yang berubah. A03: n/a, tidak ada dependensi yang berubah. A04: n/a, tidak ada rahasia atau kriptografi yang berubah. A05: tidak ditemukan injeksi pada render yang diperiksa. A06/API6: tidak ditemukan masalah alur sensitif UI. A07/API2: n/a, autentikasi tidak berubah. A08: n/a, mutasi dan pencatatan backend bukan bagian slice. A09: tidak ditemukan pencatatan sensitif pada slice. A10: penanganan hasil tak pasti dan kegagalan diperiksa; tidak ditemukan masalah. API3: tidak ditemukan pengiriman properti otoritatif dari slice. API4: tidak ditemukan pemanggilan berulang per baris. API9: n/a, inventaris endpoint tidak berubah. API10: n/a, tidak ada API pihak ketiga.

Limitations: Tidak menjalankan tes atau gate sesuai instruksi. Tidak memeriksa slice lain atau perilaku backend; verifikasi yang tersedia berasal dari bukti yang disertakan dalam prompt.

## Reply, slice a2

Verdict: REVISE  
Summary: [Certain] Ada satu temuan medium: daftar baris awal yang kosong atau tidak cocok memilih semua baris, termasuk saat panel dibuka dari tombol per item. Cakupan aturan keamanan yang bisa diperiksa tidak menunjukkan temuan lain.

Findings:
- id: F1
  severity: medium
  rule: BR4, U5
  path: apps/web/src/features/purchase/po/supplier-change/supplier-change-form.schema.ts:74-76
  evidence: `named.size === 0` membuat `checkedSlugs` kosong atau hanya berisi slug yang sudah tidak ada memilih semua baris. Skenario: tombol item mengirim slug baris yang telah hilang sebelum panel membaca draft; hasilnya semua baris tercentang, padahal U5 menetapkan hanya baris pemicu yang dipilih.
  fix: Bedakan `undefined` (pilih semua dari menu) dari daftar eksplisit kosong atau tidak cocok; jangan memilih semua saat daftar eksplisit tidak menghasilkan baris yang cocok.

Coverage: Dibaca seluruh berkas slice yang disematkan: blocker rows, panel/footer/frame, teks blocker, helper label draft, schema form, query factory, hook, dan lima berkas tes. Dicocokkan dengan Elements U5, U9–U14, States, permission matrix, rencana T13–T15, katalog aturan frontend, dan testing policy. Integritas: idempotency diperiksa pada hook dan tes FS10/FS12; race backend tidak termasuk slice frontend; N+1 diperiksa pada query options dan tes pemanggilan. OWASP: Idempotency — not found: hook menguji key, resend, dan outcome uncertain; Race conditions — n/a: tidak ada operasi backend atau state bersama lintas transaksi dalam slice; N+1 — not found: options dan preview dipanggil per input panel, bukan per baris. A01 Access control / API1 / API5 / API7 — not found: panel memeriksa izin kategori; endpoint dan otorisasi backend berada di luar slice; tidak ada URL eksternal atau redirect. A02 Misconfiguration / API8 — n/a: tidak ada perubahan konfigurasi atau transport. A03 Supply chain — n/a: tidak ada perubahan dependency. A04 Cryptography — n/a: tidak ada perubahan penyimpanan atau pemrosesan rahasia. A05 Injection — not found: tidak ada HTML mentah, SQL, atau URL buatan pengguna. A06 Insecure design / API6 — not found: UI memperlakukan hasil preview sebagai panduan; server tetap menentukan hasil. A07 Authentication / API2 — n/a: tidak ada perubahan autentikasi. A08 Data integrity — not found: mutasi memakai outcome layer dan idempotency key; efek database berada di backend. A09 Logging and alerting — n/a: tidak ada perubahan logging atau alert. A10 Exceptional conditions — not found: tes mencakup penolakan, jawaban hilang, dan kegagalan refresh. API3 Object properties — not found: converter hanya mengirim field kontrak bersama. API4 Resource consumption — not found: tidak ada loop pemanggilan API per baris atau batas baru yang dilonggarkan. API9 Inventory — n/a: tidak ada route atau integrasi baru. API10 Third-party APIs — n/a: tidak ada konsumsi API pihak ketiga.
Limitations: `CLAUDE.md` dan `docs/product-context.md` tidak disematkan, dan instruksi membatasi perintah hanya untuk memeriksa caller, helper, atau aturan DS. Tidak menjalankan git, tes, atau gate sesuai permintaan.

## Reply, slice b1

Verdict: APPROVED  
Summary: [Certain] Kelima file slice 3 sudah dibaca penuh. Tidak ditemukan temuan high atau medium pada picker, tabel, panel, batas merge, maupun test yang diperiksa.

Findings:
- Tidak ada.

Coverage: AGENTS.md, CLAUDE.md, product-context.md, seluruh README/ui/api/flow modul, seluruh plan, katalog aturan frontend, docs/DESIGN.md, lima file slice 3, dan baris Elements serta States UI yang relevan.

### Coverage (owasp.md)
- Idempotency: not found: panel menguji satu key, replay dengan key dan payload yang sama, serta alur jawaban hilang.
- Race conditions: n/a: slice ini hanya UI; kontrol konkurensi ada di backend.
- N+1: not found: panel membaca tiap draft terpilih; picker memakai query daftar dengan supplier dan pencarian.
- A01 Access control / API1 / API5 / API7: n/a: slice ini tidak menambah route atau URL tujuan yang dikendalikan pengguna.
- A02 Misconfiguration / API8: n/a: tidak mengubah konfigurasi transport atau server.
- A03 Supply chain: n/a: tidak mengubah dependency.
- A04 Cryptography: n/a: tidak mengelola rahasia, token, atau operasi kriptografi.
- A05 Injection: not found: tidak merender HTML mentah atau membangun query.
- A06 Insecure design / API6: not found: meninjau batas jumlah draft, konfirmasi, blocker, dan alur gagal.
- A07 Authentication / API2: n/a: tidak mengubah autentikasi.
- A08 Data integrity: not found: mutasi memakai hook merge dan alur idempotensi; panel tidak menulis langsung.
- A09 Logging and alerting: n/a: slice ini tidak mengubah logging atau alerting.
- A10 Exceptional conditions: not found: test mencakup draft gagal dimuat, refusal, stale version, dan jawaban hilang.
- API3 Object properties: not found: panel membentuk payload dari draft dan hasil preview; harga serta properti otoritatif tidak dikirim sebagai sumber kebenaran.
- API4 Resource consumption: not found: picker dan panel menghormati batas merge 10 draft.
- API9 Inventory: n/a: tidak mengubah route publik atau inventaris API.
- API10 Third-party APIs: n/a: tidak memanggil API pihak ketiga.

Limitations: Review ini terbatas pada slice 3 sesuai permintaan. Backend dan file lain di diff tidak ditinjau; tes dan gate tidak dijalankan.

## Reply, slice b2

Verdict: APPROVED  
Summary: [Likely] Tidak ada temuan high atau medium pada slice ini. Route lama mengarah ke tujuan yang didokumentasikan, dan halaman Pisah Priority tetap memakai form serta alur aksi yang ada.

Findings:
- Tidak ada.

Coverage: Slice 4: seluruh 12 file yang diminta; aturan frontend FA01–FA10, FT01–FT09, FD01–FD10, FF01–FF08, FU01–FU10, FS01–FS12, FQ01–FQ08; baris Elements dan States yang relevan di `ui.md`; kebijakan testing. Integritas: idempotency—tidak ditemukan masalah pada aksi Pisah Priority yang diperiksa; race conditions—n/a, slice tidak mengubah write backend; N+1—tidak ditemukan panggilan API per baris pada kode yang diperiksa. OWASP: A01/API1/API5/API7—tidak ditemukan masalah pada route yang diperiksa; A02/API8—n/a, tidak mengubah konfigurasi; A03—n/a, tidak mengubah dependency; A04—n/a, tidak mengubah kriptografi; A05—tidak ditemukan injeksi pada slice; A06/API6—tidak ditemukan masalah alur; A07/API2—n/a, tidak mengubah autentikasi; A08—n/a, tidak mengubah write backend; A09—n/a, tidak mengubah logging; A10—tidak ditemukan masalah penanganan error; API3—n/a, tidak mengubah kontrak; API4—tidak mengubah batas resource API; API9—n/a, tidak mengubah inventaris endpoint; API10—n/a, tidak menambah konsumsi API pihak ketiga.

Limitations: Saya tidak menjalankan perintah, tes, atau gate sesuai instruksi. `CLAUDE.md` dan `docs/product-context.md` tidak tersedia dalam teks yang disertakan; penilaian ini terbatas pada konteks repo dan artefak yang diberikan.

## Reply, slice c1

Verdict: APPROVED  
Summary: **[Certain]** Tidak ada temuan high atau medium pada slice ini. Menu baris, aksi gabung, pemulihan fokus, dan perilaku tabel/kartu selaras dengan aturan dan cakupan yang ditinjau.

Findings:
- Tidak ada.

Coverage:

- **Slice:** seluruh 6 komponen dan 4 berkas tes yang tercantum; Elements PO list dan matriks izin di `ui.md`; BR1, BR2, BR14; AC1, AC2, AC3, AC16, AC17.
- **Aturan:** frontend FA, FT, FD, FF, FU, FS, dan FQ yang relevan; DS-G04, DS-A02–A05; kebijakan tes; README, `api.md`, `flow.md`, dan plan.
- **Idempotency:** n/a — slice ini hanya membuka panel; tidak mengirim mutasi.
- **Race conditions:** n/a — slice ini tidak mengubah state bisnis atau menulis data.
- **N+1:** tidak ditemukan — komponen slice tidak menambahkan panggilan API per baris.
- **A01 Access control / API1 / API5 / API7:** tidak ditemukan — menu dan tautan detail dibatasi oleh permission baca/tulis; slice ini tidak menambah endpoint atau URL eksternal.
- **A02 Misconfiguration / API8:** n/a — tidak mengubah konfigurasi atau transport.
- **A03 Supply chain:** n/a — tidak mengubah dependensi.
- **A04 Cryptography:** n/a — tidak mengolah rahasia atau token.
- **A05 Injection:** tidak ditemukan — tidak ada HTML mentah, SQL, atau interpolasi ke sink berisiko.
- **A06 Insecure design / API6:** tidak ditemukan — aksi tetap bergantung pada izin dan server tetap menjadi otoritas.
- **A07 Authentication / API2:** n/a — tidak mengubah autentikasi.
- **A08 Data integrity:** n/a — slice ini tidak melakukan mutasi data.
- **A09 Logging and alerting:** n/a — tidak mengubah logging atau alert.
- **A10 Exceptional conditions:** tidak ditemukan pada slice yang ditinjau — daftar dan panel mempertahankan alur error yang ada.
- **API3 Object properties:** n/a — tidak mengirim atau membentuk request.
- **API4 Resource consumption:** tidak ditemukan — tidak menambah panggilan layanan per baris.
- **API9 Inventory:** n/a — tidak mengubah inventaris endpoint.
- **API10 Third-party APIs:** n/a — tidak memanggil API pihak ketiga.

Limitations: Tes, gate, dan pemeriksaan browser tidak dijalankan sesuai instruksi. Bukti hasilnya berasal dari ledger yang disertakan dalam prompt.

## Reply, slice c2

Verdict: APPROVED  
Summary: [Likely] Enam file dan empat test dalam slice ini selaras dengan alur panel detail, akses edit, dan perilaku blocker yang terlihat. Tidak ada temuan high atau medium.

Findings:
- Tidak ada.

Coverage:
- File slice: `po-blocker-strip.tsx`, `po-detail-actions.tsx`, `po-detail-items.tsx`, `po-detail-page.tsx`, `po-detail.tsx`, `po-draft-requirements.tsx`, serta empat test yang ditentukan.
- `ui.md`: baris Elements PO detail dan panel terkait, permission matrix, serta state akses yang tampak pada slice.
- Aturan frontend: FA01, FA04, FA10, FT01–FT09, FD03, FD05, FD08–FD10, FF05–FF08, FU01–FU05, FU08, FU10, FS01, FS09–FS12, FQ02–FQ05.
- Integritas: idempotency tidak berlaku pada interaksi slice ini; race condition tidak ditemukan pada state UI yang diperiksa; N+1 tidak ditemukan pada komponen yang diperiksa.
- OWASP:
  - Idempotency: n/a; slice ini tidak mengirim mutation.
  - Race conditions: not found; tidak ada write atau state transition server.
  - N+1: not found; komponen yang diperiksa tidak memanggil API per baris.
  - A01 Access control / API1 / API5 / API7: not found; kontrol detail mengikuti izin edit dan status; route/API tidak ada dalam slice.
  - A02 Misconfiguration / API8: n/a; konfigurasi tidak berubah.
  - A03 Supply chain: n/a; dependensi tidak berubah.
  - A04 Cryptography: n/a; kriptografi tidak berubah.
  - A05 Injection: not found; tidak ada HTML mentah atau URL dari input pengguna pada slice.
  - A06 Insecure design / API6: not found; interaksi yang diperiksa membatasi aksi menurut status dan izin.
  - A07 Authentication / API2: n/a; autentikasi tidak berubah.
  - A08 Data integrity: n/a; slice ini tidak menulis data.
  - A09 Logging and alerting: n/a; logging dan alerting tidak berubah.
  - A10 Exceptional conditions: not found; test memeriksa panel tetap terbuka saat pembacaan PO gagal.
  - API3 Object properties: n/a; tidak ada request atau response API yang diubah.
  - API4 Resource consumption: n/a; tidak ada endpoint atau batas resource yang diubah.
  - API9 Inventory: n/a; route atau integrasi tidak ditambah.
  - API10 Third-party APIs: n/a; integrasi pihak ketiga tidak berubah.

Limitations: Tidak menjalankan command, test, atau gate sesuai instruksi. Tidak memeriksa implementasi panel, hook, route, dan service di luar slice ini.
