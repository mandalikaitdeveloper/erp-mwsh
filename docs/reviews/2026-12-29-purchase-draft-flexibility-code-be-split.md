# CODE review: purchase draft flexibility, track be-split

- Plan: `docs/plans/2026-12-29-purchase-draft-flexibility.md` (tasks T32, T33, T34)
- Track branch: `feature/purchase-draft-flexibility-be-split`, base `d98af10130` (Fork SHA)
- Builder: claude:sonnet (Orca workers). Reviewer: codex gpt-6-luna, effort high, `codex exec -s read-only`, a new session per slice
- Result: **APPROVED** at `848dc5c6cd` (round 3)

| Round | Reviewed commit | Slices | Verdict | Findings |
|---|---|---|---|---|
| 1 | `b6d4f7fb79` | bp1-s1, bp1-s2 | REVISE | bp1-s1-F1 medium: assertSaveRules threw the first blocker only (BR20) |
| 2 | `8b2ad5be57` | bp2-s1 (delta) | REVISE | bp2-s1-F1 medium: first refusal per draft only; two indistinguishable ONE_ACTIVE_PO_PER_MONTH rows |
| 3 | `848dc5c6cd` | bp3-s1 (delta) | APPROVED | bp3-s1-F1 low listed as an observation with no fix (the PO date refusal stays a field error) |

bp1-s1-F1 and bp2-s1-F1 were fixed in `8b2ad5be57` and `848dc5c6cd`: every refusal of every result draft is collected sequentially; ONE_ACTIVE_PO_PER_MONTH stays one row with details { message } (ARC contract, the first message wins). The PO date rule stays the existing field error on po_date, so one draft cannot carry two blocker rows today.

## Reviewer output (verbatim)

### bp1-s1

```text
Verdict: REVISE  
Summary: **[Certain]** Pemeriksaan aturan penyimpanan berhenti pada sebab pertama. Ini melanggar BR20 ketika lebih dari satu hasil split memicu blocker.

Findings:
- id: bp1-s1-F1
  severity: medium
  rule: BR20
  path: apps/api/src/modules/application/purchase/po/split/split.service.ts:303
  evidence: `assertSaveRules` memeriksa draft satu per satu, lalu langsung melempar blocker pertama pada baris 306. Contohnya, bila origin dan satu draft baru masing-masing gagal aturan simpan, respons hanya memuat kegagalan draft pertama. `api.md:206` menetapkan `details.blockers` memuat semua sebab sekaligus.
  fix: Kumpulkan blocker dari semua hasil split sebelum melempar `PO_ACTION_BLOCKED`; pertahankan pemeriksaan berurutan dalam transaksi. Tambahkan tes dengan dua hasil yang masing-masing gagal aturan simpan dan pastikan keduanya ada dalam respons.

Coverage: Diff slice dan berkas yang berubah untuk T32–T34; plan Change brief dan T32–T34; README BR11, BR13, BR19–BR20; api.md; flow.md urutan lock; security evidence; service, route, controller, schema, serta tes service dan race. Pemeriksaan mencakup split quantity dan precision, Priority, salinan header dan recompute, history dan unit events, idempotency, WO sum guard, serta bounded loop. Tidak menjalankan test atau gate sesuai instruksi.

Limitations: Tidak menjalankan test atau gate. Tidak memverifikasi klaim hasil test dalam security evidence secara independen.
```

### bp1-s2

```text
Verdict: APPROVED  
Summary: Kode rute, controller, mount, dan tes yang diperiksa sesuai kontrak serta batasan modul. Tidak ada temuan terbuka.

Findings: -

Coverage: Saya memeriksa diff slice ini, rute dan urutan mount, validasi serta izin, controller dan activity log, tes 401/403, AB2, AC18, batas request, race dan replay, serta security evidence terhadap dokumen modul dan plan.  
Limitations: Saya tidak menjalankan tes atau gate sesuai instruksi.
```

### bp2-s1

```text
Verdict: REVISE  
Summary: [Certain] Per-draft collection closes the reported case, but BR20 still misses additional save-rule causes within the same draft. AC29 also now returns indistinguishable duplicate blocker rows despite the ARC decision specifying one row for this cause.

Findings:
- id: bp2-s1-F1
  severity: medium
  rule: BR20
  path: apps/api/src/modules/application/purchase/po/split/split.service.ts:294
  evidence: `checkSaveRules` returns an array, but `assertSaveRules` destructures only `[first]`. A draft that fails both S4-1 and the PO date rule contributes only one blocker, contrary to BR20’s requirement to show all causes at once. AC29’s two rows also share `ONE_ACTIVE_PO_PER_MONTH`, the same action, and the same `{ message }` details; there is no draft identity to distinguish them, while the ARC decision specifies one row with `{ message }` for this cause.
  fix: Collect every refusal returned by `checkSaveRules` for every resulting draft. Keep one `ONE_ACTIVE_PO_PER_MONTH` row if that is the ARC contract; revise the test so it proves both drafts’ failures are represented without duplicating an indistinguishable row.

Earlier findings: bp1-s1-F1: open — the change gathers only the first refusal per draft, so a draft with multiple failing save rules still omits causes required by BR20.
```

### bp3-s1

```text
Verdict: APPROVED
Summary: [Certain] The delta closes bp2-s1-F1 under the ARC one-row contract. `assertSaveRules` checks each draft, deduplicates the blocker cause, and keeps the first refusal’s message.

Findings:
- id: bp3-s1-F1
  severity: low
  rule: BR20
  path: apps/api/src/modules/application/purchase/po/split/split.service.ts:306
  evidence: `checkSaveRules` checks the PO date first and throws its existing field error; for S4-1 it returns one blocker with `{ message }`. The revised AC29 and BR20 assertions require one blocker row and fail against the prior two-row behavior. No unrelated assertion was lost.
  fix: -

Earlier findings: [bp2-s1-F1: closed — the duplicate ONE_ACTIVE_PO_PER_MONTH rows are collapsed to the ARC-required single row.]
```
