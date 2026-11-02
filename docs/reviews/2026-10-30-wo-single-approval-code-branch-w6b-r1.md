# CODE review whole branch, slice w6b-fe-src — wo-single-approval

Reviewed commit: 2b5da2cb (main checkout, branch feature/wo-single-approval) · Reviewer: codex-cli `exec -s read-only` · Model: gpt-6.1-sol · Effort: medium · Mode: read-only · Scope: 20 frontend source files, diff `69ababa8..2b5da2cb`

Earlier attempts of this slice, kept as history and not counted: `gpt-6-luna` medium BLOCKED (partial reads, context unread); `gpt-6.1-sol` BLOCKED once because the spec forbade reading the /tmp manifest (author error, rule C fixed).

## Reviewer reply (verbatim)

Verdict: APPROVED
Summary: [Certain] Seluruh 20 file slice dibaca penuh; hash blob cocok dengan saved diff `2b5da2cb`. Dua temuan low; tidak ditemukan high atau medium dalam slice ini.

Findings:

- id: F1
  severity: low
  rule: FF06, FU04
  path: apps/web/src/features/purchase/po/components/form/po-editor.tsx:289
  evidence: `if (missingKey) markIncomplete(...)` tidak membersihkan pesan ketika daftar menjadi kosong. Skenario: editor menampilkan kekurangan `vat`, lalu reload konflik mendapat PO lengkap; `form.reset(...)` berjalan, tetapi `incompleteNotes` tetap menampilkan kekurangan lama. Mengaktifkan switch terkait juga tidak membersihkannya.
  fix: Sinkronkan pesan ketika daftar kosong dan setelah reload. Bersihkan pesan terkait ketika pengguna memperbaiki pilihan. Tambahkan tes transisi missing → lengkap.

- id: F2
  severity: low
  rule: FA05
  path: apps/web/src/features/purchase/po/components/form/po-form-payload.ts:5
  evidence: Impor baru memakai `"../../po-flags"`. Pola sama terdapat pada `po-charges-editor.tsx:11–12` dan `po-editor.tsx:28`. FA05 mewajibkan alias `@/` untuk impor lintas folder.
  fix: Gunakan alias `@/features/purchase/po/...` pada impor baru lintas folder tersebut.

Coverage:

Seluruh file slice, 3.324 baris:

- apps/web/src/features/purchase/po/components/form/po-charges-editor.tsx: 78 lines
- apps/web/src/features/purchase/po/components/form/po-editor-defaults.ts: 77 lines
- apps/web/src/features/purchase/po/components/form/po-editor.tsx: 378 lines
- apps/web/src/features/purchase/po/components/form/po-form-path.ts: 27 lines
- apps/web/src/features/purchase/po/components/form/po-form-payload.ts: 83 lines
- apps/web/src/features/purchase/po/components/form/po-line-editor.tsx: 358 lines
- apps/web/src/features/purchase/po/components/form/po-line-reason.ts: 19 lines
- apps/web/src/features/purchase/po/components/form/po.form.schema.ts: 91 lines
- apps/web/src/features/purchase/po/components/po-detail-actions.tsx: 230 lines
- apps/web/src/features/purchase/po/components/po-detail.tsx: 334 lines
- apps/web/src/features/purchase/po/components/po-lines-table.tsx: 122 lines
- apps/web/src/features/purchase/po/components/po-print.ts: 310 lines
- apps/web/src/features/purchase/po/components/po-timeline.tsx: 76 lines
- apps/web/src/features/purchase/po/po-amend-payload.ts: 72 lines
- apps/web/src/features/purchase/po/po-flags.ts: 39 lines
- apps/web/src/features/purchase/po/po-incomplete.ts: 93 lines
- apps/web/src/features/purchase/po/po-permissions.ts: 110 lines
- apps/web/src/features/purchase/po/po.queries.ts: 81 lines
- apps/web/src/features/purchase/po/po.service.ts: 232 lines
- apps/web/src/features/purchase/po/use.po.ts: 514 lines

Konteks dibaca:

- Manifest dan seluruh saved diff: 892 baris.
- Seluruh `AGENTS.md`, `CLAUDE.md`, `docs/product-context.md`, lima module docs, dan plan.
- Seluruh katalog frontend; indeks backend; `rules/owasp.md`; `docs/DESIGN.md`; testing policy; `.agents/prompt-review.md`.
- Keenam checklist `backend-code-review`, `backend-security-review`, `backend-auth`, `frontend-code-review`, `frontend-security-review`, `frontend-auth`.
- Record FE s1/s2 r1 dan FE r2–r4; BE r4; security BE 2026-10-29 dan FE 2026-10-28.
- Route merged `po.route.ts`, `approval.route.ts`, `amend.route.ts`, `settings.route.ts`.
- Shared approval contract dan bagian enam response fields pada `po.schema.ts`.
- Tes terkait: decision key, settings hook/service, PO service, flags, amend flags, incomplete mapping, editor defaults, dan editor WO single approval.
- Perbaikan lama dalam slice diperiksa kembali: picker kategori, gating publish/amend, retry settings, alasan berdasarkan slug, dan fallback pesan unmapped.

