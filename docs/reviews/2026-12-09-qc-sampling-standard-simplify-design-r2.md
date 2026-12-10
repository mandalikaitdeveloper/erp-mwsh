# DESIGN review r2 — qc-sampling-standard-simplify

Reviewed SHA: cc3f33f2c (delta 57cf2ed0e..cc3f33f2c)
Reviewer: codex:gpt-6.1-sol, effort high (Orca worker, detached review worktree `cusk-review`)
Author: claude:claude-opus-5-5
Run: run_85b2f10a0210, dispatch ctx_8e9aa630c82e

## Reply (verbatim)

Verdict: REVISE
Summary: [Certain] Revisi memperbaiki protokol lock, urutan migrasi, dan snapshot histori. F3, F7, dan F9 putaran pertama belum sepenuhnya selesai. Delta juga belum menetapkan indeks untuk pencarian baru.

Findings:
- id: F1
  severity: medium
  rule: H02, H06, FS12
  path: docs/modules/qc/sampling-standard-simplify/api.md:75
  evidence: R1 F3 belum selesai untuk create/save. Kontrak menjanjikan 409 IDEMPOTENCY_REPLAY_UNAVAILABLE untuk event lama. Namun create lama hanya berisi idempotency_key, sedangkan kontrak baru mewajibkan name, aql, dan default_level (baris 87). Save lama juga tidak mempunyai name. Route menjalankan validate sebelum handler (sampling-standard.route.ts:44,54), sehingga retry lama mendapat 422 sebelum membaca result_version. AC32 hanya mencakup publish dan tidak menangkap masalah ini.
  fix: Tetapkan jalur validasi kompatibel untuk retry lama. Periksa event versi 1 berdasarkan scope/key sebelum mewajibkan bentuk body baru. Jalur tersebut hanya mengembalikan penolakan replay dan tidak boleh menjalankan write. Tambahkan kasus retry create/save lintas deploy.
- id: F2
  severity: medium
  rule: D13, T11
  path: docs/modules/qc/sampling-standard-simplify/data.md:58
  evidence: R1 F7 belum sepenuhnya selesai. Kedua guard ISO hanya berlaku ketika iso_based=true. Insert guard lama hanya memeriksa isolation level dan status DRAFT (migration 20261206125745_qc_sampling_standard, baris 212–229). Desain tidak menambahkan penjagaan marker legacy. Writer SQL dapat membuat draft baru dengan iso_based=false, AQL 3,0, dan dua rentang bersambung. Publish kemudian memakai kebijakan legacy dan melewati kedua guard baru. Skenario ini melanggar BR3/BR4 dan hasil wajib AB11.
  fix: Wajibkan iso_based=true pada insert setelah migrasi. Larang perubahan true menjadi false pada draft. Pertahankan false hanya untuk baris legacy hasil migrasi. Tambahkan uji SQL yang mencoba memalsukan marker legacy.
- id: F3
  severity: medium
  rule: D10, BR12
  path: docs/modules/qc/sampling-standard-simplify/ui.md:63
  evidence: R1 F9 belum selesai meskipun batas halaman pertama sudah dihapus. Combobox memakai endpoint page/take dan menjanjikan setiap versi dapat dijangkau. Query yang diwariskan memakai withListWindow (sampling-standard.schema.ts:137); batasnya page × take ≤ 10.000 (boundary.ts:91). Misalnya versi tertua bernama A, bukan default, dan 10.000 versi lebih baru semuanya mengandung A. Pencarian A tetap tidak dapat menjangkau versi tertua. Kontrak tidak menyediakan pencocokan nama tepat atau urutan alternatif.
  fix: Tetapkan lookup yang mendahulukan kecocokan nama tepat, atau pagination cursor dengan batas per halaman. Pertahankan proteksi list window pada daftar umum. Tambahkan skenario pilihan di luar jendela 10.000 hasil.
- id: F4
  severity: low
  rule: DS-O02
  path: docs/modules/qc/sampling-standard-simplify/ui.md:64
  evidence: Perbaikan combobox hanya dinyatakan untuk pilihan standar dialog. Pilihan per lot masih menyebut "inline select"; Elements baris 145 mengulanginya. Dengan 13 versi PUBLISHED, kontrol tersebut melanggar DS-O02, yang membatasi select hingga 12 opsi. Pilihan per lot membutuhkan himpunan versi yang sama.
  fix: Gunakan combobox pencarian server yang sama untuk pilihan dialog dan pilihan per lot. Nyatakan pemakaian bersama serta pagination-nya pada kedua baris.
