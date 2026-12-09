# CODE review branch r3 (QA fix delta) — item S3b-1

- Reviewed commit: c8fced0f9 (QA Q2 sidebar fix), head a8fab973a
- Reviewer: Codex CLI 0.172.0, gpt-6-luna, effort medium, read-only; 1 slice

Verdict: REVISE
Summary: [Certain] Label grup aktif dan tidak aktif sesuai keputusan di `ui.md`, dan tes memverifikasi kedua label pada konfigurasi sidebar. Key baru unik untuk item bersaudara, tetapi memakai indeks array sehingga identitas React dapat berubah saat item sebelumnya tersembunyi.

Findings:
- id: F1
  severity: medium
  rule: FT08
  path: apps/web/src/components/layout/sidebar-nav.tsx:196
  evidence: Key cabang menggabungkan judul dengan `idx`; baris 207 memakai pola yang sama untuk item daun. Jika filter izin menghapus item sebelumnya, indeks item berikutnya bergeser dan React menganggapnya sebagai item berbeda.
  fix: Gunakan identitas stabil dari konfigurasi sidebar, seperti URL untuk item daun dan identitas tetap untuk cabang. Pastikan identitas itu unik di antara saudara.

Coverage: `.agents/skills/frontend-dev-flow/references/rules.md`; `.agents/skills/frontend-code-review/SKILL.md`; `/tmp/item-s3b-rm-recommendation/branch-review/r3-slice1.diff`; `apps/web/src/components/layout/sidebar-nav.tsx`; `apps/web/src/components/layout/sidebar.config.ts`; `apps/web/src/test/layout/sidebar.permissions.test.ts`; `docs/modules/forecast/rm-items/ui.md`.
Limitations: Tidak menjalankan tes sesuai instruksi. Tidak memeriksa riwayat atau status branch karena Git dilarang.
### Disposition

- F1 (medium, FT08): accepted. Restore the staging key `item.title ?? idx`; titles are unique again after c8fced0f9. Fix: fe-qa3 (spec-fe13.md).
