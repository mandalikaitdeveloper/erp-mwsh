# SSO satellite permissions — DESIGN review r2

- Reviewed commit: 7f36144da
- Reviewer: Codex CLI 0.169.0, gpt-6-luna, effort high, read-only
- Scope: delta 0ca5032bd..7f36144da

## Reviewer reply

Verdict: REVISE  
Summary: [Certain] F2–F6 sudah ditangani dalam delta, termasuk pencatatan tugas untuk menyelaraskan istilah DRP. F1 belum lengkap karena AC30 tidak menguji `sid` yang tidak ditemukan.

Findings:
- id: F1
  severity: medium
  rule: S01, S05
  path: docs/modules/sso/README.md:225
  evidence: BR20 mensyaratkan `sid` cocok dengan sesi milik client dan `sub`. AC30 hanya menguji `sid` milik client lain atau `sub` lain; AC32 menguji sesi yang sudah berakhir. Tidak ada kriteria untuk `sid` tanpa sesi yang cocok.
  fix: Tambahkan kasus `sid` yang tidak ditemukan ke AC30. Tegaskan bahwa ERP tidak mengakhiri sesi, tidak menulis activity log, dan mengarahkan pengguna ke ERP web `/login`.

Coverage: Delta `/tmp/drp-foundation/erp-design-r2.diff`; disposisi F1–F6 di review putaran 1; perubahan terkait di `docs/modules/sso/README.md`, `api.md`, `flow.md`, dan `docs/modules/rbac/ui.md`; level dan dependensi izin; model `SsoSession`; penerbitan klaim token; konteks DRP di `docs/product-context.md`.

Limitations: Plan tidak disertakan, jadi saya tidak dapat memeriksa tugas yang dicatat untuk memperbarui `docs/product-context.md`. Saya tidak membaca ulang target secara penuh dan tidak menjalankan tes atau gate, sesuai instruksi.
## Dispositions

- F1 (medium): accepted. AC30 adds a `sid` that names no `SsoSession`: no session ends, no activity log row, redirect to the ERP web `/login`.
