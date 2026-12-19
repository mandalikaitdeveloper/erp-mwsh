# CODE review r6 — item S12c-2 be (T30, T31 mapping kinds)

Reviewer: codex:gpt-6-luna, effort high, read-only, 9 parallel slices. Reviewed commit: `9057ff225` (diff `6b14a8aac..9057ff225`). Builder: claude:sonnet.

## code6-s00

```text
Verdict: APPROVED  
Summary: [Certain] Slice ini konsisten dengan Q42: pasangan baru masuk melalui overlay transaction-local, sedangkan tabel lama hanya dibaca. Saya tidak menemukan temuan pada bagian yang ditinjau.

Findings:
- Tidak ada.

Coverage: Membaca seluruh slice; meninjau `pair-overlay.ts`, `pair-sql.ts`, `mapping-file.ts`, serta bagian dokumentasi mapping terkait. Memeriksa validasi PAIR/UNIT/OTHERS, query pasangan, binding `set_config`, scope transaksi, dan format nilai overlay.
Limitations: Tidak membaca delapan slice lainnya dan tidak menjalankan tes, sesuai instruksi.
```

## code6-s01

```text
Verdict: APPROVED  
Summary: [Certain] Tidak ada temuan pada slice ini. Pembacaan pasangan yang ditinjau memakai overlay; saya tidak menemukan penulisan ke tabel legacy atau pelanggaran aturan SQL yang diminta.

Findings:
- Tidak ada.

Coverage: Membaca seluruh slice yang tersedia, lalu menelusuri implementasi overlay, SQL pasangan, tahap item dan snapshot, gate mapping, parser mapping, serta bagian dokumentasi dan rencana yang ditargetkan. Memeriksa pembacaan `paired_fg_id`, cakupan transaksi `set_config`, validasi mapping, dan konsistensi dry run/apply.
Limitations: Tidak menjalankan tes sesuai instruksi. `team:whoami` gagal karena `origin/staging` tidak terjangkau. Review ini terbatas pada slice yang diberikan dan konteks terkait; tidak mencakup delapan bagian diff lainnya.
```

## code6-s02

```text
Verdict: REVISE
Summary: **[Certain]** Validasi menerima baris `UNIT` dan `OTHERS` berulang untuk kondisi yang sama. Ini bertentangan dengan aturan AB3 bahwa setiap baris harus menyelesaikan satu blocker terbuka.

Findings:
- id: F1
  severity: medium
  rule: AB3
  path: apps/api/scripts/item-migration/pair-overlay.ts:75
  evidence: Loop `UNIT` hanya membandingkan unit pasangan dan unit sumber dari data master. Dua baris untuk sumber yang sama dapat lolos, lalu baris kedua menimpa unit di overlay. Loop `OTHERS` juga tidak memeriksa apakah FG sudah ada di `overlay.not_others`, sehingga baris berulang diterima. Keduanya tercatat sebagai baris diterapkan di 115–116, meski kondisi terbukanya hanya satu.
  fix: Tolak baris `UNIT` berikutnya untuk sumber yang sudah memiliki overlay unit, dan baris `OTHERS` untuk FG yang sudah ditambahkan ke `not_others`.

Coverage: Membaca slice penuh; memeriksa validasi overlay dan dokumentasi mapping kinds yang menyatakan AB3, UNIT, dan OTHERS. Tidak menjalankan tes, sesuai instruksi.
Limitations: Tidak meninjau tahap lain dalam diff atau membuktikan perilaku transaksi dan SQL. `team:whoami` gagal karena `origin/staging` tidak terjangkau.
```

## code6-s03

```text
Verdict: REVISE  
Summary: **[Certain]** `pairedFgSql` combines a UUID column with a text expression, which makes PostgreSQL reject the generated `COALESCE`. The gate’s pair export also appears to omit PAIR rows, so its results can disagree with the migration overlay.

Findings:
- id: F1
  severity: high
  rule: D04
  path: apps/api/scripts/item-migration/pair-sql.ts:18
  evidence: `rm.paired_fg_id` is a UUID, while `... ->> ...` returns text. PostgreSQL requires compatible types for `COALESCE`; this expression fails before migration queries can read the overlay.
  fix: Cast the JSON value to UUID before passing it to `COALESCE`, and retain bound parameters for the setting name and value.

- id: F2
  severity: high
  rule: AB3
  path: apps/api/scripts/item-gate/export-data.ts:302
  evidence: The gate’s paired-RM export joins `fg.id = rm.paired_fg_id` directly. The same file’s pair SKU export at lines 332–333 also filters and joins on the legacy column. Those queries omit PAIR mappings held only in the migration overlay, despite `mapping.ts` adding PAIR rows to the gate’s expected pair set.
  fix: Include PAIR mappings in the gate’s paired-RM exports and control totals, or make the gate read the same effective pair mapping used by migration.

Coverage: Read the supplied slice, inspected overlay resolution and pair SQL, searched migration and gate references to `paired_fg_id`, and checked the migration item stage, identity map, and gate mapping.  
Limitations: Did not run tests, as requested. The remaining gate queries and related tests were not inspected in full.
```

