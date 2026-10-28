# Design review r14 — wo-single-approval

Reviewed commit: 521c2c87 · Reviewer: codex-cli 0.163.0 · Model: gpt-6-luna · Effort: high · Mode: read-only

Verdict: REVISE  
Summary: Satu temuan medium masih terbuka: acceptance criteria belum mewajibkan cakupan route test untuk semua endpoint berubah. Satu temuan low: kontrak error memberi pengecualian tanpa menjelaskannya di ringkasan.

Findings:
- id: F1
  severity: medium
  rule: T02
  path: docs/modules/purchase/wo-single-approval/README.md:108-114; docs/modules/purchase/wo-single-approval/api.md:13-15
  evidence: AC20 menyebut route test untuk bulk, settings, status submit/approve, dan penolakan amend dengan key `order`. AC14 hanya menyebut service dan DB test untuk perubahan draft. Kriteria belum mewajibkan 401/403 untuk submit, approve, amend, serta route test untuk draft create, replace, dan financials yang berubah.
  fix: Lengkapi AC20 untuk tiap endpoint baru atau berubah: 401, 403 bila memakai permission, serta respons sukses dan error relevan. Ini juga menutup F2 r13 yang disposisinya diterima, tetapi belum tercakup di AC20 saat ini.
- id: F2
  severity: low
  rule: D12
  path: docs/modules/purchase/wo-single-approval/api.md:18-19,41
  evidence: Baris 19 menyatakan setiap error lama tetap seperti sekarang. Baris 41 mengubah error status salah pada submit dan approve dari 422 menjadi 409.
  fix: Nyatakan pengecualian status submit dan approve pada ringkasan baris 18-19.

Coverage: `AGENTS.md`, `CLAUDE.md`, `docs/product-context.md`; lima dokumen target; `docs/modules/purchase/README.md`; legacy `business-flow.md` §§2, 4, 5, 6; review r1–r13 dan disposisi; katalog aturan backend dan frontend; klaim Codebase findings pada `schema.prisma`, helper Work Order, seluruh file `candidates/*`, `approval.service.ts`, `po.service.ts`, `amend.route.ts`, shared PO schema, dan permission registry.

Limitations: Tidak menjalankan tes atau gate, sesuai instruksi. Implementasi perubahan belum ada untuk ditinjau; kode existing diperiksa hanya sebagai bukti desain.

## Dispositions

- F1 accepted (T02): AC20 covers every new or changed path in api.md (bulk, settings, submit, approve, amend, draft create, replace, financials) with 401, 403, success, and each planned error row.
- F2 accepted: the api.md summary names the 422 → 409 exception.
