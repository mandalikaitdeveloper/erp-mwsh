# CODE review: purchase draft flexibility, track fe-supplier

- Plan: `docs/plans/2026-12-29-purchase-draft-flexibility.md` (tasks T42, T43)
- Track branch: `feature/purchase-draft-flexibility-fe-supplier`, base `d98af10130` (Fork SHA)
- Builder: claude:sonnet (Orca workers). Reviewer: codex gpt-6-luna, effort high, `codex exec -s read-only`, a new session per slice
- Result: **APPROVED** at `d0dd3e3090` (round 2)

| Round | Reviewed commit | Slices | Verdict | Findings |
|---|---|---|---|---|
| 1 | `a87a356532` | fsu1-s1 | REVISE | fsu1-s1-F1 medium: total_before formatted with the after currency; fsu1-s1-F2 low: no fixture with a changed currency or category |
| 2 | `d0dd3e3090` | fsu2-s1 (delta) | APPROVED | – |

Both findings were fixed in `d0dd3e3090`: the origin row formats total_before with the origin draft currency (the preview contract has no currency_before; orchestrator decision), and the Currency and Kategori rows show "before → after" only when they differ. The local Batal stays until the shared footer takes it at integration (ARC).

## Reviewer output (verbatim)

### fsu1-s1

```text
Verdict: REVISE  
Summary: [Certain] Ringkasan memformat `total_before` dengan mata uang sesudah perubahan. Saat supplier baru memakai mata uang berbeda, angka sebelum dan sesudah tampil dengan label mata uang yang sama dan memberi perbandingan keliru.

Findings:
- id: fsu1-s1-F1
  severity: medium
  rule: FD08
  path: apps/web/src/features/purchase/po/supplier-change/components/supplier-change-impact-section.tsx:72
  evidence: `total_before` diformat memakai `draft.currency_after`. Jika draft asal IDR berpindah ke supplier USD, nilai sebelum perubahan tampil sebagai USD.
  fix: Format `total_before` memakai mata uang asal draft, lalu tampilkan mata uang sesudah untuk `total_after`, sesuai kontrak preview.
- id: fsu1-s1-F2
  severity: low
  rule: -
  path: apps/web/src/test/purchase/po/supplier-change/supplier-change-page.test.tsx:120
  evidence: Fixture ringkasan memakai `category_before: "LOCAL"`, `category_after: "LOCAL"`, dan `currency_after: "IDR"`. Tidak ada kasus kategori atau mata uang berubah yang dapat menangkap label mata uang sebelum yang salah.
  fix: Tambahkan kasus UI dengan mata uang sebelum dan sesudah berbeda, lalu pastikan setiap total memakai mata uangnya masing-masing.

Coverage: Saya memeriksa brief review, aturan frontend yang relevan, komponen T42 yang disebut, schema form dan tesnya, tes halaman, security evidence, bagian UI supplier change, serta task T42/T43 dan T16 pada plan. Saya tidak menjalankan tes atau gate.
Limitations: Diff `../fe-supplier.diff` tidak saya baca; review didasarkan pada berkas sumber slice yang disebut dan konteks yang tersedia. Saya tidak dapat memastikan kecocokan semua perubahan dengan batas diff commit.
```

### fsu2-s1

```text
Verdict: APPROVED
Summary: [Certain] Kedua finding tertutup. Origin memakai currency asal untuk total sebelum; target mempertahankan currency-nya, draft baru menampilkan “—”, dan baris Kategori serta Currency menghindari “X → X”.

Findings:
- none

Earlier findings: fsu1-s1-F1: closed — total sebelum memakai `originCurrency` untuk draft asal; fsu1-s1-F2: closed — tes baru mencakup perubahan kategori dan currency, dan gagal pada hasil format sebelum perbaikan.
```
