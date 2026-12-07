# Review DESIGN+PLAN r3 (scope-limited) — item master data guards

Reviewed commit: `76b958f07` (delta `f9bdccba2..76b958f07`) · Reviewer: Codex CLI `codex exec -s read-only`, model gpt-6-luna, effort high · Author: Claude Code claude-opus-5-5 · Approved by the user as the one scope-limited round after the cap

```text
Verdict: REVISE
Summary: [Certain] F1 dan F3 sudah diperbaiki. F2 masih terbuka karena 409 saat resend rename tidak membuktikan bahwa pengiriman pertama gagal; kueri rollout F4 masih dapat melewatkan benturan slug.

Findings:
- id: F2
  severity: medium
  rule: FS12
  path: docs/modules/master/unit/README.md:100
  evidence: BR9 menyebut 409 pada resend rename sebagai “confirmed failure” karena rename yang tersimpan akan menjawab 200. Namun, jika rename tersimpan lalu pengguna lain mengubah unit sebelum resend, resend bisa mendapat 409. FS12 hanya mengizinkan penolakan resend menyelesaikan outcome jika kode muncul setelah pemeriksaan replay server.
  fix: Tetap nyatakan outcome uncertain untuk 409 resend rename, atau gunakan mekanisme replay server yang membuktikan hasil pengiriman pertama.

- id: F4
  severity: low
  rule: BR5, BR7
  path: docs/modules/master/unit/README.md:178
  evidence: Kueri memakai `trim(name)`, yang menghapus spasi biasa, sedangkan `normalizeSlug` memakai JavaScript `.trim()` dan menghapus tab di awal atau akhir. Contoh `\tKG` menghasilkan slug `kg` pada aplikasi, tetapi kunci kueri menjadi `-kg`; benturan dengan `KG` terlewat.
  fix: Samakan pemangkasan whitespace SQL dengan `normalizeSlug`, termasuk tab di awal dan akhir, atau gunakan implementasi normalisasi bersama yang setara.

Coverage: Memeriksa delta ronde 3 dan disposisi F1–F4; membandingkan DS-M07, FS12, pesan item, pola `skuTaken`, komponen notifikasi outcome, `postReplayCodes`, state pencarian daftar unit, dan `normalizeSlug`.
Limitations: Tidak menjalankan tes atau gate sesuai instruksi.```

## Dispositions

- F2 (medium, FS12): accepted. A resend 409 on a rename also stays uncertain with the name-taken message; no `postReplayCodes`. BR9, AC11 (c), ui.md, T19, T10 (g), N5.
- F4 (low, BR5/BR7): accepted. The Rollout SQL trims every leading and trailing whitespace like JS `.trim()`; check: `E'\tK.G  Box² \n'` gives `kg-box` in SQL and in `normalizeSlug`.

Loop closed without a further round (cap reached). Both fixes are reported to the user in the start bundle.
