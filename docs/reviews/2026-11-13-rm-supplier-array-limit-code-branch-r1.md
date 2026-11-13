# rm-supplier-array-limit — CODE review, whole branch, r1

Reviewed commit: f6c709cc (`git diff 4d2e6330..f6c709cc -- packages apps`, 22 files)
Reviewer: Codex CLI 0.167.0, model gpt-6-luna, effort medium, `codex exec -s read-only`, new session (user choice, 2026-11-13)
Builder: Claude Code (claude-fable-5-2)
Scope: the whole branch. By a user decision (plan ledger, 2026-11-13) this review is also the CODE review of the `fe` track.

## Reviewer reply

Verdict: APPROVED  
Summary: [Certain] Saya tidak menemukan temuan high atau medium. Satu temuan low: schema form RM tidak mempertahankan batas supplier bersama, sehingga validasi lokal tidak mencerminkan batas create dari API.

Findings:
- id: F1
  severity: low
  rule: FF02, FF05
  path: apps/web/src/features/inventory/rm/rm.schema.ts:40
  evidence: `RMFormSchema` mengganti `suppliers` dengan `z.array(RMSupplierFormRowSchema)` tanpa batas `.max()`. Karena itu, form create dapat menerima enam baris jika nilainya masuk tanpa tombol tambah—misalnya dari pemulihan nilai form—dan baru mendapat 422 dari server. `handleApiFormError` memetakan detail 422 ke field `suppliers`, tetapi batas lokal tidak memberi validasi sebelum submit.
  fix: Pertahankan batas bersama untuk RM create. Untuk edit, validasikan jumlah supplier terhadap batas yang mempertahankan jumlah link yang dimuat, agar RM lama dengan lebih dari lima link tetap bisa disimpan.

Coverage: AGENTS.md, CLAUDE.md, product context, docs modul README/api/ui, plan, empat catatan review sebelumnya, diff, file frontend yang disebutkan, caller dan tetangganya, shared schemas, routes serta body limit backend, UIT, perubahan deskripsi Postman, aturan terkait dari frontend rules/review/security, DESIGN.md, testing policy, dan OWASP catalog. RM edit: `fallbackSuppliers` berasal dari link yang dimuat, termasuk link lama di luar daftar aktif; tombol memakai jumlah fallback untuk menghitung batas. FG builder memakai batas array dan total dari schema bersama. 422 dipetakan ke field form; 413 masuk ke toast error. State `ui.md` sesuai dengan logika komponen. Tombol tambah yang dinonaktifkan tetap memiliki nama aksesibel dan teks batas terlihat. Idempotency: n/a, mutasi ini tidak mengubah stok, uang, atau dokumen dan schema tidak memiliki `idempotency_key`. Race conditions: pemeriksaan batas RM terjadi di server di bawah lock; nilai form yang kedaluwarsa menerima 422. N+1: tidak ditemukan pada perubahan frontend; tidak ada panggilan API per baris. A01 Access control / API1 / API5 / API7: tidak ditemukan pada cakupan frontend; route dan pembatasan supplier tetap mengikuti kontrak yang diperiksa. A02 Misconfiguration / API8: n/a, tidak ada perubahan konfigurasi. A03 Supply chain: n/a, tidak ada perubahan dependensi. A04 Cryptography: n/a, tidak ada perubahan kriptografi. A05 Injection: tidak ditemukan pada teks yang dirender. A06 Insecure design / API6: tidak ditemukan; server tetap memvalidasi batas. A07 Authentication / API2: n/a, tidak ada perubahan autentikasi. A08 Data integrity: F1 mencatat validasi lokal yang hilang; pemeriksaan server tetap berlaku. A09 Logging and alerting: n/a, tidak ada perubahan logging. A10 Exceptional conditions: tidak ditemukan; jalur 422 dan 413 mencapai penanganan error. API3 Object properties: tidak ditemukan pada response. API4 Resource consumption: tidak ditemukan pada cakupan frontend; limit server dan body tetap diperiksa. API9 Inventory: n/a, tidak ada endpoint yang ditambah atau dihapus. API10 Third-party APIs: n/a, tidak ada panggilan eksternal baru.

Limitations: Saya tidak menjalankan tes atau gate sesuai instruksi. Saya mengandalkan bukti hasil verifikasi author yang diberikan dalam permintaan. U-06, U-07, dan U-08 pada UIT berstatus tidak dijalankan; pemeriksaan yang relevan tersedia sebagai tes unit/rute menurut bukti author.

## Dispositions

- F1 (low): rejected for this change, pending the user. Evidence: supplier rows enter the RM form on three paths only. (1) `append` behind the add-row button, which is disabled at the row limit (`rm-supplier-table.tsx`, tests AC8, AC9). (2) `setPreferred`, which keeps the row count (`rm-supplier-table.tsx:53`). (3) `form.reset` with the loaded RM in the edit form (`components/form/edit.tsx:63`). The RM form has no restore of saved form values (`grep` for `localStorage`, `sessionStorage`, `useLocalStorage` in `features/inventory/rm/components/`: no hit). A request above a limit still gets 422 from the server, and `handleApiFormError` shows it on the `suppliers` field, as the reviewer confirms. A local `.max()` needs a schema per form mode (create 5, edit `max(5, loaded links)`), a change of `create.tsx` and `edit.tsx`, and a new review round, for a path that does not exist. If a later change adds a restore or paste path for supplier rows, add the form limit in that change.

| Slice | Round | Reviewed commit | Later changes |
|---|---|---|---|
| Whole branch (packages, apps/api, apps/web, docs) | 1 | f6c709cc | review records and ledger rows only |
