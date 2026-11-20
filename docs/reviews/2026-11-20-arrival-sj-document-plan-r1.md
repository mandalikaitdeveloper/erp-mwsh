# PLAN review r1 — arrival-sj-document

Reviewed commit: 9c67413e7fe2b4245e32f880206de92051ce7384
Reviewer: Codex CLI 0.170.0, model gpt-6-luna, effort high, `codex exec -s read-only`
Author: claude:fable
Target: `docs/plans/2026-11-20-arrival-sj-document.md` with `docs/modules/qc/arrival-sj-document/`

## Reply

Verdict: REVISE  
Summary: [Certain] Plan punya celah pada fixture, pembagian task, dan verifikasi keamanan serta N+1.  

Findings:
- id: F1
  severity: medium
  rule: -
  path: docs/plans/2026-11-20-arrival-sj-document.md:75
  evidence: N3 menyebut `createInput` menyediakan PDF default dan fixture mem-mock S3. [incoming.fixture.ts](/Users/mikaeladityan/orca/workspaces/erp-flamboyan/fix-Purcahse-QC/apps/api/src/test/qc/incoming/incoming.fixture.ts:113) hanya membentuk payload tanpa file; file itu juga tidak memasang `spyOn` untuk S3.
  fix: Nyatakan sebagai perubahan T8: tambahkan file default ke fixture dan mock `putObject` serta `deleteObject`. Koreksi N3 agar tidak menyatakan perilaku itu sudah ada.

- id: F2
  severity: medium
  rule: feature-plan Task rules §1
  path: docs/plans/2026-11-20-arrival-sj-document.md:47
  evidence: T7 berlabel `service`, tetapi mencakup schema, controller, route, dan route test selain service. Skill mensyaratkan satu task per layer; T8 dan T9 juga memisahkan service dari endpoint.
  fix: Pisahkan T7 menjadi task service dan endpoint, atau susun ulang agar setiap task punya satu layer dan satu commit.

- id: F3
  severity: medium
  rule: feature-plan Ownership rules
  path: docs/plans/2026-11-20-arrival-sj-document.md:108
  evidence: Track `contract` boleh menulis `apps/web/src/test/qc/qc.fixtures.ts` untuk lock. Track `fe` juga boleh menulis folder `apps/web/src/test/qc/`, termasuk fixture itu setelah lock. Skill melarang dua track berbagi file.
  fix: Hapus fixture dari cakupan tulis `fe`, atau tetapkan satu track sebagai pemilik file itu sepanjang perubahan.

- id: F4
  severity: medium
  rule: S02, S11
  path: docs/plans/2026-11-20-arrival-sj-document.md:47
  evidence: T7 mengubah route upload dokumen, tetapi Rules dan Verification tidak memeriksa activity log atau replay idempotensi upload. N3 menyebut attachment service sudah memakai idempotency key; aturan perubahan tetap perlu memastikan perilaku itu bertahan. T9 juga mengubah handler create tanpa S02 atau pemeriksaan activity log eksplisit.
  fix: Tambahkan S02 dan S11 pada task terkait. Nyatakan pemeriksaan activity log, replay, konflik payload, dan parallel replay pada Verification, atau rujuk test yang sudah mencakupnya.

- id: F5
  severity: low
  rule: T09
  path: docs/plans/2026-11-20-arrival-sj-document.md:47
  evidence: T7 mengubah attachment service dan DTO detail (`api.md:12`), tetapi task tidak mencatat pemeriksaan query detail/list terhadap N+1 atau gap pemeriksaan manual.
  fix: Tambahkan pemeriksaan query batch/no query per row ke Verification, atau catat hasil pemeriksaan manual pada ledger.

Coverage:

- Files: AGENTS.md, CLAUDE.md, `docs/product-context.md`, lima module docs, plan penuh, DESIGN review r4, feature-plan skill, workflow §5/§6.2/§6.3/§7, discovery §5, testing policy, backend/frontend rule catalogs, review/auth/security skill checklists, OWASP report block.
- Sumber: `incoming.fixture.ts:1-150`, `qc-flow.fixture.ts:1-56`, `qc.shared.ts:250-270`, `qc.fixtures.ts:1-176`, `qc-mutation.ts:1-76`, kedua Vitest config, `apps/api/package.json:1-73`.
- Integrity:
  - Idempotency: ditemukan gap F4 pada upload attachment; create utama mencantumkan S11 dan AB1.
  - Race conditions: tidak ditemukan gap; AB3–AB4 menetapkan hasil paralel dan lock bersama.
  - N+1: gap pencatatan review manual, F5.
- OWASP:
  - A01 Access control / API1 / API5 / API7: tidak ditemukan gap pada rencana; T9 mencakup 401/403 dan scope. Tidak ada URL dari pengguna.
  - A02 Misconfiguration / API8: tidak ditemukan gap; batas body tercantum.
  - A03 Supply chain: n/a — tidak ada perubahan dependency.
  - A04 Cryptography: n/a — tidak ada perubahan auth atau secret.
  - A05 Injection: tidak ditemukan gap pada rencana; tidak ada SQL dinamis atau HTML render baru.
  - A06 Insecure design / API6: tidak ditemukan gap pada aturan bisnis; AB1–AB6 tercakup.
  - A07 Authentication / API2: tidak ditemukan gap pada scope auth; route create menguji 401.
  - A08 Data integrity: ditemukan gap verifikasi activity log pada F4; invariant delete memakai lock dan constraint.
  - A09 Logging and alerting: ditemukan gap verifikasi activity log pada F4; module docs menyebut audit event.
  - A10 Exceptional conditions: tidak ditemukan gap pada rencana; error codes dan kegagalan storage tercakup.
  - API3 Object properties: tidak ditemukan gap; kontrak memakai `@erp/shared`.
  - API4 Resource consumption: tidak ditemukan gap; file, total size, count, dan `bodyLimit` tercantum.
  - API9 Inventory: tidak ditemukan gap; endpoint terdampak ada di API docs dan Postman masuk T18.
  - API10 Third-party APIs: n/a — tidak ada API pihak ketiga baru.

Limitations: Tidak menjalankan tes atau gate sesuai instruksi. Tidak menjalankan Git, jadi kecocokan isi workspace dengan commit `9c67413e7fe2b4245e32f880206de92051ce7384` tidak dapat diverifikasi.

## Dispositions

- F1: accepted. N3 now states the present fixture and names the fixture change as T8 work.
- F2: accepted. T7 is the attachment service; the new T24 is the attachment endpoint. T8 depends
  on T24.
- F3: accepted. `contract` is the only writer of `apps/web/src/test/qc/qc.fixtures.ts`; `fe` has
  it under "Must not write" (N1b).
- F4: accepted. T7 has S11 and T08 with the replay cases; T24 and T9 assert the activity log;
  T8 names the replay, conflict, and parallel cases.
- F5: accepted (low). T7 names the N+1 check and its ledger record.

Business rules touched: none.

## Candidate lessons

- L206: a plan note states the present code and the planned change apart (F1).
- F2 and F3 are covered by `feature-plan` Task rule 1 and the Ownership rules; the author
  skipped the checklist line "No two tracks list the same path" for a file inside a folder row.
  L207: check ownership per file, also inside a folder row.
