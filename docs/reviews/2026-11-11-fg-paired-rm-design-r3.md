# FG paired RM link — DESIGN review r3

- Reviewed commit: 238eb734
- Reviewer: Codex CLI 0.167.0, gpt-6-luna, effort high, `codex exec -s read-only`
- Author: Claude Code (claude-opus-5-5)

## Reviewer reply

Verdict: REVISE  
Summary: [Certain] Perbaikan r1 dan r2 sudah tercermin dalam dokumen, termasuk filter barcode tepat, kontrol izin, dan penanganan import. Namun, desain belum menetapkan penguncian bersama untuk menjaga invariant pasangan saat edit dan import berjalan bersamaan; skenario ini dapat mengembalikan ketidaksamaan unit yang merusak pencatatan QC.

Findings:
- id: F1
  severity: high
  rule: D13, D14
  path: docs/modules/inventory/fg/README.md:85
  evidence: P11 menetapkan invariant unit dan `is_others`, tetapi P12 hanya meminta validasi pada empat writer tanpa menentukan penguncian bersama. SOP D13 di baris 152 hanya menyebut guard pada writer. [data.md:29](docs/modules/inventory/fg/data.md) menyatakan indeks unik `paired_fg_id` dan `barcode` menutup race, padahal indeks tersebut tidak menjaga kesamaan unit atau status `is_others`. Kode saat ini mengunci FG pada edit FG dan RM pada edit RM (`fg.service.ts:354`, `rm.service.ts:210`). Skenario: edit FG dan RM berjalan bersamaan; masing-masing membaca unit pasangan yang lama, lalu menyimpan unit baru yang berbeda. Pasangan kembali melanggar P11 dan QC tetap memindahkan stok dengan rasio 1:1.
  fix: Tetapkan satu protokol lock untuk semua writer yang mengubah invariant, termasuk lock pasangan dalam urutan tetap dan validasi setelah lock. Selesaikan juga persyaratan D13 dengan menetapkan enforcement di tingkat database atau menjelaskan mekanisme yang memenuhi aturan tersebut. Tambahkan skenario race untuk edit FG/RM dan import.

- id: F2
  severity: low
  rule: -
  path: docs/modules/inventory/fg/README.md:105
  evidence: AC14 memakai pesan **“Unit tidak bisa diubah”** juga ketika pengguna mencoba mengubah RM menjadi `is_others`; UI menempatkan error tersebut pada field **Others** (`ui.md`, “Pair invariant in the edit dialogs and imports”).
  fix: Gunakan pesan yang menjelaskan kedua perubahan yang dikunci, atau tetapkan pesan terpisah untuk perubahan unit dan `is_others`.

Coverage: AGENTS.md, CLAUDE.md, product context, review prompt, review r1–r2, diff `/tmp/fg-paired-rm/design-r3.diff`, lima dokumen FG, dokumen anchor group dan BR8, dokumen QC handover yang dirujuk, DESIGN.md, katalog backend/frontend, checklist review/security/auth, OWASP catalog, serta kode Prisma, builder, RM/Prodev shared helpers, recipe service, FG/RM service dan routes, shared schemas, FG editor, dan RM picker. Tidak menjalankan git, tes, atau gate; tidak mengubah file.

### Coverage (owasp.md)
- Idempotency: n/a — pairing mengubah master data, bukan stok, uang, atau dokumen dalam cakupan S11.
- Race conditions: found — F1; lock dan enforcement invariant belum ditetapkan untuk empat writer.
- N+1: not found — pairing satu FG; picker dan proposal memakai query daftar RM berpaginasi, tanpa query per baris.
- A01 Access control / API1 / API5 / API7: not found — API dan UI menyebut izin per aksi serta gate RM read; tidak ada URL pengguna. Tenant n/a sesuai S09.
- A02 Misconfiguration / API8: n/a — tidak ada perubahan konfigurasi atau route publik.
- A03 Supply chain: n/a — tidak ada dependency baru.
- A04 Cryptography: n/a — tidak ada perubahan token, secret, atau kriptografi.
- A05 Injection: not found — request ditetapkan strict; aktivitas log membersihkan karakter kontrol sebelum mencatat kode dan barcode.
- A06 Insecure design / API6: found — F1; race dapat merusak invariant yang dibutuhkan alur QC 1:1.
- A07 Authentication / API2: not found — desain memakai route aplikasi dan permission yang berlaku; autentikasi tidak berubah.
- A08 Data integrity: found — F1; indeks yang disebut tidak menjaga kesamaan unit atau `is_others`.
- A09 Logging and alerting: not found — desain menyebut activity log dan sanitasi kontrol; tidak ada aturan alerting baru.
- A10 Exceptional conditions: not found — deadlock dan serialization failure dipetakan ke 409 tanpa perubahan parsial.
- API3 Object properties: not found — detail RM pada `RM_BARCODE_TAKEN` dibatasi untuk pemegang `inventory:rm:read`.
- API4 Resource consumption: not found — filter RM memakai pagination dengan batas `take`; tindakan pasangan dibatasi satu FG.
- API9 Inventory: n/a — tidak ada route publik atau integration route baru.
- API10 Third-party APIs: n/a — sinkronisasi Sheets memakai jalur yang ada; tidak ada konsumsi API baru.

Limitations: Review hanya menilai desain dan bukti kode yang dibaca. Saya tidak menjalankan tes atau gate sesuai instruksi.
## Dispositions

- F1 (high): accepted. Verified `fg.service.ts:354` locks only the FG row and `rm.service.ts:203` only the RM row. D13 needs a database constraint. Added P13 (one lock protocol FG → RM for the five writers, imports in id order), P14 (a constraint trigger in migration SQL that raises `check_violation`, following `20261111050000_po_discount_constraints`, mapped to 422 `PAIR_UNIT_LOCKED`), AB20 (held-lock race and direct SQL test), the D13 and D14 SOP rows, and data.md "Pair invariant constraint" with the pre-existing-row note. The data.md claim that the unique indexes close the races now says they do not guard units.
- F2 (low): accepted. Two messages: unit change and Others change (README AC14, api.md, ui.md).
