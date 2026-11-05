# Review — integration purchase order — DESIGN round 1

Reviewed commit: `78ecbc7c`
Reviewer: Codex CLI 0.164.0, model `gpt-6.1-sol`, effort `high`, `codex exec -s read-only` (user roster choice, 2026-11-05)
Author: Claude Code, `claude-opus-5-5`
Target: `docs/modules/integration/purchase-order/` and the index line in `docs/modules/README.md`
Result: REVISE — 2 medium, 1 low. All accepted.

## Reviewer reply (verbatim)

Verdict: REVISE
Summary: [Certain] Dua celah runbook dapat membuat sinkronisasi QC terus gagal setelah scope dicabut. Ada satu kontradiksi mengenai dampak pencabutan scope.

Findings:
- id: F1
  severity: medium
  rule: module-documentation §11
  path: docs/modules/integration/purchase-order/flow.md:54
  evidence: Runbook menghitung PO terbuka di ERP. QC memilih PO berdasarkan `ditutup_at: null`, termasuk PO yang sudah tertutup di ERP tetapi belum direkonsiliasi (`iqc-mandalika/apps/qc-api/src/modules/erp/po/erp-po-sync.service.ts:267`). Contoh: empat PO masih terbuka di QC, semuanya sudah RECEIVED di ERP. Hitungan runbook menjadi nol. Pencabutan scope menghasilkan empat detail 404 dan `SYNC_GUARD` pada baris 231. Run berikutnya mengulangi kegagalan tersebut.
  fix: Hitung seluruh PO yang masih terbuka di QC dan akan kehilangan akses. Perhitungkan total 404 dalam satu run. Tambahkan rekonsiliasi sebelum perubahan, pemeriksaan hasil, dan pemulihan. Terapkan prosedur yang sama pada perubahan `supplier.source`, karena peristiwa tersebut juga dapat menghilangkan banyak PO.

- id: F2
  severity: medium
  rule: module-documentation §11
  path: docs/modules/integration/purchase-order/flow.md:60
  evidence: Syarat “at least one scope” tidak menjamin tersisa scope PO. Validator `packages/shared/src/integration/client/client.schema.ts:22` menerima satu scope katalog. Contoh: client memiliki scope local dan katalog, lalu admin mencabut local. Penyimpanan berhasil, tetapi BR2 (`README.md:58`) membuat list menjawab 403. QC gagal sebelum rekonsiliasi sehingga janji penutupan pada langkah 2 tidak berlaku.
  fix: Syaratkan minimal satu scope PO tersisa untuk prosedur yang mengharapkan sinkronisasi tetap berjalan. Dokumentasikan penghentian akses PO terakhir sebagai prosedur terpisah bersama tim QC. Pertahankan perilaku 403 yang sudah diputuskan.

- id: F3
  severity: low
  rule: "-"
  path: docs/modules/integration/purchase-order/flow.md:46
  evidence: Kalimat “sees no change from either event” mencakup pencabutan scope. Client yang semula memiliki tiga scope akan kehilangan akses kategori setelah satu scope dicabut, sesuai tabel pada baris 44.
  fix: Batasi pernyataan tersebut pada perubahan `supplier.source` selama client tetap memiliki ketiga scope PO.

Coverage: Lima file target dibaca lengkap. Kontrak consumer v1, README dan flow QC diperiksa terhadap empat keputusan pengguna. Pemeriksaan mencakup Codebase findings, BR1–BR10, AC1–AC6, AB1–AB6, SOP decisions, runbook, dan wireframe. Rujukan kode diperiksa untuk scope/auth, pagination, coverage, kategori supplier, approval, Prisma, validator client, parser OpenAPI, panel docs, dialog, dan labels. Katalog backend/frontend, checklist keamanan/auth, discovery §5, module-documentation, serta docs/DESIGN.md diterapkan.

Limitations: Review desain untuk commit `78ecbc7c`. Tidak ada file yang diubah. Test, gate, browser, dan pemeriksaan data produksi tidak dijalankan.
## Dispositions

| Finding | Disposition | Evidence | Change |
|---|---|---|---|
| F1 (medium) | Accepted | QC selects close candidates from its own open POs, `ditutup_at: null` and not seen (`iqc-mandalika` `apps/qc-api/src/modules/erp/po/erp-po-sync.service.ts:267`); 404 count guard at `:229-231`. QC stores `kategori` per PO (`apps/qc-api/prisma/schema.prisma:74`). | `flow.md` runbook step 1 counts the POs that QC holds open per removed category, not the ERP count. Step 4 adds recovery (tick again). Step 7 applies the check to a supplier `source` change. README findings cite the QC lines. |
| F2 (medium) | Accepted | `client.schema.ts:22` accepts any one scope; BR2 answers 403 without a PO scope; QC fails a run on any non-404 error. | `flow.md` splits "remove one or two categories" from "remove all PO access" (steps 5–6: QC stops its sync first). The new group rule (BR11) keeps at least one category while the group is ticked. |
| F3 (low) | Accepted | `flow.md:46` covered both events. | The event table now states the effect per event; the "no change" sentence is limited to a supplier `source` change for a client with both Import and Local. |

## Other change in the same commit

User decision 2026-11-05 (after round 1 started): the client dialog shows the three PO scopes as one
"Purchase order (baca)" group with sub check boxes Fragrance, Import, Local. More than one may be
ticked; an empty group is refused. README BR11, BR12, AC5, AC7, AC8, SOP FD01; `ui.md` Screens,
Scope labels, Forms, wireframes. Round 2 reviews this content in full.
