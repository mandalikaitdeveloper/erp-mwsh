# CODE review branch r1 — po-arrival-document-open-po

- Reviewed commit: 4f0be736f (integrated branch; diff fab57cab9..4f0be736f, 3 slices: contract, BE↔FE wire, records)
- Reviewer: Codex CLI `codex exec -s read-only`, model gpt-6-luna, effort medium (detached worktree po-arrival-review-cr; git status clean before and after)

## Slice br-s1

Verdict: REVISE  
Summary: [Certain] Migration dan perubahan kontrak nullable selaras dengan I1–I4 yang diperiksa. Schema menolak tanggal SJ kosong, padahal `api.md` menyatakan nilai kosong disimpan sebagai `NULL`.

Findings:
- id: F1
  severity: medium
  rule: H01, api.md → Contract changes
  path: packages/shared/src/purchase/tracking/tracking.schema.ts:234
  evidence: `sj_date` memakai `StockBusinessDateSchema.nullable().optional()`, yang hanya menerima tanggal valid, `null`, atau field yang tidak ada. Schema tanggal menolak string kosong melalui regex `YYYY-MM-DD` di `stock-condition.schema.ts:52-55`. Skenario: klien mengirim `sj_date: ""` dari field tanggal kosong → validasi payload gagal, meski `api.md:27` menyatakan nilai kosong atau hilang menyimpan `NULL`. Tes kontrak memeriksa field hilang dan `null`, tetapi tidak memeriksa string kosong.
  fix: Normalisasi string kosong pada `sj_date` menjadi `null` sebelum validasi tanggal, lalu tambahkan tes kontrak untuk `sj_date: ""`.

Coverage: Commit cocok dengan `4f0be736f`. Memeriksa migration SQL, perubahan Prisma nullable, schema dan tes `@erp/shared` untuk kedatangan, QC incoming, Discontinue, serta label permission. Membandingkan migration dengan `data.md` I1–I4 dan kontrak dengan `api.md`. Membaca aturan D01, D11–D14, H01, H06 dan checklist backend-database.  
Limitations: Tidak menjalankan tes atau gate sesuai instruksi. Review dibatasi pada diff slice `br-s1`; tidak memeriksa ulang seluruh branch atau menjalankan database migration.
## Slice br-s2

Verdict: APPROVED  
Summary: [Certain] Tidak ada temuan high atau medium pada slice wire multipart. Kedua layanan web mengirim nama part yang diterima route, dan validasi receive mewajibkan `sj_number` serta `sj_date`.

Findings:
- Tidak ada.

Coverage: Hash HEAD; `AGENTS.md`; aturan backend H01–H06 dan frontend FA02; diff `br-s2`; route, controller, service, helper multipart, skema `@erp/shared`, dialog web, tes route dan layanan; `README.md` BR1–BR4 dan AC; `api.md`; plan N1–N4; bukti security dan review sebelumnya. Memeriksa part `payload`, `sj_files`, `packing_list_files`; syarat file 1–5 saat arrival dan 0–5 saat receive; pemetaan `QC_ARRIVAL_DOCUMENT_REQUIRED`, `QC_SJ_DOCUMENT_REQUIRED`, dan `STOCK_DATE_INVALID`; izin, activity log, idempotensi, race, dan N+1.

Limitations: Tidak menjalankan tes atau gate sesuai instruksi. Review ini terbatas pada slice br-s2 dan pemeriksaan statis.
## Slice br-s3

Verdict: APPROVED
Summary: Tidak ada temuan high atau medium pada slice yang ditinjau. Dua ketidaksesuaian dokumentasi berseverity low masih terbuka.

Findings:
- id: F1
  severity: low
  rule: module-documentation rule 1
  path: apps/api/docs/postman/erp-flamboyan.postman_collection.json:15798
  evidence: Deskripsi arrival menyebut `sj_files (1 to 5, Surat Jalan, required)`, lalu menyatakan SJ atau Packing List boleh menjadi satu-satunya dokumen. Skenario: pengguna hanya mengunggah Packing List mengikuti BR1, tetapi deskripsi Postman menyatakan permintaan itu tidak valid.
  fix: Ubah deskripsi bagian menjadi 0–5 file SJ dan 0–5 Packing List; tegaskan bahwa jumlah gabungan harus 1–5.

- id: F2
  severity: low
  rule: BR10, AC22
  path: docs/modules/purchase/tracking/ui.md:12
  evidence: Diagram alur masih menamai tautan `Lihat Pelacakan`, sementara teks di baris 15 sudah memakai `Lihat PO Tracking` dan AC22 mensyaratkan nama layar tanpa teks “Pelacakan”. Skenario: pembaca memakai diagram untuk memahami label UI dan mendapat nama yang berbeda dari implementasi.
  fix: Ganti label diagram menjadi `Lihat PO Tracking`.

Coverage: HEAD cocok dengan `4f0be736f`. Memeriksa AGENTS.md, aturan `module-documentation`, writing standard, dokumen arrival-document (README, API, data, flow, UI), plan N1–N4, dokumen PO Tracking yang berubah, PRD, Postman arrival dan receive, tautan anchor `#po-tracking`, serta review CODE dan bukti keamanan yang diminta. Memastikan status dokumen, respons receive 201, wording AC21, dan request receive multipart dengan field SJ wajib serta file SJ opsional saat file aktif sudah tersimpan.
Limitations: Tes dan gate tidak dijalankan sesuai instruksi. Pemeriksaan dibatasi pada slice br-s3; temuan slice lain tidak diulang.
## Dispositions

- br-s1 F1 (medium): **accepted.** Contract fix dispatch (ARC, claude:sonnet): an empty or blank `sj_date` at arrival becomes null; contract test added.
- br-s3 F1 (low): **accepted, fixed** in 0f5d7b9f4 (Postman arrival file counts).
- br-s3 F2 (low): **accepted, fixed** in 0f5d7b9f4 (tracking ui.md diagram label).
- br-s2: APPROVED, no findings.
