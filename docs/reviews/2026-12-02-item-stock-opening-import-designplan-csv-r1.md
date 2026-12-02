# DESIGN+PLAN review r1 — S7d CSV rules from ADR 0024

Reviewed SHA: c776ed5f5 (delta `a97470228..c776ed5f5`) · Reviewer: codex:gpt-6-luna, effort high (Orca worker ctx_23ce73626760, detached review worktree, clean before and after)

## Reply (verbatim)

Verdict: REVISE
Summary: Delta umumnya mengikuti ADR 0024 dan membatasi aktivasi MIME/ZIP serta perubahan layar ke S7d. Ada kesalahan semantik angka dan beberapa coverage/acceptance criterion menyatakan hasil yang tidak konsisten dengan rule atau alur desain.

Findings:
- id: F1
  severity: high
  rule: ADR 0024 §6; BR42
  path: docs/modules/warehouse/item-stock/flow.md:319-320
  evidence: ADR §6 menerima pola , sehingga  dan  valid; tabel S7d di flow.md:332 justru mengatakan fungsi menerima tetapi S7d menolak keduanya, karena BR42 mengharuskan digit sebelum separator. BR42: README.md:332 hanya menyebut “digits with at most one separator”, tidak mengecualikan angka yang diawali separator. Implementasi bersama yang diharuskan ADR dan delegasi tak bisa memenuhi dua kontrak ini sekaligus.
  fix: Selaraskan aturan BR42/A23 dan tes / dengan kontrak ADR §6; jangan mengubah grammar fungsi bersama dari ADR.
- id: F2
  severity: medium
  rule: coverage map completeness
  path: docs/modules/warehouse/item-stock/README.md:529
  evidence: C4 mengaku memetakan AC84–AC89 tetapi rentang per BR berhenti di AC64–AC77/AC84–AC89 dan tidak mencakup AC90–AC95; C13 (baris 538) secara eksplisit menambahkan AC90–AC95. BR46 kini memiliki AC90–AC94 selain AC71/76, BR42 memiliki AC95, sehingga C4 tidak lagi menunjukkan bukti baris baru.
  fix: Perbarui C4 dengan AC90–AC95 dan relasikan tiap AC ke BR-nya.
- id: F3
  severity: medium
  rule: AC tests contract and UI text
  path: docs/modules/warehouse/item-stock/README.md:423
  evidence: AC95 mengatakan RM  menghasilkan , tetapi flow.md:341 menyebut contoh yang sama lulus parseCsvNumber lalu gagal RM scale (karena 3 digit desimal, benar); tunggu, itu memang konsisten. Namun AC95 menyatakan parser menerima 400 digit sebagai  dengan Infinity di plan T30 (plan:72), sedangkan ADR §6 mewajibkan finite number. flow.md:321 mengklaim “finite” berarti sekadar JS number dan melimpahkan Infinity ke S7d TOO_LARGE, bertentangan langsung dengan ADR.
  fix: parseCsvNumber harus menghasilkan invalid untuk overflow agar mematuhi finite; tetapkan pemetaan overflow S7d tanpa meminta fungsi bersama menerima Infinity.
- id: F4
  severity: low
  rule: coverage map completeness
  path: docs/modules/warehouse/item-stock/README.md:638
  evidence: Checklist BR→AC belum memasukkan AC90–AC95 pada BR42/BR46, meski menyatakan setiap BR terpetakan; C13 mengklaim semuanya bagian completion signal.
  fix: Tambahkan AC90–AC95 ke baris BR yang terkait di checklist.

Coverage: README BR42/BR46, AC71/AC88/AC90–AC95, AB18, A25 dan coverage/checklist; ui.md Rules Alert, help text, Messages; api.md CSV rules, upload opt-in dan respons; flow.md number mapping dan parsing; plan T30–T33, urutan, pemilik, skill, rule IDs, verifikasi; ADR 0024 §1, §2, §5–§7.
Limitations: Tidak menjalankan tes sesuai instruksi. csv-number.ts dan csv-rules-alert.tsx belum ada di delta docs ini, sehingga kecocokan isi implementasi mendatang hanya dapat dinilai lewat teks/tes kontrak yang ditentukan.

## Dispositions (orchestrator)

- F1 (high): ACCEPTED. Follow the ADR 0024 §6 grammar: a cell that starts with the separator (".5", ",5") is a number (0.5); on RM it is valid, on FG it fails FG_WHOLE. S7d keeps refusing a sign (SIGN cause, AC67: the opening balance is above 0), which is a stricter caller rule, not a change of the shared grammar. Update BR42/A23 wording, flow.md mapping, AC rows, and the T30 Verification.
- F3 (medium): ACCEPTED and settled with the CSV branch session: parseCsvNumber is copied verbatim from 2026a8d07 (non-finite → reason "invalid"); parseItemStockImportQty checks the raw digit count (or a BigInt compare) against ITEM_STOCK_QTY_MAX and maps it to TOO_LARGE before it calls parseCsvNumber. Fix plan T30 and flow.md.
- F2, F4 (medium, low): ACCEPTED. Add AC90–AC95 to Coverage C4 and to the BR → AC checklist rows of BR42 and BR46.
