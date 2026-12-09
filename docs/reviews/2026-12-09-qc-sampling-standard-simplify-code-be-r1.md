# CODE review r1 (track be) — qc-sampling-standard-simplify

Reviewed SHA: 0203062c6 (diff 1b7a57979..0203062c6, `cusk-be`)
Reviewer: codex:gpt-6.2-sol, effort high (Orca worker, detached review worktree `cusk-review`, `git status` clean before and after)
Builder: claude:claude-opus-5-5
Run: run_85b2f10a0210

## Reply (verbatim)

Verdict: REVISE
Summary: [Certain] API dapat menyimpan perubahan AQL atau draf lama tanpa mengisi ulang matriks. Alasan pilihan dapat masuk ke log umum, dan karakter NUL pada alasan dapat menghasilkan 500. Urutan lock, replay BR20, dan penyimpanan penanda default sesuai perilaku yang diperiksa.

Findings:
- id: F1
  severity: medium
  rule: BR6, BR19, AC5, AC30, T01
  path: apps/api/src/modules/application/qc/sampling-standard/sampling-standard.service.ts:419
  evidence: [Certain] Guard hanya memeriksa batas 15 rentang. Baris 429 dan 439 menyimpan AQL dan sel kiriman secara terpisah. Mengubah AQL 4,0 menjadi 1,0 dengan sel lama mempertahankan Ac 7 pada 501–1.200 × II, padahal nilai isi ulang Ac 2. Mengganti nama draf lama dengan 15 rentang ISO dan matriks lama juga lolos. Tes di sampling-standard.service.test.ts:808 mengirim matriks pengganti sejak awal. Tes negatif di baris 830 hanya memakai rentang non-ISO.
  fix: Tegakkan isi ulang di bawah lock draf ketika AQL berubah dan pada konversi draf lama. Jangan pakai kecocokan rentang sebagai bukti isi ulang. Tambah kasus penolakan untuk sel lama dan draf lama dengan rentang ISO.

- id: F2
  severity: medium
  rule: H02, E01, S12, T11
  path: packages/shared/src/qc/incoming/incoming.schema.ts:222
  evidence: [Certain] StockReasonSchema hanya trim dan cek panjang. Alasan pilihan dengan NUL lolos validator JSON. Untuk pilihan non-default, incoming.service.ts:1737 dan :1748 mengirimkannya ke kolom teks PostgreSQL. PostgreSQL menolak NUL, sehingga mutasi dibatalkan dan error generik menjadi 500. Skema teks standar sampling sudah menolak karakter ini di sampling-standard.schema.ts:36–40.
  fix: Tolak NUL pada sampling_reason di skema bersama sebelum service berjalan. Tambah tes route yang mengharapkan 422 pada field itu dan memastikan keputusan, posting, serta plan tetap kosong.

- id: F3
  severity: medium
  rule: S03, BR13
  path: apps/api/src/app.ts:77
  evidence: [Certain] Omit-body mencakup standar sampling tetapi melewatkan route decisions. request.logger.ts:35–57 mencatat JSON valid, serta membaca ulang body kecil yang ditolak. logger.ts:6–9 tidak menyamarkan sampling_reason. Alasan bebas tersalin ke log umum, termasuk ketika keputusan ditolak atau ketika slug default membuat chosen_reason kosong. Baseline api.md:67–73 mempertahankan logging keputusan saat tambahan datanya hanya berupa hash.
  fix: Hilangkan body log untuk route keputusan, atau samarkan sampling_reason di jalur JSON valid dan jalur pembacaan ulang. Uji alasan pada permintaan diterima dan ditolak sambil mempertahankan metadata dan activity log.

- id: F4
  severity: low
  rule: H01
  path: apps/api/src/modules/application/qc/incoming/incoming.service.ts:129
  evidence: [Certain] DecideIncomingInput mendeklarasikan ulang bentuk item wire dan menambahkan kedua field pilihan secara manual. incoming.controller.ts:89 memakai tipe salinan itu untuk hasil validasi. Bentuk kanonis sudah diekspor sebagai QCIncomingDecisionItemInputDTO di shared incoming.schema.ts:224.
  fix: Turunkan item keputusan dari QCIncomingDecisionItemInputDTO. Pertahankan field operasi yang wajib pada tipe service.

