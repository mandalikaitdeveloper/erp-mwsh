# DESIGN+PLAN review r1 — so-upload-review

Reviewed SHA: 9305f049de · Reviewer: codex:gpt-6-luna, effort medium (cli, read-only, CODEX_HOME=~/.codex) · Slices: s1 backend, s2 UI/contract, s3 plan · Verdict: REVISE (all slices)

## Slice s1

```text
Verdict: REVISE  
Summary: **[Certain]** T10’s stated replay behavior conflicts with the current hash: the approve payload is not hashed, so changing `extreme_confirmed_count` with the same key can replay success. The rest of the reviewed status and lock approach is consistent with the source, but the plan should fix that contract before implementation.

Findings:
- id: F1
  severity: high
  rule: S11
  path: docs/plans/2026-12-28-so-upload-review.md:75
  evidence: T10 requires “replay with another count → 409 `IDEMPOTENCY_CONFLICT`,” but `decision.service.ts` builds `requestHashOf(slug, kind, actor)` from only `slug`, `action`, and `actor_id` (lines 48–49). The existing replay check compares this hash after matching the idempotency key (lines 85–88). A second approve using the same key and actor but a different `extreme_confirmed_count` therefore has the same hash and replays the earlier result instead of returning 409.
  fix: Specify that `requestHashOf` includes `extreme_confirmed_count` for approve requests, and add a replay test that reuses the key with a different count and expects `IDEMPOTENCY_CONFLICT`.

Coverage: Saved diff sections reviewed: README Revision 2026-12-28, BR28–BR32, AC41–AC49, AB10–AB12, clarifications; `api.md` and `flow.md` revision sections; plan T4, T7, T9, T10, N1–N3. Opened `AGENTS.md` (skim), `docs/ai-development-flow.md` (skim), backend rules, `stock-opname.shared.ts:100–200`, `count.service.ts:180–360`, `decision.service.ts:1–130`, `stock-opname.schema.ts:1–100, 90–220`, and searched for `stockRequestHash`.

Limitations: The requested `apps/api/src/lib/stock-ledger.ts` does not exist; the hash helper is in `apps/api/src/lib/stock-lock.ts`. I did not inspect existing tests or readers outside the module, and I did not run tests or gates.
```

## Slice s2

```text
Verdict: REVISE  
Summary: [Certain] Kontrak preview tidak mencakup nomor baris yang diwajibkan UI dan AC41, padahal implementasi saat ini membuangnya. [Likely] Pagination yang direncanakan juga belum menjamin daftar ekstrem lengkap jika jumlahnya melebihi batas cache halaman.

Findings:
- id: F1
  severity: medium
  rule: FT02
  path: docs/modules/warehouse/stock-opname/ui.md:308
  evidence: Elemen tabel mensyaratkan `valid[].line`, dan AC41 mengharapkan baris CSV 2 dan 3. Namun api.md hanya menyebut penambahan `name`, `system_qty`, `difference`, dan `is_extreme`; T8 juga hanya merencanakan penambahan empat field tersebut. Implementasi saat ini membentuk valid row sebagai `{ line_id, sku, counted_qty }` di `count.service.ts:314`, sehingga nomor baris hilang.
  fix: Tambahkan `line` ke kontrak preview ITEM dan LEGACY, sertakan nilainya dalam T8, lalu pastikan AC41 menguji field dan nomor baris tersebut.

- id: F2
  severity: medium
  rule: FA06
  path: apps/web/src/features/warehouse/stock-opname/stock-opname.queries.ts:16
  evidence: Query infinite items membatasi cache menjadi 10 halaman (`maxPages` di baris 42). Desain meminta semua item ekstrem dimuat sebelum checkbox aktif, dengan 100 item per halaman. Jika hasil ekstrem melebihi 1.000 item, pemuatan halaman berikutnya mengeluarkan halaman awal dari cache, sehingga UI tidak lagi memiliki semua item untuk ditampilkan atau dihitung.
  fix: Rancang query daftar ekstrem yang mempertahankan semua halaman sampai daftar selesai dimuat, atau tetapkan dan tegakkan batas jumlah item yang menjamin seluruh hasil muat dalam 10 halaman.

Coverage: Saved diff seluruhnya; AGENTS.md; docs/ai-development-flow.md §7; frontend rule catalog; docs/DESIGN.md bagian DS-B01 dan DS-M; count.service.ts:270–330; plan.service.ts:160–240; upload-dialog.tsx; dialogs.tsx; item-table.tsx; stock-opname.queries.ts; use.stock-opname.ts bagian mutasi dan invalidasi.
Limitations: Tidak menjalankan tes atau gate sesuai instruksi. Tidak memeriksa source lain di luar daftar slice; penilaian kontrak mengacu pada dokumen delta dan source yang dibuka.
```

## Slice s3

```text
Verdict: REVISE  
Summary: [Certain] Struktur plan, ownership, dan urutan contract sebelum BE/FE sesuai aturan. Satu verifikasi belum menyebut pengujian gagal yang membuktikan perilaku pencarian AC42.

Findings:
- id: F1
  severity: medium
  rule: Verification
  path: docs/plans/2026-12-28-so-upload-review.md:20
  evidence: T14 mencantumkan AC42, tetapi Verification hanya meminta UI test yang “assert headers and values”. Itu tidak menetapkan pengujian yang gagal saat pencarian hanya menampilkan baris cocok atau saat “Terapkan” tidak menyimpan kedua baris valid.
  fix: Sebutkan pengujian gagal untuk pencarian SKU yang menyisakan baris cocok dan untuk penerapan yang tetap menyimpan semua baris valid.

Coverage: AGENTS.md (bagian awal); docs/ai-development-flow.md §7; saved diff baris 1–150; seluruh docs/plans/2026-12-28-so-upload-review.md; .agents/skills/feature-plan/SKILL.md bagian awal hingga Task rules; .agents/skills/feature-plan/references/plan-checks.md; apps/api/package.json; apps/web/package.json; apps/web/vitest.logic.config.ts; apps/web/vitest.ui.config.ts.

Limitations: Saya tidak memeriksa implementasi atau test yang dirujuk di plan; pemeriksaan dibatasi pada sumber yang diminta untuk slice s3.
```

## Dispositions (fix commit c00dba11a0)

- s1 F1 (high, S11): accepted. `decision/decision.service.ts:48-49` hashes only slug, action, actor. Plan T10 and N3 and api.md now require `requestHashOf` to add `extreme_confirmed_count` for approve; T10 keeps the replay test (409 `IDEMPOTENCY_CONFLICT`). Reviewer note: the hash helper lives in `apps/api/src/lib/stock-lock.ts`, not `stock-ledger.ts` (spec error, no doc change).
- s2 F1 (medium, FT02): accepted. Preview valid rows add `line` (api.md, plan N1, T8, AC41 test).
- s2 F2 (medium, FA06): accepted. `stock-opname.queries.ts:42` sets `maxPages` 10. Plan T13 and N4, ui.md: the extreme list gets its own query without a page cap.
- s3 F1 (medium): accepted. T14 Verification names the failing UI tests for the search and for "Terapkan" after a search.

Candidate lessons: none new (S11 hash scope is covered by existing S11 rules).
