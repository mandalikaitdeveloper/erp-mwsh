# CODE review r1 — purchase transaction control, be basis (be-approval-doc track)

- Reviewed commit: `f9084e275d` (diff `d8ca145550..f9084e275d`, T8–T14 and the bulk code fix)
- Reviewer: codex `gpt-6-luna`, effort high, read-only cli; 9 slices of 392–955 diff lines and one tail read (b1-s3at: b1-s3a skipped lines 181–200); the read audit shows every range read
- Not in a slice: `apps/api/src/test/purchase/po/po.cancel-dialog.fixture.json` (re-recorded golden output; its test is in b1-s3b)
- Verdict: REVISE (b1-s1b, b1-s4a); open high: 0; medium: 2, both fixed (r2)

## b1-s1a

Verdict: APPROVED  
Summary: [Certain] Saya tidak menemukan temuan high atau medium pada slice yang ditinjau. Upload dokumen, pemeriksaan izin dan pemisahan tugas, jalur publish, serta replay idempotensi sesuai kontrak yang diperiksa.

Findings:
- None.

Coverage: Diff dibaca seluruhnya: baris 1–200, 201–400, 401–600, 601–800, dan 801–842. Dibaca penuh baris plan T8, T12, dan T13; instruksi AGENTS.md (skim), .agents/prompt-review.md, lima dokumen modul yang ditargetkan, rules backend, checklist backend code review dan security review, serta .agents/skills/backend-dev-flow/references/rules/owasp.md. Pemeriksaan mencakup MIME berbasis konten, batas ukuran, SHA-256, nama dan S3 key, pergantian dokumen aktif, bulk submit, izin, separation of duty, idempotensi dengan file, replay paralel, dan race kondisi. OWASP coverage: Idempotency — tidak ditemukan, key/hash/replay dan cleanup diperiksa; Race conditions — tidak ditemukan, transaksi dan lock diperiksa; N+1 — tidak ditemukan pada jalur yang berubah; A01 Access control / API1 / API5 / API7 — tidak ditemukan pada endpoint yang ditinjau; A02 Misconfiguration / API8 — tidak ditemukan, body limit diperiksa; A03 Supply chain — n/a, dependensi tidak berubah; A04 Cryptography — tidak ditemukan pada hashing dokumen; A05 Injection — tidak ditemukan pada input dan logging yang berubah; A06 Insecure design / API6 — tidak ditemukan; A07 Authentication / API2 — n/a, autentikasi tidak berubah; A08 Data integrity — tidak ditemukan, mutasi dan riwayat diperiksa; A09 Logging and alerting — tidak ditemukan pada activity log yang berubah; A10 Exceptional conditions — tidak ditemukan pada cleanup dan error path yang diperiksa; API3 Object properties — tidak ditemukan pada schema/form yang berubah; API4 Resource consumption — tidak ditemukan, batas upload diperiksa; API9 Inventory — n/a, route baru tidak ditambahkan; API10 Third-party APIs — n/a, integrasi pihak ketiga tidak berubah.

Limitations: Tes dan gate tidak dijalankan sesuai instruksi. Kesimpulan ini berdasarkan diff dan kode yang dapat dibaca; bukti eksekusi tes berasal dari laporan worker, bukan sesi review ini.

## b1-s1b

Verdict: REVISE  
Summary: **[Certain]** Satu kasus akses yang diwajibkan T12 belum diuji: penolakan `act-as` pada endpoint approve. Tes lain yang ditinjau mencakup replay, konflik, race dengan lock tertahan, serta respons 401 dan 403.

Findings:
- id: b1-s1b-F1
  severity: medium
  rule: S01, S14, T02, T11
  path: apps/api/src/test/purchase/po/approval/approve-with-document.routes.test.ts:17
  evidence: T12 pada `docs/plans/2026-12-29-purchase-transaction-control.md:117` mewajibkan “AB5 act-as gets 403”. Grup tes akses hanya menguji tanpa token, token read-only, kategori izin salah, dan pemohon sendiri. Pencarian tes approval tidak menemukan kasus `act-as`; route memang memasang `forbidActAs`, tetapi perilaku itu belum dibuktikan untuk endpoint ini.
  fix: Tambahkan tes route dengan token `act-as` yang memegang izin approve. Tegaskan respons 403 dan tidak ada dokumen, objek S3, atau perubahan status.

