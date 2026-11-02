# CODE review fe r1 — wo-single-approval, slice s2-services-bulk-layout

Reviewed commit: 901e89ff (worktree ERP-FLAMBOYAN-wosa-fe) · Reviewer: codex-cli 0.163.0 · Model: gpt-6.1-sol · Effort: high · Mode: read-only

Verdict: REVISE
Summary: [Certain] Slice s2 pada target `901e89ff` memiliki risiko menyetujui WO dari periode lama. Temuan lain mencakup seleksi asinkron, pemulihan konflik, fallback settings, dan akses inbox.

Findings:

- id: F1
  severity: high
  rule: BR2, AC25
  path: apps/web/src/features/purchase/po/candidates/components/candidates-list.tsx:87
  evidence: Seleksi tidak direset saat periode berubah. Parent `candidates-card.tsx:49` merender komponen tanpa key periode. Pilih RM pada September, pindah Oktober: checkbox RM tetap terpilih berdasarkan `rm_slug`, tetapi `toBulkRequest` mengirim `workOrderId` September. Jika periode lama masih terbuka, WO September disetujui.
  fix: Ikat seleksi pada kategori dan periode. Reset sebelum menampilkan dataset baru. Uji pergantian periode dengan slug RM sama dan ID WO berbeda.

- id: F2
  severity: medium
  rule: AC25, FT04
  path: apps/web/src/features/purchase/po/candidates/use.candidates.ts:139
  evidence: Setelah await, `setSelection(retainFailedRows(selection, summary.failedIds))` memakai snapshot sebelum request. Checkbox tetap aktif selama pending. Pilihan baru hilang saat respons datang. Pada Recommendation, perubahan view memanggil `clear()`, tetapi respons lama dapat mengembalikan seleksi gagal dari view sebelumnya.
  fix: Gunakan identitas request dan generasi view. Abaikan hasil seleksi dari generasi lama. Bekukan checkbox selama pending atau gabungkan hasil secara aman.

- id: F3
  severity: medium
  rule: AC25, FD05
  path: apps/web/src/features/purchase/po/candidates/candidates.bulk.ts:73
  evidence: `retainFailedRows` menyimpan objek lama, termasuk `version`. WO versi 1 gagal `STALE_RM_WORK_ORDER`; refetch menampilkan versi 2, tetapi retry tetap mengirim versi 1. Jika refetch menunjukkan APPROVED, checkbox dan pesan hilang karena kandidat menjadi null, sementara seleksi masih memuat WO tersebut.
  fix: Rekonsiliasi seleksi setelah refetch. Minta pemilihan ulang untuk versi berubah. Keluarkan WO yang tidak lagi eligible. Pertahankan pesan hasil secara terpisah.

- id: F4
  severity: medium
  rule: BR3, BR9, FU04
  path: apps/web/src/features/purchase/po/use.po.ts:70
  evidence: Fallback `po_approval_enabled ?? true` dipakai sebagai mode aksi. Pada deployment flag-off, settings lambat atau gagal membuat `submit-dialog.tsx:46` menampilkan “Ajukan approval”. Tombol tetap aktif pada `:127`; submit kemudian langsung menerbitkan PO. Dampak ini melampaui flash sidebar dalam F1 security yang diterima.
  fix: Pertahankan fallback kompatibilitas, tetapi blokir submit sampai mode server diketahui. Tampilkan loading, error, dan retry settings.

- id: F5
  severity: medium
  rule: BR9, AC21, FU04
  path: apps/web/src/features/purchase/po/use.po.ts:76
  evidence: `query.data?.total ?? 0` menyamakan loading/error dengan hasil kosong. Saat flag-off dan request approvals gagal, `applyApprovalInbox` menyembunyikan inbox walaupun PO pending masih ada. Pengguna tidak mendapat status error atau kontrol retry.
  fix: Kembalikan status query. Sembunyikan inbox hanya setelah respons sukses membuktikan total nol. Pertahankan akses saat count belum diketahui.

- id: F6
  severity: medium
  rule: FS01, AC25
  path: apps/web/src/features/purchase/po/candidates/components/bulk-approve.tsx:54
  evidence: Permission “Pilih semua” berasal dari `viewCandidates[0]`, bukan kategori seleksi atau kandidat yang boleh diapprove pengguna. View TESTER dapat mencampur kategori. Jika baris pertama IMPORT dan pengguna hanya memiliki LOCAL candidate-approve, checkbox LOCAL tampil tetapi “Pilih semua” hilang, termasuk setelah LOCAL dipilih.
  fix: Tentukan kategori dari seleksi, lalu kandidat berizin. Hitung header dan operasinya dari kandidat yang sesuai permission serta kategori tersebut.

- id: F7
  severity: low
  rule: FS01
  path: apps/web/src/components/layout/sidebar-nav.tsx:240
  evidence: `usePurchaseSettings()` berjalan untuk seluruh pengguna sidebar. Kontrak `GET /po/settings` membutuhkan salah satu permission purchase-read. Pengguna inventory tanpa akses purchase tetap mengirim request yang pasti 403.
  fix: Tambahkan gating query berdasarkan permission purchase-read. Pertahankan pemanggilan hook tanpa kondisi.

