# CODE branch review r1 — qc sampling standard simplify (O7, after the merge of main)

- Reviewed commit: ee915328341bb5825aefa7756ffe54fedf2fd925 (base origin/main ef111a377, PR #879 merged at b15fa9e38)
- Reviewer: Codex CLI 0.172.0, model gpt-6-luna, effort medium, `codex exec -s read-only` (cli reviewer row, L505), user choice 2026-12-10
- Builder: Claude Code (claude-opus-5-5)
- Shape: 11 slices of at most 7 source files, 6 in parallel. Specs and diffs: /tmp/qcss-merge/review/

| Slice | Verdict | Findings |
|---|---|---|
| s01-shared-contract | REVISE | 1 |
| s02-rbac-db | REVISE | 1 |
| s03-be-standard-endpoints | APPROVED | 0 |
| s04-be-standard-internal | APPROVED | 0 |
| s05-be-incoming | APPROVED | 0 |
| s06-fe-decision-dialog | APPROVED | 0 |
| s07-fe-incoming-page | APPROVED | 0 |
| s08-fe-incoming-data | APPROVED | 0 |
| s09-fe-standard-pages | APPROVED | 0 |
| s10-fe-standard-edit | APPROVED | 0 |
| s11-fe-standard-data | APPROVED | 0 |

s04 first ran BLOCKED: the reviewer stopped after one minute with a progress report (kept as /tmp/qcss-merge/review/s04-be-standard-internal.blocked1.md). It was treated as unread. The spec got a completion rule, and the rerun answered APPROVED.

## Dispositions

- s01-F1 (medium, BR14): **accepted**. A decision item with `sampling_standard_slug` and no `sampling_plan_key` skipped the plan check. Fix a5c2dd2b4: the shared schema answers 422 on `sampling_plan_key`; the API reason table and the 403 cases now send the key. Lesson L521.
- s02-F1 (medium, D13): **rejected**. The only writer of the name is `QCSamplingStandardNameSchema` (`packages/shared/src/qc/sampling-standard/sampling-standard.schema.ts:42`), which applies Zod `.trim()`. That is `String.prototype.trim`, which removes tabs, newlines, and every Unicode space. A name such as `	Nama	` is stored as `Nama`, so the unique index on `lower(btrim(name))` sees the same key. The index is defense in depth for writes that never pass the API.

## Candidate lessons

- Codex medium can stop early with a progress report: give each spec a completion rule (added to every spec after s04).

## Slice s01-shared-contract

```text
Verdict: REVISE  
Summary: [Certain] Skema keputusan menerima pilihan versi tanpa `sampling_plan_key`. Jika kunci itu hilang, layanan melewati pemeriksaan perubahan rencana yang diwajibkan BR14.

Findings:
- id: F1
  severity: medium
  rule: BR14, D12
  path: packages/shared/src/qc/incoming/incoming.schema.ts:229
  evidence: `sampling_plan_key` opsional, dan validasi silang hanya memasangkan `sampling_standard_slug` dengan `sampling_reason`. Layanan hanya menolak kunci yang berubah jika kunci dikirim (`incoming.service.ts:1869`). Skenario: klien mengirim slug versi dan alasan tanpa kunci rencana; permintaan lolos validasi dan keputusan dapat tersimpan tanpa pemeriksaan rencana yang ditampilkan klien.
  fix: Wajibkan `sampling_plan_key` ketika `sampling_standard_slug` diisi. Tambahkan tes kontrak yang menolak pilihan versi tanpa kunci, sambil mempertahankan bentuk lama tanpa pilihan versi.

Coverage: Membaca lima file dalam diff, termasuk seluruh skema bersama dan tes terkait; `AGENTS.md`, bagian relevan `product-context.md`, README dan `api.md`, `data.md`, `flow.md`, `ui.md`, serta addendum rencana 2026-12-10. Memeriksa katalog backend, OWASP, checklist review, dan kebijakan tes. Idempotency: kontrak key dan hash ditinjau; race: temuan F1; N+1: rancangan batching diperiksa. Memastikan kontrak DIRECT, tujuan warehouse, pilihan versi, dan slot penerimaan FS12-1 tetap ada. UI dan alur penerimaan diperiksa secara terarah.

Limitations: Tidak menjalankan tes atau gate sesuai instruksi. Rute, otorisasi, log aktivitas, dan tes 401/403 berada di luar slice kontrak ini. Frontend dan `docs/DESIGN.md` tidak berlaku untuk file yang berubah.```

## Slice s02-rbac-db

```text
Verdict: REVISE  
Summary: **[Certain]** Migrasi RBAC mempertahankan pemetaan izin yang diminta, dan jalur lot DIRECT serta receive slot terlihat tetap ada setelah merge. Saya menemukan satu celah pada batas unik nama yang didokumentasikan.

Findings:
- id: F1
  severity: medium
  rule: D13
  path: apps/api/prisma/migrations/20261210090100_qc_sampling_standard_simplify/migration.sql:243
  evidence: BR2 mensyaratkan nama unik dengan mengabaikan kapitalisasi dan spasi tepi. `btrim(name)` bawaan PostgreSQL menghapus spasi biasa, bukan tab atau newline. Contoh: `Nama` dan `\tNama\t` dapat lolos dari unique index, meski aturan menganggap keduanya sama.
  fix: Normalisasi nama dengan aturan whitespace yang sama di basis data dan aplikasi, lalu gunakan hasil normalisasi itu untuk unique index.

Coverage: AGENTS.md dan konteks produk; README serta api.md, data.md, flow.md, ui.md; plan dan Addendum 2026-12-10; katalog backend/frontend, checklist review, OWASP, desain, dan kebijakan tes; seluruh diff slice; permission registry, level, dependensi, schema Prisma, migrasi, tes migrasi, tes database yang berubah, dan tes scope izin; pemeriksaan terarah jalur DIRECT, pilihan versi, dan receive slot; integritas idempotency, race, serta N+1 ditinjau dari kode dan tes yang tersedia.  
Limitations: Tidak menjalankan tes atau gate sesuai instruksi. Merge review untuk jalur DIRECT, pilihan versi, dan receive slot terbatas pada file dan cuplikan yang tersedia; tidak menilai perilaku lewat runtime.```

## Slice s03-be-standard-endpoints

```text
Verdict: APPROVED
Summary: [Certain] Tidak ada temuan high atau medium pada slice ini. Rute, izin, pencatatan aktivitas, transisi status, idempotensi, dan alur lot DIRECT yang diperiksa sesuai kontrak.

Findings:
- none

Coverage: `sampling-standard.service.ts`, `.controller.ts`, `.route.ts`, `app.ts`; diff slice; dokumen README BR1–BR20 dan AC, `api.md`, `data.md`, `flow.md`, `ui.md`, addendum plan; `arrival-document/flow.md`; tes rute dan bukti tes idempotensi, lock, publish, serta lot DIRECT. Memeriksa S01–S06, S10–S11, S17, D02–D14, H01–H05, E01–E04, dan OWASP: idempotensi, race, N+1, akses, validasi, logging, integritas, dan batas sumber daya.
Limitations: Tidak menjalankan tes atau gate sesuai instruksi. Verifikasi runtime dan hasil gate tetap pada author.```

## Slice s04-be-standard-internal

```text
Verdict: APPROVED

Summary: [Certain] I found no open high or medium findings in this slice. The sampling calculation and plan-key changes match the documented rules, and the DIRECT merge path preserves chosen-version snapshots and destination stock handling.

Findings:
- None.

Coverage: Read AGENTS.md, the QC sections of `docs/product-context.md`, all five `sampling-standard-simplify` module documents, the plan including the 2026-12-10 addendum, the full supplied diff, all five specified source files, and all specified changed tests and golden fixtures. Reviewed the applicable backend rules, security checklist, OWASP mapping, and testing policy. Checked idempotency and the plan-key inputs, version and decision lock behavior from the available slice and merge context, and batched reads for N+1. Reviewed the DIRECT decision path and test: a chosen version stores `was_default: false` and its reason, while REJECT postings remain on the destination warehouse. No routes or migrations were added in this slice.

Limitations: Static read-only review only. I did not run tests, gates, or Git commands, as requested. The broader route, migration, and frontend implementations were outside this slice.```

## Slice s05-be-incoming

```text
Verdict: APPROVED

Summary: [Certain] Tidak ditemukan temuan high atau medium pada slice `s05-be-incoming`. Jalur keputusan, pilihan versi, akses kategori PO, lock standar, dan alur lot DIRECT selaras dengan kontrak yang diperiksa.

Findings:
- None

Coverage: AGENTS.md; bagian QC dari docs/product-context.md; README BR1–BR20, AC1–AC33, abuse cases; api.md, data.md, flow.md, ui.md; arrival-document BR17–BR20; addendum plan T27–T30; tiga file source backend dan lima file tes yang diminta; kontrak shared untuk item keputusan; katalog backend, checklist CODE/security, serta OWASP. Idempotensi: replay, konflik payload, hash alasan/versi, dan race request diperiksa. Race: lock PO/Incoming/lot/standar serta tes held-lock diperiksa. N+1: pembacaan versi dan unit dibatch, tanpa query per lot; tes jumlah statement diperiksa. A01/API1/API5, A05, A06/API6, A08, A09, A10, API3, API4, dan API9 diperiksa; A02/A03/A04/A07/API7/API10 tidak berlaku untuk perubahan ini.

Limitations: Tes dan gate tidak dijalankan sesuai instruksi. Review dibatasi pada slice backend yang ditentukan; alur receive slot FS12-1 diperiksa secara terarah pada hook, halaman, dan dialog, bukan sebagai review penuh frontend.```

## Slice s06-fe-decision-dialog

```text
Verdict: APPROVED  
Summary: **[Certain]** Saya tidak menemukan temuan berkeparahan tinggi atau sedang pada slice yang ditinjau. Dialog mempertahankan pemilihan versi per lot dan penanganan perubahan rencana; jalur keputusan DIRECT tetap memakai lot terhitung dengan saldo HOLD.

Findings:
- Tidak ada temuan.

Coverage: Lima file sumber slice dan `incoming-decision-dialog.test.tsx` dibaca penuh. Saya memeriksa README, `api.md`, `data.md`, `flow.md`, `ui.md`, addendum plan, aturan frontend dan desain, kebijakan tes, serta aturan integritas OWASP untuk idempotensi, race, dan N+1. Saya juga mencocokkan alur DIRECT dan receive slot pada hasil merge dengan dokumentasi arrival-document dan `incoming-detail.tsx`.

Limitations: Review baca-saja. Saya tidak menjalankan tes, gate, atau browser sesuai instruksi. Saya tidak membaca seluruh diff 1.754 baris; penilaian kode memakai file sumber dan tes lengkap yang ditentukan serta hunk diff yang mencakup perubahan dialog.```

## Slice s07-fe-incoming-page

```text
Verdict: APPROVED  
Summary: [Certain] Tidak ada temuan high atau medium pada slice ini. Implementasi menjaga slot receive tetap di halaman, membandingkan rencana versi pilihan saat refresh, dan mempertahankan pilihan versi per lot.

Findings:
- None.

Coverage: `AGENTS.md`; bagian domain QC di `docs/product-context.md`; README dan `api.md`, `data.md`, `flow.md`, `ui.md` modul; addendum 2026-12-10 rencana; diff yang diberikan; `incoming-detail.tsx`, hook incoming, recovery, refresh, dan helper rencana; lima berkas tes yang disebut; katalog aturan frontend dan checklist CODE/security terkait; alur DIRECT dan syarat FS12-1.
  
Limitations: Tidak menjalankan tes atau gate sesuai instruksi. Backend dan aturan backend tidak diterapkan pada slice frontend ini.```

## Slice s08-fe-incoming-data

```text
Verdict: APPROVED  
Summary: No open high or medium findings were identified in slice s08-fe-incoming-data. The reviewed changes preserve the documented sampling plan behavior for DIRECT lots and the merged receive flow.

Findings:
- None.

Coverage: Read `AGENTS.md`, relevant product context, the sampling-standard-simplify README and API, data, flow, and UI documentation, the plan and its addendum, the arrival-document README and flow, the frontend rule catalog, security and code review checklists, `docs/DESIGN.md`, and the testing policy. Reviewed the supplied diff and the listed frontend source and test files, including the decision payload helper, scoped sampling-plan query, SelectFilter server-search behavior, Incoming sampling summary, and sidebar permission change. Considered idempotency, session-scope races, query invalidation, N+1 risk, permissions, and the merged DIRECT and receive paths.

Limitations: Tests, gates, Git commands, and browser checks were not run, as requested.```

## Slice s09-fe-standard-pages

```text
Verdict: APPROVED  
Summary: [Certain] The reviewed UI changes match the sampling-standard screen contract and preserve the expected permission, lifecycle, and uncertain-write behaviors. I found no open high or medium findings in this slice.

Findings:
- None.

Coverage: Read AGENTS.md, the relevant Standar Sampling entries in `docs/product-context.md`, module README and `api.md`, `data.md`, `flow.md`, `ui.md`, the plan’s merge addendum, the supplied diff, and all five listed source files and four listed tests. Checked the relevant frontend rule catalog, CODE and security review checklists, `docs/DESIGN.md`, testing policy, and prior review dispositions. Considered idempotency and retry behavior, lifecycle race responses, list-query behavior, permissions, and whether this slice affects the merged DIRECT lot or receive-slot paths.

Limitations: Static, read-only review. I did not run tests, gates, or browser checks, as instructed. The DIRECT lot decision and receive-slot code are outside this slice’s diff; I checked the slice for coupling to those paths, but did not re-review their implementation.```

## Slice s10-fe-standard-edit

```text
Verdict: APPROVED  
Summary: No open high or medium findings were identified in the reviewed frontend slice. The merged code retains the DIRECT receive path, its page-owned receive attempt, and sampling-version choice in the Incoming decision flow.

Findings:
- None.

Coverage: Read AGENTS.md, relevant product context, sampling-standard README and api.md, data.md, flow.md, ui.md, the plan including its merge addendum, and the arrival-document flow. Reviewed the supplied diff, all five listed source files, the listed form test and ISO fixture, and the edit test in available chunks. Checked frontend rule and review guidance, DESIGN.md, and testing policy. Spot-checked merged Incoming receive and decision code for DIRECT handling, FS12-1, and version selection.

Limitations: Did not run tests or gates, as instructed. `bun run team:whoami` could not verify team mode because `origin/main` was unreachable.```

## Slice s11-fe-standard-data

```text
Verdict: APPROVED  
Summary: [Certain] No open high or medium findings in slice `s11-fe-standard-data`. The merge preserves sampling-version choice, DIRECT lot decisions, and the receive recovery slot.

Findings:
- None.

Coverage: Read AGENTS.md, relevant product context, the module README and API/data/flow/UI docs, the plan including its 2026-12-10 addendum, and the supplied diff. Read all seven listed source files and five changed tests. Applied the frontend rules, DESIGN patterns, testing policy, review and security checklists, and OWASP categories. Checked idempotency, lock and race behavior, query batching, permissions, shared contracts, and the merged DIRECT decision and FS12-1 receive paths.

Limitations: Static read-only review. Per instruction, I did not run tests, gates, or browser checks.```

