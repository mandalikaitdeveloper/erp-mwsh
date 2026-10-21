# CODE review r2 — track be — forecast anchor groups

- Reviewed commit: `9ffb73dfbb69c83a458e95dcc3cf335c53fc8087`
- Reviewer: codex-cli 0.163.0, model `gpt-6.1-sol`, effort medium, `codex exec -s read-only`
- Builder: claude:sonnet

## Reviewer reply

Verdict: REVISE
Summary: [Certain] Pada SHA `9ffb73dfbb69c83a458e95dcc3cf335c53fc8087`, guard BR12 belum lengkap dan list dapat membaca RM_ENGINE untuk anggota grup valid. Perbaikan C1–C3 serta C5–C13 terlihat diterapkan; C4 masih terbuka. Dua temuan low terkait kualitas tes.

Findings:

- id: C4
  severity: medium
  rule: BR12, S12, D07
  path: apps/api/src/modules/application/forecast/rm/internal/rm-planning.source.shared.ts:229
  evidence: Guard baru melindungi hasil anchor, tetapi kebutuhan anggota langsung memakai `toNumber()`. Forecast FG `1e10`, multiplier resep `1e6`, yield `1e6`, konversi 1, stok dan safety 0 menghasilkan kebutuhan anggota `1e16`; sheets hanya `1e10`, sehingga seluruh guard anchor lolos. Preview mengembalikan `rm_uncovered_need=1e16` dengan 200. Agregat juga belum dijaga: dua bulan masing-masing `5e15` sheets lolos pemeriksaan bulanan, lalu `rm-planning.read.shared.ts:78` menjumlahkannya menjadi `1e16`.
  fix: Terapkan guard pada kebutuhan dan safety anggota, uncovered need, serta agregat akhir sheets, packs, total need, dan recommendation. Pertahankan Decimal sampai batas respons. Tambahkan kasus overflow anggota dan lintas bulan.

- id: C14
  severity: medium
  rule: BR7, AC8
  path: apps/api/src/modules/application/forecast/rm/internal/rm-forecast.read.shared.ts:545
  evidence: Mode ditentukan dari keberadaan `sourceEntry.anchor`. Grup tetap valid ketika FG anggota berstatus DISCONTINUE; validity hanya menolak FG deleted. Source mengecualikan resep FG nonaktif dan tidak membuat entry anggota. Dalam RM_ENGINE, list tanpa filter grup tetap memasukkan anggota tersebut, kemudian memakai forecast RM tersimpan—misalnya 321. Detail RM yang sama memakai `inValidGroup` dan menghasilkan FG_BOM dengan kebutuhan 0. List, detail, dan sort menjadi tidak konsisten.
  fix: Tentukan mode dari keanggotaan grup valid, bukan keberadaan hasil demand. Buat entry nol beserta metadata anggota ketika FG tidak eligible. Tambahkan regresi list tanpa filter, detail, dan sort dengan persisted RM forecast berbeda.

- id: C15
  severity: low
  rule: T04
  path: apps/api/src/test/forecast/rm/anchor-group/anchor-group.routes.test.ts:334
  evidence: Tes C9 mengganti `evaluateStoredGroups` melalui `spyOn(...).mockImplementation(...)`. Fungsi tersebut merupakan logika produksi internal; T04 membatasi spy pada external IO. Bukti snapshot bergantung pada penggantian fungsi dan urutan pemanggilan internal.
  fix: Koordinasikan perubahan konfigurasi melalui dua koneksi PostgreSQL dan sinkronisasi database, tanpa mengganti fungsi produksi.

- id: C16
  severity: low
  rule: T06
  path: apps/api/src/test/forecast/rm/anchor-group/anchor-group.read.shared.test.ts:31
  evidence: Tes mewajibkan pemrosesan selesai kurang dari 100 ms. Jeda scheduler atau GC selama 100 ms membuat implementasi benar gagal. Hasil bergantung pada beban mesin, bukan hanya perilaku kode.
  fix: Gunakan assertion deterministik atas jumlah traversal atau operasi indeks. Pisahkan benchmark waktu dari tes correctness.

