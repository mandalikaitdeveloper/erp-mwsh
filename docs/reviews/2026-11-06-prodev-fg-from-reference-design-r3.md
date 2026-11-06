# Prodev FG from reference — DESIGN review r3

Date: 2026-11-06
Stage: DESIGN
Reviewed commit: db52465b (branch `feature/prodev-fg-from-reference`, base `7c809e71`)
Author: Claude Code (claude-opus-5-5)
Reviewer: Codex CLI 0.167.0, `gpt-6-luna`, effort high, `codex exec -s read-only` (user choice)
Previous rounds: [r1](2026-11-06-prodev-fg-from-reference-design-r1.md), [r2](2026-11-06-prodev-fg-from-reference-design-r2.md)

## Reply (verbatim)

```text
Verdict: REVISE  
Summary: [Certain] Ronde 2 menutup temuan F1 dan F2 yang diterima: kontrak baris tanpa referensi dan batas 20 anggota kini dijelaskan. Desain masih merencanakan query `getOrCreate` per FG, menyisakan kriteria lama yang tidak sesuai alur baru, dan belum menetapkan urutan anggota untuk singkatan default grup adopsi.

Findings:
- id: F1
  severity: medium
  rule: D09
  path: docs/modules/prodev/flow.md:102
  evidence: Desain meminta Prodev memakai `getOrCreateSize`, `getOrCreateCategory`, dan `getOrCreateUnit` saat membuat FG. Masing-masing helper menjalankan satu `upsert` (`apps/api/src/lib/get-or-create.ts:4-32`). Skenario: simpan 20 FG baru; pembuatan dapat menjalankan hingga 60 query master data berulang, selain query slug yang sudah direncanakan batch.
  fix: Tentukan pengambilan atau pembuatan ukuran, kategori, dan unit secara batch berdasarkan nilai unik sebelum membuat FG.

- id: F2
  severity: low
  rule: T11
  path: docs/modules/prodev/README.md:207,245
  evidence: AC2 dan AB1 masih menguji payload yang “names an `ACTIVE` FG as a member”. Alur baru membuat FG dari kode atau menerima FG lewat adopsi grup; grup adopsi wajib berisi FG `NEW_LAUNCHING` (`README.md:196-198`). Kasus grup berisi FG `ACTIVE` sudah tercakup di AB17 dan AC25.
  fix: Ganti AC2 dan AB1 dengan kasus payload baru yang mencoba mengadopsi grup berisi FG `ACTIVE`, atau tandai kasus lama sebagai superseded.

- id: F3
  severity: low
  rule: D10
  path: docs/modules/prodev/api.md:18
  evidence: Singkatan default berasal dari “the code abbreviation of its first member”, tetapi desain tidak menetapkan urutan anggota. Jika grup berisi beberapa kode dengan singkatan berbeda, hasil default dan AC terkait tidak deterministik.
  fix: Tetapkan urutan, seperti kode FG menaik, sebelum memilih anggota untuk singkatan default.

Coverage: AGENTS.md, CLAUDE.md, `docs/product-context.md`; diff utama dan diff perbaikan ronde 2; kedua review sebelumnya; seluruh lima dokumen Prodev; kode opsi, Projection, builder, grouping, soft delete, sheet queue dan resync, Prisma, kontrak Prodev, modal step 1/2, serta helper `getOrCreate`; katalog backend/frontend, `docs/DESIGN.md`, dan setiap baris `owasp.md`. Temuan ronde 1 dan 2 yang diterima sudah tertutup.

### Coverage (owasp.md)
- Idempotency: not found — perubahan membuat master data FG; `S11` tidak mewajibkan key untuk efek ini. Kode FG dan grup memiliki unique constraint.
- Race conditions: not found — desain menentukan lock grup/FG dan constraint kode; AC16 dan AB17–AB18 mencakup race terkait. Pengujian tidak dijalankan.
- N+1: found: F1 — helper master data menjalankan query per FG yang dibuat.
- A01 Access control / API1 / API5 / API7: not found — endpoint baru memakai `prodev:manage`; tidak ada scope per pengguna atau URL yang diambil server. Tenant isolation: n/a (`S09`).
- A02 Misconfiguration / API8: not found — body limit Projection 512 KiB disebut; desain tidak mengubah CORS, security headers, atau rute debug.
- A03 Supply chain: n/a — tidak ada dependensi baru.
- A04 Cryptography: n/a — tidak ada perubahan kriptografi atau kredensial.
- A05 Injection: not found — desain tidak menambah SQL mentah, sort dinamis, header dari input, atau teks pengguna pada log.
- A06 Insecure design / API6: found: F2, F3 — kriteria lama tidak selaras dengan kontrak baru; singkatan default grup adopsi tidak deterministik.
- A07 Authentication / API2: n/a — alur autentikasi dan sesi tidak berubah.
- A08 Data integrity: not found — BR27 menetapkan enqueue setelah commit, pencatatan kegagalan, dan resync-all sebagai pemulihan; desain tidak menambah outbox.
- A09 Logging and alerting: not found — BR27 menetapkan log error beserta ID FG. Tidak ada mekanisme alert baru.
- A10 Exceptional conditions: not found — BR27 mempertahankan respons sukses saat enqueue gagal; error kode FG dan validasi disebut.
- API3 Object properties: not found — atribut FG ditetapkan server dan API menyatakan request schema strict.
- API4 Resource consumption: found: F1 — query master data per FG berpotensi berulang hingga 20 anggota.
- API9 Inventory: not found — rute baru bersifat internal; tidak ada rute publik atau integrasi baru.
- API10 Third-party APIs: n/a — desain tidak mengubah konsumsi API pihak ketiga.

Limitations: Saya tidak memverifikasi data produksi atau menjalankan Git, tes, maupun gate sesuai instruksi. Review ini menilai desain dan kode rujukan; implementasi perubahan belum diperiksa.```

## Dispositions

| Finding | Decision | Evidence and fix |
|---|---|---|
| F1 (medium) | accepted, other fix | `src/lib/get-or-create.ts:4-32` runs one `upsert` per call. The new FG copies `size_id`, `category_id`, and `unit_id` of its reference FG (BR23), so no size, category, or unit is looked up or created. `flow.md` drops the `getOrCreate*` call and the three master tables. |
| F2 (low) | accepted | AC2 and AB1 now name the adoption path: a body that names an `ACTIVE` FG, or an FG outside the adopted group, as an adopted member returns 400. |
| F3 (low) | accepted | `api.md` `adoptable-groups`: the default abbreviation comes from the member with the lowest FG code. |
