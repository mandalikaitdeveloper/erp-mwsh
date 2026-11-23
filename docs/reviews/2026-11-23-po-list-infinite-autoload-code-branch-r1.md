# CODE review r1 — bugfix/po-list-infinite-autoload

- Reviewed commit: b5a01506d (base 5aa776b0c)
- Reviewer: Codex CLI 0.169.0, model gpt-6-luna, effort medium (user choice at the Plan stop, 2026-11-23), `codex exec -s read-only`
- Plans: docs/plans/2026-11-23-po-list-infinite-autoload.md, docs/plans/2026-11-23-po-form-defaults.md
- Slices (≤10 files each): A table core, B PO list, C URL state, D PO form, E apps/api chore

| Slice | Verdict | Findings |
|---|---|---|
| A | REVISE | F1 medium |
| B | APPROVED | none |
| C | APPROVED | none |
| D | APPROVED | none |
| E | APPROVED | none |

## Findings and dispositions

- A-F1 (medium, repeated calls): `apps/web/src/components/ui/table/use-load-more-sentinel.ts:28` calls `onLoadMore`
  for every intersecting entry with no in-flight latch; a sentinel that leaves and re-enters before
  `isFetchingNextPage` renders true can call `fetchNextPage` twice (the second call cancels and restarts the
  first, default `cancelRefetch`). **Accepted.** Fix: a ref latch that allows one call per intersection until the
  sentinel leaves or the observer is created again; a test fires several intersecting callbacks before a rerender.

## Candidate lessons

- A hook that triggers a fetch from a browser observer needs its own in-flight latch; React state arrives one
  render late (to confirm with the fix).

## Raw replies

### Slice A

Verdict: REVISE  
Summary: [Certain] Slice A adds the in-table load status and observer, but the observer can call `onLoadMore` repeatedly during one intersection while React has not yet updated `isFetchingNextPage`. The component test checks one callback invocation, so it does not reproduce this repeated-call scenario.

Findings:
- id: F1
  severity: medium
  rule: N+1 / repeated calls
  path: apps/web/src/components/ui/table/use-load-more-sentinel.ts:28
  evidence: The callback invokes `latestOnLoadMore.current()` for every intersecting entry without a local in-flight guard or one-call-per-intersection latch. If the sentinel remains intersecting and multiple observer callbacks arrive before `isFetchingNextPage` rerenders to true, each callback can start another `fetchNextPage`. The current test fires the observer only once.
  fix: Add a ref guard that allows one call until fetching starts or the sentinel exits, and test multiple intersecting callbacks before rerender.

Coverage: Read AGENTS.md, CLAUDE.md, product context, both plan minis, bug report, saved slice diff, all listed changed files, `data-table-grid.tsx`, and `frontend-ui/SKILL.md`. Checked frontend rule catalog, DESIGN.md, frontend code-review and security-review checklists, and testing policy. T1’s initial failing test reproduces missing in-table load UI and observer behavior; pinning test covers reads before writes. Root-cause alignment is supported by the plan and diff. Security section covers the full branch, while this slice adds no auth, transport, or user data handling. Integrity: Idempotency n/a (read-only page loading); race/repeated calls found (F1); N+1 checked—no per-row requests, but repeated `fetchNextPage` calls found (F1). OWASP: A01/API1/API5/API7 n/a; A02/API8 not changed; A03 no dependency changes; A04 n/a; A05 not found in added UI; A06/API6 not found; A07/API2 n/a; A08 no mutation or persisted data; A09 no logging added; A10 no error handling path changed; API3 n/a; API4 repeated page-call risk found (F1); API9 n/a; API10 n/a.  
Limitations: Did not run tests or gates, as instructed. Did not inspect files outside this slice or independently verify the builder’s reported test and browser results.
### Slice B

Verdict: APPROVED  
Summary: **[Certain]** Slice B matches the plan: it removes the page cap, adds load-more status to the list views, and memoizes loaded rows. The listed tests cover those changes; I found no code findings.

Findings:
- None.

