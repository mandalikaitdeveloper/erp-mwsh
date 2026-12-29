# CODE review — purchase transaction control, T81 records

- Reviewed commit: `db5097ab13` (diff `c1a06ab30d..db5097ab13`)
- Reviewer: codex `gpt-6-luna`, effort high, read-only; read audit: every diff line read (592, 326, and 762 lines)
- Verdict: REVISE (d1-s3-F1 medium); closed in r5

## d1-s1

Verdict: APPROVED
Summary: [Certain] Saya tidak menemukan temuan high atau medium pada catatan slice PU3. Klaim yang menjadi fokus cocok dengan bukti implementasi yang diperiksa.

Findings:
- Tidak ada.

Coverage: AGENTS.md (skim); `.agents/prompt-review.md`; seluruh diff `/tmp/purchase-revision/PU3/review/d1-s1.diff`, rentang 1–200, 201–400, dan 401–592; baris plan T81; lima file `docs/modules/purchase/transaction-control/` (README.md, ui.md, api.md, data.md, flow.md); `chooseSplitNumbers` di `split-ab.apply.shared.ts`; logika SUBMIT di `approval-progress.shared.ts`; model charge di `revision.proposed.shared.ts` dan `packages/shared/src/purchase/po/po.schema.ts`. Saya cocokkan catatan tentang permission WO return, `SKIPPED`, AC21, log aktivitas, charge terhapus, pembatalan, T79, release note, dan suffix legacy dengan bukti yang tersedia. Saya juga meninjau katalog aturan backend dan frontend, checklist review/security layer yang disentuh, `docs/DESIGN.md`, serta seluruh baris OWASP yang berlaku untuk klaim slice ini.
Limitations: Tidak menjalankan tes atau gate sesuai instruksi. Diff hanya mengubah dokumentasi; saya memeriksa kode sumber yang dirujuk untuk klaim fokus, bukan meninjau ulang seluruh implementasi PU3.
## d1-s2

Verdict: APPROVED
Summary: [Certain] Tidak ada temuan high atau medium pada perubahan dokumentasi yang ditinjau. Status PU3, baris PRD, dan delta aturan neighbor yang terbaca konsisten.

Findings:
- None

Coverage: AGENTS.md (skim); `.agents/prompt-review.md`; diff `/tmp/purchase-revision/PU3/review/d1-s2.diff`, baris 1–326; task T81 pada `docs/plans/2026-12-29-purchase-transaction-control.md`; dokumen modul PU3 yang diminta; perubahan DESIGN, L684–L687, indeks modul, PRD, product context, serta delta recommendation-approval, notification, po-cancel-allocation-unit, tracking-simplify, wo-single-approval, dan draft-flexibility. Diff dibaca dalam rentang 1–200 dan 201–326, lalu bagian-bagian terkait dibaca ulang dalam rentang lebih kecil.
Limitations: Tidak menjalankan tes atau gate sesuai instruksi. `bun run team:whoami` gagal karena `origin/staging` tidak terjangkau; pemeriksaan CodeGraph dan validasi Postman yang dicantumkan T81 tidak dijalankan.
## d1-s3

Verdict: REVISE
Summary: **[Likely]** Dua request unggahan menetapkan `Content-Type: multipart/form-data` tanpa boundary. Server dapat menolak keduanya sebelum memproses part file.

Findings:
- id: d1-s3-F1
  severity: medium
  rule: -
  path: apps/api/docs/postman/erp-flamboyan.postman_collection.json:26921
  evidence: Request `Approve PO Revision` menetapkan header `Content-Type` persis `multipart/form-data`, dan request `Approve PO` juga melakukannya. Header multipart memerlukan boundary yang cocok dengan body; header eksplisit ini dapat menghalangi Postman mengirim boundary yang dibutuhkan parser.
  fix: Hapus header `Content-Type` eksplisit pada kedua request form-data agar Postman membangkitkan header beserta boundary.

Coverage: Membaca AGENTS.md (skim), `.agents/prompt-review.md`, backend rule catalog, serta skill backend code-review dan security-review. Membaca diff `/tmp/purchase-revision/PU3/review/d1-s3.diff` dalam rentang 1–200, 201–400, 401–600, dan 601–762; membaca baris T81 penuh pada `docs/plans/2026-12-29-purchase-transaction-control.md`; membaca `docs/modules/purchase/transaction-control/README.md`, `ui.md`, `api.md`, `data.md`, dan `flow.md`; memeriksa route PO, schema revision bersama, dan lokasi request Postman yang berubah. Memeriksa kesesuaian method/path/payload, multipart, contoh error yang disertakan, penghapusan contoh `RECOMMENDATION_HAS_OPEN_PO`, dan penggantian body approve JSON lama.
Limitations: Tidak menjalankan test atau gate sesuai instruksi. Tidak meninjau hasil aktual `postman:validate`; bukti keberhasilannya berasal dari laporan worker.
## Dispositions

- d1-s3-F1 (medium): accepted. The explicit `Content-Type: multipart/form-data` header is removed from both approve requests (9905ed1a99).