Coverage: Membaca seluruh diff: baris 1–200, 201–400, dan 401–584. Membaca penuh baris plan T12; memeriksa fixture dan tiga berkas tes yang ditambah, serta jalur approve pada service, controller, dan route. Memeriksa bagian relevan dari README, UI, API, data, dan flow modul; aturan backend, checklist code review, security review, auth, testing policy, DESIGN, serta seluruh tabel dan report block OWASP. Idempotency: replay, konflik, dan paralel; race: lock tertahan; N+1: tidak ada daftar atau loop query pada jalur tes ini. OWASP: A01/API1/API5/API7—izin route dan `act-as`, finding AB5; A02/API8—body limit; A03—tidak relevan, tanpa dependensi; A04—tidak relevan, tanpa perubahan kriptografi; A05—input multipart ketat; A06/API6—SoD dan idempotency; A07/API2—401; A08—history dan log; A09—log aktivitas; A10—cleanup objek pada kegagalan; API3—DTO respons; API4—batas body dan ukuran file; API9—tidak ada perubahan inventaris route; API10—tidak ada API pihak ketiga.  
Limitations: Tes, gate, dan git tidak dijalankan sesuai instruksi. Tidak menilai tes sweep N10 atau golden fixture karena berada di luar slice.

## b1-s1c

Verdict: APPROVED  
Summary: [Certain] Tidak ditemukan temuan medium atau high pada sweep publish dengan dokumen dan pengujian policy, hierarchy, decision, serta flag-off yang diubah.

Findings:
- Tidak ada.

Coverage: AGENTS.md (skim); `.agents/prompt-review.md`; seluruh diff, rentang 1–200, 201–400, dan 401–507; seluruh lima file modul purchase transaction-control; baris T13 lengkap pada plan; helper fixture yang dipakai perubahan; backend rule catalog, checklist code-review dan security-review, serta testing policy. Integritas: idempotency—hash dokumen hanya berubah saat file dikirim, replay dan konflik diuji; race—sweep ini menyesuaikan request replay; N+1—tidak ada query per baris baru pada perubahan. OWASP: A01/API1/API5/API7—n/a, tidak ada perubahan route produksi; A02/API8—n/a, tidak ada perubahan konfigurasi; A03—n/a, tidak ada dependency; A04—n/a, tidak ada perubahan kriptografi; A05—n/a, tidak ada perubahan query atau pemrosesan input produksi; A06/API6—tidak ditemukan pada skenario publish dan flag yang diperiksa; A07/API2—n/a, autentikasi produksi tidak berubah; A08—pengujian memeriksa replay, efek dokumen, dan activity log; A09—pengujian memeriksa jumlah activity log; A10—pengujian mencakup penolakan format, gate, dan ukuran; API3—n/a, kontrak produksi tidak berubah; API4—pengujian mencakup batas ukuran body; API9—n/a, tidak ada route; API10—n/a, tidak ada pemanggilan API pihak ketiga.

Limitations: Tes dan gate tidak dijalankan sesuai instruksi. Hasil eksekusi yang dilaporkan worker tidak tersedia dalam bahan review ini.

## b1-s2a

Verdict: APPROVED  
Summary: [Certain] Tidak ada temuan medium atau high pada shared revision core. Urutan lock, pemeriksaan versi, pembacaan pending, flag viewer, dan penulisan revisi sesuai fokus slice.

Findings:
- Tidak ada.

Coverage: [Certain] Diff dibaca seluruhnya: baris 1–200, 201–400, 401–600, dan 601–759. Membaca penuh baris plan T11; membaca AGENTS.md, `.agents/prompt-review.md`, aturan backend, checklist backend code review dan security review, serta konteks modul transaction-control. Memeriksa helper N6, pending row writer, viewer flags, split family reader, work-order sums helper, tes query count dan held lock, serta implementasi lock PO tetangga. Tidak ada file frontend yang disentuh slice ini.

Limitations: [Certain] Tes dan gate tidak dijalankan sesuai instruksi. Bukti eksekusi tes berasal dari laporan worker, bukan diverifikasi ulang di sesi ini.

## b1-s2b

Verdict: APPROVED  
Summary: [Certain] Tidak ada temuan medium atau high pada slice ini. Parser riwayat, pemetaan timeline, dan pembacaan event Recommendation sesuai kontrak serta cakupan T8.

Findings:
- Tidak ada.

Coverage: Membaca AGENTS.md dan `.agents/prompt-review.md`; seluruh diff pada rentang 1–200 dan 201–400, termasuk baris 392; baris plan T8 dan T10 secara penuh; file yang disentuh pada diff; `docs/modules/purchase/transaction-control/{README.md,ui.md,api.md,data.md,flow.md}`; kontrak terkait di `packages/shared/src/`, termasuk enum dan schema timeline; aturan backend, frontend, dan checklist review/security backend.  
Limitations: Tes dan gate tidak dijalankan sesuai instruksi review.