Coverage: Read the required repository context, both plan minis, bug report, Slice B diff, all seven changed files, DataTable/load-more references, PO hooks, frontend rule catalog, code-review and security-review checklists, `docs/DESIGN.md`, and `docs/conventions/testing-policy.md`. Checked the documented infinite-list mode and reported all OWASP coverage rows in the security evidence; for this slice, reviewed repeated fetches, observer cleanup, rendering, and the accepted resource-use trade-off from removing `maxPages`.

Limitations: Did not run tests or gates, as requested. The changed test checks row-array stability and query page-cap behavior; it does not independently exercise observer-triggered fetching.
### Slice C

Verdict: APPROVED  
Summary: [Certain] Slice C strips legacy paging keys from the PO list URL while preserving its validated filters and sort defaults. The added tests cover parser behavior and router canonicalization; I found no issue in the reviewed slice.

Findings:
- None.

Coverage: Read AGENTS.md, CLAUDE.md, product context, both plan minis, bug report, saved slice diff, and all seven requested working-tree files (in 150-line increments). Checked reference files `po-list-tabs.ts`, the import redirect, and `QueryPurchaseOrderSchema`; frontend rules FA01–FA09, FT01–FT09, FD01–FD10, FU01–FU10, FS01–FS11, FQ01–FQ07; relevant DESIGN DS-L, DS-F, DS-G, DS-A, DS-W rules; frontend code-review and security-review checklists; and testing policy. The tests exercise parsing old paging keys, direct-load URL cleanup, and both legacy redirects. Integrity: idempotency and race conditions are not applicable to this URL-only slice; repeated or runaway page fetches, observer lifecycle, and render behavior are outside its changed code. OWASP: Idempotency—n/a, no mutations; race conditions—n/a, no shared writes; N+1—not found, no per-row calls or changed service; A01/API1/API5/API7—not found, existing route guards remain and changed middleware uses fixed key names; A02/API8—not found, no security configuration changes; A03—not found, no dependency changes; A04—not found, no cryptographic or token changes; A05—not found, no interpolation, HTML rendering, or SQL changes; A06/API6—not found, this slice only normalizes list URL state; A07/API2—not found, no authentication changes; A08—not found, no mutations or audit paths changed; A09—not found, no logging changes; A10—not found, no error-handling changes; API3—not found, no request bodies or response fields changed; API4—not found, no resource-consuming operation added; API9—not found, no routes added; API10—not found, no third-party API use. DS-xxx rules: no `.tsx` file changed in this slice.

Limitations: Did not run tests or gates, as instructed. Reviewed the saved diff and current working-tree files, not a Git comparison; did not independently verify the reviewed commit’s exact file contents.
### Slice D

Verdict: APPROVED  
Summary: [Certain] Slice D memperbaiki penyebab yang tercatat dalam kedua plan mini. Tes yang ditambahkan memeriksa gejala tiap perubahan dan mempertahankan validasi jumlah serta harga.

Findings:
- Tidak ada.

Coverage: Membaca `AGENTS.md`, `CLAUDE.md`, `docs/product-context.md`, kedua plan mini, bug report, diff tersimpan, seluruh file Slice D, reference files, dan `docs/modules/purchase/simplify/ui.md`. Memeriksa katalog frontend, anti-patterns, pola React, skill form, checklist code review dan security review, `docs/DESIGN.md`, serta testing policy. Tes regresi mencakup default qty/harga, tampilan harga kosong, tanggal WIB, alasan kosong/spasi, dan `setValue` berulang saat supplier belum dipilih. Integritas: idempotency—n/a, perubahan tidak menambah mutasi; race conditions—n/a, perubahan tidak mengubah operasi tulis; N+1/repeated calls—tidak ditemukan pemanggilan API berulang, dan tes memeriksa `setValue` serta rerender. OWASP: A01/API1/API5/API7—n/a, tidak ada perubahan akses, route, atau URL fetch; A02/API8—n/a, tidak ada perubahan konfigurasi; A03—n/a, tidak ada perubahan dependensi; A04/API2/A07—n/a, tidak ada perubahan kredensial atau autentikasi; A05—tidak ditemukan injeksi pada perubahan yang diperiksa; A06/API6—n/a, tidak ada perubahan alur bisnis server; A08—n/a, tidak ada perubahan mutasi atau integritas data server; A09—n/a, tidak ada perubahan logging; A10—tidak ditemukan penanganan error baru yang bermasalah; API3—tidak ditemukan perubahan otoritas properti request; API4—tidak ditemukan tambahan konsumsi sumber daya atau panggilan berulang; API9—n/a, tidak ada perubahan route atau inventaris API; API10—n/a, tidak ada perubahan konsumsi API pihak ketiga. Tidak ada file produksi berubah tanpa tes terkait pada slice ini.

