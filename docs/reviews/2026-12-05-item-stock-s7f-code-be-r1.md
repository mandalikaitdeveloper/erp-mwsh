# Review CODE contract + be r1 — item stock S7f

Reviewed SHA: `fd59d52b4` (base `544e00c24`) · Reviewer: codex:gpt-6-luna effort medium, cli row `codex exec -s read-only`, 4 slices · Author: claude:sonnet workers

Verdict: REVISE (after disposition: 1 high, 2 medium accepted; 2 medium rejected)

## Slice a

Verdict: REVISE  
Summary: **[Certain]** Migrasi dan skema lokasi cocok dengan aturan S7f yang ditinjau. Namun kontrak adjust outlet tidak memuat `notes`, padahal `api.md` S7f menetapkannya sebagai field opsional dan tes kontrak justru mengunci penolakannya.  
Findings:
- id: F1
  severity: medium
  rule: H07
  path: packages/shared/src/warehouse/item-stock/outlet/outlet.schema.ts:119
  evidence: `RequestItemStockOutletAdjustSchema` hanya menerima `item_id`, `outlet_slug`, `qty`, `reason`, dan `idempotency_key`. `api.md` S7f baris 601 mencantumkan `notes?`; tes `outlet.schema.test.ts` juga mengharapkan body dengan `notes` ditolak.
  fix: Tambahkan `notes: StockNotesSchema.optional()` ke skema adjust dan sesuaikan tes agar menerima field opsional tersebut.
Coverage: Seluruh diff `/tmp/item-stock-outlet/review-be-a.diff` (15 file); konteks penuh skema Prisma, skema shared outlet dan transfer, migrasi, `data.md`/`api.md`/`flow.md` bagian S7f, README BR76–BR87 dan AC144–AC163, ADR 0028, serta katalog aturan dan checklist backend auth/review/security.
Limitations: Tidak menjalankan tes sesuai instruksi. Scope hanya slice contract dan migrasi; implementasi endpoint/service, log aktivitas, otorisasi, serta pengujian race dan N+1 di track BE tidak dinilai.

## Slice b

Verdict: REVISE
Summary: [Certain] Implementasi yang diperiksa mengikuti aturan lokasi outlet dan strategi penghapusan S7f. Tes baru belum mencakup beberapa race yang diwajibkan untuk ledger outlet dan guard soft delete.

Findings:
- id: F1
  severity: medium
  rule: T07, D14
  path: apps/api/src/test/lib/item-stock-ledger.test.ts:1768
  evidence: Tes outlet memeriksa posting berurutan, bukan posting paralel pada saldo outlet yang belum ada. Tes [outlet.routes.test.ts](/Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/item-stock-outlet-review/apps/api/src/test/outlet/outlet.routes.test.ts:295) juga tidak menjalankan soft delete dan posting secara bersamaan. Contohnya, posting mengunci outlet lebih dahulu sementara soft delete menunggu; pengujian perlu memastikan delete membaca saldo sesudah lock dan menolak penghapusan. Flow S7f menetapkan lock tersebut sebagai pengaman D14.
  fix: Tambahkan tes paralel untuk pembuatan saldo outlet dan race antara posting atau transfer dengan soft delete. Pastikan setiap hasil mempertahankan saldo dan status outlet sesuai invariant.

- id: F2
  severity: medium
  rule: T08, S11
  path: apps/api/src/test/lib/item-stock-ledger.test.ts:1921
  evidence: Tes retry outlet memakai dua panggilan berurutan. Tes paralel idempotensi ledger yang ada, sekitar baris 709–752, tidak menguji kunci outlet. Dua request serentak dengan scope dan kunci sama pada outlet dapat menguji replay atau konflik serta memastikan hanya satu movement tercatat.
  fix: Tambahkan tes paralel untuk kunci idempotensi outlet dengan payload sama dan payload berbeda. Periksa hasil replay atau `IDEMPOTENCY_CONFLICT` dan jumlah movement.

Coverage: `item-stock-ledger.ts`, `outlet.service.ts`, condition readers/service, outlet-return service, stock card reader, tes ledger/outlet/outlet-return, S7f flow/data/API/README, ADR 0028, rencana T8/T9/T14, bukti keamanan, aturan backend, checklist keamanan, dan testing policy. Idempotensi: temuan F2. Race conditions: temuan F1. N+1: tidak ditemukan; pembacaan target ledger memakai batch, dan guard delete memakai paling banyak dua query relasi. Otorisasi dan 401/403 rute retur: tes tersedia. Activity log: create retur yang ditolak tidak menghasilkan log; sesuai perilaku yang didokumentasikan. Contract drift: tidak ditemukan pada cakupan ini. OWASP A01–A10 dan API1–API10: diperiksa sesuai relevansi cakupan; tidak ditemukan temuan lain.

