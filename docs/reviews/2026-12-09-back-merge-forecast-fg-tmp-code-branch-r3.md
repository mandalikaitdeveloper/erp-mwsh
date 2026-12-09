# CODE review whole branch r3 — back-merge forecast fg tmp

Reviewed commit: 37bd6916c (code unchanged since f89fde832; later commits add review records only). Last round (cap 3), scope-limited to the dispositions of r1 and r2.
Reviewer: Codex gpt-6-luna, effort medium, cli row `codex exec -s read-only`, review worktree in the session scratchpad.

## Slice s1

Verdict: REVISE  
Summary: [Certain] Disposisi penolakan temuan BOM tidak sesuai dengan BRIEF, yang menetapkan bahwa slice ini hanya menambahkan plumbing `temporary_view` pada `recipe-bom.shared.ts`. Kode masih menambahkan boost Safety Stock ke proyeksi BOM RM.

Findings:
- id: F1
  severity: medium
  rule: -
  path: apps/api/src/modules/application/forecast/recipe/recipe-bom.shared.ts:243
  evidence: Kode menghitung `boosted` dan memakai `boostedSafetyStockQuantity` untuk menaikkan Safety Stock BOM RM. BRIEF menyatakan “BOM projection: S3b owns it” dan “Keep only the `temporary_view` plumbing”. Karena itu, alasan disposisi r2 bahwa penghapusan boost akan menghilangkan perilaku #843 tidak mengatasi batas scope yang ditetapkan BRIEF.
  fix: Hapus perubahan boost dan pembacaan `avg_forecast` dari proyeksi BOM pada slice ini. Pertahankan plumbing `temporary_view` yang diperlukan.

Coverage: AGENTS.md, ringkasan `docs/product-context.md`, BR19–BR21 dan AC23–AC25, plan mini, BRIEF, kedua catatan review beserta disposisinya, katalog backend pada aturan G09, testing policy, daftar `s1.files`, dan chunk aa–ac. Saya memeriksa ulang `buildForecastResponse` serta perubahan dan baris terkait pada `recipe-bom.shared.ts`.

Limitations: Tidak menjalankan Git, tes, atau gate sesuai instruksi. Saya tidak mengulang seluruh review slice; pemeriksaan putaran ini dibatasi pada disposisi temuan sebelumnya dan kode yang terkait.
## Slice s2

Verdict: APPROVED  
Summary: **[Certain]** Perbaikan untuk kedua temuan s2 sudah ada di kode. Tes memasang data Outlet Sales dan memeriksa hasil dengan serta tanpa `temporary_view`; tes Top 6 membuat anggota `VIAL` dan memeriksa boost-nya.

Findings:
- Tidak ada temuan terbuka.

Coverage: Disposisi s2 F1–F2 pada catatan review r1 dan r2; tes `forecast.safety-addition.test.ts:1105–1134` untuk Outlet Sales dan urutan hasil; tes yang sama `:1152–1184` untuk peran `VIAL`, hasil boost, dan nilai tersimpan.

Limitations: Tidak menjalankan tes atau gate sesuai instruksi. Pemeriksaan ini terbatas pada disposisi temuan s2 dan bukti perbaikannya; perilaku runtime tidak diverifikasi.
## Slice s3

Verdict: APPROVED  
Summary: **[Certain]** Tiga temuan s3 dari r2 sudah diperiksa terhadap kode dan bukti yang tersedia. Bukti mendukung disposisi penolakan F1–F3; tidak ada temuan baru berkeparahan tinggi.

Findings:
- Tidak ada temuan terbuka.

Coverage: `docs/reviews/2026-12-09-back-merge-forecast-fg-tmp-code-branch-r1.md` dan `docs/reviews/2026-12-09-back-merge-forecast-fg-tmp-code-branch-r2.md` (temuan serta disposisi s3); `apps/web/src/features/forecast/components/forecast-month-cell.tsx`; `apps/web/src/features/forecast/components/forecast-tmp-list.tsx`; `apps/web/src/features/forecast/components/index.tsx:240–280`; `apps/api/src/test/forecast/forecast.safety-addition.test.ts:1074–1170`.

Limitations: Tidak meninjau ulang seluruh slice sesuai batas ronde 3. Tidak menjalankan Git, tes, atau gate sesuai instruksi.
## Result

- s2, s3: APPROVED. s4, s5: APPROVED in r1.
- s1 F1 (BOM boost in `recipe-bom.shared.ts`): open at the cap. The author keeps the code and reports the dispute to the user (prompt-review rule 5). Reason: the BRIEF also says the Sementara pages must survive the `staging` → `main` release, and main PR #843 ships the boost in Recommendation Sementara; removing it here drops that behavior from `main` at the release. The two BRIEF lines conflict; the user decides. If the user chooses the strict reading, remove the `boosted` branch and the `avg_forecast` select in `recipe-bom.shared.ts` and the matching case in `recipe-bom.shared.test.ts`.

## User decision

- 2026-12-09: the user keeps the BOM boost (s1 F1 closed as "keep"). The CODE gate closes with this decision.
