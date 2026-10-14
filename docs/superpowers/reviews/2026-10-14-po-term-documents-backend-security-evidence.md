# Payment term documents — backend security evidence

Scope: apps/api — `apps/api/src/modules/application/purchase/po/term-document/` (route, controller, service, utils), `po.service.ts` (aksi `document`, detail dokumen, timeline), `amend/amend.service.ts` (penjaga termin berdokumen), dan test terkait di `apps/api/src/test/purchase/po/`.

Skill: backend-security-review (checklist §1–§6), branch `feature/po-term-payment-invoice`, commit `2b7b06c5`.

## Review

| Area | Check | Result |
|---|---|---|
| §1 Authorization | Setiap route punya `requireAnyPerm` eksplisit: upload, hapus dengan `documentPermissions` (per kategori); unduh dengan `readPermissions`. Service mengecek ulang per kategori PO via `assertPurchaseOrderPermission(…, "document" \| "read")`. Dokumen dicari dengan `po.slug` + `term_slug` + `deleted_at: null`, sehingga dokumen dari PO lain tidak bisa diakses (IDOR). | Pass |
| §2 Database | Tidak ada `$queryRaw`/`$executeRaw`/`Unsafe` baru. Semua akses lewat Prisma `where` terstruktur. | Pass |
| §3 Input | Route memakai `validate("param")` dan `validate("json")` untuk hapus. Field teks multipart (`document_type`, `title`) divalidasi dengan schema shared di controller; `file` harus `File`. Ukuran dicek sebelum parse (`bodyLimit` 51 MB) dan diulang di service (50 MB persis, file kosong ditolak). | Pass |
| §4 Exposure | `toTermDocumentDTO` memakai schema strict; `file_key` tidak pernah keluar di respons detail maupun upload. URL presign hanya lewat endpoint unduh ber-permission `read`, TTL dari `S3_PRESIGNED_TTL_SEC`. Error memakai `AppError` dengan pesan bisnis. | Pass |
| §5 File upload | MIME dan magic bytes dicek bersama (`detectTermDocumentFile`; file `.pdf` berisi PNG ditolak). Kunci S3 = `purchase-term-documents/<po_id>/<uuid>.<ext>`, ekstensi dari hasil deteksi, bukan dari nama file. Upload ke S3 terjadi sebelum transaksi; kegagalan membersihkan objek. | Pass |
| §5 Metadata | `original_name` disimpan dari `file.name` (dipotong 255 karakter) hanya sebagai metadata, tidak dipakai di kunci S3 atau path. Dirender di UI sebagai teks. | Pass, catatan rendah (lihat di bawah) |
| §6 Queue | Tidak ada worker atau queue baru. | N/A |

Findings:
- **Rendah (tidak memblokir):** `original_name` belum disanitasi dari karakter kontrol. Dampak terbatas karena hanya teks metadata dan tidak masuk ke path atau header respons. Usul: normalisasi (buang karakter kontrol) saat simpan. Bisa ditangani di perbaikan kecil setelah gate.
- **Informasional:** `uploaded_by` (email pengunggah) terlihat oleh pemegang `read`. Ini sejalan dengan jejak aktor yang sudah ada di timeline PO.

Remediation: tidak ada temuan blokir. Catatan rendah menunggu keputusan user.

Keputusan user (2026-10-14): gate disetujui; catatan rendah `original_name` dicatat sebagai follow-up, bukan blokir.

Re-review: diperiksa ulang setelah perbaikan review (`221dfa72`: uji kegagalan pembersihan S3); tidak ada perubahan permukaan keamanan.

Status: PASS