OWASP block:

- Idempotency: not found — retry payload sama mempertahankan key; perubahan payload, sukses, dan buka ulang memperbaruinya. Tes lifecycle dan exact submit/approve calls tersedia.
- Race conditions: found — F1 pada pemulihan editor setelah konflik. `expected_version`, pemblokiran konflik, dan penjagaan respons reload setelah unmount diperiksa.
- N+1: not found — skenario banyak charge/item tidak menambah request dari loop render. Settings memakai satu query; exact call assertion tersedia.
- A01 Access control / API1 / API5 / API7: not found dalam perubahan slice — gating kategori, publish, amend, dan route permissions diperiksa. Tenant n/a, S09.
- A02 Misconfiguration / API8: n/a — slice tidak mengubah CORS, headers, atau transport.
- A03 Supply chain: n/a — slice tidak mengubah dependensi.
- A04 Cryptography: n/a — slice tidak mengubah penyimpanan token atau kriptografi.
- A05 Injection: not found — alasan print melalui `escapeHtml`; detail dan timeline memakai teks React.
- A06 Insecure design / API6: not found — batas amend dan payload diperiksa; self-publish sesuai AB6 yang diterima.
- A07 Authentication / API2: n/a — plumbing autentikasi tidak berubah.
- A08 Data integrity: not found dalam slice — key dan versi diteruskan; status, nomor PO, serta actor tidak ditetapkan frontend.
- A09 Logging and alerting: n/a — slice tidak menambah logging atau alerting.
- A10 Exceptional conditions: found — F1; retry settings dan pemetaan error slug tetap tersedia.
- API3 Object properties: not found — DTO berasal dari shared; enam response fields diparse; converter tidak mengirim field bantuan form.
- API4 Resource consumption: not found pada tambahan — query settings tunggal; array form dibatasi; tidak ada fan-out baru per baris.
- API9 Inventory: not found dalam pemakaian endpoint — path/method settings, submit, approve, dan amend cocok dengan route merged. Postman termasuk T16, di luar scope.
- API10 Third-party APIs: n/a — slice tidak menambah konsumsi API pihak ketiga.

Limitations: Review statis; tanpa git, tes, gate, browser, atau perubahan file. Identitas commit mengikuti input author; kecocokan 20 blob diverifikasi terhadap saved diff. Backend transaction, seluruh route tests 401/403, serta slice lain tidak diaudit ulang. `RTK.md` dan security FE bertanggal 2026-10-29 tidak tersedia; record FE 2026-10-28 dibaca. Approval berlaku untuk slice w6b, bukan kesiapan seluruh branch atau release.
## Dispositions (author, checked against the code at 2b5da2cb; both fixed in `ba1eb8fc`)

Verdict APPROVED, no high or medium finding. Both low findings are accepted and fixed.

- F1 (low, FF06, FU04) — **accepted, confirmed, fixed.** `po-editor.tsx` calls `markIncomplete` when the server list is not empty
  and now calls `setIncompleteNotes([])` when it is empty, so a reload that brings a complete PO clears the notes. Tests first, in
  `po-editor.wo-single-approval.test.tsx`: "a missing → complete transition removes the form messages" failed (the `<li>` stayed),
  then passed; "a missing → still missing" keeps only the remaining message.
  Correction (fix-only round, 2026-11-02): an earlier version of this disposition said the user-fixes-the-choice path needed no
  separate clearing because "saving rebuilds the notes from the server answer". That was wrong: the save success path calls the
  notification and `onSaved` and never touches the notes. The fix-only reviewer found it (record
  `2026-11-02-wo-single-approval-code-branch-fix-r2.md`, F1); the notes are now derived at render, see that record.
- F2 (low, FA05) — **accepted, confirmed, fixed.** `po-form-payload.ts`, `po-charges-editor.tsx`, and `po-editor.tsx` import
  `@/features/purchase/po/po-flags` and `@/features/purchase/po/po-incomplete` instead of `../../`. The nine other `../../` imports
  of the same folder already existed on `main` and are outside this branch's diff; they are not changed (surgical change).
