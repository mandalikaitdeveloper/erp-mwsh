# Review — integration purchase order — DESIGN round 3

Reviewed commit: `18c6ef8f`
Reviewer: Codex CLI 0.164.0, model `gpt-6.1-sol`, effort `high`, `codex exec -s read-only` (user roster choice, 2026-11-05)
Author: Claude Code, `claude-opus-5-5`
Target: `docs/modules/integration/purchase-order/`; scope-limited to the fix diff `3c583455..18c6ef8f` and the open round 2 findings
Result: APPROVED — round 2 F1–F4 closed; 2 low findings from the fix diff. Both accepted and fixed in the next commit, which round 4 verifies.

## Reviewer reply (verbatim)

Verdict: APPROVED
Summary: [Certain] F1–F4 ronde 2 sudah ditangani; tidak ada temuan high atau medium yang terbuka. Fix diff memperkenalkan dua ketidakakuratan dokumentasi berkeparahan low.

Findings:
- id: F1
  severity: low
  rule: module-documentation §10, discovery §5
  path: docs/modules/integration/purchase-order/README.md:28
  evidence: Klaim kategori diperbarui “only when the PO appears on a list page” juga muncul di flow.md:63–64. Kode QC menerima detail berstatus tertutup pada erp-po-sync.service.ts:234. Kemudian finishRun memanggil storePos pada :251, yang memperbarui kategori pada :148. Jadi, detail RECEIVED atau CANCELLED juga memperbarui kategori.
  fix: Jelaskan kedua jalur pembaruan. Batasi klaim pembaruan melalui list pada PO yang tetap terbuka.

- id: F2
  severity: low
  rule: module-documentation §11
  path: docs/modules/integration/purchase-order/flow.md:68
  evidence: Kalimat “Every runbook ends with the same check” mewajibkan run QC berikutnya berhasil. Namun, runbook pencabutan seluruh akses menghentikan sinkronisasi pada :87. Run berikutnya justru mendapat 403.
  fix: Batasi pemeriksaan keberhasilan run pada prosedur yang mempertahankan akses PO. Untuk pencabutan seluruh akses, verifikasi sinkronisasi tetap berhenti.

Coverage: Kelima file target dibaca lengkap. Catatan ronde 1–2 dan seluruh fix diff diperiksa. Pemeriksaan mencakup F1–F4, tabel perubahan kategori, ketiga runbook, AC8–AC9, Codebase findings, SOP decisions, abuse cases, API, dan UI. Kontrak v1, desain QC, kode rekonsiliasi QC, serta rujukan backend/frontend diperiksa. Katalog aturan, checklist keamanan/auth, discovery §5, module-documentation, dan docs/DESIGN.md diterapkan.

Limitations: Review DESIGN untuk commit yang diberikan, `18c6ef8f`, dengan temuan dibatasi pada fix diff dan temuan ronde 2 yang belum selesai. Tidak menjalankan git, test, gate, browser, atau pemeriksaan produksi. Tidak mengubah file.
## Dispositions

| Finding | Disposition | Evidence | Change |
|---|---|---|---|
| F1 (low) | Accepted | `iqc-mandalika` `erp-po-sync.service.ts:234` keeps a closed detail; `finishRun` calls `storePos` at `:251`, which updates `kategori` at `:148`. | README findings and `flow.md` "How QC reacts" name both update paths, and state that an open PO QC no longer sees keeps its last stored category. |
| F2 (low) | Accepted | The all-access runbook stops the QC sync, so "the next QC run passes" cannot hold. | `flow.md` limits the run check to the runbooks that keep PO access; step 7 ends with "the QC sync stays stopped". |
