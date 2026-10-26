# PLAN review r1 — PO negotiated exchange rate

Reviewer: Codex CLI `gpt-6.1-sol`, effort medium, `codex exec -s read-only`. Author: Claude Code (claude-opus-5.5). Reviewed commit: `5f4cc0c6`. Plan: `docs/plans/2026-10-23-po-negotiated-rate.md`.

Verdict: REVISE
Summary: [Certain] Rencana pada `5f4cc0c6` memiliki dua celah integrasi dan satu celah verifikasi. D1–D4 diterima sebagai aturan bisnis; tidak dibuka ulang.

Findings:
- id: F1
  severity: medium
  rule: H01, FD09
  path: docs/plans/2026-10-23-po-negotiated-rate.md:70
  evidence: T8 harus menonaktifkan input ketika supplier memiliki draft tujuan. Namun, `candidates.schema.ts:42` hanya menyediakan `active_po` untuk RM terpilih; respons supplier pada `:79` tidak menyediakan draft tujuan atau kursnya. Backend `candidates.service.ts:384` juga memilih draft supplier yang belum berisi RM tersebut. Skenario: draft supplier berkurs 15.800 berisi RM A; pengguna menambahkan RM B dengan input 16.000. UI memperkirakan 16.000, tetapi backend menyimpan memakai 15.800.
  fix: Tentukan sumber data draft tujuan dalam kontrak dan tugas backend/frontend. Samakan pemilihannya dengan backend. Tambahkan pengujian draft supplier berisi RM lain, termasuk estimasi IDR memakai kurs draft.

- id: F2
  severity: medium
  rule: discovery §5, FU04
  path: docs/plans/2026-10-23-po-negotiated-rate.md:69
  evidence: T7 melewatkan pemanggil `apps/web/src/features/purchase/po/components/po-timeline.tsx:58`. Komponen menampilkan kurs hanya ketika currency berubah. Pada rate-only amend USD 15.800 → 16.000, perubahan kurs tidak terlihat dalam timeline. Baris total pada `:65` juga menampilkan nominal currency, sehingga dapat menunjukkan angka sebelum/sesudah identik.
  fix: Tambahkan timeline ke temuan discovery, kepemilikan, dan tugas frontend. Tampilkan perubahan kurs ketika nilainya berubah, termasuk currency tetap. Verifikasi rate-only amend menampilkan kurs sebelum/sesudah.

- id: F3
  severity: medium
  rule: T07, D12–D14
  path: docs/plans/2026-10-23-po-negotiated-rate.md:65
  evidence: T3 menguji penolakan PAID secara berurutan, tetapi tidak menguji invariant baru saat amend kurs berlomba dengan pelunasan. Pengujian existing pada `apps/api/src/test/purchase/po/amend/amend.service.test.ts:332` memakai perubahan ETA. Pengujian itu tidak memeriksa konsistensi kurs, snapshot IDR, termin, dan audit setelah balapan perubahan uang.
  fix: Tambahkan balapan rate-only amend dengan pay pada versi sama. Pastikan tepat satu berhasil. Periksa kurs, nominal IDR termin, snapshot baris/biaya, versi, dan change rows dari database. Pertahankan row lock PO pada kedua jalur.

Coverage: Rencana lengkap T1–T9, N1–N6, ownership, Execution Context, dan ledger diperiksa. Kode utama preview/approve, resolver kurs, amend, candidate create/merge, editor, approve dialog, amend drawer/state/payload, compare dialog, timeline, serta jalur pay diperiksa. Kontrak approval/amend/candidates, PRD §5/§6/§7/§15, aturan discovery/testing/UI, dan enam checklist review/auth diperiksa. SOP decisions module README tidak berlaku: target Standard tanpa module docs.

### Coverage (owasp.md)

- Idempotency: not found: perubahan tidak menambah efek posting; jalur approve/amend tetap memakai status/version guard. Replay sukses dengan key belum menjadi kontrak jalur tersebut.
- Race conditions: found: F3; row lock existing diperiksa, verifikasi invariant kurs baru belum direncanakan.
- N+1: not found: rencana tidak menambah query atau API per baris; amend memakai batch write.
- A01 Access control / API1 / API5 / API7: not found: permission approve/order, kategori supplier, dan SoD diperiksa. Tenant n/a sesuai S09.
- A02 Misconfiguration / API8: n/a: tidak mengubah konfigurasi transport atau deployment.
- A03 Supply chain: n/a: tidak mengubah dependency.
- A04 Cryptography: n/a: tidak mengubah secret atau kriptografi.
- A05 Injection: not found: query terkait memakai tagged SQL; input baru numerik dengan batas shared schema.
- A06 Insecure design / API6: found: F1 dan F3. D2 merupakan keputusan pengguna.
- A07 Authentication / API2: n/a: mekanisme autentikasi tidak berubah.
- A08 Data integrity: found: F3. Rekalkulasi Decimal, transaksi, dan before/after tercakup T2/T3.
- A09 Logging and alerting: found: F2 pada pembacaan riwayat. Activity log controller existing diperiksa; alerting tidak berubah.
- A10 Exceptional conditions: not found: rencana mencakup master hilang, PAID, batas kurs, dan no-op.
- API3 Object properties: not found: field baru masuk shared contract; total tetap dihitung server.
- API4 Resource consumption: not found: tidak ada operasi baru tanpa batas dalam rancangan.
- API9 Inventory: not found: T9 mencakup API docs dan koleksi Postman.
- API10 Third-party APIs: n/a: memakai snapshot tersimpan; tidak mengubah konsumsi API BI.

Limitations: Review statis PLAN, bukan bukti implementasi. Tidak menjalankan tes, gate, browser, atau perubahan file. `RTK.md` tidak tersedia. Memory hanya membantu orientasi; bukti temuan berasal dari checkout commit target.



## Dispositions

- F1 accepted. Verified: `ResponsePurchaseRmSupplierCompareSchema` (`candidates.schema.ts:77`) has no draft data, and the merge picks a supplier draft even when it lacks the RM (`candidates.service.ts:385`). Plan: contract adds `suppliers[].merge_draft`; T4 becomes a service task with one shared merge-draft helper (N7); T8 depends on T4 and tests the other-RM draft case.
- F2 accepted. Verified `po-timeline.tsx:58` shows the rate only on a currency change. Plan: T7 owns `po-timeline.tsx` and tests a rate-only amend line.
- F3 accepted. Verified the existing race test (`amend.service.test.ts:333`) uses an ETA change. Plan: T3 adds a rate-only amend vs pay race with database consistency checks; both paths already take `lockPurchaseOrder` (`amend.service.ts:27`, `po.service.ts:3118`).