Limitations: Saya tidak menjalankan tes, gate, atau browser, sesuai instruksi. Verifikasi bergantung pada pembacaan kode, tes, diff tersimpan, dan bukti verifikasi yang tercantum dalam bug report.
### Slice E

Verdict: APPROVED  
Summary: [Certain] Diff slice E hanya menghapus empat import yang tidak dipakai; pencarian pada file sasaran tidak menemukan pemakaian simbol tersebut. Tidak ada perubahan perilaku, sehingga skenario pagination dan pemanggilan berulang tidak berlaku untuk slice ini.

Findings:
- Tidak ada.

Coverage:
- File sasaran: ketiga service dibaca; diff berisi penghapusan import saja. `ResponsePurchaseOrderDTO` dipakai di file lain dalam folder approval, tetapi tidak di file sasaran dan tidak dihapus dari sana. `arrivalRoomQty` dan `toQcResultJson` dipakai di file lain, bukan `incoming.service.ts`. `Prisma` tetap dipakai di dua service yang mempertahankan import-nya. Tidak ada perubahan pada stock-opname decision service selain penghapusan import.
- Persyaratan: kedua plan mini, bug report, backend security evidence, backend-code-review checklist, katalog backend, aturan OWASP, dan testing policy diperiksa. Bukti RED/GREEN dan gate yang tertulis di dokumen merupakan laporan builder; tidak dijalankan ulang.
- Idempotency: n/a — tidak ada perubahan endpoint atau efek dokumen.
- Race conditions: n/a — tidak ada perubahan transaksi atau transisi status.
- N+1: n/a — tidak ada perubahan query atau loop.
- A01 Access control / API1 / API5 / API7: not found — tidak ada perubahan route, permission, scope, identity, atau outbound request.
- A02 Misconfiguration / API8: not found — tidak ada perubahan konfigurasi, body limit, CORS, atau route.
- A03 Supply chain: n/a — tidak ada perubahan dependency.
- A04 Cryptography: n/a — tidak ada perubahan secret, token, password, atau kriptografi.
- A05 Injection: not found — tidak ada perubahan SQL, input, sort, log, atau rendering.
- A06 Insecure design / API6: not found — tidak ada perubahan alur bisnis atau kontrol penyalahgunaan.
- A07 Authentication / API2: n/a — tidak ada perubahan autentikasi atau rate limit.
- A08 Data integrity: not found — tidak ada perubahan mutasi, history, callback, atau job.
- A09 Logging and alerting: n/a — tidak ada perubahan logging atau alerting.
- A10 Exceptional conditions: not found — tidak ada perubahan error handling atau pekerjaan async.
- API3 Object properties: n/a — tidak ada perubahan schema, DTO, atau field response.
- API4 Resource consumption: n/a — tidak ada perubahan batas request, pagination, atau penggunaan resource.
- API9 Inventory: n/a — tidak ada perubahan route atau dokumentasi API.
- API10 Third-party APIs: n/a — tidak ada perubahan konsumsi API pihak ketiga.

Limitations: Tidak menjalankan Git, tes, gate, atau security scan sesuai instruksi. Pemakaian simbol diperiksa pada file sasaran dan area terkait dengan pencarian teks; validasi typecheck tidak dilakukan.
