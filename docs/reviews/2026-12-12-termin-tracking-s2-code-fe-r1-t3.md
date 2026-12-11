# CODE review r1 — track fe-s2, slice t3 — termin-tracking S2

- Reviewed SHA: 523eef515 (fork a511567f5)
- Reviewer: codex exec -s read-only, model gpt-6-luna, effort medium
- Builder: claude:sonnet
- Spec: /tmp/purchase-termin-tracking-s2s4/code/fe-s2-r1/spec-t3.txt; diff /tmp/purchase-termin-tracking-s2s4/code/fe-s2-r1/t3.diff; git status before and after: unchanged

## Reply

```text
Verdict: REVISE  
Summary: [Certain] Perubahan menampilkan estimasi memenuhi AC16 dan AC17, dan banner membatasi akses sesuai kunci yang ditentukan. [Certain] Format tanggal baru memakai `toLocaleDateString` langsung, melanggar aturan formatter frontend FD08.

Findings:
- id: F1
  severity: low
  rule: FD08
  path: apps/web/src/features/purchase/po/components/po-list-table.tsx:21
  evidence: `formatEstimate` memanggil `date.toLocaleDateString(...)` untuk nilai yang dirender. FD08 mewajibkan formatter dari `@/lib/utils`; aturan yang sama ditegaskan pada checklist review untuk formatter tanggal.
  fix: Gunakan formatter tanggal bersama yang sesuai untuk tanggal kalender UTC, atau tambahkan formatter bersama yang mendukung kebutuhan ini.

Coverage: Membaca seluruh diff `t3.diff`; membuka sembilan file yang tercantum di diff; membaca aturan `frontend-dev-flow`, checklist `frontend-code-review` dan `frontend-security-review`, `testing-policy.md`, `DESIGN.md`, security evidence, plan, serta bagian S2 pada `README.md`, `ui.md`, `api.md`, dan `flow.md`.
Limitations: Tes tidak dijalankan sesuai instruksi. `bun run team:whoami` gagal karena `origin/main` tidak terjangkau. Integritas: idempotensi banner hanya berjalan setelah hasil tersimpan terkonfirmasi; tidak ada race atau lock baru dalam perubahan UI ini; kolom estimasi memakai data baris yang sudah dimuat dan tidak menambah permintaan per baris.
```

## Dispositions

- F1 (low) accepted (FD08): `formatEstimate` uses the shared date formatter of `@/lib/utils` (or adds one there for a UTC calendar date).
