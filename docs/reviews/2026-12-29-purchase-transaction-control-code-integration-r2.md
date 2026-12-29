# CODE review r2 — purchase transaction control, fe-integration (T76, T77) and be-integration delta (T74 fu1)

- Reviewed commit: `6b61b05a8d` (fe `6f82e0bffc..0bcbe19df7`; be delta `42915ab85f..5efe2f27ad`)
- Reviewer: codex `gpt-6-luna`, effort high, read-only; read audit: every diff line read (660, 646, 143 lines)
- Verdict: REVISE; findings f1-s2-F1 (medium), f1-s2-F2 (low), f1b-s1-F1 (medium) — all accepted and fixed, closed in r3

## f1-s1

Verdict: APPROVED  
Summary: **[Certain]** Tidak ada temuan terbuka berseverity medium atau high pada slice ini.

Findings:
- Tidak ada.

Coverage: Diff `/tmp/purchase-revision/PU3/review/f1-s1.diff`, seluruh rentang: 1–200, 201–400, 401–600, 601–660. Dibaca penuh: AGENTS.md (skim); `.agents/prompt-review.md`; baris plan T76 dan T77; `README.md`, `ui.md`, `api.md`, `data.md`, dan `flow.md` pada `docs/modules/purchase/transaction-control/`. Dicocokkan pemasangan banner, section, dialog, dan aksi PO detail; gate permission dan alokasi WO; `printModelOf` backend; pembacaan nilai usulan dan escaping HTML; serta teks `explainTooLarge`. Menerapkan katalog frontend, checklist frontend code/security review, dan `docs/DESIGN.md`.

Limitations: Tidak menjalankan tes atau gate sesuai instruksi. Tidak memeriksa hasil worker, bukti visual, atau perilaku runtime. Tidak menjalankan Git.

## f1-s2

Verdict: REVISE  
Summary: **[Certain]** Ada satu celah medium: tes key-set tidak mendeteksi perubahan daftar key yang benar-benar ditulis backend. Ada satu assertion pada golden twin yang dihapus dan masih relevan setelah perubahan perilaku cancel.

Findings:
- id: f1-s2-F1
  severity: medium
  rule: FQ01
  path: apps/web/src/test/purchase/po/po.cross-track-keys.test.ts:62
  evidence: Tes membandingkan daftar literal `BE_PRINT_*` dengan `model()` yang juga ditulis manual; `PurchaseOrderRevisionPrintModelDTO` memakai `z.record`, jadi penambahan key pada `printModelOf` tidak mengubah model atau menggagalkan tes. Tes compare di baris 168–171 juga hanya memeriksa daftar literalnya sendiri, meski namanya menyatakan key backend baru akan gagal.
  fix: Hubungkan pemeriksaan key-set ke fixture atau artefak yang dihasilkan dari daftar key backend, lalu pastikan perubahan daftar backend membuat tes gagal.
- id: f1-s2-F2
  severity: low
  rule: FQ05
  path: apps/web/src/test/purchase/po/po.cancel-dialog.integration.test.tsx:390
  evidence: Diff menghapus assertion sebelumnya `queryByLabelText("Manual")` bernilai `null`. Tes masih memastikan dialog terbuka setelah resend, tetapi tidak lagi memastikan input Manual tetap tersembunyi pada jalur resend.
  fix: Pertahankan assertion bahwa kontrol Manual tidak tampil setelah resend, jika kontrol itu tetap harus tersembunyi dalam state tersebut.

