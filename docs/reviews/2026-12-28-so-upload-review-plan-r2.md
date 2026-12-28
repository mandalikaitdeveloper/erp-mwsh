# DESIGN+PLAN review r2 (delta) — so-upload-review

Reviewed SHA: 245812c5e0 · Reviewer: codex:gpt-6-luna, effort medium (cli, read-only) · Verdicts: s1 REVISE, s2 APPROVED, s3 APPROVED

## Slice s1

```text
Verdict: REVISE  
Summary: [Certain] Perbaikan r1 s1 F1 belum diterapkan pada kode: `requestHashOf` masih mengabaikan jumlah konfirmasi. Dokumen delta menyatakan T10 akan menambahnya, tetapi slice yang diminta mencakup kode dan helper hash.

Findings:
- id: F1
  severity: high
  rule: S11
  path: apps/api/src/modules/application/warehouse/stock-opname/decision/decision.service.ts:48
  evidence: `requestHashOf` masih memanggil `stockRequestHash({ slug, action: kind, actor_id: actor.id })`. Nilai `extreme_confirmed_count` tidak masuk hash, sehingga approve dengan kunci dan aktor sama tetapi jumlah berbeda dapat lolos sebagai replay identik.
  fix: Sertakan `extreme_confirmed_count` dalam hash untuk approve, lalu tambahkan replay test dengan kunci sama dan jumlah berbeda yang mengharapkan 409 `IDEMPOTENCY_CONFLICT`.

Coverage: R1 dispositions untuk s1 F1; delta dokumen api.md, ui.md, dan plan T13–T17/N1–N4; `decision.service.ts:40–110`; `stock-lock.ts` helper `stockRequestHash`.  
Limitations: Tidak menjalankan tes atau gate sesuai instruksi. Saya tidak membuka file atau bagian di luar slice backend dan delta terkait.
```

## Slice s2

```text
Verdict: APPROVED  
Summary: [Certain] Kedua temuan s2 ronde pertama sudah diperbaiki dalam delta. Delta juga tidak menambahkan cacat pada bagian yang diperiksa.

Findings:
- Tidak ada.

Coverage: `docs/reviews/2026-12-28-so-upload-review-plan-r1.md` bagian Slice s2 dan Dispositions; delta `/tmp/so-upload-review/review-delta-c00dba11a0` seluruhnya; `apps/api/src/modules/application/warehouse/stock-opname/count/count.service.ts` baris 280–330.

Limitations: Tidak memeriksa implementasi query UI atau menjalankan tes, sesuai batasan review.
```

## Slice s3

```text
Verdict: APPROVED  
Summary: **[Certain]** T14 Verification now names failing UI tests for both search filtering and applying after search. This fixes s3 F1.

Findings:
- None.

Coverage: `docs/plans/2026-12-28-so-upload-review.md`: T14 Verification, lines 88–89; N1–N4, lines 103–113.
Limitations: Delta reviewed only through the plan content available in the requested file. No tests or commands that write to the repository were run.
```

## Dispositions

- s1 F1 (high, S11): rejected as a design finding. The stage is DESIGN+PLAN; no code changes before the start bundle (flow §5 Plan gate). The fix is specified: api.md revision (approve row: "The S11 request hash (`requestHashOf`, today slug + action + actor) adds the new field"), plan T10 ("`requestHashOf` at `decision/decision.service.ts:48-49` adds `extreme_confirmed_count`") with the replay test 409 `IDEMPOTENCY_CONFLICT`, and N3. The reviewer confirms the code still lacks it, which is the expected pre-build state. The CODE branch review checks the implementation.

Result: no open accepted finding; the DESIGN+PLAN loop closes at the Standard cap (2).
