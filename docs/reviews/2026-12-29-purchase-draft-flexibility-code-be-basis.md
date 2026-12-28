# CODE review: purchase draft flexibility, track be-basis

- Plan: `docs/plans/2026-12-29-purchase-draft-flexibility.md` (tasks T8–T13)
- Track branch: `feature/purchase-draft-flexibility-be-basis`, base `1a4119ea32` (Contract SHA)
- Builder: claude:sonnet (Orca workers); orchestrator commits `bcd589a54a` (S1 segments) and `b7e63c8ea9` (security record text).
  Reviewer: codex gpt-6-luna, effort high, `codex exec -s read-only`, a new session per slice
- Result: **APPROVED** at `b7e63c8ea9` (round 2)

## Rounds

| Round | Reviewed commit | Slices | Verdict | Findings |
|---|---|---|---|---|
| 1 | `9c61df70f3` | bc1-s1 (T8, T9, S1, old fixtures), bc1-s2 (T10), bc1-s3 (T11), bc1-s4 (T12, T13) | s1–s3 APPROVED, s4 REVISE | bc1-s4-F1 low |
| 2 | `b7e63c8ea9` | bc2-s1 (delta) | APPROVED | – |

## Findings

| ID | Severity | Finding | Outcome |
|---|---|---|---|
| bc1-s4-F1 | low | the security record still named 5 suite failures and N-3 as open | fixed in `b7e63c8ea9` (docs only) |

## Reviewer output (verbatim)

### bc1-s1

```text
Verdict: APPROVED  
Summary: [Certain] Tidak ditemukan bug, regresi, pelanggaran aturan, atau kelemahan test yang terbuka pada slice ini. Perubahan fixture mempertahankan assertion yang relevan dan menguji bentuk yang kini ditolak oleh constraint.

Findings:
- Tidak ada.

Coverage: T8 timeline dan legacy flag; T9 migration constraints dan key-drop approval cases; segmen S1; reset setup; fixture amend dan detail Recommendation; kesesuaian dengan plan, module docs, serta checklist backend-testing dan backend-database.

Limitations: Tidak menjalankan test atau gate sesuai instruksi.
```

### bc1-s2

```text
Verdict: APPROVED  
Summary: Tidak ada temuan terbuka pada slice T10 dan lock bound. Kode, tes, dan klaim plan yang diperiksa selaras pada idempotency, urutan lock, stale WO, dan guard jumlah WO.

Findings:
- Tidak ada.

Coverage: Memeriksa kode dan tes T10, baris plan T10, bagian Idempotency dan Lock order pada `api.md` dan `flow.md`, helper `lockDraftResourceSet`, serta aturan review backend yang relevan.  
Limitations: Tidak menjalankan tes atau gate sesuai instruksi. Tidak menilai tugas di luar slice T10 dan lock bound.
```

### bc1-s3

```text
Verdict: APPROVED  
Summary: **[Certain]** Tidak ada temuan terbuka pada kode T11 yang diperiksa. Perpindahan, penggabungan, pembagian baris, hitung ulang draft, riwayat, dan unit event sesuai aturan yang ditinjau.

Findings:
- Tidak ada.

Coverage: Diff T11; baris T11 pada plan; README, `api.md`, `ui.md`, `flow.md`, dan `data.md`; dua berkas implementasi dan dua berkas tes; aturan backend, testing policy, serta seluruh kategori pada `owasp.md`. Saya memeriksa aturan pemindahan alokasi, urutan pembagian, totals dan terms, versi draft, bentuk history, unit event, pemetaan konflik P2002, dan pola query tanpa `await` per baris.

Limitations: Tidak menjalankan tes atau gate sesuai instruksi. Saya tidak memverifikasi hasil runtime atau bukti RED → GREEN.
```

### bc1-s4

```text
Verdict: REVISE  
Summary: **[Certain]** Ada satu temuan rendah pada bukti keamanan: laporan masih menyatakan kegagalan suite dan fixture N-3 terbuka, padahal konteks commit menyebut fixture tersebut sudah diperbaiki.

Findings:
- id: bc1-s4-F1
  severity: low
  rule: -
  path: docs/reviews/2026-12-29-purchase-draft-flexibility-be-basis-security.md:111
  evidence: Laporan mencatat 5 kegagalan suite penuh dan menyebut N-3 masih terbuka pada baris 114. Ini tidak selaras dengan commit yang ditinjau, yang memperbarui empat fixture N-3.
  fix: Perbarui hasil suite dan status N-3 agar mencerminkan bukti pada commit 9c61df70f3.

Coverage: Memeriksa cause rows, owners, action codes, pemisahan blocker dan warning, respons 422, pemetaan konflik alokasi, refaktor penghapusan draft, opsi merge, tes terkait, task T12/T13, serta isi bukti keamanan.  
Limitations: Tidak menjalankan tes atau gate sesuai instruksi. Tidak menilai perilaku rute karena track ini tidak menambah rute.
```

### bc2-s1

```text
Verdict: APPROVED
Summary: **[Certain]** Delta ini menutup bc1-s4-F1. Catatan kini menyebut N-3 sudah ditutup dan suite penuh pada `9c61df70f3` lulus 15222 tes, 0 gagal, 978 berkas; gate exit 0.

Findings:
- id: -
  severity: low
  rule: -
  path: -
  evidence: Tidak ada temuan baru.
  fix: -

Earlier findings: [bc1-s4-F1: closed — hasil suite penuh dan status N-3 sudah diperbarui sesuai bukti]
```

