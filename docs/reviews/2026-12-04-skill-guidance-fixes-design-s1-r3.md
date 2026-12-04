# DESIGN review s1, round 3 (delta)

Reviewed commit: 180bee3074fdeae161ecf851e02f747402de494d · Reviewer: codex-cli 0.172.0, gpt-6.2-sol, effort high, read-only · Author: claude-opus-5.5

## Reviewer reply

Verdict: REVISE
Summary: [Certain] Perbaikan S03 belum menutup temuan ronde 2 tentang batas pembacaan body mentah dan kedalaman redaksi. Pola S21 juga masih melewatkan langkah yang diwajibkan checklist, yaitu menghubungkan permintaan ke alamat IP yang sudah diperiksa.

Findings:

- id: F1  
  severity: medium  
  rule: S03  
  path: .agents/skills/backend-dev-flow/references/rules/security.md:64  
  evidence: `request.logger.ts:6–11` dan `:39–46` membatasi pembacaan ulang JSON berdasarkan `Content-Length` hingga 64 KiB dan melewatinya pada respons 413. Teks baru hanya menyebut body kecil. `rules.md:144` masih membolehkan penamaan field tanpa syarat kedalaman, sedangkan `logger.ts:22–28` melewati objek pada `depth > 5`.  
  fix: Cantumkan batas `Content-Length` dan pengecualian 413. Selaraskan katalog agar penamaan field hanya berlaku dalam jangkauan serializer. Gunakan `OMIT_BODY` untuk rahasia di luar jangkauan itu.

- id: F2  
  severity: medium  
  rule: S21, L169  
  path: .agents/skills/backend-dev-flow/references/rules/security.md:362  
  evidence: Pola baru berhenti pada pemeriksaan alamat hasil DNS. `backend-security-review/SKILL.md:180` mewajibkan koneksi ke alamat yang sudah diperiksa. `sso-session.service.ts:174–176` menerapkannya dengan mengembalikan alamat tersebut dari `lookup`.  
  fix: Tambahkan langkah untuk menghubungkan permintaan ke alamat IP yang sudah diperiksa. Rujuk `pinnedRequestOptions` sebagai contoh.

- id: F3  
  severity: low  
  rule: S11  
  path: .agents/skills/backend-dev-flow/references/rules/security.md:181  
  evidence: Komentar RJF menyatakan bahwa permintaan yang gagal posting tidak memakai nomor. `reject.service.ts:240–250` mengalokasikan nomor sebelum transaksi, sehingga replay yang ditemukan di dalam transaksi masih dapat menyisakan celah nomor.  
  fix: Batasi klaim pada permintaan yang ditolak oleh pemeriksaan awal. Sebutkan bahwa race atau replay setelah alokasi dapat menyisakan celah.

- id: F4  
  severity: low  
  rule: R012  
  path: .agents/skills/backend-dev-flow/references/rules.md:33  
  evidence: Baris baru hanya mencantumkan rantai dengan nol atau satu `.finally()`. `r012-void-best-effort.ts:115–122` memeriksa `.finally()` secara rekursif, sehingga rantai dengan dua callback `.finally()` yang aman juga lolos.  
  fix: Nyatakan bahwa checker menerima `.catch(h)` yang diikuti nol atau lebih `.finally()` selama semua callback aman. Pertahankan aturan penulisan G06.

- id: F5  
  severity: low  
  rule: T06  
  path: .agents/skills/backend-dev-flow/references/rules/testing.md:69  
  evidence: Hasil render Markdown menempatkan penjelasan `test:serial` dan `test:migration` di dalam butir `bun run test <path>`. `apps/api/package.json:27–29` mendefinisikan ketiganya sebagai skrip terpisah.  
  fix: Sisipkan baris kosong sebelum paragraf `test:serial` agar paragraf itu keluar dari butir mode dengan path.

Coverage: Seluruh delta ronde 3 untuk slice s1 pada `180bee3074fdeae161ecf851e02f747402de494d`. Saya memeriksa R012, S03, S11, S21, S26, dan T06 terhadap sumbernya, serta mencocokkan plan mini dan disposisi ronde 1–2. Pencarian kontradiksi mencakup `.agents`, `AGENTS.md`, `docs/conventions`, dan `docs/ai-development-flow.md`.

Limitations: Pemeriksaan statis dalam mode baca saja. `team:whoami` gagal membaca `origin/main`. Commit dan sumber review tersedia secara lokal. Tes dan gate tidak dijalankan.
## Dispositions

F1: accepted — S03 in `rules/security.md` is now a short rule with pointers: `mayReadRawBody` (`RAW_BODY_LOG_MAX_BYTES`, no re-read on 413), `serializeLogValue` depth, `SENSITIVE_WORDS`, `OMIT_BODY`. `rules.md` S03 and the `backend-security-review` checklist use the same rule (name within the inspected depth, else `OMIT_BODY`).
F2: accepted — S21 pattern now says: check the resolved address with `checkDeliveryHost`, then connect to that checked address as `pinnedRequestOptions` does. `rules.md` S21 names both symbols.
F3: accepted — RJF snippet comment limits the claim to requests the pre-checks refuse and states that a race or replay after allocation can leave a gap.
F4: accepted — `rules.md` R012 row: `.catch(h)` followed by zero or more `.finally(f)`, all callbacks safe.
F5: accepted — `rules/testing.md` T06: the `test:serial` / `test:migration` paragraph is now outside the list.