## code6-s04

```text
Verdict: REVISE  
Summary: **[Certain]** Kueri gate masih membaca `raw_materials.paired_fg_id` langsung, sehingga PAIR mapping tidak diterapkan konsisten pada data side A. Jalur migrasi yang tampak di slice memakai ekspresi pair terpetakan.

Findings:
- id: F1
  severity: high
  rule: BR2, BR3, Q42
  path: apps/api/scripts/item-gate/export-data.ts:94
  evidence: Ekspor master side A hanya memilih RM dengan `WHERE rm.paired_fg_id IS NULL`. PAIR mapping tidak mengubah kolom legacy itu, sehingga RM yang dipasangkan lewat mapping tetap diekspor sebagai RM mandiri; kueri stock, issuance, recipe_lines, suppliers, dan open_po_lines pada baris 104–152 juga menggabungkan FG hanya lewat `rm.paired_fg_id`.
  fix: Terapkan PAIR mapping pada ekspor gate, termasuk penggabungan RM ke SKU FG dan pemilihan master, atau pastikan compare memetakan seluruh baris dan kontrol total sesuai semantik pasangan.
- id: F2
  severity: medium
  rule: AB3
  path: apps/api/scripts/item-migration/pair-overlay.ts:106
  evidence: Validasi OTHERS memeriksa FG masih `is_others` dan RM pasangan bukan Others, tetapi tidak memeriksa apakah `overlay.not_others` sudah memuat FG tersebut. Dua baris OTHERS untuk FG yang sama dapat diterima, meski baris kedua tidak menyelesaikan kondisi terbuka.
  fix: Tolak baris OTHERS duplikat untuk FG yang sama sebagai kondisi yang sudah diselesaikan.

Coverage: Slice dibaca penuh; ditelusuri `pair-sql.ts`, `pair-overlay.ts`, `apply.ts`, `mapping.ts`, dan kueri ekspor gate. Memeriksa penggunaan pair di snapshot dan stage yang muncul pada slice serta pencarian referensi `paired_fg_id`, `pairedFgSql`, dan `set_config`. Tidak menjalankan tes, sesuai instruksi.

Limitations: Tidak memeriksa seluruh diff, semua file mapping dan stage, hasil gate rename end-to-end, maupun laporan gate sebelumnya. Tidak menjalankan tes atau command yang menulis ke repository.
```

## code6-s05

```text
Verdict: REVISE  
Summary: **[Certain]** `UNIT` and `OTHERS` can accept duplicate rows for the same open condition. This contradicts the mapping rule that each row resolves exactly one open blocker.

Findings:
- id: F1
  severity: medium
  rule: AB3
  path: apps/api/scripts/item-migration/pair-overlay.ts:85
  evidence: Each `UNIT` row checks the partner’s original unit and the source’s original unit, then overwrites `overlay.units` without checking an earlier accepted row. Two different `UNIT` values for the same source can both be accepted, though only the last is applied.
  fix: Refuse a second `UNIT` row for the same source, or validate against the effective unit after earlier rows.
- id: F2
  severity: medium
  rule: AB3
  path: apps/api/scripts/item-migration/pair-overlay.ts:107
  evidence: Repeated `OTHERS` rows for the same FG each pass the same checks and are added to `valid`; they all claim to resolve the same condition.
  fix: Track accepted `OTHERS` sources and refuse a duplicate with its line number.

Coverage: Read the full review slice; inspected overlay resolution, pair SQL, snapshot, identity mapping, migration orchestration, gate mapping, and the requested mapping documentation and plan tasks.  
Limitations: Did not run tests, as requested.
```

## code6-s06