## b1-s3a

Verdict: APPROVED  
Summary: [Certain] Saya tidak menemukan temuan high atau medium pada diff slice ini. Request pembatalan, replay idempotency, lock order N6, dan pemisahan efek `applyCancelRemainder` sesuai fokus T14.

Findings:
- Tidak ada.

Coverage: Membaca diff lengkap `/tmp/purchase-revision/PU3/review/b1-s3a.diff`: baris 1–200, 201–400, dan 401–541. Membaca AGENTS.md, `.agents/prompt-review.md`, T14 penuh di `docs/plans/2026-12-29-purchase-transaction-control.md`, aturan backend, checklist `backend-code-review` dan `backend-security-review`, serta `owasp.md`. Memeriksa kode yang berubah di `po.service.ts`, `po.controller.ts`, `po.route.ts`, fixture `cancel-remainder.ts`, dan test `cancel-request.test.ts`; mencocokkan schema cancel di `packages/shared/src/purchase/po/po.schema.ts`, helper lock dan replay, serta bagian relevan dari docs transaksi purchase. Cakupan integritas: idempotency—scope actor, hash, replay, conflict, penyimpanan dalam transaksi; race—PO lock, urutan N6, transaksi caller; N+1—query yang diperiksa tidak berjalan per baris. OWASP: A01/API1/API5/API7 tidak ditemukan pada jalur yang ditinjau; A02 n/a, tidak ada perubahan konfigurasi; A03 n/a, tidak ada dependensi; A04 n/a, tidak ada perubahan kriptografi; A05 tidak ditemukan, SQL bertag dan input divalidasi; A06 tidak ditemukan pada alur yang ditinjau; A07 n/a, autentikasi tidak berubah; A08 tidak ditemukan, mutasi mencatat aktivitas dan replay tidak mencatat duplikat; A09 tidak ditemukan pada log yang ditinjau; A10 tidak ditemukan pada jalur error yang ditinjau; API3 tidak ditemukan, body memakai schema bersama dan server menentukan actor/status; API4 tidak ditemukan pada input dan query yang ditinjau; API9 n/a, tidak ada route baru; API10 n/a, tidak ada pemanggilan API pihak ketiga.

Limitations: Tes dan gate tidak dijalankan sesuai instruksi. Bukti hasil eksekusi berasal dari laporan worker, bukan diverifikasi dalam sesi ini.

## b1-s3at

Verdict: APPROVED  
Summary: **[Certain]** Rentang diff 150–260 memisahkan validasi dan penulisan tanpa mengubah urutan validasi atau batas transaksi yang terlihat. Tidak ada temuan high atau medium.

Findings:
- Tidak ada.

Coverage: Membaca diff `/tmp/purchase-revision/PU3/review/b1-s3a.diff` baris 150–260, termasuk 181–200; konteks penuh `po.service.ts` baris 2400–2765 dan `po.controller.ts` baris 55–80; baris plan T14; `AGENTS.md` (skim); `.agents/prompt-review.md`; katalog backend; checklist review backend dan security. Memeriksa pemisahan `planCancelRemainder`/`writeCancelRemainder`, transaksi pemanggil, update batch, dan batas apply.  
Limitations: Tidak menjalankan tes atau gate sesuai instruksi. Tidak memeriksa seluruh file diff di luar rentang yang ditentukan.

## b1-s3b

Verdict: APPROVED  
Summary: **[Certain]** Tidak ada temuan high atau medium pada sweep fixture pembatalan. Pengujian yang diubah menerapkan efek pembatalan melalui helper, dan race assertion yang disentuh mengikuti urutan lock unit sebelum baris PO.

Findings:
- Tidak ada.

Coverage: `AGENTS.md` (skim); `.agents/prompt-review.md`; diff lengkap pada `/tmp/purchase-revision/PU3/review/b1-s3b.diff`, rentang 1–200, 201–400, dan 401–600 (berkas berisi 546 baris); baris plan T14 dan catatan yang dirujuknya; `docs/modules/purchase/transaction-control/README.md`, `ui.md`, `api.md`, `data.md`, dan `flow.md`; `backend-dev-flow/references/rules.md`; checklist `backend-code-review` dan `backend-security-review`; serta helper `cancel-remainder.ts` dan test `cancel-request.test.ts` untuk memeriksa pola request dan apply. Fokus pemeriksaan mencakup makna fixture sweep, race assertions, idempotency, stale data, dan N+1.