Limitations: Tidak menjalankan Git atau tes sesuai instruksi. Tidak memverifikasi runtime, hasil gate, atau temuan yang memerlukan eksekusi database.

## Slice c

Verdict: REVISE
Summary: **[Pasti]** Ada satu celah verifikasi untuk race stok dan status pada permintaan outlet dengan kunci berbeda. Konversi `Decimal` ke `number` juga belum membatasi nilai pada rentang aman JavaScript.
Findings:
- id: F1
  severity: high
  rule: T07, D12–D14
  path: apps/api/src/test/warehouse/item-stock/outlet/outlet.adjust.test.ts:193
  evidence: Tes paralel adjust hanya mengirim permintaan identik dengan kunci yang sama. Tes paralel condition dan reversal di `outlet.condition.test.ts:245` dan `:388` juga memakai kunci yang sama. Tidak ada skenario dua OUT dengan kunci berbeda yang berebut saldo, atau dua reversal dengan kunci berbeda yang berebut dokumen.
  fix: Tambahkan tes paralel dengan kunci berbeda: dua OUT yang totalnya melebihi GOOD harus menghasilkan satu sukses dan satu `STOCK_INSUFFICIENT`; dua reversal atas dokumen yang sama harus menghasilkan satu sukses dan satu konflik status.
- id: F2
  severity: medium
  rule: D07
  path: apps/api/src/modules/application/warehouse/item-stock/outlet/outlet.service.ts:80
  evidence: Nilai `Decimal` saldo, agregat, dan pergerakan langsung dikonversi dengan `.toNumber()`; respons bersama tidak memberi batas `Number.MAX_SAFE_INTEGER` pada kuantitas outlet. Saldo dapat melampaui batas itu melalui banyak posting, sehingga respons kehilangan presisi.
  fix: Periksa batas bilangan aman sebelum setiap konversi, termasuk agregat `total_qty`; tolak nilai di luar batas dengan galat yang stabil atau tegakkan batas pada invariant penyimpanan.
Coverage: Seluruh diff 16 file; konteks lengkap service, route, controller, fixture, dan tes outlet; shared outlet schema dan tesnya; ledger, model Prisma, migrasi batas stok, route induk, API S7f, flow S7f, data S7f, README BR76–BR87, AC144–AC163 dan AB35–AB38, ADR 0028, security evidence, rule catalog, OWASP checklist, backend-code-review, backend-security-review, backend-auth, dan testing policy.
Limitations: Tidak menjalankan tes atau gate sesuai instruksi. `team:whoami` gagal memeriksa posisi karena `origin/staging` tidak terjangkau.

## Slice d

Verdict: APPROVED  
Summary: **[Likely]** Tidak ada temuan yang memenuhi ambang untuk revisi pada cakupan ini. Pemeriksaan sisi, alur state, ledger, batas query, logging mutasi, idempotency, dan skenario race selaras dengan dokumen S7f yang ditentukan.

Findings:
- Tidak ada.

Coverage: Seluruh diff 12 berkas dibaca bertahap; konteks transfer service, shared helpers, next steps, schema, flow.md S7f, api.md S7f, data.md, security evidence, aturan backend, dan tes transfer outlet serta race diperiksa.

Limitations: Tes tidak dijalankan sesuai instruksi. Git tidak dijalankan; hasil ini terbatas pada diff dan berkas yang dapat dibaca.

## Dispositions

- a-F1 (medium, H07): **rejected**. `notes` was removed from the outlet adjust request on purpose (ARC fix 1, `afafcdbd1`): the Gudang adjust request has only `reason` (`packages/shared/src/warehouse/item-stock/stock/stock.schema.ts:140`) and movements store no notes. The stale line was `api.md` S7f adjust row; fixed in the docs commit of this record.
- b-F1 (medium, T07, D14): **accepted**. Add a parallel first posting on a new outlet balance (one wins or both serialize; never two balance rows) and a posting-first race with the outlet soft delete (the delete reads the balance after the lock and refuses). The delete-first case exists in `s7f.races.test.ts`.
- b-F2 (medium, T08, S11): **accepted**. Add parallel same-key outlet ledger postings: same payload → one movement and a replay; other payload → `IDEMPOTENCY_CONFLICT`.
- c-F1 (high, T07, D12–D14): **accepted**. Add different-key races: two outlet adjust OUT whose sum exceeds GOOD → one success, one `STOCK_INSUFFICIENT`; two reversals of one outlet condition document with different keys → one success, one state conflict.
- c-F2 (medium, D07): **rejected**. The outlet reader follows the existing item stock response contract: `stock.service.ts:159-161` returns `good_qty`, `good_reserved_qty`, `good_available_qty` with `.toNumber()`; a safe-integer guard only for outlets would split one contract. D07 governs storage and arithmetic in `Decimal`, which the code keeps.
- d: APPROVED.
