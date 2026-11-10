# PLAN review r2 — column settings label

Reviewed commit: `d336d301` (scope: fix diff of r1)
Reviewer: Codex CLI 0.167.0 · Model: `gpt-6.1-sol` · Effort: `high` · Sandbox: `read-only`
Plan: `docs/plans/2026-11-10-column-settings-label.md`

## Reviewer reply

Verdict: REVISE
Summary: [Certain] Perbaikan F1–F3 sudah tercakup dalam rencana. Namun, T5 menambahkan verifikasi probe yang belum dapat dijalankan dengan runner yang direncanakan.

Findings:
- id: F4
  severity: medium
  rule: -
  path: docs/plans/2026-11-10-column-settings-label.md:56
  evidence: T5 menjanjikan probe di `/tmp/column-settings-label/` membuktikan exit 1. Namun, `apps/web/scripts/check-conventions.ts:25` memuat `tsconfig.json` dari direktori kerja, lalu menambahkan `src/**/*.{ts,tsx}` pada baris 26. Perintah T5 berjalan dari `apps/web`, sehingga probe `/tmp` tidak terbaca. N6 hanya menjelaskan registry. Perubahan runner juga telah dihapus dari task dan ownership.
  fix: Jelaskan harness probe di `/tmp` dengan `tsconfig.json` dan struktur `src/features/`. Jalankan runner melalui path absolut dari direktori harness. Alternatifnya, rencanakan dukungan input probe pada runner beserta ownership dan pengujiannya.

Coverage: Membaca seluruh catatan r1, fix diff, dan rencana. Memeriksa tujuh berkas wajib, konfigurasi TypeScript, helper checker, serta pola tes F007. Memeriksa ownership, urutan dependency, dan verifikasi terkait perbaikan. F1 registry, F2 header dinamis, dan F3 cakupan panduan sudah ditangani.

Limitations: Tidak menjalankan tes, gate, browser, atau git. Tidak mengubah berkas. Kesesuaian checkout dengan SHA yang diberikan tidak diverifikasi secara independen.

## Dispositions

- F4: accepted. `apps/web/scripts/check-conventions.ts:25-26` reads only `src/**` under the working
  directory, so a `/tmp` probe never loads. T5 drops the probe. `f008.test.ts` asserts that the
  registry holds `F008` with severity `error`; the rule's in-memory cases prove that it flags (N6).
