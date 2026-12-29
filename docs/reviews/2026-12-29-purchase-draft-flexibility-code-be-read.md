# CODE review: purchase draft flexibility, track be-read

- Plan: `docs/plans/2026-12-29-purchase-draft-flexibility.md` (tasks T36, T37)
- Track branch: `feature/purchase-draft-flexibility-be-read`, base `d98af10130` (Fork SHA)
- Builder: claude:sonnet (Orca workers). Reviewer: codex gpt-6-luna, effort high, `codex exec -s read-only`, a new session per slice
- Result: **APPROVED** at `1ef111b96b` (round 2)

| Round | Reviewed commit | Slices | Verdict | Findings |
|---|---|---|---|---|
| 1 | `945e54d82e` | rd1-s1 | REVISE | rd1-s1-F1 medium: a non-numeric stored price became NaN and broke the PO detail |
| 2 | `1ef111b96b` | rd2-s1 (delta) | APPROVED | – |

rd1-s1-F1 was fixed in `1ef111b96b`: StoredPriceSchema validates each stored price as a nonnegative decimal; a broken row is skipped and the detail still loads.

## Reviewer output (verbatim)

### rd1-s1

```text
Verdict: REVISE  
Summary: **[Certain]** Pembacaan supplier change dapat gagal untuk seluruh detail PO jika riwayat menyimpan harga dengan teks yang bukan angka. Parser memeriksa tipe string, tetapi tidak memvalidasi hasil konversi sebelum response schema memeriksanya.

Findings:
- id: rd1-s1-F1
  severity: medium
  rule: H03
  path: apps/api/src/modules/application/purchase/po/po.service.ts:193
  evidence: `SupplierChangeSideSchema` menerima nilai `unit_price` berupa string apa pun. `readSupplierChanges` mengubahnya dengan `Number(...)` pada baris 233–234 tanpa pemeriksaan; misalnya `"oops"` menjadi `NaN`. Response schema di `packages/shared/src/purchase/po/po.schema.ts:812` mensyaratkan harga nonnegatif, sehingga `mapPurchaseOrderDetail` melempar saat parse. Ini melanggar perilaku yang dinyatakan bahwa baris rusak dilewati dan pembacaan tetap berhasil.
  fix: Validasi harga sebagai angka desimal nonnegatif sebelum menambah baris hasil. Lewati baris riwayat yang tidak valid agar satu data rusak tidak menggagalkan detail.

Coverage: Saya memeriksa bagian diff T36/T37, implementasi mapper dan history parser, response schema, tes baru, bagian target API/data, aturan backend, dan isi security evidence. Saya juga mencocokkan izin rute serta urutan perubahan detail.
Limitations: Saya tidak menjalankan tes atau gate sesuai instruksi.
```

### rd2-s1

```text
Verdict: APPROVED
Summary: [Certain] Validasi menolak harga rusak sebelum konversi, sehingga baris bermasalah dilewati dan baris sehat tetap tampil. Regex menerima format harga yang ditulis, termasuk `"16250"` dan `"0.5000"`.

Findings:
- None

Earlier findings: rd1-s1-F1: closed — harga nonnumerik dan negatif kini gagal validasi per baris; tes baru memeriksa keduanya dan memastikan detail serta perubahan sehat tetap tampil.
```
