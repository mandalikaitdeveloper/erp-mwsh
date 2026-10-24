# DESIGN review r6 — scope-limited verification of the r5 fixes (branch feature/pos-stock-documents)

Reviewer: Codex CLI 0.164.0 `gpt-6.1-sol`, effort high, `codex exec -s read-only` (user choice 2026-10-23). Author: Claude Code (claude-opus-5-5). Reviewed commit: `e7048c6f`. Scope: fix diff `248363fc..e7048c6f -- docs/modules`; record r5. This is the one scope-limited round after the cap of 5 (review-loop step 7). The fixes for V1-V5 are not reviewed by another model; the user decides on them (prompt-review rule 5).

Verdict: REVISE
Summary: [Certain] Perbaikan pada `e7048c6f` belum menutup seluruh temuan. Urutan lock baru membuka deadlock; pemetaan pemilik migrasi dan kriteria penerimaan audit masih belum lengkap.

R5 status:
- F1: fixed — `docs/modules/integration/stock-document/flow.md:80` mewajibkan seluruh ledger; `README.md:94` menguji movement sebelum opening dan lintas bulan.
- F2: partly fixed — `docs/modules/integration/stock-document/flow.md:98` menyerialkan PUT sebelum membaca assignment, tetapi memperkenalkan deadlock V1.
- F3: fixed — `docs/modules/integration/stock-document/flow.md:101` memeriksa trash setelah lock; `README.md:101` menambahkan race dengan soft delete.
- F4: fixed — `docs/modules/integration/stock-document/flow.md:40` menambahkan advisory lock dan pemeriksaan replay kedua sebelum pemeriksaan domain.
- F5: fixed — `docs/modules/integration/stock-document/flow.md:130` menetapkan satu insert movement; `README.md:96` menambahkan pemeriksaan 200 baris.
- F6: fixed — `docs/modules/integration/stock-document/flow.md:47` melewati primitive untuk dokumen seluruhnya nol; `README.md:92` mencakup apply, replay, dan konflik.
- F7: fixed — `docs/modules/integration/stock-document/ui.md:12` menetapkan parser melewati POST dalam daftar GET dan menyediakan rujukan dokumentasi. `README.md:99` mencakup parsing dan pemuatan halaman.
- F8: partly fixed — `docs/modules/integration/stock-document/flow.md:107` menangani scope, trash, dan batas 500, tetapi masih menyimpulkan pemilik aktif dari dokumen terakhir; lihat V2.
- F9: partly fixed — `docs/modules/integration/stock-document/data.md:87` menyimpan riwayat assignment; `flow.md:105` menyelaraskan lokasi summary log. Kriteria maksimum dan rollback belum ditambahkan; lihat V3.
- F10: fixed — `docs/modules/integration/stock-document/README.md:142` dan `README.md:143` menandai adaptasi POS serta reader sebagai rekomendasi tertunda.
- F11: fixed — `docs/modules/integration/stock-document/api.md:15` hanya mengembalikan outlet tanpa assignment aktif; `ui.md:53` mengatur chip dari detail client.
- F12: fixed — `docs/modules/integration/stock-document/README.md:131` mencatat pengecualian S05 beserta alasan kompatibilitas POS; AC12 menguji 422.
- F13: fixed — `docs/modules/integration/stock-document/README.md:3` mencatat tanggal demo dan plan yang belum ditulis; `README.md:26` memperbaiki rujukan opening.

Findings:
- id: V1
  severity: medium
  rule: D14, T07
  path: docs/modules/integration/stock-document/flow.md:98
  evidence: "[Certain] PUT mengambil client FOR UPDATE lalu outlet FOR UPDATE. Posting mengambil outlet FOR SHARE sebelum insert header, yang memiliki FK client (`data.md:43`). Skenario: posting memegang outlet; PUT memegang client lalu menunggu outlet; insert header menunggu KEY SHARE client. Terbentuk deadlock. Lock client implisit tersebut melanggar urutan domain → lokasi pada `apps/api/src/lib/stock-ledger.ts:46`."
  fix: "Ambil KEY SHARE client pada posting sebelum lock outlet, atau gunakan advisory lock per client untuk serialisasi PUT. Selaraskan diagram dan SOP D14. Tambahkan race deterministik posting versus PUT."
  disposition: Accepted, not re-reviewed (cap reached). A client save locks the client row FOR NO KEY UPDATE instead of FOR UPDATE. A header foreign key check takes KEY SHARE, which NO KEY UPDATE does not block, so the cycle posting(outlet) -> save(client) -> save waits outlet -> posting waits client cannot form (flow.md plan 2 step 1 and lock order level 1; SOP D14). AC17 adds a parallel posting and save.