Limitations: Tidak menjalankan tes atau gate sesuai instruksi. Pemeriksaan berfokus pada slice dan risiko yang diminta; tidak menilai implementasi inti T14 atau golden fixture yang berada di luar slice.

## b1-s4a

Verdict: REVISE  
Summary: [Certain] Test ini belum mencakup seluruh CHECK dan foreign key dalam migration, sesuai fokus review. Kasus suffix tanpa base dan base tanpa suffix sudah diuji.

Findings:
- id: b1-s4a-F1
  severity: medium
  rule: D13, T11
  path: apps/api/src/test/migration/po-transaction-control.migration.test.ts:213
  evidence: Test mencakup sebagian CHECK dan unique constraint, tetapi tidak menguji `purchase_order_revisions_decision_check` atau `purchase_order_revisions_snapshot_check` (migration.sql:126–128, 136–138). Tidak ada kasus yang memaksa lima foreign key migration gagal (migration.sql:93–106). Jika constraint tersebut dihapus atau diubah, test tetap dapat lulus.
  fix: Tambahkan kasus penolakan untuk kedua CHECK yang belum diuji serta setiap FK: `purchase_orders.split_from_po_id`, dokumen `po_id` dan `revision_id`, revisi `po_id` dan `child_po_id`. Pastikan tiap kasus memeriksa SQLSTATE dan nama constraint.

Coverage: Dibaca penuh: AGENTS.md (skim), `.agents/prompt-review.md`, seluruh diff pada rentang 1–200, 201–400, 401–467; file baru `apps/api/src/test/migration/po-transaction-control.migration.test.ts`; kedua migration PU3; `docs/modules/purchase/transaction-control/{README.md,ui.md,api.md,data.md,flow.md}`; baris plan T9 dan ledger T9; katalog backend, checklist code/security review, serta `rules/owasp.md`. Fokus integritas: idempotency n/a untuk migration test ini; race diperiksa pada unique index dan series guard, tanpa parallel test dalam slice; N+1 n/a karena test tidak memuat query daftar. OWASP: A01/API1/API5/API7 n/a; A02/API8 n/a; A03 n/a; A04 n/a; A05 diperiksa pada SQL test dan tidak ada input SQL dinamis; A06/API6 diperiksa pada constraint dan coverage test, temuan F1; A07/API2 n/a; A08 diperiksa pada migration constraints, temuan F1; A09 n/a; A10 diperiksa pada savepoint/refusal helper; API3 n/a; API4 diperiksa pada test bounded, tidak ada query aplikasi; API9 n/a; API10 n/a. Kode produk, route, kontrak shared, serta aturan UI tidak berubah pada slice.

Limitations: Tidak menjalankan test atau gate sesuai instruksi. Verifikasi perilaku database aktual dan hasil test mengandalkan bukti worker yang tidak tersedia dalam materi review.

## b1-s4b

Verdict: APPROVED  
Summary: [Certain] Tidak ada temuan high atau medium pada diff slice ini. Perubahan edge, fixture cleanup, dan adaptasi tes yang diperiksa sesuai dengan perilaku revisi yang dirujuk.

Findings:
- Tidak ada.

Coverage: Membaca seluruh diff `/tmp/purchase-revision/PU3/review/b1-s4b.diff` pada rentang 1–200, 201–400, 401–600, 601–800, dan 801–955. Memeriksa `AGENTS.md`, `.agents/prompt-review.md`, katalog aturan backend dan frontend, `apps/api/src/test/fixtures/cancel-remainder.ts`, serta konteks README modul dan plan. Membaca baris plan T8–T14. Meninjau perubahan arch edge, setup, fixture cleanup, tes cancel, approve, submit, serta panggilan `cancelRemainderForTest`.

Limitations: Tidak menjalankan tes atau gate sesuai instruksi. Dokumen modul dan katalog review/security yang dirujuk tidak seluruhnya dapat diperiksa penuh dalam sesi ini; tidak ada perubahan frontend atau UI pada diff yang diperiksa.

## Dispositions

- b1-s1b-F1 (medium): accepted. Fixed in `b34a606f81`: AB5 act-as 403 on approve and on submit with a document, with no signed row, no S3 put, and no status change.
- b1-s4a-F1 (medium): accepted. Fixed in `cbd1c2ad22`: refusal cases for `purchase_order_revisions_decision_check`, `_snapshot_check`, and the five FKs, with SQLSTATE and constraint name; a passing case per CHECK.
