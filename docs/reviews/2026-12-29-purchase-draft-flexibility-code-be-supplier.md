# CODE review: purchase draft flexibility, track be-supplier

- Plan: `docs/plans/2026-12-29-purchase-draft-flexibility.md` (tasks T22, T23, T24, T25)
- Track branch: `feature/purchase-draft-flexibility-be-supplier`, base `d98af10130` (Fork SHA)
- Builder: claude:sonnet (Orca workers). Reviewer: codex gpt-6-luna, effort high, `codex exec -s read-only`, a new session per slice
- Result: **APPROVED** at `f710a9f0ea` (round 2)

| Round | Reviewed commit | Slices | Verdict | Findings |
|---|---|---|---|---|
| 1 | `f710a9f0ea` | bs1-s1, bs1-s2 | REVISE | bs1-s2-F1 low: the security scan is recorded on 4192ec1dfa, not on the reviewed commit |
| 2 | `f710a9f0ea` | bs2-s1 (delta) | APPROVED | – |

bs1-s2-F1 was rejected with evidence: the diff 4192ec1dfa..f710a9f0ea changes one line of the evidence file only (the scan output), so the scanned code is the reviewed code. The reviewer closed it in round 2.

## Reviewer output (verbatim)

### bs1-s1

```text
Verdict: APPROVED  
Summary: [Likely] Saya tidak menemukan bug atau pelanggaran terbuka pada jalur supplier change dan line move yang diperiksa.

Findings:
- Tidak ada.

Coverage: `supplier-change.service.ts`; skema `line_slugs`; test move untuk header, Priority, history, WO sum, dan aturan tanggal PO; T22–T23; BR1–BR7, BR12, BR16, BR19, BR22, BR24; AC4, AC5, AC38, AB8; urutan lock di `flow.md`; bukti security track. Tidak menjalankan test atau gate sesuai instruksi.

Limitations: Saya tidak membaca setiap file berubah dalam diff dan tidak menjalankan test atau gate. Review ini terbatas pada fokus yang diminta serta source dan dokumen yang dibuka.
```

### bs1-s2

```text
Verdict: REVISE  
Summary: [Certain] Implementasi rute, pemeriksaan kategori T25, log aktivitas, dan tes rute yang diperiksa sesuai kontrak. Bukti security mencatat pemeriksaan pada commit berbeda dari commit yang direview.

Findings:
- id: bs1-s2-F1
  severity: low
  rule: -
  path: docs/reviews/2026-12-29-purchase-draft-flexibility-be-supplier-security.md:82
  evidence: Bukti menyebut security scan lulus pada commit `4192ec1dfa`, sedangkan commit review adalah `f710a9f0ea`. Dokumen tidak menunjukkan hasil scan untuk commit yang sedang direview.
  fix: Jalankan dan catat security scan pada `f710a9f0ea`, atau tambahkan bukti bahwa rentang perubahan setelah `4192ec1dfa` tidak mengubah cakupan security.

Coverage: Rute dan mount PO; controller; pemeriksaan kategori supplier dan target pada service; tes route untuk 401/403, AB2, AB3, AC9, AC30, act-as, log/replay, serta kasus T25; kesesuaian activity log dengan api.md; bukti OWASP dan plan brief.  
Limitations: Tidak menjalankan tes atau gate sesuai instruksi. Pemeriksaan ini tidak memvalidasi hasil security scan karena bukti yang tercantum terikat pada commit lain.
```

### bs2-s1

```text
Verdict: APPROVED
Summary: [Certain] Diff hanya mengubah baris bukti scan. Karena tidak ada perubahan kode, tes, atau berkas lain setelah commit yang dipindai, penolakan builder valid.

Findings:
- none

Earlier findings: [bs1-s2-F1: closed — diff hanya menambahkan hasil scan; kode yang dipindai sama dengan kode pada commit yang ditinjau]
```
