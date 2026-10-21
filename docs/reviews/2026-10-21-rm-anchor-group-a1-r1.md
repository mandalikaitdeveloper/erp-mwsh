# DESIGN+PLAN review A1 r1 — forecast anchor groups

- Reviewed commit: `3a49b5e1`
- Reviewer: codex-cli 0.163.0, `gpt-6.1-sol`, effort low, read-only

## Reviewer reply

Verdict: REVISE
Summary: [Certain] Addendum A1 belum konsisten soal sumber gross forecast, rounding safety, urutan list, dan coverage member. Verifikasi juga belum mengunci beberapa risiko pengurangan stok ganda.

Findings:
- id: A1
  severity: medium
  rule: BR7, BR8
  path: docs/modules/forecast/anchor-group/flow.md:24
  evidence: Dokumen memakai gross forecast dari `loadBomProjection`, tetapi loader hanya mengembalikan forecast net setelah alokasi stok (`apps/api/src/modules/application/forecast/recipe/recipe-bom.shared.ts:92`). A1.3 tidak mencakup file loader; ownership BE juga terbatas pada folder RM. Memakai output sekarang lalu mengurangi FG stock melalui Stok RM akan mengurangi stok dua kali.
  fix: Tetapkan sumber gross melalui perubahan kontrak internal loader atau loader khusus member. Tambahkan file, ownership, dan tes bahwa non-member tetap memakai net forecast.

- id: A2
  severity: medium
  rule: BR8
  path: docs/modules/forecast/anchor-group/README.md:75
  evidence: BR8 menetapkan RM stock + FG stock tanpa syarat. Konteks keputusan menyebut fallback FG ketika RM stock 0. Kasus RM stock 100 dan FG stock 50 menghasilkan 150 menurut dokumen, tetapi 100 menurut fallback. AC baru hanya menguji RM stock 0.
  fix: Kunci apakah stok bersifat penjumlahan atau fallback. Tambahkan AC dan Verification untuk RM stock positif bersamaan dengan FG stock positif.

- id: A3
  severity: medium
  rule: BR14
  path: docs/modules/forecast/anchor-group/README.md:77
  evidence: Rumus menghasilkan 23.750 × 25% = 5.937,5, sedangkan AC4a mengharapkan 5.938. `data.md:60` melarang rounding antar langkah. `convertFgAllocation` melakukan rounding input sebelum perkalian lalu floor per line (`apps/api/src/modules/application/forecast/recipe/recipe-bom.utils.ts:63`). Urutan tersebut berbeda dari rounding setelah perkalian ketika multiplier bukan 1.
  fix: Definisikan urutan rounding safety FG, konversi recipe, dan safety RM. Selaraskan data.md; tambah kasus multiplier pecahan dan lebih dari 1.

- id: A4
  severity: medium
  rule: BR15
  path: docs/modules/forecast/anchor-group/flow.md:62
  evidence: Flow masih menetapkan group name → role → barcode → id. README BR15 dan ui.md mengharuskan semua anchor dahulu. Dua grup menghasilkan anchor A, member A, anchor B menurut flow; AC12 mengharapkan anchor A, anchor B, lalu member.
  fix: Samakan urutan menjadi role → group name → barcode → id. Jelaskan hubungan urutan wajib dengan sort pilihan pengguna; uji sebelum pagination.

- id: A5
  severity: medium
  rule: -
  path: docs/plans/2026-10-21-rm-anchor-group.md:141
  evidence: “Member coverage computed” tidak memiliki rumus, AC, atau Verification. `flow.md:38` hanya mendefinisikan coverage anchor. Implementasi saat ini menetapkan coverage member null (`apps/api/src/modules/application/forecast/rm/internal/rm-planning.source.shared.ts:237`).
  fix: Definisikan pembilang, penyebut, horizon, pengaruh open PO/override, dan hasil saat demand 0. Tambahkan AC serta Verification BE dan tampilan FE.

- id: A6
  severity: medium
  rule: BR9, BR14, FQ01
  path: docs/plans/2026-10-21-rm-anchor-group.md:147
  evidence: Verification baru menyebut AC2, AC3, AC4a, AC4b, AC12. Tidak ada kasus eksplisit untuk anchor RM stock positif bersama FG stock, atau outlet safety positif bersama safety grup. Jalur sekarang menjumlahkan safety dan outlet safety sebelum menghitung anchor (`apps/api/src/modules/application/forecast/rm/internal/rm-planning.source.shared.ts:200`). A1.4 juga hanya menjalankan UI suite untuk perubahan converter/form safety.
  fix: Tambahkan tes pengurangan stok tepat sekali pada member dan anchor, list/detail/report dalam kedua mode, serta keputusan eksplisit outlet safety. Tambahkan logic tests untuk konversi, default, batas, dan penyimpanan kembali `safety_percentage`.

Coverage: Commit HEAD cocok dengan 3a49b5e1508e0336443fc93e4f6762be0db95583; diff A1, README, flow, data, api, ui, seluruh plan, ownership, dependency contract sebelum BE/FE, serta jalur BOM dan anchor diperiksa. Tidak ada file diubah.

Limitations: Tanpa tes atau gates sesuai instruksi. Kode legacy yang dirujuk tidak diverifikasi langsung; konteks pengguna dipakai sebagai keputusan otoritatif. Review DESIGN + PLAN, bukan persetujuan implementasi atau audit keamanan menyeluruh.


## Dispositions

A1–A6 accepted. A1: loader gross option for member FG ids, ownership added. A2: user wording "taruh di stock RM juga stock FG" means a sum; AC4c added. A3: round once after the percentage, then the recipe conversion; AC4a multiplier 2. A4: order role → group → barcode → id. A5: member coverage formula + AC4d. A6: AC4c for anchor stock, outlet safety for members fixed at 0 (BR14), FE logic tests.

## Round 2

Reviewed `dd08762b`: REVISE A3, A6 (medium). Dispositions: A3 accepted (data.md states the BOM rounding exceptions; AC4a multiplier 0.5); A6 accepted (AC4e).

## Round 3

Reviewed `84ec748c`: APPROVED.
