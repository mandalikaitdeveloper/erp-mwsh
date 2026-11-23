# CODE review fe r1 — recipe-discontinue

Reviewed SHA: 7a0ec5309 (bugfix/recipe-show-discontinue-fe) · Reviewer: codex 0.171.0, gpt-6-luna, effort medium, `codex exec -s read-only` · Diff: `git diff 0cb8f0ee9..7a0ec5309 -- apps/web/ docs/reviews/`

## Reply

Verdict: REVISE
Summary: [Certain] Saya menemukan parameter status yang hilang pada jalur export lama dan satu ekspektasi test hook yang tidak sesuai dengan hasil hook. Keduanya perlu diperbaiki sebelum review dapat disetujui.

Findings:
- id: F1
  severity: medium
  rule: BR6
  path: apps/web/src/features/forecast/recipe/recipe.service.ts:81
  evidence: `exportRows` hanya meneruskan `recipe_state`, `search`, `category_slug`, `size`, dan sort ke `/export/print`; `exportCsv` juga tidak meneruskan `fg_status` pada baris 66–76. Skenario: export lama untuk daftar berfilter Discontinue mengirim permintaan tanpa status, sehingga hasil export tidak mengikuti filter.
  fix: Teruskan `validated.fg_status` pada kedua parameter export dan tambahkan assertion panggilan API yang mencakup status tersebut.

- id: F2
  severity: medium
  rule: FQ01
  path: apps/web/src/test/forecast/recipe/use.recipe.test.tsx:79
  evidence: Test membandingkan `filters` dengan `{ category_slug: "edp", size: undefined }`, tetapi hook kini selalu mengembalikan properti `fg_status` (`use.recipe.ts:133`), termasuk saat nilainya `undefined`. Perbandingan `toEqual` tersebut gagal.
  fix: Perbarui ekspektasi test agar mencakup `fg_status: undefined`, atau ubah bentuk nilai hook supaya konsisten dengan ekspektasi yang dipilih.

Coverage: [Certain] Saya membaca `AGENTS.md`, `CLAUDE.md`, `docs/product-context.md`, README modul (BR5, BR6, AC11, AC12), `ui.md`, baris plan T11–T14 dan catatan N4–N5, diff tersimpan, seluruh berkas yang berubah, serta kontrak shared yang disebutkan. Saya meninjau aturan frontend, `docs/DESIGN.md`, checklist frontend-code-review, frontend-security-review, frontend-auth, dan testing-policy. AC11 badge hanya untuk status Discontinue diuji pada komponen kolom dan tab recipes; AC12 filter per tab, penerapan UI, dan payload report diuji pada lapisan terpisah; jalur export lama tidak membawa status. OWASP yang berlaku: A01/access control tidak berubah; A05/injection relevan karena filter enum tervalidasi dan badge berupa teks React. Idempotency dan race conditions n/a karena perubahan read-only; N+1 n/a karena tidak ada panggilan API per baris. A02–A04, A06–A08, dan baris lain yang tidak terkait filter atau badge n/a karena tidak ada perubahan konfigurasi, dependency, autentikasi, kriptografi, mutasi, atau penyimpanan data.

Limitations: Saya tidak menjalankan Git, tes, gate, atau browser sesuai instruksi. Kegagalan test F2 disimpulkan dari perbandingan objek yang terlihat pada implementasi dan test; hasil runtime tidak diverifikasi.

## Dispositions

- F1 accepted: `exportCsv` and `exportRows` (`recipe.service.ts:66-92`) and the `useActionRecipeExport` params (`use.recipe.ts:183`) drop `fg_status`. The path has no screen caller (ui.md note), but the fix is cheap and keeps every query builder consistent. Fix dispatch to the fe owner; plan N4 updated.
- F2 rejected: Vitest `toEqual` ignores properties whose value is `undefined` (only `toStrictEqual` checks them), so `{ category_slug: \"edp\", size: undefined }` equals the hook value with `fg_status: undefined`. Evidence: the fe worker ran `bun run --cwd apps/web test:logic src/test/forecast/recipe` and the web gate (3629 tests) with exit 0.