Coverage:

- Seluruh **27 file** full-track diff dibaca, termasuk semua tes: `apps/api/package.json`; migration permission; backfill; enam file `anchor-group`; delapan file internal/route forecast; sembilan file tes; security evidence.
- Dibaca: AGENTS.md, CLAUDE.md, product context, seluruh module docs, plan T5–T12/N1–N4/map BR, fix diff lengkap, serta laporan ronde 1.
- Diperiksa: BR1–BR13, seluruh AC/AB, kedua mode, coverage stok/PO, resep anggota/nonanggota, override satu arah, eligibility, snapshot, lock, pagination, lookup, permission, activity log, layering, dan SQL.
- Migration `20261021050812_rm_anchor_groups`: CHECK yield/role/bounds, unique RM, partial unique anchor, Cascade/Restrict. Migration permission: menulis `roles.permissions`, grant bersyarat dan idempotent.
- C1/C7: fallback dan retry dihapus. C2: sort grup memakai FG source. C3: preview mengambil net FG sebelum multiplier. C5/C6: lock-before-read dan recheck backfill. C8: indeks Map/Set. C9: RepeatableRead. C10–C13: unmatched, 403 detail, engine/persistence assertions, pagination kanonis.
- Jalur supplier FFO/FP_IMPORT/FP_LOCAL dan ekstraksi open PO diperiksa statis; tidak ditemukan perubahan rumus bagi RM di luar grup.

OWASP report block:

- Idempotency: n/a — CRUD konfigurasi; bukan posting stok, uang, atau dokumen.
- Race conditions: not found — lock grup/RM, advisory cap, unique constraints, guarded backfill, dan tes paralel diperiksa.
- N+1: not found — query dibatch; loop 1.000 baris merupakan batching. T09 statement-count helper belum tersedia.
- A01 Access control / API1 / API5 / API7: not found — tujuh endpoint anchor termasuk lookup memiliki permission eksplisit; tes 401/403 tersedia. Tenant n/a, S09.
- A02 Misconfiguration / API8: not found — diff tidak memperluas CORS, header, atau public surface.
- A03 Supply chain: n/a — dependensi tidak berubah.
- A04 Cryptography: n/a — implementasi credential tidak berubah.
- A05 Injection: not found — tagged SQL, parameter terikat, sort tetap, dan `Prisma.raw` konstanta.
- A06 Insecure design / API6: found — C4 dan C14.
- A07 Authentication / API2: not found — memakai jalur autentikasi aplikasi; token tes negatif `is_system=false`.
- A08 Data integrity: found — C14 membaca sumber yang salah; mutasi konfigurasi memiliki activity log.
- A09 Logging and alerting: not found — activity log create/update/delete tersedia; alerting tidak berubah.
- A10 Exceptional conditions: found — C4 melewati penolakan overflow.
- API3 Object properties: not found — body strict, actor dari token, respons tanpa credential.
- API4 Resource consumption: not found baru — cap grup/member/take dan batching diperiksa. Risiko M2 serta L3 tetap sesuai disposition.
- API9 Inventory: not found pada public surface — dokumentasi/Postman final masih tugas T16; lookup belum tercantum dalam api.md.
- API10 Third-party APIs: n/a — tidak menambah outbound call.

Limitations: Tidak menjalankan tes, gate, migration, atau benchmark sesuai instruksi. Klaim typecheck/conventions/338 pass berasal dari orchestrator. Skenario temuan ditelusuri statis. Semua file berubah berhasil dibaca; `RTK.md` tidak ditemukan. Memori hanya dipakai untuk pedoman review; temuan berasal dari kode saat ini.


## Dispositions

C4, C14, C15, C16 accepted; be fix dispatch.

## Fix result (be, head 8c7a51494de373ee7944502d8677053f46a6dc29)

C4 `12ff3806`; C14 `44c3f2b1`; C15 `8c7a5149`; C16 `411611ef`. Orchestrator check: apps/api typecheck 0 error; check:conventions 0; worker forecast/rm suite 342 pass.
