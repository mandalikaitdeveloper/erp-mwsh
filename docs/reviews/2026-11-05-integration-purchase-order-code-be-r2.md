# Review — integration purchase order — CODE track be round 2

Reviewed commit: `cc8e43b4` (scope-limited verification of the round 1 fixes; fix diff `b4e5a093..7aa47d4a`)
Reviewer: Codex CLI 0.164.0, model `gpt-6.1-sol`, effort `medium`, `codex exec -s read-only`
Author: Claude Code, `claude-opus-5-5`
Result: REVISE with one low finding (F4 left partly open); no high or medium finding open.

## Reviewer reply (verbatim)

Verdict: REVISE
Summary: [Certain] F2 dan F3 sudah diperbaiki; F1/A02 tetap ditutup oleh keputusan pengguna. F4 masih terbuka dengan severity low karena referensi baru belum membuktikan invariant BR9. Tidak ditemukan masalah high atau medium baru dari diff.

Findings:
- id: F4
  severity: low
  rule: L007, BR9
  path: docs/reviews/2026-11-05-integration-purchase-order-be-security.md:44
  evidence: Referensi `po.service.test.ts:2031` berjudul “rejects deleting a non-draft”, tetapi baris 2032–2041 hanya membuat dan menghapus draft. Tidak ada percobaan menghapus PO bernomor. Referensi `po.approval.test.ts:182–225` membuktikan penerbitan nomor, bukan kestabilannya setelah approval.
  fix: Cantumkan tes yang benar-benar memeriksa penolakan penghapusan PO bernomor dan kestabilan nomor setelah approval. Tambahkan tes tersebut jika belum tersedia.

Coverage:
- Membaca seluruh record ronde 1, diff perbaikan, dan ketiga berkas yang disentuh.
- Membaca seluruh plan, termasuk N6, N7, serta kedua ledger `code-review ... r1 fixes`.
- F2: cursor diteruskan dari `first.next_cursor`; gabungan halaman dibandingkan dengan baseline.
- F3: hanya daftar kosong menghasilkan `empty`; identifier tidak valid menghasilkan `[FAIL]` dan exit 1.
- F4: memeriksa seluruh potongan tes yang dirujuk, lokasi pembuatan slug, dan definisi BR9.
- Memakai checklist `backend-code-review`, katalog backend, testing policy, dan prosedur review-loop langkah 7.

### Coverage (owasp.md)

- Idempotency: n/a: diff tidak menambah mutation produksi.
- Race conditions: not found: perbaikan tes melanjutkan pagination setelah perubahan status.
- N+1: n/a: diff tidak mengubah query produksi; loop baru membaca halaman.
- A01 Access control / API1 / API5 / API7: n/a: tidak ada perubahan otorisasi atau tujuan request; tenant n/a menurut S09.
- A02 Misconfiguration / API8: n/a: tidak ada perubahan konfigurasi.
- A03 Supply chain: n/a: tidak ada perubahan dependency.
- A04 Cryptography: n/a: tidak ada perubahan kriptografi.
- A05 Injection: not found: cabang baru tidak memasukkan identifier respons ke pesan log.
- A06 Insecure design / API6: n/a: tidak ada perubahan alur bisnis.
- A07 Authentication / API2: n/a: tidak ada perubahan autentikasi.
- A08 Data integrity: n/a: tidak ada perubahan writer produksi.
- A09 Logging and alerting: not found: log baru hanya mencetak label dan nama field statis.
- A10 Exceptional conditions: not found: identifier tidak valid menandai kegagalan dan mempertahankan exit 1.
- API3 Object properties: not found: lookup kini menolak identifier null, non-string, dan string kosong.
- API4 Resource consumption: n/a: diff tidak mengubah batas request produksi.
- API9 Inventory: n/a: tidak ada perubahan endpoint atau inventaris API.
- API10 Third-party APIs: not found: cabang baru memeriksa identifier sebelum dipakai untuk lookup detail.

Limitations: Pemeriksaan statis terbatas pada diff untuk target `cc8e43b4`. Tes dan gate tidak dijalankan; hasil eksekusi mengikuti ledger penulis. Kesesuaian checkout dengan commit tidak diverifikasi melalui git sesuai larangan. Tidak ada berkas diubah.
## Dispositions

| Finding | Disposition | Evidence | Change |
|---|---|---|---|
| F4 (low) | Accepted in part | `po.service.test.ts:2031` deletes a draft only although its name says "non-draft"; no test asserts the number after approval. Both are pre-existing gaps of the Purchase module. The invariants are in code: `approval.service.ts:79` (only `po_number` write), `deleted-draft.service.ts:127` (draft-only delete). | The BR9 row of the security evidence now cites the code and names the test gap. A Purchase test fix is proposed as a follow-up outside this branch. The whole-branch CODE review checks this disposition. |