```text
Verdict: REVISE  
Summary: **[Certain]** Validasi `UNIT` dapat menerima baris tambahan yang tidak lagi menyelesaikan kondisi terbuka. Pemeriksaan ini memakai unit awal dari master, bukan unit efektif setelah baris `UNIT` sebelumnya.

Findings:
- id: F1
  severity: medium
  rule: AB3
  path: apps/api/scripts/item-migration/pair-overlay.ts:85
  evidence: Pemeriksaan `partner.unit_id === sourceUnit` dan `ids[0] === sourceUnit` memakai nilai unit master, tanpa memperhitungkan unit yang sudah ditetapkan dalam `overlay.units`. Contohnya, jika unit FG dan RM berbeda, baris `UNIT` pertama menyamakan unit keduanya. Baris `UNIT` kedua untuk sisi pasangan tetap lolos pemeriksaan dan ditambahkan ke overlay, padahal tidak lagi menyelesaikan kondisi terbuka.
  fix: Bandingkan unit efektif sumber dan pasangan setelah setiap baris `UNIT` diterapkan; tolak baris berikutnya jika unit pasangan sudah sama.

Coverage: Membaca seluruh slice yang diberikan; memeriksa dokumentasi target di `README.md` dan `data.md` §3, tugas T30–T31 dan N16, serta implementasi overlay, parsing mapping, SQL pasangan, dan referensi pembaca `paired_fg_id` di script migrasi dan gate.

Limitations: Tidak menjalankan tes sesuai instruksi. Pemeriksaan ini tidak memverifikasi hasil rehearsal atau output tes pada commit.
```

## code6-s07

```text
Verdict: REVISE  
Summary: [Certain] Baris `UNIT` dapat diterima meski nilainya tidak menyamakan unit pasangan. Ini melanggar syarat bahwa setiap baris mapping harus menyelesaikan satu kondisi terbuka.

Findings:
- id: F1
  severity: medium
  rule: AB3
  path: apps/api/scripts/item-migration/pair-overlay.ts:87
  evidence: Kode hanya menolak nilai yang sama dengan unit sumber. Jika FG memakai unit A dan RM memakai unit B, baris `UNIT,RM,...,C` diterima untuk unit C; pemeriksaan pasangan kemudian menolak `PAIR` karena unit tetap berbeda. Laporan tetap dapat menyebut baris `UNIT` diterapkan, meski blocker belum terselesaikan.
  fix: Tolak baris `UNIT` jika nilai efektifnya tidak sama dengan unit efektif pasangan. Tambahkan tes yang memastikan unit ketiga ditolak dengan nomor barisnya.

Coverage: [Certain] Membaca seluruh slice 07 dan memeriksa implementasi overlay, parser mapping, SQL pasangan, bagian dokumen mapping, serta tugas T30–T31 dan N16. Menelusuri referensi `paired_fg_id` di skrip migrasi dan gate.  
Limitations: [Certain] Tidak menjalankan tes sesuai instruksi. Slice ini hanya satu dari sembilan bagian diff; pemeriksaan bagian lain berada di luar cakupan yang diberikan.
```

## code6-s08

```text
Verdict: REVISE  
Summary: **[Certain]** Validasi menerima beberapa baris `UNIT` untuk sumber yang sama. Baris kedua dapat diterima meski baris pertama sudah menyelesaikan perbedaan unit; nilai terakhir menimpa nilai sebelumnya.

Findings:
- id: F1
  severity: medium
  rule: AB3
  path: apps/api/scripts/item-migration/pair-overlay.ts:85
  evidence: Validasi membandingkan unit pasangan dan sumber dengan nilai master awal. Setelah baris `UNIT` pertama memperbarui `overlay.units`, baris berikutnya masih dapat lolos pemeriksaan yang sama. Baris kedua kemudian menimpa nilai pertama di baris 88, tetapi kedua baris ditandai valid.
  fix: Tolak baris `UNIT` kedua untuk sumber yang sudah memiliki override, atau validasi terhadap unit efektif setelah override.

Coverage: Membaca slice penuh, `README.md`, bagian mapping `data.md`, plan, serta kode overlay, SQL pasangan, identity map, item stage, dan gate mapping. Menelusuri pemakaian `paired_fg_id` dalam script migrasi dan gate.  
Limitations: Tidak menjalankan tes, sesuai instruksi.
```

## Dispositions

| Findings | Severity | Disposition |
|---|---|---|
| s05 F1, s07 F1, s08 F1, s02 F1 (UNIT judged on master units; a third unit accepted) | medium | Accepted: effective units after earlier rows, and a final check that each UNIT row leaves its pair with one unit. Tests RED then GREEN (fix `324ad93dd`) |
| s02 F1, s04 F2, s05 F2, s08 F1 (duplicate UNIT or OTHERS row accepted) | medium | Rejected: the mapping file parser already refuses a second row for the same source and kind ("Baris ganda untuk sumber dan jenis yang sama"); tests now assert it |
| s03 F1 (COALESCE uuid vs text) | high | Rejected: `raw_materials.id` and `paired_fg_id` are `text` (information_schema on the clone); the apply ran on three clones |
| s03 F2, s04 F1 (gate side A export reads legacy pairs only) | high | Rejected by design: side A is the `main` build, which cannot read the mapping file; the rehearsal applies the same steps on clone A through the `main` endpoints (runbook §6, plan N16), so the side A export holds the pairs. Runbook §6 now says it |

T32 rerun for performance after the fix: 0 GAP in both modes, legacy rows unchanged.