- id: F5
  severity: low
  rule: L214, L009
  path: docs/reviews/2026-12-09-qc-sampling-standard-simplify-be-security.md:51
  evidence: [Likely] Bukti RED T9 mencakup perubahan guard dan constraint secara manual di slot tes. Skrip /tmp/qcss-be/break-guards.sql dan break-name.sql serta keluaran db-ab-red.txt mendukung catatan P1. Laporan penulis mencatat skema kembali cocok sebelum GREEN. Insiden ini terpisah dari fixture dengan savepoint.
  fix: Catat penyimpangan L214 pada ledger T9. Simpan bukti RED pengganti dari probe guard dalam transaksi atau migrasi pada database tes disposable.

- id: F6
  severity: low
  rule: L039
  path: apps/api/src/test/arch/calc-purity.arch.test.ts:15
  evidence: [Certain] Entri pemeriksa kemurnian ISO tepat untuk A09. Baris T8 dan daftar path BE di plan hanya mengizinkan golden-fixtures.arch.test.ts pada folder arch. File tambahan belum tercatat pada cakupan T8.
  fix: Catat perluasan path T8 pada ledger atau ownership melalui ARC. Pertahankan pemeriksaan kemurnian ISO.

Coverage: SHA 0203062c6 cocok dan diff kiriman sama dengan git diff 1b7a57979..0203062c6. Ditinjau 33 file perubahan, termasuk seluruh kode produksi dan fixture, tes, serta bukti keamanan. Pemeriksaan memakai AGENTS.md, CLAUDE.md, product-context.md, dokumen modul dan baseline, SOP decisions, dan rencana penuh. Saya mencocokkan T7–T14, kontrak T4 eb43dcb2b, role migration, DTO, dan nilai golden AC1/AC2. [MIL-STD-105E, Tabel I dan II-A](https://elsmar.com/pdf_files/Military%20Standards/MIL_STD_105E%20legible%20copy.pdf#page=17)

- (a) Fixture lolos. sampling-standard.fixture.ts:159–170 mewajibkan transaksi, mengaktifkan guard sebelum sukses, dan memulihkan guard saat gagal. database.test.ts:777–806 mencakup autocommit dan pemulihan transaksi. Preseden probe transaksional ada di 33cd5ba6c. F5 berlaku pada perubahan slot manual.
- (b) Tipe kalkulasi lolos. sampling-plan.calc.utils.ts:19–33 menerima golden lama dari sampling-plan.golden.test.ts:74. sampling-standard.shared.ts:83–90 selalu mengisi name dan is_default pada input produksi. Tipe wire baru dibaca dari shared.
- (c) Penyimpanan default lolos. incoming.service.ts:1735–1737 memakai default di bawah lock dan menyimpan was_default true serta chosen_reason null. Alasan tetap masuk hash di :1613. Tes di incoming.sampling-decision.test.ts:755–779 memeriksa riwayat, konflik beda alasan, dan replay identik. Permukaan log dibahas di F3.
- (d) Urutan lock dan BR20 lolos. Create, save, delete, publish, set-default, archive, dan restore memakai advisory lock key, replay read, lalu SHARE ROW EXCLUSIVE di sampling-standard.service.ts:126–149. Save, delete, publish, archive, dan restore mengunci target sesudahnya. Set-default mengunci target dan default lama dengan ORDER BY id FOR UPDATE sebelum update pertama di :188–195 dan :529–538. Publish pertama hanya mengubah draft. Seed memakai table lock yang sama di sampling-standard-seed.shared.ts:63. Keputusan mengunci PO, Incoming, lot, lalu SHARE di incoming.service.ts:1662–1690. Tes held-lock meliputi tujuh mutasi, perpindahan default, dan archive pilihan. Event v1 berhenti dengan 409 sebelum parse atau efek. Body lama create/save membaca event saja dan menghasilkan 422 jika tanpa event v1.
- Walk mutasi. Create memeriksa izin write, AQL, dan satu draft. Save memeriksa write, expected_version, matriks, serta status draft, dengan celah F1. Delete memeriksa write dan draft; publish memeriksa publish dan kelengkapan. Set-default, archive, dan restore memakai izin publish dan guard status serta versi di bawah lock. Ketujuhnya punya replay dan activity log. Keputusan memakai izin decide, kategori PO, dan choose saat ada slug. Kuantitas diperiksa terhadap HOLD dan plan dihitung server. Kasus alasan ada di F2–F3. Standar tidak memiliki scope per pemilik. Mutasi ini tidak memproses file atau CSV.

### Coverage (owasp.md)
- Idempotency: not found: key berscope aktor dan operasi, replay paralel, konflik hash, event v1, serta hash keputusan lama diperiksa.
- Race conditions: not found: urutan lock dijelaskan pada (d). Uji parallel dan held-lock mencakup satu default, save versus publish, dan keputusan versus pergantian atau pengarsipan standar.
- N+1: not found: list memakai tiga read tetap. Preview dan keputusan membaca lot/unit serta matriks secara batch. Tes membandingkan jumlah statement untuk satu dan banyak lot.
- A01 Access control / API1 / API5 / API7: not found: guard per aksi dan uji 401/403, scope kategori PO pada preview dan keputusan, serta izin choose termasuk saat slug menunjuk default. Tenant n/a (S09). SSRF n/a karena tanpa panggilan outbound.
- A02 Misconfiguration / API8: not found: batas body 64 KiB dan 2 MiB, urutan validasi, timeout aplikasi, dan route privat diperiksa.
- A03 Supply chain: n/a: tanpa perubahan dependensi.
- A04 Cryptography: n/a: perubahan SHA-256 hanya menyangkut fingerprint plan.
- A05 Injection: not found: SQL terikat parameter, escapeLike, pengurutan tetap, tanpa CSV atau HTML; penanganan NUL dicatat di A10.
- A06 Insecure design / API6: found: F1 melanggar isi ulang matriks. Izin terpisah, alasan wajib, dan komputasi plan server diperiksa.
- A07 Authentication / API2: not found: route memakai autentikasi dan requireActive yang ada. Tes 401 memakai route aktual. Login dan refresh di luar diff.
- A08 Data integrity: found: F1 memungkinkan label AQL dan matriks lama disimpan bersama. Activity log, event append-only, plan beku, dan guard default diperiksa.
- A09 Logging and alerting: found: F3 menyalin alasan bebas ke log umum. Log aktivitas dan request ID diperiksa. Alerting di luar perubahan.
- A10 Exceptional conditions: found: F2 menghasilkan 500 dari input yang lolos validasi. Refusal transisi dan replay lainnya memakai AppError.
- API3 Object properties: not found: DTO respons terpetakan, body strict, dan status, aktor, serta hasil sampling ditetapkan server.
- API4 Resource consumption: not found: body, take, list window, pencarian dengan indeks trigram, panjang alasan, dan jumlah item diperiksa. Preview dibatasi ke satu Incoming dan lot aktif dari penerimaan.
- API9 Inventory: not found: endpoint baru terpasang di router aplikasi dengan guard. Postman dijadwalkan di T21.
- API10 Third-party APIs: n/a: tanpa consumer API eksternal.

Limitations: Review statis sesuai mandat. Saya membaca bukti penulis untuk tes, typecheck, dan security scan. Saya tidak menjalankan tes atau gate, menguji UI, atau memeriksa database live. Track FE belum digabung.

## Dispositions

| Finding | Disposition | Reason or fix owner |
|---|---|---|
| F1, ISO draft part | rejected with evidence | A save of an ISO draft (`iso_based` true) with a new AQL value and old cells is visible: the detail compares each cell with the ISO table of the version's AQL value and marks each differing cell `is_corrected` (api.md → Version response; the page shows "Dikoreksi", ui.md Matriks AQL). A write-key holder may correct any cell by design (BR4, AC3), and the server cannot tell "refill, then correct" from "old cells" in one save. The publisher (publish key) sees every mark before the version takes effect |
| F1, legacy draft part | accepted; user decision | The user chose on 2026-12-09: a legacy draft save needs the exact ISO cells of the chosen AQL value (README BR19, AC30, Clarifications "CODE be review r1"; api.md 422 row; ui.md read-only cells). be fix dispatch r1: server check under the draft lock with tests; fe: read-only cells after the refill of a legacy draft |
| F2 | accepted | contract change (ARC owns `packages/shared` in team mode; the same holder, run in the be worktree as an ARC task): refuse NUL in `sampling_reason`; route test expects 422 and no decision, posting, or plan |
| F3 | accepted | be fix dispatch r1: omit the body log of the decision route (as for the sampling standard routes); test that the reason is not logged on an accepted and on a refused request |
| F4 | accepted | be fix dispatch r1: derive the decision item of DecideIncomingInput from QCIncomingDecisionItemInputDTO (H01) |
| F5 | accepted, record only | The T9 L214 breach is recorded in the ledger and as a lesson in T21. The test slot was rebuilt from migrations (dropdb, createdb, migrate deploy) before T10, and the T14 probe shows it equals the dev schema on 69 objects. No new RED evidence: the GREEN tests run on a clean slot |
| F6 | accepted, record only | The ledger records the T8 path extension `apps/api/src/test/arch/calc-purity.arch.test.ts` (inside BE ownership of the arch tests for its module purity rule, A09) |
