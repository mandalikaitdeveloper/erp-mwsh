# Review: arrival SJ document — rework DESIGN and PLAN, round 1

- Stage: DESIGN and PLAN (combined, rework delta after the receipt flow merge)
- Reviewed commit: `985a87c58b4b967d96ec6c5afbe70a1c9bf6b28f`
- Reviewer: `codex:gpt-6-luna` (effort high), read-only
- Author: `claude:fable`
- Verdict: REVISE (2 medium)

## Dispositions

| Finding | Severity | Disposition | Fix |
|---|---|---|---|
| F1 | medium | accepted | `api.md` and `flow.md` state that the cheap shipment read takes no lock, that the transaction stays the authority, and that stored objects are deleted when it refuses. Plan N9 and the T26 Verification name the race test |
| F2 | medium | accepted | The T26 Verification names the server tests of the 5-file and 100 MB limits; the T31 Verification names the dialog tests |

Lessons: F1 → L233; F2 → L234.

## Reviewer output

Verdict: REVISE

Summary: Dua celah perlu ditutup dalam desain dan rencana. Temuan pertama melanggar syarat agar permintaan stale tidak mencapai storage; kedua meninggalkan batas 5 file dan 100 MB tanpa verifikasi yang direncanakan.

Findings:
- id: F1
  severity: medium
  rule: D12, D14
  path: docs/modules/qc/arrival-sj-document/api.md:36
  evidence: API.md menyatakan permintaan stale tidak menyimpan file. Namun N9 menaruh storage sebelum transaksi (plan:166-168). Pemeriksaan `expected_revision` saat ini berjalan di transaksi setelah shipment dikunci (`tracking.service.ts:768`; `executeCommand` membungkusnya pada baris 368-381). Jika revision berubah setelah pemeriksaan awal, file masuk ke storage sebelum transaksi menolak permintaan.
  fix: Tambahkan reservasi atau penjagaan atomik sebelum storage agar revision tidak bisa berubah sampai klaim arrival dipastikan. Jika desain itu tidak dipakai, ubah jaminan dokumentasi agar mencakup upload sementara dan cleanup, lalu tambah uji untuk race tersebut.

- id: F2
  severity: medium
  rule: T11, L007
  path: docs/plans/2026-11-20-arrival-sj-document.md:149
  evidence: BR9 mencakup batas 5 file dan 100 MB per permintaan (API.md:24-27). Verifikasi T26 hanya menyebut AC1–AC5, termasuk satu file 60 MB; T31 tidak mencantumkan uji batas jumlah atau ukuran total. Uji dialog lama untuk file keenam dan total di atas 100 MB dihapus bersama alur lama (plan:142-144).
  fix: Cantumkan uji server untuk file keenam dan total di atas 100 MB di T26, serta uji dialog yang setara di T31.

Coverage: Saya memeriksa lima dokumen modul, delta rework plan, aturan receipt flow BR1, BR2, BR9, BR12, D1, D2, A02, source backend/shared/frontend yang disebut, dan katalog backend, frontend, auth, keamanan, testing, serta DS. AC1–AC5, AC7, AC14–AC17 masing-masing dipetakan ke verifikasi tugas; ownership tidak berbagi path; file parts dan pemakaian `sj_document_required` sesuai desain; permission matrix tidak memiliki sel kosong.

```markdown
### Coverage (owasp.md)
- Idempotency: not found — delta menetapkan key/hash/replay dan verifikasi replay serta key frontend.
- Race conditions: found — F1; pemeriksaan stale tidak mengunci revision melintasi storage.
- N+1: not found — T26 meminta review insert; T30 meminta assertion panggilan service.
- A01 Access control / API1 / API5 / API7: not found — permission, scope, dan rencana uji 401/403 tercantum; tidak ada URL pengguna.
- A02 Misconfiguration / API8: not found — body limit dicantumkan; delta tidak mengubah CORS atau security headers.
- A03 Supply chain: n/a — tidak ada perubahan dependency.
- A04 Cryptography: n/a — tidak ada perubahan rahasia atau autentikasi.
- A05 Injection: not found — tidak ada SQL dinamis, HTML, atau URL eksternal baru.
- A06 Insecure design / API6: found — F1 dan F2 mencakup race storage dan verifikasi batas upload yang hilang.
- A07 Authentication / API2: not found — autentikasi tidak berubah; route tests direncanakan.
- A08 Data integrity: not found — desain menyimpan arrival, attachment, audit, dan shipment dalam satu transaksi.
- A09 Logging and alerting: not found — audit event direncanakan; tidak ada perubahan alerting.
- A10 Exceptional conditions: not found — cleanup dan error mapping direncanakan; implementasi belum diverifikasi.
- API3 Object properties: not found — payload dibatasi ke field arrival dan schema strict.
- API4 Resource consumption: found — F2; uji batas jumlah file dan total ukuran tidak dirinci.
- API9 Inventory: not found — T34 mencakup update Postman; tidak ada route publik atau integration baru.
- API10 Third-party APIs: n/a — tidak ada panggilan API pihak ketiga baru.
```

Limitations: Ini review DESIGN+PLAN atas delta saja. Implementasi dan keamanan runtime belum diverifikasi. Saya tidak menjalankan git, tests, atau gates.
