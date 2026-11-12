# DESIGN review r2 — po-draft-idempotency

- Reviewed commit: 1d5206045eec42cb1d8d45e57393731afbf47e26
- Reviewer: codex-cli 0.167.0, gpt-6-luna, effort high, `codex exec -s read-only`
- Author: Claude Code (claude-opus-5-5)

## Reply

Verdict: REVISE  
Summary: [Certain] F1 tertutup: BR5 kini menetapkan hasil `{ data, replayed }`, aturan controller, dan pemeriksaan activity log. Masih ada satu konflik UI dengan DS-W03.

Findings:
- id: F2
  severity: medium
  rule: DS-W03
  path: docs/modules/purchase/po-draft-idempotency/ui.md:11
  evidence: Dokumen meminta toast menampilkan pesan server. Untuk konflik idempotency, pesan yang tersedia adalah “Idempotency key sudah dipakai untuk payload lain” (`apps/api/src/lib/idempotency.ts:4`); pesan itu tidak memberi langkah berikutnya, sebagaimana diwajibkan DS-W03 (`docs/DESIGN.md:678-680`).
  fix: Tetapkan pesan UI berbahasa pengguna yang menjelaskan kejadian dan langkah berikutnya untuk konflik idempotency serta allocation overflow.

- id: F3
  severity: low
  rule: -
  path: docs/modules/purchase/po-draft-idempotency/ui.md:3
  evidence: “No visible change” bertentangan dengan perubahan umpan balik 409 pada baris 11.
  fix: Jelaskan bahwa layout dan kontrol tidak berubah, tetapi umpan balik error berubah.

- id: F4
  severity: low
  rule: -
  path: docs/modules/purchase/po-draft-idempotency/README.md:48-50
  evidence: Klaim tentang route tests dan service fixtures menyebut file tanpa nomor baris, padahal klaim di “Codebase findings” harus memiliki `path:line`.
  fix: Tambahkan nomor baris untuk setiap klaim test dan fixture.

Coverage:
- File dan bagian: `AGENTS.md`, `CLAUDE.md`, `docs/product-context.md`; seluruh dokumen fitur; indeks `docs/modules/README.md`; review r1 dan disposisi F1.
- Kode: route, controller, `createDraft`, Add To PO lookup/lock/key write, helper idempotency, model Prisma, shared schema, hook form, editor, dan hook Candidates.
- Aturan: backend dan frontend rule catalogs; SOP decisions; `docs/DESIGN.md` bagian Screen Patterns dan Messages; testing policy.
- Idempotency: not found: BR1–BR10 dan AC1–AC9 mencakup key wajib, scope aktor, hash, transaksi, replay, konflik, paralel, dan rotasi key form.
- Race conditions: not found: BR7 dan AC4 menetapkan lock, constraint unik, dan race test untuk dua request bersamaan.
- N+1: not found: desain tidak menambahkan query per baris atau panggilan API per baris.
- A01 Access control / API1 / API5 / API7: not found: permission write, permission read saat replay, scope aktor; tidak ada URL atau fetch baru.
- A02 Misconfiguration / API8: n/a: tidak ada perubahan konfigurasi atau route baru.
- A03 Supply chain: n/a: tidak ada perubahan dependensi.
- A04 Cryptography: not found: desain memakai helper hash yang ada; tidak menambah kredensial atau rahasia.
- A05 Injection: not found: tidak ada input baru untuk SQL mentah, HTML, ekspor, atau header.
- A06 Insecure design / API6: not found: AB1–AB4 mencakup submit ganda, penggunaan ulang key, key lintas aktor, dan akses kategori.
- A07 Authentication / API2: n/a: tidak ada perubahan autentikasi atau credential.
- A08 Data integrity: not found: BR3, BR5, BR7, dan BR9 mengatur transaksi, replay, race, dan penghapusan; F1 telah ditutup.
- A09 Logging and alerting: not found: BR5 dan AC2 menetapkan satu activity log untuk create, tanpa log kedua saat replay; tidak ada perubahan alerting.
- A10 Exceptional conditions: not found: kontrak menetapkan 400, 403, dan 409 serta kriteria pengujiannya.
- API3 Object properties: not found: key adalah metadata permintaan, bukan otoritas actor atau nilai bisnis.
- API4 Resource consumption: not found: desain tidak menambah operasi massal atau batas resource baru.
- API9 Inventory: not found: tidak ada endpoint baru; pembaruan Postman dinyatakan di `api.md`.
- API10 Third-party APIs: n/a: tidak ada konsumsi API pihak ketiga.
- SOP: S11, H06, D-names, replay, T08, A08, dan FS10 dicocokkan dengan katalog terkait.

Limitations: Tidak menjalankan tes atau gate sesuai instruksi. CodeGraph tidak tersedia karena worktree tidak memiliki indeks; kode terkait diperiksa langsung. Commit HEAD cocok dengan commit yang ditinjau.

## Dispositions

- F2: accepted. ui.md → Messages maps `IDEMPOTENCY_CONFLICT` and `WORK_ORDER_ALLOCATION_OVERFLOW` to DS-W03 text with a next step; BR10 makes a new key after that 409; BR11 and AC10 point to the table.
- F3: accepted. ui.md intro now says only the 409 feedback on create changes.
- F4: accepted. Codebase findings name the test lines (`po.routes.test.ts:64`, `:249`, ...; fixtures `:69`, `:53`).