- id: V2
  severity: medium
  rule: D01, T07
  path: docs/modules/integration/stock-document/flow.md:107
  evidence: "[Certain] Dokumen terakhir tidak membuktikan pemilik operasional saat migrasi. Contoh: A terakhir memposting MKG; operasi kemudian beralih ke B, tetapi B belum mengirim dokumen. Keduanya masih memiliki scope. Migrasi memilih A. Dokumen pertama B mendapat 422 dan masuk dead-letter. Definisi 'latest' juga tidak menentukan kolom waktu atau tie-breaker."
  fix: "Tetapkan preflight pemetaan pemilik aktif yang dikonfirmasi operator. Gunakan riwayat sebagai kandidat. Tentukan urutan deterministik dan hentikan relay sampai pemetaan selesai. Tambahkan kasus pergantian pemilik tanpa dokumen baru ke AC16."
  disposition: Accepted, not re-reviewed (cap reached). The plan 2 migration assigns nothing. The deploy pauses the POS relay, a read-only preflight lists candidates per outlet (latest header created_at, ties by id), the admin confirms the active owner in the client dialog, then the relay resumes (flow.md deploy of plan 2; AC16 rewritten, including an owner change without new documents).

- id: V3
  severity: medium
  rule: S02, T01, T07
  path: docs/modules/integration/stock-document/README.md:84
  evidence: "[Certain] BR18 kini menjadikan assignment sebagai audit lengkap, tetapi AC1–AC16 belum menguji kelengkapan audit maksimum atau rollback. BR17 juga menambah retensi outlet dengan assignment berakhir (`README.md:83`), sedangkan AC13 hanya mencakup outlet yang masih ditugaskan."
  fix: "Tambahkan AC plan 2 untuk penggantian 500 outlet, actor dan timestamp setiap perubahan, rollback seluruh assignment, serta summary hanya setelah sukses. Tambahkan kasus assignment diakhiri, outlet masuk trash, lalu clean tetap mempertahankannya."
  disposition: Accepted, not re-reviewed (cap reached). AC17 covers a 500-outlet replacement with actor and time per row, rollback of every row, and no summary log on failure. AC18 covers an ended assignment, trash, and outlet clean.

- id: V4
  severity: low
  rule: module-documentation
  path: docs/modules/integration/stock-document/flow.md:132
  evidence: "[Certain] Kolom Trigger menuliskan PUT `/api/app/integration-clients`. Endpoint existing berada di `/api/app/integration-clients/:code` (`apps/api/src/modules/application/integration-client/integration-client.route.ts:19`)."
  fix: "Pisahkan penulisan path POST koleksi dan PUT `/:code`."
  disposition: Accepted. The trigger cell names POST /api/app/integration-clients and PUT /api/app/integration-clients/:code.

- id: V5
  severity: low
  rule: D11, module-documentation
  path: docs/modules/integration/stock-document/api.md:34
  evidence: "[Certain] Deskripsi clean masih hanya menyebut outlet yang dipegang client. Perubahan `data.md:88` dan BR17 mewajibkan clean mempertahankan outlet dengan assignment aktif maupun berakhir."
  fix: "Selaraskan deskripsi endpoint clean dengan retensi seluruh riwayat assignment."

Coverage: Diff perbaikan, record r5 beserta dispositions, dan kelima dokumen modul pada `e7048c6f` dibaca. Pemeriksaan mencakup F1–F13, keputusan pengguna, pembagian dua plan, label plan, konsistensi API/UI/data, acceptance criteria, SOP decisions, idempotency, konkurensi, batching, dan rujukan kode yang berubah. Kode pendukung mencakup ledger, client service/route/controller, activity logger, parser/panel dokumentasi, serta tiga salinan referensi POS.

Limitations: Review statis terbatas pada perbaikan r5 dan dampaknya. Tidak menjalankan tes, gate, browser, atau reproduksi deadlock. Tidak mengubah, membuat, atau menghapus berkas.
  disposition: Accepted. The clean row in api.md keeps outlets with an assignment row, active or ended.

## Approval binding (L006)

| Round | Reviewed commit | Verdict | Open high/medium after the round | Fixed in |
|---|---|---|---|---|
| r5 | `248363fc` | REVISE | 3 high, 8 medium | `e7048c6f` |
| r6 (verification) | `e7048c6f` | REVISE | 3 medium (V1-V3) | next commit, not re-reviewed |
