# Review — integration purchase order — CODE track be (contract + be) round 1

Reviewed commit: `fd0070bd` (diff `30541e92..fd0070bd -- packages/shared apps/api`, OpenAPI JSON left out)
Reviewer: Codex CLI 0.164.0, model `gpt-6.1-sol`, effort `medium`, `codex exec -s read-only` (roster: code reviewer)
Author: Claude Code, `claude-opus-5-5`
Result: REVISE — 2 medium, 2 low.

## Reviewer reply (verbatim)

Verdict: REVISE
Summary: [Certain] Ditemukan satu konflik arsitektur dan tiga celah verifikasi. Pembatasan kategori, pemisahan identitas, pemetaan DTO, dan perhitungan coverage tidak menunjukkan masalah fungsional pada pembacaan statis.

Findings:
- id: F1
  severity: medium
  rule: A02
  path: apps/api/src/modules/integration/purchase-order/purchase-order.service.ts:8
  evidence: Service mengimpor tiga file `application/purchase/internal`. Katalog A02 melarang service mengimpor file feature lain. README:104 menyetujui pola tersebut, tetapi katalog tidak menyediakan pengecualian. Kelulusan S1 tidak menyelesaikan konflik: checker hanya memindai service di `modules/application`.
  fix: Selaraskan keputusan desain dengan katalog melalui pengecualian eksplisit yang terbatas. Alternatifnya, tempatkan primitive bersama pada boundary yang diperbolehkan, tanpa menyalin aturan coverage.

- id: F2
  severity: medium
  rule: T01, BR4, plan T3
  path: apps/api/src/test/integration/purchase-order.service.test.ts:127
  evidence: Setelah PO halaman pertama ditutup, tes menjalankan `listAll(LOCAL_ONLY, 2)` dari awal lalu memfilter slug. Tes tidak memakai `first.next_cursor`. Regresi yang gagal melanjutkan cursor setelah PO sebelumnya ditutup dapat lolos.
  fix: Lanjutkan pembacaan memakai cursor halaman pertama setelah penutupan. Periksa seluruh halaman berikutnya terhadap baseline untuk membuktikan tidak ada duplikasi atau kehilangan.

- id: F3
  severity: low
  rule: plan T5/N6
  path: apps/api/scripts/integration-smoke.ts:47
  evidence: Semua nilai lookup selain string menjadi `kind: "empty"`. Respons `200` dengan `items: [{ ...validPO, po_number: null }]` menghasilkan `[SKIP]` detail meskipun daftar tidak kosong. Pemeriksaan `required` pada list hanya memeriksa keberadaan key, sehingga nilai null tersebut dapat lolos.
  fix: Tetapkan `empty` hanya ketika `items.length === 0`. Tandai record pertama dengan identifier tidak valid sebagai `[FAIL]` dan keluar dengan kode 1.

- id: F4
  severity: low
  rule: L007, BR9
  path: docs/reviews/2026-11-05-integration-purchase-order-be-security.md:44
  evidence: Bukti BR9 menunjuk tes “maps the header…”. Tes tersebut hanya membaca slug dan nomor sekali. Tes tidak membuktikan nomor tetap setelah approval atau penolakan penghapusan PO bernomor.
  fix: Tambahkan pengujian invariant identitas tersebut, atau cantumkan tes existing yang benar-benar membuktikannya dalam pemetaan BR9.

Coverage:

- Dibaca: AGENTS.md, CLAUDE.md, product context, empat module docs, seluruh plan dan ledger, security evidence, serta seluruh diff.
- Dibuka seluruh 16 file slice, termasuk seluruh tes. Context coverage, category helpers, `integration-catalog`, neighbor FG, dan potongan `po.service` turut diperiksa.
- Diterapkan: katalog A/E/D/H/S/J/T/G/C, testing policy, serta checklist backend-code-review, backend-security-review, dan backend-auth.
- BR1–BR8: cakupan service, schema, dan route diperiksa; celah skenario BR4 tercatat pada F2.
- BR9: cakupan identitas parsial; F4.
- BR10: perubahan bersifat tambahan pada permukaan API yang diperiksa.
- BR11: khusus frontend, di luar track ini.
- BR12: registry, derivasi subset kategori, schema client, serta akses local-only diperiksa.
- AB1–AB6: seluruhnya memiliki assertion route yang relevan. Kedua endpoint memiliki tes 401 dan 403 tanpa scope.

