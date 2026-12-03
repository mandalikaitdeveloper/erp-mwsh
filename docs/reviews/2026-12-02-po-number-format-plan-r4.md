# PLAN review r4 — po-number-format

- Reviewed commit: `a4cae55fe` (delta `c22f27400..a4cae55fe -- docs/plans`)
- Stage: PLAN, round 4 (delta round; previous: [r3](2026-12-02-po-number-format-plan-r3.md))
- Reviewer: Codex CLI 0.172.0 through Orca 1.4.283 (`worker-start`, detached review worktree `po-number-format-review`), model `gpt-6.2-sol`, effort `high`
- Author: Claude Code, `claude-opus-5-5`
- Orca: run `run_58e7ed838c7f`, task `task_244cc9a39608`, dispatch `ctx_05e03f28ac5a`, message `msg_b7cf5cfff074`
- `git status --short` in the feature worktree and in the review worktree: empty before and after the review

## Reviewer reply (verbatim)

```text
Verdict: APPROVED
Summary: [Certain] Keempat temuan ronde 3 sudah ditangani. Dua ketidaktepatan pada peta N9 perlu dirapikan. Keduanya tidak mengubah daftar kode yang mengakhiri status belum pasti.

Findings:
- id: P4-F1
  severity: low
  rule: "-"
  path: docs/plans/2026-12-02-po-number-format.md:151
  evidence: N9 menempatkan pemeriksaan tanggal approve sebelum penghitungan total. approval.service.ts:58 dan :70 menjalankan total lebih dulu. Baris submit di N9 juga melewatkan pemeriksaan tanggal kedua pada jalur approval off sebelum alokasi, sesuai approval.service.ts:226 dan :58–75 serta flow.md:57. Baris amend berhenti pada langkah 7, padahal guard juga dapat menghasilkan PURCHASE_ORDER_NUMBER_TAKEN saat update di langkah 8, sesuai flow.md:81–83 dan amend.service.ts:384–401.
  fix: Selaraskan urutan approve dan submit dengan service. Cantumkan update PO pada baris amend sebagai sumber kedua PURCHASE_ORDER_NUMBER_TAKEN.

- id: P4-F2
  severity: low
  rule: FS12
  path: docs/plans/2026-12-02-po-number-format.md:145
  evidence: Daftar sebelum lookup melewatkan 403 ACT_AS_BLOCKED dari middleware submit dan approve di approval.route.ts:19–21 serta act-as.ts:10–12. N9 juga belum menempatkan IDEMPOTENCY_CONFLICT pada lookup, yang melempar kode tersebut di decision-request.shared.ts:61. ADR 0015 §7 mempertahankan status belum pasti untuk keduanya.
  fix: Catat ACT_AS_BLOCKED sebelum lookup dan IDEMPOTENCY_CONFLICT saat lookup sebagai hasil yang mempertahankan status belum pasti.

Round 3 check:
P3-F1: fixed. T11 merujuk N9, yang memetakan seluruh kode pengakhir status belum pasti ke tahap setelah lookup sebelum build.
P3-F2: fixed. N8 mengirim koreksi ke pemilik service atau hook yang menyimpang dari N9.
P3-F3: fixed. N3 memasang fixture bersufiks pada PO lain dan memeriksa wait pada advisory lock lewat pg_locks sebelum commit.
P3-F4: fixed. T25 menjalankan kedua migrate deploy dan migrate status dari apps/api dengan DATABASE_URL rehearsal.

Coverage: Delta c22f27400..a4cae55fe, disposisi ronde 3, dan tiga baris ledger baru. Saya memeriksa bagian alokasi, publish, amend, dan Lost answer pada flow.md, bagian guard pada data.md, serta ADR 0015 §7. Saya juga memeriksa service, route, validator, middleware, helper replay, guard SQL lama, penanganan 403 pada hook, dan konfigurasi Prisma yang terkait.
Limitations: Pemeriksaan statis atas delta. Tes, gate, dan rehearsal database berada di luar lingkup.
```

## Dispositions (author, `claude:claude-opus-5-5`)

The verdict is `APPROVED` on `a4cae55fe`; the PLAN loop is closed. Two low findings start no round
(`review-loop.md` step 6); both are fixed in the plan approval commit, in note N9 only. They change
no task, no code list that ends the uncertain state, and no rule.

| ID | Severity | Disposition | Evidence and fix |
|---|---|---|---|
| P4-F1 | low | Accepted | Fix: N9 follows the service order of approve (totals before the date check, `approval.service.ts:58`, `:70`) and submit (the second date check before the allocation, `:226`), and names the PO update of the amend (`flow.md` step 8) as the second source of `PURCHASE_ORDER_NUMBER_TAKEN` |
| P4-F2 | low | Accepted | Fix: N9 lists 403 `ACT_AS_BLOCKED` (`approval.route.ts:19-21`) before the lookup and `IDEMPOTENCY_CONFLICT` at the lookup, both as codes that keep the state uncertain |
