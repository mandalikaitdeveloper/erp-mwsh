# Code review — erp-favicon (branch), round 1

Reviewed commit: 071ac595 (base 85dc753b)
Reviewer: Codex CLI 0.163.0, model gpt-6-luna, effort medium, `codex exec -s read-only` (user choice)
Author: Claude Code, claude-opus-5-5
Diff: `/tmp/erp-favicon/review-071ac595.diff`

## Reviewer reply

Verdict: REVISE  
Summary: [Certain] Perbaikan mock pada test RM mengikuti perubahan hook yang memicu kegagalan; akar masalah tertangani. Metadata `favicon.ico` menyebut ukuran 48×48, padahal aset hanya berisi ikon 16×16 dan 32×32.

Findings:
- id: F1
  severity: low
  rule: -
  path: apps/web/src/app/__root.tsx:39
  evidence: Link favicon menyatakan `sizes: '48x48'`, tetapi `apps/web/public/favicon.ico` berisi ikon 16×16 dan 32×32. Manifest juga menyatakan 48×48 pada `apps/web/public/manifest.json:12`.
  fix: Hapus ukuran 48×48 dari metadata atau sediakan varian ikon 48×48; samakan deklarasi pada link dan manifest.

Coverage: AGENTS.md, CLAUDE.md, `docs/product-context.md`; seluruh diff dalam tiga bagian; semua file teks yang berubah atau baru, termasuk test, ADR 0004, lesson L074, security evidence, dan aturan FS05. Mencocokkan `frontend-code-review`, `frontend-security-review`, DS terkait, dan `testing-policy`. Memeriksa bug report dan mock supplier-options, aksesibilitas alt sidebar, head links, manifest, serta referensi aktif untuk `brand.initial` dan `VITE_BRAND_INITIAL`. Kelas integritas: idempotency, race, N+1 — n/a, perubahan tidak menyentuh mutasi atau query data. OWASP: n/a, perubahan hanya frontend brand/icon dan test; tidak ada jalur backend atau input pengguna baru.

Limitations: Tidak menjalankan test atau gate sesuai instruksi. Tidak memeriksa tampilan melalui browser; binary diperiksa hanya untuk tipe dan dimensi melalui `file`.
## Dispositions

- F1 — rejected. The ICO header holds three entries. The reviewer read `file` output, which prints only the first two entries although it says "3 icons". Evidence from the ICO directory:

  ```text
  entry 0: 16x16, 644 bytes
  entry 1: 32x32, 1476 bytes
  entry 2: 48x48, 1937 bytes
  ```

  `sizes: '48x48'` in `apps/web/src/app/__root.tsx:39` and `48x48 32x32 16x16` in `apps/web/public/manifest.json:12` match the file. No change.

Result: no open finding. The verdict was REVISE, which is not an approval, so round 2 runs on the same commit with this record.