### Coverage (owasp.md)

- Idempotency: n/a: endpoint baru hanya GET; tidak memposting stok, uang, atau dokumen.
- Race conditions: found: F2 pada bukti kelanjutan pagination setelah perubahan status; tidak ada mutation baru yang membutuhkan D12–D14.
- N+1: not found: relasi dibaca melalui select; coverage dibaca sekaligus; mapper tidak menjalankan query per baris.
- A01 Access control / API1 / API5 / API7: not found: scope eksplisit, filter kategori pada service, 404 setara, dan identitas terverifikasi. Tenant n/a menurut S09.
- A02 Misconfiguration / API8: not found: tidak ada perubahan CORS, header keamanan, atau route debug.
- A03 Supply chain: n/a: tidak ada perubahan dependency dalam diff.
- A04 Cryptography: n/a: tidak ada perubahan primitive atau penyimpanan credential.
- A05 Injection: not found: SQL memakai parameter terikat; `Prisma.raw` hanya konstanta; urutan query tetap.
- A06 Insecure design / API6: not found: AB1–AB6 diperiksa; kedua route melewati limiter per client.
- A07 Authentication / API2: not found: middleware menerima API key; tes menolak user token dan client suspended.
- A08 Data integrity: n/a: tidak ada mutation domain, callback, history writer, atau enqueue baru.
- A09 Logging and alerting: not found: tidak ada logging baru yang mengekspos secret; perubahan tidak menambahkan mekanisme alert.
- A10 Exceptional conditions: not found: service memakai NotFoundError; scope memakai ForbiddenError; tidak ada internal error yang dikembalikan langsung.
- API3 Object properties: not found: DTO dipetakan eksplisit; schema strict dan tes respons nyata menolak field uang serta actor.
- API4 Resource consumption: not found: take maksimal 100, cursor maksimal 512, nomor maksimal 20; coverage dibaca secara batch. Gap timeout database existing tetap berlaku.
- API9 Inventory: not found: kedua operasi terdaftar pada generator; tes kesamaan dokumen tersedia. Postman merupakan tugas T8, di luar slice.
- API10 Third-party APIs: n/a: endpoint baru tidak mengonsumsi API pihak ketiga.

Limitations: Tes dan gate tidak dijalankan sesuai instruksi; hasil eksekusi berasal dari ledger penulis. Kontrak consumer di repo `iqc-mandalika`, frontend BR11, dan kondisi produksi tidak diverifikasi langsung. Tidak ada file diubah dan git tidak dijalankan.
## Dispositions

| Finding | Disposition | Evidence | Change |
|---|---|---|---|
| F1 (medium, A02) | Rejected for this branch by the user's decision (2026-11-06): keep the approved SOP A02 and move the shared Purchase helpers to `src/lib/` in a follow-up session | The import is the approved SOP A02 decision (module README → SOP decisions; DESIGN r1–r4 and PLAN r1–r3 approved). The catalog rule A02 has no written exception; precedents `qc/incoming/incoming.service.ts:14`, `forecast/rm/internal/rm-open-po.shared.ts:2`. | Follow-up session proposed (see the plan ledger). |
| F2 (medium) | Accepted | `purchase-order.service.test.ts:127` restarts the walk instead of following `first.next_cursor`. | Test continues from `first.next_cursor` after the close; a `gte` mutation of the keyset fails it. Commit `7aa47d4a`. |
| F3 (low) | Accepted | `integration-smoke.ts:47` treats a non-string first value as empty. | `[SKIP]` only for 200 with no items; an invalid first identifier is `[FAIL]`, exit 1. Commit `7aa47d4a`. |
| F4 (low) | Accepted | BR9 cites a test that does not prove the identity rules. | Security evidence maps BR9 to `po.approval.test.ts:182,195,214`, `po.service.test.ts:2031`, and the slug write at `po.service.ts:1486`. Commit `7aa47d4a`. |
