# CODE review: purchase draft flexibility, track fe-marks

- Plan: `docs/plans/2026-12-29-purchase-draft-flexibility.md` (tasks T52, T53, T54)
- Track branch: `feature/purchase-draft-flexibility-fe-marks`, base `d98af10130` (Fork SHA)
- Builder: claude:sonnet (Orca workers). Reviewer: codex gpt-6-luna, effort high, `codex exec -s read-only`, a new session per slice
- Result: **APPROVED** at `47b4604f82` (round 2)

| Round | Reviewed commit | Slices | Verdict | Findings |
|---|---|---|---|---|
| 1 | `abc586a06a` | fm1-s1 | REVISE | fm1-s1-F1 medium: the Perubahan Supplier section was missing on a cancelled PO |
| 2 | `47b4604f82` | fm2-s1 (delta) | APPROVED | – |

fm1-s1-F1 was fixed in `47b4604f82`: the cancelled summary mounts PoSupplierChangesSection; two CANCELLED tests cover it.

## Reviewer output (verbatim)

### fm1-s1

```text
Verdict: REVISE  
Summary: **[Certain]** Ada satu temuan medium: bagian “Perubahan Supplier” tidak tampil pada detail PO berstatus `CANCELLED`, padahal spesifikasi meminta bagian itu tampil pada semua status.

Findings:
- id: fm1-s1-F1
  severity: medium
  rule: FU10, DS-M01
  path: apps/web/src/features/purchase/po/components/po-detail.tsx:61
  evidence: `PurchaseOrderDetail` merender `PurchaseOrderCancelledSummary` untuk status `CANCELLED`; komponen itu tidak memasang `PoSupplierChangesSection`. Pemasangan hanya ada di `PurchaseOrderActiveDetail` pada baris 214. Ini melanggar `ui.md` baris 25 yang menetapkan bagian tampil pada setiap status. Tes detail hanya mencakup `PENDING_APPROVAL`, `DRAFT`, dan `ORDERED` (`po-detail.test.tsx:1131`).
  fix: Pasang `PoSupplierChangesSection` pada ringkasan PO batal juga, lalu tambahkan tes `CANCELLED` yang memastikan perubahan supplier tampil.

Coverage: Saya memeriksa seluruh 872 baris diff dalam potongan maksimal 200 baris, T52–T54 di plan, BR/AC dan baris UI terkait, dokumen modul, sumber komponen dan tes yang berubah, katalog aturan frontend/backend, `docs/DESIGN.md`, kebijakan tes, serta bukti security. Cek fokus mencakup badge approval, perubahan supplier, teks riwayat/timeline, periode dari `items[].allocations`, chip RM, urutan tooltip, aksesibilitas, token warna, dan tes yang dapat gagal. OWASP: Idempotency n/a (tidak ada mutasi); race conditions n/a (tidak ada mutasi); N+1 tidak ditemukan (komponen hanya membaca props); A01/API1/API5/API7 tidak ditemukan (tidak ada route atau redirect baru); A02/API8 n/a (tidak mengubah konfigurasi); A03 n/a (tidak ada dependency); A04/API2 n/a (tidak menyentuh autentikasi atau kriptografi); A05 tidak ditemukan (React merender teks; tanpa HTML sink); A06/API6 tidak ditemukan; A07 n/a; A08 tidak ditemukan (tidak ada perubahan data); A09 tidak ditemukan (tidak menambah logging); A10 tidak ditemukan; API3 tidak ditemukan; API4 n/a; API9 n/a; API10 n/a.

Limitations: Tes, gate, dan browser tidak dijalankan sesuai instruksi. Saya tidak memverifikasi perilaku runtime atau ulang hasil scan security.
```

### fm2-s1

```text
Verdict: APPROVED
Summary: [Certain] The cancelled summary reuses `PoSupplierChangesSection` between the information card and cancelled sources. The supplier-change test fails if the section is removed, and the delta removes no assertions.

Findings:
- None

Earlier findings: fm1-s1-F1: closed — the section now renders for cancelled POs with supplier changes, matching the every-status requirement.
```
