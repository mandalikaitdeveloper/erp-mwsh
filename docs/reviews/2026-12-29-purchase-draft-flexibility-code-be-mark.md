# CODE review: purchase draft flexibility, track be-mark

- Plan: `docs/plans/2026-12-29-purchase-draft-flexibility.md` (tasks T39, T40)
- Track branch: `feature/purchase-draft-flexibility-be-mark`, base `d98af10130` (Fork SHA)
- Builder: claude:sonnet (Orca workers). Reviewer: codex gpt-6-luna, effort high, `codex exec -s read-only`, a new session per slice
- Result: **APPROVED** at `da3457be74` (round 2)

| Round | Reviewed commit | Slices | Verdict | Findings |
|---|---|---|---|---|
| 1 | `5a0eb69014` | mk1-s1 | REVISE | mk1-s1-F1 low: the 24-entry cap test passed without the cap |
| 2 | `da3457be74` | mk2-s1 (delta) | APPROVED | – |

mk1-s1-F1 was fixed in `da3457be74`: 26 eligible months, exactly the newest 24, oldest first; the test fails without the cap.

## Reviewer output (verbatim)

### mk1-s1

```text
Verdict: REVISE  
Summary: [Certain] Query dan mapper mengikuti aturan BR25–BR26 yang diperiksa. Tes cap 24 entri belum menguji batas tersebut, jadi perubahan itu belum punya verifikasi yang diminta.

Findings:
- id: mk1-s1-F1
  severity: low
  rule: -
  path: apps/api/src/test/forecast/rm/rm-open-po.unbought.test.ts:185
  evidence: Tes berjudul “at most 24 entries” hanya membuat dua WO yang memenuhi syarat, lalu memeriksa panjang hasil `<= 24`. Tes itu tetap lolos jika batas 24 entri dihapus dari implementasi.
  fix: Buat lebih dari 24 WO yang memenuhi syarat dalam window, lalu pastikan hasil berisi 24 entri terbaru dengan urutan tertua lebih dulu.

Coverage: Saya memeriksa diff untuk lima berkas kode dan tes slice, BR25–BR26, task T39–T40, batas window, query satu statement, field mapper, tes AC39–AC46, serta isi security evidence.
Limitations: Saya tidak menjalankan tes atau gate sesuai instruksi.
```

### mk2-s1

```text
Verdict: APPROVED
Summary: [Certain] The new test seeds 26 eligible months and requires exactly the newest 24 in oldest-first order. Removing the cap would return 26 entries and fail the assertions; the prior outside-window and ordering checks remain.

Findings:
- none

Earlier findings: [mk1-s1-F1: closed — the two-WO fixture and weak length check were replaced by a 26-WO cap assertion.]
```

