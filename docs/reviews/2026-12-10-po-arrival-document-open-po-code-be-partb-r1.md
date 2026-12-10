# CODE review be part B r1 — po-arrival-document-open-po

- Reviewed commit: 57be34d49 (be track; diff 0953ec24d..57be34d49 -- apps/api, 3 slices)
- Reviewer: Codex CLI `codex exec -s read-only`, model gpt-6-luna, effort medium; git status clean before and after

## Slice beb-s1

Verdict: REVISE
Summary: [Certain] Ada satu temuan medium: helper di `src/lib` memuat query dan aturan domain tujuan gudang, sehingga melanggar A08. Validasi tujuan, kedua lookup, idempotensi, race, dan paired FG reads sudah saya periksa.

Findings:
- id: F1
  severity: medium
  rule: A08
  path: apps/api/src/lib/warehouse-destination.ts:19
  evidence: `listDestinationWarehouseOptions` meng-query tabel `warehouse`, menerapkan aturan BR12–BR14, dan mengembalikan DTO khusus purchase tracking. A08 menetapkan `src/lib` untuk helper business-agnostic; aturan domain harus berada di service.
  fix: Pindahkan query dan pemetaan DTO ke layer service/fitur. Pertahankan di `src/lib` hanya fungsi generik yang menerima nilai dan mengembalikan nilai.

Coverage: Saya membaca AGENTS.md, katalog rules dan OWASP, checklist dalam skill backend code review dan security review, diff slice, modul docs, plan, security evidence, lookup routes dan tests, validasi arrival dan receive, paired FG reads, serta destination dan idempotency tests. Saya memeriksa requirePerm pada kedua lookup, validasi role/type/deleted dan pasangan FG, A7, hash destination, pola race dan N+1.
Limitations: Tes, gates, dan security scan tidak dijalankan sesuai instruksi. [Likely] Pemeriksaan berfokus pada perubahan slice dan konteks yang mendukungnya; saya tidak memverifikasi runtime atau database.
## Slice beb-s2

Verdict: REVISE  
Summary: [Certain] The DIRECT receive posts stock without taking the destination warehouse share lock required by the ledger’s lock order. The review was read-only; no tests or gates were run.

Findings:
- id: F1
  severity: medium
  rule: D14
  path: apps/api/src/modules/application/qc/incoming/incoming.service.ts:988
  evidence: For DIRECT receipts, `if (!destinations && ...)` skips `lockStockWarehouse`; the subsequent `postStockEntries` at line 1016 still posts to destination warehouses. Scenario: a DIRECT receipt and a warehouse stock-role change run concurrently; because the receive holds no warehouse share lock, both can pass their checks and commit, contrary to the ledger’s documented serialization guarantee.
  fix: Lock each distinct DIRECT destination warehouse in sorted ID order before `postStockEntries`, and validate its role inside the transaction. Keep the existing QC warehouse lock for the legacy flow.

Coverage: Read AGENTS.md, backend rules and OWASP catalog, backend review and security review skills, the security evidence, module data/API/flow and README requirements, plan tasks, the full changed-file list, and the relevant DIRECT receive, count, decision, correction, issue, handover, ledger, route, and test code. Checked posting entities and conditions, idempotency hashes and destination tests, REJECT follow-ups, legacy COUNT behavior, activity logging, route permissions, and lock usage.  
Limitations: Did not run tests or gates, as requested. The required review checklists were not found at the initially assumed `references/checklist.md` paths; I used the available skill procedures and catalogs.
## Slice beb-s3

Verdict: REVISE
Summary: [Certain] Commit cocok dengan `57be34d49`. Tes AC38 menutupi kondisi ketika nilai “Di QC” tidak dikembalikan; temuan ini perlu diperbaiki sebelum disetujui.

Findings:
- id: F1
  severity: medium
  rule: T01
  path: apps/api/src/test/forecast/rm/rm-open-po.direct.test.ts:69
  evidence: `expect(rm.in_qc_quantity ?? 0).toBe(0)` membuat `undefined` lolos sebagai nol. Jadi, jika kontrak atau query menghilangkan nilai “Di QC”, tes tetap lulus meski Then AC38 mensyaratkan nilai 0.
  fix: Tegaskan hasil aktual bernilai 0 tanpa fallback, atau tegaskan `in_qc_quantity` ada dan bernilai 0.

Coverage: Membaca `AGENTS.md`, rule catalog backend, OWASP mapping, checklist CODE dan security, seluruh diff slice yang relevan, README AC38/BR20/BR21, rencana T30/T32–T34, security evidence, migration SQL, tes migrasi, tes forecast, serta fixture COUNT lama dan fixture DIRECT. Memeriksa idempotensi, race, N+1, enum, kolom, CHECK, dan FK.
Limitations: Tidak menjalankan tes atau gate sesuai instruksi. Tidak menilai hasil runtime migrasi maupun nilai AC38 melalui eksekusi.
## Dispositions

- beb-s1 F1 (A08): accepted — the list query moves to qc/internal/destination-warehouse.shared.ts; src/lib keeps the pure kind helper.
- beb-s2 F1 (D14): accepted — lock each DIRECT destination warehouse (sorted ids) and check its role inside the transaction before posting.
- beb-s3 F1 (T01): accepted — assert in_qc_quantity is present and 0, no fallback.
- Batched with security part B BE-B-01 (internal Error, E04) and BE-B-02 (active paired FG, BR13).
