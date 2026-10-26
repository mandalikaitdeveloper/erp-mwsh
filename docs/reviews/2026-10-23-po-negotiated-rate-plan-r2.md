# PLAN review r2 — PO negotiated exchange rate

Reviewer: Codex CLI `gpt-6.1-sol`, effort medium, `codex exec -s read-only`. Author: Claude Code (claude-opus-5.5). Reviewed commit: `e914f12a`. Plan: `docs/plans/2026-10-23-po-negotiated-rate.md`.

Verdict: REVISE
Summary: [Certain] Pada `e914f12a`, F2 dan F3 ronde 1 sudah tertangani dalam rencana. F1 belum lengkap karena produsen respons terlewat; klaim kompatibilitas web lama juga keliru. D1–D4 tetap diterima.

Findings:

- id: F1
  severity: medium
  rule: H01, T01, discovery §5
  path: docs/plans/2026-10-23-po-negotiated-rate.md:73
  evidence: T1 mewajibkan `suppliers[].merge_draft`, tetapi T4 hanya mencakup `candidates.service.ts`. Produsen respons berada di `apps/api/src/modules/application/purchase/po/suppliers/suppliers.service.ts:43`; mapping tidak mengisi field tersebut. Pada `:54`, produsen langsung menjalankan `ResponsePurchaseRmSupplierCompareSchema.parse`. Skenario: RM memiliki supplier → parser menolak field wajib yang hilang → `listSuppliers` gagal sebelum menambahkan informasi draft.
  fix: Tambahkan `suppliers.service.ts` dan tesnya ke discovery serta T4. Tentukan pemenuhan kontrak sebelum parser berjalan. Uji respons supplier melalui produsen asli, termasuk supplier tanpa draft.

- id: F2
  severity: medium
  rule: H06, FU04
  path: docs/plans/2026-10-23-po-negotiated-rate.md:81
  evidence: N1 menyatakan web lama tetap bekerja. Namun, `apps/web/src/features/purchase/po/po.service.ts:155` memvalidasi preview memakai schema lama yang `.strict()` pada `packages/shared/src/purchase/approval/approval.schema.ts:98`. Skenario: tab web lama meminta preview API baru → field tambahan `master_exchange_rate` dan `master_total_amount_idr` ditolak → preview gagal dan tombol approve tetap nonaktif. Deploy bersamaan tidak mengganti JavaScript tab yang sudah terbuka.
  fix: Koreksi N1 dan tetapkan strategi rollout. Pilih kompatibilitas respons untuk klien lama atau kewajiban reload dengan penanganan versi yang jelas. Tambahkan verifikasi skenario tab lama terhadap respons baru.

Coverage: Rencana lengkap T1–T9, N1–N7, ownership, Execution Context, dan disposisi ronde 1 diperiksa. Klaim dicocokkan dengan preview/approve, resolver kurs, amend/pay, candidate create/merge, produsen supplier, kontrak shared, editor, approve dialog, amend drawer/state/payload, compare dialog, dan timeline. Diperiksa juga PRD §5–§7/§15, instruksi repo, katalog backend/frontend, enam checklist review/security/auth, discovery, testing-policy, serta aturan UI terkait. `SOP decisions` module README tidak berlaku: Standard tanpa module docs.

### Coverage (owasp.md)

- Idempotency: not found: tidak ada efek posting baru; jalur terkait mempertahankan version/status guard. Replay sukses dengan key belum menjadi kontrak existing.
- Race conditions: not found: T3 kini menguji amend kurs versus pay, termasuk konsistensi database; kedua jalur mengunci PO.
- N+1: not found: N7 menentukan satu query draft untuk seluruh supplier; amend memakai batch write.
- A01 Access control / API1 / API5 / API7: not found: permission kategori, service guard, dan SoD diperiksa. Tenant n/a sesuai S09; tidak ada URL eksternal baru.
- A02 Misconfiguration / API8: n/a: konfigurasi transport dan deployment tidak diubah.
- A03 Supply chain: n/a: dependency tidak diubah.
- A04 Cryptography: n/a: secret dan kriptografi tidak diubah.
- A05 Injection: not found: query terkait memakai parameter/tagged SQL; input kurs memakai schema numerik.
- A06 Insecure design / API6: not found: PAID lock, rekalkulasi server, dan SoD tercakup. D2 keputusan pengguna.
- A07 Authentication / API2: n/a: mekanisme autentikasi tidak diubah.
- A08 Data integrity: not found: rencana mencakup Decimal, transaksi, snapshot, audit, dan race kurs/pay.
- A09 Logging and alerting: not found: activity log existing diperiksa; audit kurs dan timeline tercakup T3/T7. Alerting tidak diubah.
- A10 Exceptional conditions: found: F1 menyebabkan kegagalan parser server; F2 menyebabkan kegagalan parser klien lama.
- API3 Object properties: not found: field baru ditentukan dalam shared contract; total tetap dihitung server.
- API4 Resource consumption: not found: supplier existing dibatasi 500; rencana melarang query draft per supplier.
- API9 Inventory: not found: T9 mencakup dokumentasi API dan koleksi Postman.
- API10 Third-party APIs: n/a: memakai snapshot tersimpan; konsumsi API BI tidak diubah.

Limitations: Review statis PLAN khusus `e914f12a`. Perubahan working tree selama review tidak tercakup. Tidak mengubah file atau menjalankan tes, gate, maupun browser. `RTK.md` tidak tersedia. Memory hanya membantu orientasi; bukti temuan diverifikasi pada commit target.



## Dispositions

- F1 accepted. Verified `suppliers/suppliers.service.ts:43-54` maps rows and parses with the shared schema. Plan: T4 owns `suppliers.service.ts` and its test; N7 puts the merge-draft helper there and fills `merge_draft` before the parse.
- F2 accepted. Verified `apps/web/src/features/purchase/po/po.service.ts:155` parses the strict preview. Fix: the preview shape stays unchanged (no master fields); the approve dialog takes the master rate from the existing master query. N1 rewritten; T1 test asserts the strict shape; T2 verifies a previous-build approve body.
- Also added N8 (author): two UI texts still say approve takes the master rate.
