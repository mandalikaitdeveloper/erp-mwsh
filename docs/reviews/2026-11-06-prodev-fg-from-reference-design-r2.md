# Prodev FG from reference — DESIGN review r2

Date: 2026-11-06
Stage: DESIGN
Reviewed commit: 6b033516 (branch `feature/prodev-fg-from-reference`, base `7c809e71`)
Author: Claude Code (claude-opus-5-5)
Reviewer: Codex CLI 0.167.0, `gpt-6-luna`, effort high, `codex exec -s read-only` (user choice)
Previous round: [r1](2026-11-06-prodev-fg-from-reference-design-r1.md)

## Reply (verbatim)

```text
Verdict: REVISE
Summary: [Certain] Ronde 2 menutup temuan F1 dan F3–F6 dari ronde pertama. F2 sudah menambahkan pilihan referensi dan AC29, tetapi kontrak respons belum menentukan bentuk baris tanpa referensi; batas 20 anggota juga belum punya perilaku UI dan kriteria penerimaan untuk FG baru tambahan.

Findings:
- id: F1
  severity: medium
  rule: H01, G12
  path: docs/modules/prodev/api.md:17
  evidence: API menyebut baris adopsi “with no reference FG”, dan wireframe menyediakan select kosong (`docs/modules/prodev/ui.md:55`). Namun schema respons saat ini mewajibkan `reference_fg_slug: string` dan `reference_role` (`packages/shared/src/prodev/options.schema.ts:26-33`). Desain juga menyebut bentuk respons berubah, tanpa menetapkan nilai nullable atau representasi baris adopsi tersebut.
  fix: Tetapkan bentuk respons untuk baris adopsi tanpa referensi, termasuk nilai `reference_fg_slug`, `reference_fg_code`, `reference_fg_name`, dan `reference_role`; selaraskan schema bersama dan AC29.
- id: F2
  severity: medium
  rule: D10, S22, T11
  path: docs/modules/prodev/ui.md:53
  evidence: Baris FG baru aktif secara default, sementara BR25 membatasi total FG adopsi dan FG baru menjadi 20 (`docs/modules/prodev/README.md:198`). Skenario: grup adopsi berisi 20 FG dan referensi memiliki role yang tidak tercakup; baris FG baru tambahan ikut aktif, sehingga permintaan melampaui batas schema 20 (`packages/shared/src/prodev/projection.schema.ts:37-39`). UI tidak menjelaskan batas slot atau pesan validasi; AC25 hanya menguji grup adopsi yang memiliki 21 anggota.
  fix: Tentukan cara UI membatasi FG baru agar total tetap maksimal 20. Tambahkan acceptance criterion untuk grup adopsi yang masih memenuhi syarat, tetapi membutuhkan FG baru melebihi slot yang tersedia.

Coverage:

### Coverage (owasp.md)
- Idempotency: not found — tidak ada endpoint baru untuk posting stok, uang, atau dokumen; keputusan S11 dan AB9 memakai constraint unik untuk Projection.
- Race conditions: not found — BR19 menetapkan urutan lock Projection → ForecastGroup → FG → RM → Work Order; AB16 dan AB18 merencanakan uji paralel. Saya tidak menjalankan uji.
- N+1: not found — BR23 menetapkan satu pembacaan slug per save, lalu memilih slug dalam memori.
- A01 Access control / API1 / API5 / API7: not found — endpoint baru memakai `prodev:manage`; tidak ada scope pengguna atau URL yang dapat memicu SSRF. Tenant isolation: n/a (S09).
- A02 Misconfiguration / API8: not found — dokumen menetapkan batas body 512 KiB untuk create/edit; tidak merancang perubahan CORS, header keamanan, atau rute debug.
- A03 Supply chain: n/a — tidak ada dependensi baru yang dirancang.
- A04 Cryptography: n/a — tidak ada perubahan kriptografi atau kredensial.
- A05 Injection: not found — desain tidak menambahkan SQL mentah, input sort, header, atau teks pengguna pada log.
- A06 Insecure design / API6: found: F1, F2 — bentuk kontrak baris tanpa referensi belum ditetapkan; perilaku batas kapasitas UI belum jelas.
- A07 Authentication / API2: n/a — alur autentikasi dan sesi tidak berubah.
- A08 Data integrity: not found — BR27 menetapkan enqueue setelah commit, pencatatan error, dan jalur pemulihan resync-all.
- A09 Logging and alerting: not found — BR27 menyebut log error dengan ID FG; desain tidak menambahkan mekanisme alert.
- A10 Exceptional conditions: not found — BR27 menetapkan respons sukses saat enqueue gagal; API juga mencantumkan konflik kode dan validasi.
- API3 Object properties: found: F1 — representasi properti respons untuk baris adopsi tanpa FG referensi belum ditetapkan.
- API4 Resource consumption: found: F2 — skenario UI dapat menghasilkan permintaan lebih dari batas 20 anggota.
- API9 Inventory: not found — desain tidak menambah rute publik atau integrasi.
- API10 Third-party APIs: n/a — desain tidak mengubah konsumsi API pihak ketiga.

Coverage lainnya: AGENTS.md, CLAUDE.md, `docs/product-context.md`, diff utama dan diff perbaikan, catatan ronde pertama, seluruh lima dokumen modul, kode opsi dan Projection, FG builder, grouping, soft delete, antrean sheet, model Prisma terkait, schema Prodev, modal frontend step 1/2, katalog backend dan frontend, serta aturan UI. Saya memeriksa konsistensi BR2–BR22 dan urutan lock BR19. Temuan F1 dan F3–F6 dari ronde pertama tertutup; F7 tetap ditolak karena status dasar yang sudah diterapkan dibedakan dari perubahan yang masih direncanakan.

Limitations: Saya tidak memverifikasi data produksi dan tidak menjalankan Git, tes, atau gate sesuai instruksi. Review ini menilai desain dan kode rujukan; implementasi perubahan belum diperiksa.```

## Dispositions

| Finding | Decision | Evidence and fix |
|---|---|---|
| F1 (medium) | accepted | `packages/shared/src/prodev/options.schema.ts:26-33` makes `reference_fg_slug` and `reference_role` required. `api.md` `fg-options` now names the row kinds and the nullable reference fields of an adopted row without a match; AC29 checks the null reference. |
| F2 (medium) | accepted | BR25 caps a Projection at 20 FG, but step 2 turned every new-FG row on. `ui.md` step 2 now shows the count "n/20 FG", turns new-FG rows on in reference order only while slots remain, and blocks a further check and "Tambah FG baru" at 20. New AC31. |
