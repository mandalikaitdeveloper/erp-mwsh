# CODE review r1 — whole branch — forecast anchor groups

- Reviewed commit: `8ecf0f3e5ec458c02ab0c0838e0306fddff93527` (feature/rm-paper-tester)
- Reviewer: codex-cli 0.163.0, model `gpt-6.1-sol`, effort low (user choice 2026-10-21 17:15 WIB), `codex exec -s read-only`

## Reviewer reply

Verdict: REVISE
Summary: [Certain] Pada SHA `8ecf0f3e5ec458c02ab0c0838e0306fddff93527`, jalur utama BE–FE dan kedua migrasi selaras. Satu medium terbuka: pemetaan konflik 409 pada form tidak bekerja dengan respons BE sebenarnya.

Findings:

- id: B1
  severity: medium
  rule: T14; ui.md Forms; FQ01
  path: apps/api/src/modules/application/forecast/rm/anchor-group/anchor-group.service.ts:237
  evidence: RM yang sudah tergabung menghasilkan `ConflictError` tanpa identitas field. `error.handler.ts:23` juga tidak mengirim `details` untuk `ConflictError`. FE di `anchor-group-form-dialog.tsx:148` membutuhkan `details[].path`, sehingga konflik selalu menjadi root error. Pada form dengan banyak member, pengguna tidak tahu RM bermasalah. Tes FE baris 157 membuat respons `details` yang tidak pernah dikirim BE; assertion hanya memeriksa teks.
  fix: Kirim detail konflik terstruktur untuk anchor/member terkait. Pertahankan detail tersebut dalam error envelope. Uji respons BE sebenarnya dan lokasi error pada field FE.

- id: B2
  severity: low
  rule: FD04
  path: apps/web/src/features/forecast/settings/use.settings.ts:76
  evidence: Schema URL bersama kini menerima `search` sampai 150 karakter melalui schema anchor. Panel FG Grouping memakai nilai sama, tetapi `QueryForecastGroupSchema` membatasi 100 karakter. Pencarian 101–150 karakter lolos route lalu gagal pada parsing service; sebelumnya ditolak pada batas route.
  fix: Terapkan validasi search sesuai section. Tambahkan regresi untuk batas 100 karakter FG Grouping dan 150 karakter Grup Anchor.

- id: B3
  severity: low
  rule: -
  path: docs/modules/forecast/anchor-group/api.md:32
  evidence: Docs menyatakan preview tanpa periode valid menghasilkan `400 BAD_REQUEST`. Route memakai `validate(..., 400)`, yang melempar `ValidationError`, sehingga kode sebenarnya `VALIDATION_ERROR`. Tabel endpoint juga tidak mencantumkan 400 untuk query/param invalid pada list, lookup, detail, update, dan delete.
  fix: Bedakan `400 VALIDATION_ERROR` dari `400 BAD_REQUEST` untuk overflow. Lengkapi error endpoint sesuai middleware.

- id: B4
  severity: low
  rule: -
  path: docs/modules/forecast/anchor-group/api.md:40
  evidence: Docs menyatakan seed RBAC memberikan key baru. Seed membuat role sistem dengan `permissions: []`; akses sistem memakai bypass. Grant sebenarnya dilakukan migration `20261021090000_rm_anchor_group_permission`, khusus role yang sudah memiliki `forecast:rm:horizon-settings`.
  fix: Dokumentasikan grant melalui migration, kondisi role penerima, dan bypass sistem.

Coverage: Diff supplied; hash akhir seluruh 77 file cocok dengan file lokal. Diperiksa integrasi CRUD, lookup/materials, preview, shared DTO, `planning.anchor`, navigasi/permission `TESTER`, settings horizon, source/list/detail/report, kedua migrasi terhadap Prisma/data.md, Postman, module docs, plan, security evidence, serta review akhir BE/FE. Constraints, transaksi, locks, actor, activity log, tagged SQL, batching, dan tes integrasi terkait diperiksa statis.

Limitations: Tanpa git, perubahan file, tes, gate, browser, atau eksekusi migration. Hasil verifikasi dan kegagalan UI baseline berasal dari evidence orchestrator. Review ini tidak membuktikan perilaku runtime pascamerge.


## Dispositions

- B1 accepted (medium). Owner be: the RM-taken conflict carries the slugs that are taken; owner fe: the form maps them to the anchor field or the member rows. Implemented as a 409 ConflictError whose message stays human-readable plus a structured `details` list `{ path: ["members", i, "rm_slug"] | ["anchor_rm_slug"], message }`; the error handler forwards `details` for every AppError that has them.
- B2 accepted (low). Owner fe: the URL schema validates `search` per section (max 100 for FG Grouping, 150 for Grup Anchor).
- B3, B4 accepted (low). Owner docs (orchestrator): fix api.md error codes and the RBAC grant text.

## Fix result (head d2f5a2b33f230810c8ca74a2614d05f0990e0bf4)

B1 be `af975c6a` (ConflictError details + handler forward + member/anchor paths); B1 fe `b35867aa` (fixture uses the real BE body, message on the right field); B2 `bb1938c2` (search max per section); B3/B4 docs in api.md. Orchestrator check on this SHA: web typecheck 0; web test:logic forecast+layout 456 pass; web test:ui forecast 443 pass; api forecast/rm + middleware 392 pass; check:security PASS; check:parity --strict 0.