Coverage: Membaca seluruh diff dengan `sed`: 1–200, 201–400, 401–600, 601–646. Memeriksa seluruh file yang disentuh: `po-actions.test.tsx`, `po-detail.test.tsx`, `po-print-preview.test.ts`, `po.cancel-dialog.integration.test.tsx`, `po.cross-track-keys.test.ts`, `po.cross-track-total.test.tsx`, dan laporan security. Membaca penuh README, ui, api, data, dan flow modul transaction-control; baris plan T76 dan T77; catatan N11 dan rujukan T73; sumber backend `printModelOf` dan writer compare; schema print bersama; katalog frontend, checklist frontend code/security review, `docs/DESIGN.md`, testing policy, dan seluruh baris OWASP. Pemeriksaan integritas: idempotency dan race tidak diubah oleh diff ini; pemeriksaan N+1 pada detail tidak menunjukkan pemanggilan per baris. OWASP: Idempotency—not found pada perubahan yang ditinjau; Race conditions—not found pada perubahan yang ditinjau; N+1—not found pada perubahan yang ditinjau; A01/API1/API5/API7—not found pada perubahan yang ditinjau; A02/API8—n/a, tidak ada konfigurasi; A03—n/a, tidak ada dependensi; A04/API2—n/a, tidak ada kriptografi atau autentikasi; A05—not found, escaping charge diuji; A06/API6—not found pada perubahan yang ditinjau; A07—n/a, tidak ada alur autentikasi; A08—not found pada perubahan yang ditinjau; A09—n/a, tidak ada logging baru; A10—n/a, tidak ada jalur error backend baru; API3—n/a, tidak ada perubahan body/otoritas; API4—n/a, tidak ada perubahan konsumsi resource; API9—n/a, tidak ada route; API10—n/a, tidak ada integrasi pihak ketiga.
Limitations: Tes, gate, Git, dan pemeriksaan browser tidak dijalankan sesuai instruksi. `team:whoami` gagal karena `origin/staging` tidak terjangkau; bukti hasil tes dan scan pada laporan security hanya dibaca, tidak diverifikasi ulang.

## f1b-s1

Verdict: REVISE  
Summary: One valid history-read path can throw when a charge category is deleted after its PO charges are removed. The new tests assert category fields on `proposed` and `proposed_b`; no N+1 issue found.

Findings:
- id: f1b-s1-F1
  severity: medium
  rule: D07
  path: apps/api/src/modules/application/purchase/po/revision/revision.proposed.shared.ts:141
  evidence: An applied split is rebuilt from `before_snapshot`, whose charge category IDs are stored in JSON. After later revisions remove those charges from both POs, `charge-category.service.ts:161-164` permits deleting the category when no current charges reference it. Reading the old split then omits that ID from `loadCategoryNames` and `categoryNameOf` throws, so the revision detail fails for valid history.
  fix: Preserve category display data with the revision snapshot, or prevent deleting categories referenced by revision snapshots; use that preserved data when rendering historical split proposals.

Coverage: Read the full diff in range 1–200 (143 lines); read plan rows T74 and T73, including T74’s prerequisite notes; checked transaction-control README business rules and clarifications, UI print decision, API revision-read contract, data snapshot shape, and flow compare/split sections. Checked the revision print schema, charge-category FK and deletion behavior, related revision read/proposal code, and tests for `proposed` and `proposed_b`. Confirmed category names load in one bulk query per proposal path, with no query inside a row loop. OWASP coverage: Idempotency—n/a, read-only change; Race conditions—not found, no writes; N+1—not found, one bulk category query per proposal path; A01/API1/API5/API7—not found, no route or authorization changes; A02/API8—not found, no configuration or route changes; A03—not found, no dependency change; A04—not found, no cryptography or secret change; A05—not found, no raw SQL, user-controlled query, logging, or HTML change; A06/API6—not found, no new business action; A07/API2—not found, no authentication change; A08—not found, no mutation or history-write change; A09—not found, no logging change; A10—finding F1, historical detail read can throw; API3—not found, response adds only requested category fields; API4—not found, bounded category IDs come from proposal rows; API9—not found, no route inventory change; API10—not found, no third-party call.  
Limitations: Did not run tests, gates, or Git commands, as instructed.

## Dispositions

f1-s1: APPROVED (audit unread=0)
f1-s2-F1 medium ACCEPT: key-set test compares literal to literal; fix = BE-owned key-set fixture asserted exactly by a BE test, web test imports the fixture (golden twin pattern).
f1-s2-F2 low ACCEPT: restore the "Manual hidden after resend" assertion if the behavior still holds (FE checks).
f1b-s1-F1 medium ACCEPT: applied split read can throw after a charge category delete; fix = a category id missing from the loaded map gives category_slug/category_name null (no throw), test with a deleted category.
T79 residue ACCEPT (no deferred follow-ups): remove the optional expected_exchange_rate_history_id intersection and its 27 test calls. Compat frozen files exclusion accepted (frozen snapshots by design).
Fix commits: a5b010f846, 1f7ffccac8, 43ef385029, 0b033f3d6a; T79 residue 5335974072, 53bd882bd0, 076e296b80.