- id: F8
  severity: low
  rule: FA04
  path: apps/web/src/features/forecast/rm/use.recommendation-bulk.ts:4
  evidence: Hook mengimpor `BulkApproveColumnState` dari `components/bulk-approve`. Ketergantungan tipe berjalan dari hooks menuju components, berlawanan dengan arah layer.
  fix: Pindahkan tipe state bersama ke berkas logika bulk. Impor tipe tersebut dari hook dan komponen.

- id: F9
  severity: low
  rule: FT06
  path: apps/web/src/features/purchase/po/candidates/components/bulk-approve.tsx:28
  evidence: Tiga komponen baru memakai tipe props inline: `BulkApproveRowCheckbox`, `BulkApproveSelectAll`, dan `BulkApproveBar`. FT06 mewajibkan named Props type/interface.
  fix: Deklarasikan tipe props bernama untuk ketiga komponen.

- id: F10
  severity: low
  rule: FA05
  path: apps/web/src/features/purchase/po/candidates/components/bulk-approve.tsx:5
  evidence: Berkas baru memakai `../../po-permissions` dan `../candidates.bulk`. Tambahan pada `components/table/columns.tsx:6` juga memakai `../../candidates.bulk`. FA05 mewajibkan alias `@/` untuk impor lintas folder.
  fix: Gunakan alias absolut pada impor lintas folder yang ditambahkan.

Coverage: Seluruh 18 berkas slice dibaca penuh:

- `apps/web/src/components/layout/`: `sidebar-nav.tsx`, `sidebar.config.ts`.
- `apps/web/src/features/forecast/rm/`: `components/index.tsx`, `components/recommendation-columns.tsx`, `recommendation-state.ts`, `use.recommendation-bulk.ts`.
- `apps/web/src/features/purchase/po/candidates/`: `candidates.bulk.ts`, `candidates.service.ts`, `components/bulk-approve.tsx`, `components/candidates-list.tsx`, `components/table/columns.tsx`, `use.candidates.ts`.
- `apps/web/src/features/purchase/po/`: `po-flags.ts`, `po-incomplete.ts`, `po-permissions.ts`, `po.queries.ts`, `po.service.ts`, `use.po.ts`.

Dibaca juga: supplied diff; `AGENTS.md`; `CLAUDE.md`; product context; seluruh lima module docs; plan, termasuk T11–T15, ownership, N3/N7; DESIGN; testing policy; security evidence; prompt review; frontend rule catalog dan checklist terkait.

Konteks tambahan: candidates card/query factory; planning selection state; submit/approve dialogs; bagian PO list dan route; shared candidates contract; mapping kategori Recommendation; backend approvals reader. Tes terkait bulk service, selection hook, kedua layar, permission, settings, decision key, dan sidebar dibaca sebagai konteks.

- Idempotency: lifecycle helper dan pemakai submit/approve diperiksa; tidak ditemukan kesalahan key pada slice ini.
- Race conditions: ditemukan F1–F3.
- N+1: tidak ditemukan API call per baris; bulk memakai satu request. Invalidasi candidates dan forecast tersedia.
- A01 Access control / API1 / API5 / API7: ditemukan F6–F7 pada UX gating; enforcement backend baru menunggu integrasi. Tenant n/a, S09.
- A02 Misconfiguration / API8: tidak ada perubahan transport atau konfigurasi dalam slice.
- A03 Supply chain: n/a; slice tidak mengubah dependensi.
- A04 Cryptography: tidak ditemukan penyimpanan atau kebocoran token baru.
- A05 Injection: pesan bulk memakai React text nodes; tidak ditemukan HTML mentah baru.
- A06 Insecure design / API6: ditemukan F1 dan F4; rate limiting backend di luar slice.
- A07 Authentication / API2: n/a; plumbing autentikasi tidak berubah.
- A08 Data integrity: ditemukan seleksi WO salah pada F1; transaksi dan audit backend belum diperiksa.
- A09 Logging and alerting: tidak ditemukan logging sensitif baru; alerting backend di luar slice.
- A10 Exceptional conditions: ditemukan F3–F5.
- API3 Object properties: request bulk mengirim ID WO dan expected version; tidak mengirim authority fields.
- API4 Resource consumption: batas 100 tersedia pada helper dan shared schema; tidak ada pemecahan batch otomatis.
- API9 Inventory: path/method bulk dan settings sesuai module API docs.
- API10 Third-party APIs: n/a; tidak ada integrasi eksternal baru.

Limitations: Review statis; tanpa Git, tes, gate, browser, atau perubahan berkas. Identitas commit mengikuti supplied diff; HEAD dan kebersihan worktree tidak diverifikasi. Backend baru belum terintegrasi. Slice s1/s3 hanya dibaca seperlunya sebagai konteks. `RTK.md` tidak ditemukan pada root worktree.


## Dispositions

All findings checked against the code; all accepted. Fix dispatch to the fe owner (`claude:sonnet`).