- id: F5
  severity: medium
  rule: D02, S22
  path: docs/modules/qc/sampling-standard-simplify/api.md:15
  evidence: Delta menambah pencarian substring nama tanpa membedakan huruf besar dan kecil. Data rules hanya menetapkan unique index lower(btrim(name)) (data.md:51). Indeks tersebut tidak menyediakan pencarian substring terindeks; take juga tidak membatasi pekerjaan filter/count. PostgreSQL menyediakan dukungan LIKE/ILIKE melalui indeks trigram: [pg_trgm](https://www.postgresql.org/docs/current/pgtrgm.html#PGTRGM-INDEX).
  fix: Tambahkan indeks pencarian yang sesuai, misalnya GIN trigram pada ekspresi yang digunakan query. Cantumkan indeks tersebut dalam desain migrasi.

Coverage: Delta README.md, api.md, data.md, flow.md, dan ui.md diperiksa terhadap disposisi putaran pertama. Pemeriksaan sumber mencakup service standar, urutan write/replay Incoming, kedua migrasi, outcome hook, dialog keputusan, route, dan schema pagination. BR19, BR20, AC29–AC32, AB11, AB12, deferred default trigger, archive refusal, dan seluruh post-replay code diperiksa.

- R1 F1: fixed — seluruh standard writer mengambil lock tabel sebelum lock baris; perubahan dua baris memakai urutan id.
- R1 F2: fixed — keputusan mengambil SHARE sebelum pembacaan default dalam statement baru. Konfliknya sesuai [tabel lock PostgreSQL](https://www.postgresql.org/docs/current/explicit-locking.html#LOCKING-TABLES).
- R1 F3: not fixed — hasil lama ditolak tanpa decoder baru, tetapi retry create/save masih terhalang validasi; lihat F1.
- R1 F4: fixed — enum dipisahkan; guard diganti sebelum backfill; constraint diaktifkan setelah backfill dalam transaksi.
- R1 F5: fixed — BR19 dan AC30 mempertahankan versi legacy tanpa pembanding ISO serta mewajibkan refill sebelum save draft lama.
- R1 F6: fixed — guard menolak archive pada old is_default=true; deferred check juga mencakup keberadaan ARCHIVED.
- R1 F7: not fixed — guard ISO tersedia, tetapi marker legacy dapat melewatinya; lihat F2.
- R1 F8: fixed — pembandingan dan refresh menggunakan versi pilihan per lot.
- R1 F9: not fixed — pencarian server mengatasi batas 500 awal, tetapi jendela 10.000 tetap membatasi pilihan; lihat F3 dan F4.
- R1 F10: fixed — pilihan/payload hanya untuk lot applicable; AC29 mencakup lot PCS dan ML.
- R1 F11: fixed — was_default menyimpan keadaan saat keputusan; histori legacy tidak mengarang marker.
- R1 F12: fixed — setiap command baru mempunyai post-replay code; REPLAY_UNAVAILABLE mempertahankan uncertain.
- R1 F13: fixed — Riwayat menggunakan chosen_reason.
- R1 F14: fixed — peta penggantian baseline dan batas konten immutable diperjelas.
- Idempotency: found — F1; result_version, hash Incoming, dan klasifikasi resend diperiksa.
- Race conditions: not found pada delta — protokol SHARE/SHARE ROW EXCLUSIVE, pembacaan baru, dan guard default diperiksa secara analitis.
- N+1: not found pada batch backend yang dirancang. Refresh frontend dikelompokkan per versi pilihan, bukan per lot.
- A01 Access control / API1 / API5 / API7: not found pada perubahan permission dan pembatasan pilihan lot. Tenant isolation n/a.
- A02 Misconfiguration / API8: n/a — delta tidak mengubah konfigurasi.
- A03 Supply chain: n/a — tidak ada perubahan dependency.
- A04 Cryptography: n/a — tidak ada perubahan kriptografi.
- A05 Injection: not found pada delta desain; pencarian membutuhkan indeks sesuai F5. Implementasi query baru belum tersedia.
- A06 Insecure design / API6: found — F2, F3, F4.
- A07 Authentication / API2: n/a — delta tidak mengubah autentikasi.
- A08 Data integrity: found — F2; urutan migrasi dan snapshot histori juga diperiksa.
- A09 Logging and alerting: not found pada transisi/event yang berubah. Alerting operasional berada di luar delta.
- A10 Exceptional conditions: found — F1; post-replay code lain konsisten dengan urutan replay.
- API3 Object properties: not found pada payload applicable dan was_default. Server tetap menghitung rencana.
- API4 Resource consumption: found — F5; batas list window diperiksa pada F3.
- API9 Inventory: not found — perubahan query memiliki consumer combobox dalam Elements.
- API10 Third-party APIs: n/a — tidak ada panggilan eksternal baru.

Limitations: Tidak menjalankan test, gate, browser, atau transaksi database sesuai tugas. Penilaian lock dan constraint bersifat analitis terhadap desain serta sumber yang disebutkan. Tabel ISO lengkap tidak diaudit ulang karena berada di luar delta.

## Dispositions (author, 2026-12-09)

All accepted; no approved rule changes (BR20 keeps its meaning, the fix reaches it for the old
request shape).

| ID | Disposition | Fix |
|---|---|---|
| F1 | Accepted. `sampling-standard.route.ts:44,54` validates before the handler | `api.md` → Old request shape; AC33 |
| F2 | Accepted. The insert guard checks only isolation and `DRAFT` (migration 20261206125745, lines 212–229) | `data.md`: insert needs `iso_based` true; no update changes it; AB11 widened |
| F3 | Accepted. `withListWindow` caps page × take at 10,000 | `api.md`: exact name match first with `search` |
| F4 | Accepted | `ui.md`: per-lot choice uses the same combobox |
| F5 | Accepted. `pg_trgm` exists (`outlets_name_trgm`, migration 20260708062748) | `data.md`: `qc_sampling_standards_name_trgm` |
