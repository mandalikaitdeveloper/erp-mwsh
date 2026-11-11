# Review: po-discount — DESIGN r2

- Reviewed commit: `c872cca1f77348c8b17d4c4eb0e63d229390f3c3`
- Reviewer: Codex CLI 0.167.0, `gpt-6-luna`, effort `high`, read-only (`codex exec -s read-only`)
- Author: Claude Code (orchestrator, doc author)
- Target: `docs/modules/purchase/po-discount/`
- Note: the first r2 launch (2026-11-10, commit `f09c4448`) ended with the session and left no reply.

## Reviewer reply

Verdict: REVISE  
Summary: [Certain] Keenam temuan r1 sudah ditutup dalam dokumen revisi. Masih ada celah pada jalur approval, kriteria amend yang bertentangan, dan perilaku amend saat termin sudah lunas.

Findings:
- id: F1
  severity: medium
  rule: D13
  path: docs/modules/purchase/po-discount/README.md:100
  evidence: BR3 menyebut semua penulis subtotal dan charge, tetapi hanya mencantumkan create, replace, financials edit, amend, dan remainder cancel. `approval.service.ts:160-183` menulis ulang subtotal dan total saat submit; `approval.service.ts:61-84` menghitung ulang serta menulis ulang charge dan total saat publish. Approval preview juga membaca hasil kalkulasi tersebut (`approval.service.ts:230-255`, `approve-dialog.tsx:97`).
  fix: Tambahkan jalur submit, publish, dan approval preview ke Codebase findings serta BR3. Pastikan pemeriksaan layanan dan kriteria penerimaan mencakup penulisan ulang saat submit dan publish.

- id: F2
  severity: medium
  rule: -
  path: docs/modules/purchase/po-discount/README.md:126
  evidence: AC10 mengubah snapshot PO dari `LANDED_COST` menjadi `DISCOUNT`. AC11 merujuk “PO of AC10”, lalu mengharapkan snapshot tetap `LANDED_COST`. Kedua hasil itu tidak dapat berlaku pada PO yang sama secara berurutan.
  fix: Berikan AC11 kondisi awal yang terpisah: snapshot masih `LANDED_COST`, master sudah `DISCOUNT`, lalu amend tanpa `charges` mempertahankan snapshot lama.

- id: F3
  severity: medium
  rule: BR-15
  path: docs/modules/purchase/po-discount/README.md:170
  evidence: Dokumen menyatakan PO terurut diperbaiki lewat amend, tetapi tidak menentukan hasil ketika diskon menurunkan payable di bawah termin yang sudah lunas. Aturan purchase melarang perubahan nominal termin `PAID` (`docs/App/purchase/PRD.md:174`); amend menolak total di bawah jumlah lunas (`amend.utils.ts:57-60`).
  fix: Tetapkan batas amend untuk PO dengan termin lunas dan tambahkan kriteria penerimaan untuk kasus payable baru di bawah jumlah lunas.

- id: F4
  severity: low
  rule: FQ01
  path: docs/modules/purchase/po-discount/README.md:130
  evidence: BR6 menetapkan pembatasan pembulatan IDR untuk beberapa diskon pada kurs pecahan, tetapi AC15 hanya membandingkan preview dengan AC1–AC4. Temuan kode menyebut helper preview (`po-charge-scope.ts`, `po-amend-calc.ts`) terdampak; AC22 hanya menguji layanan.
  fix: Tambahkan kasus preview non-IDR dengan beberapa diskon dan kurs 2,5, menggunakan hasil AC22 sebagai pembanding server.

- id: F5
  severity: low
  rule: -
  path: docs/modules/purchase/po-discount/README.md:25
  evidence: Codebase findings menyatakan “No treatment means deduction”, tetapi `PurchaseChargeTreatment` berisi nilai enum non-null dan baris PO menyimpan treatment wajib (`schema.prisma:105-110, 1507-1509`). Frasa itu juga bertentangan dengan pernyataan bahwa setiap charge saat ini menambah total.
  fix: Ubah klaim menjadi bahwa kategori treatment yang ada saat ini menambah total dan belum memiliki treatment `DISCOUNT`.

- id: F6
  severity: low
  rule: -
  path: docs/modules/purchase/po-discount/README.md:59
  evidence: Bagian Practice menyatakan norma DPP dengan label `[Likely]`, tetapi tidak mencantumkan judul sumber dan URL seperti yang diminta format discovery.
  fix: Tambahkan sumber berjudul dan URL, atau nyatakan sebagai keputusan produk yang dikonfirmasi pengguna tanpa mengklaimnya sebagai praktik umum.

Coverage: `AGENTS.md`, `CLAUDE.md`, `docs/product-context.md`, review r1, seluruh dokumen modul, `docs/conventions/discovery.md`, `docs/conventions/testing-policy.md`, katalog backend/frontend, `docs/DESIGN.md`, serta kode kalkulasi, submit/publish/approval, amend, cancel, kontrak, preview, detail, dan print. F1–F6 r1 diperiksa terhadap perubahan terkait.  
Limitations: CodeGraph tidak memiliki indeks untuk repo ini; saya memakai pencarian dan pembacaan langsung. Tes dan gate tidak dijalankan sesuai instruksi.

## Dispositions

- F1: accepted. Checked `approval.service.ts:61-84`, `:160-183`, `:230-255`. README Codebase findings,
  BR3, and BR9 name submit, approve, and the preview; AC27 and AC28 cover them; `api.md` lists them.
- F2: accepted. AC11 and AC12 now have their own start state.
- F3: accepted. Checked `amend/amend.utils.ts:45-60`. The existing rule stays: README BR11a, AC29,
  AC30, and Rollout step 3. No approved rule changes (L022): the limit is the legacy BR-15.
- F4: accepted. AC15 includes the non-IDR case of AC22.
- F5: accepted. The sentence now says that every treatment adds and that no `DISCOUNT` value exists.
- F6: accepted. The DPP line is now a product decision of the user, with no claim of general practice.
