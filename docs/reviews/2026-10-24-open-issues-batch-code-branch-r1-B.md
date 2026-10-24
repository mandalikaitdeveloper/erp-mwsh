# CODE review r1 — open issues batch, slice B (branch bugfix/open-issues-batch)

Reviewer: Codex CLI `gpt-6-luna`, effort medium, `codex exec -s read-only`. Builder: Claude Code (claude-opus-5-5). Reviewed commit: `a97bb715` (base `dd016caa`). Slice B: 18 files (`/tmp/open-issues-batch/sliceB.txt`).

Verdict: APPROVED
Summary: [Certain] Semua 61 perubahan di 18 file mengubah jam tulis menjadi UTC. Hunk yang diperiksa tidak mengubah kondisi baca, perbandingan, atau alur SQL.

Findings:
- None.

Coverage: 18 file di `/tmp/open-issues-batch/sliceB.txt`: seluruh hunk dan konteks query terkait; `stock.service.test.ts:238–252`; plan lengkap, catatan N1–N5, ledger, isu #143/#147, dan draft security evidence. Semua target waktu berupa kolom `timestamp without time zone`; schema tidak memakai `Timestamptz`. Scan `apps/api/src` menemukan nol `NOW()`, `now()`, `CURRENT_TIMESTAMP`, atau `LOCALTIMESTAMP` tanpa penanganan. Hunk hanya mengubah ekspresi pada `SET`/`VALUES`; tidak mengubah `WHERE`. D12–D14: tidak ada perubahan status, kondisi tulis, atau lock yang perlu skenario race baru. Idempotency: tidak ada perubahan key atau alur replay. N+1: bukan perubahan query-per-row; periksa manual sesuai D09/T09.

### Coverage (owasp.md)
- Idempotency: not found; tidak ada perubahan endpoint POST, key, atau replay.
- Race conditions: not found; tidak ada perubahan pada kondisi, lock, atau urutan tulis.
- N+1: not found; perubahan hanya ekspresi timestamp.
- A01 Access control / API1 / API5 / API7: n/a; tidak ada perubahan route, akses objek, identitas, atau URL outbound.
- A02 Misconfiguration / API8: n/a; tidak ada perubahan konfigurasi atau permukaan route.
- A03 Supply chain: n/a; tidak ada perubahan dependensi.
- A04 Cryptography: n/a; tidak ada perubahan kredensial atau kriptografi.
- A05 Injection: not found; query tetap tagged SQL, tanpa interpolasi baru.
- A06 Insecure design / API6: not found; perubahan mempertahankan logika bisnis dan kondisi query.
- A07 Authentication / API2: n/a; tidak ada perubahan autentikasi.
- A08 Data integrity: not found; jam tulis kini UTC untuk kolom tanpa zona waktu.
- A09 Logging and alerting: n/a; tidak ada perubahan log atau alert.
- A10 Exceptional conditions: n/a; tidak ada perubahan error handling.
- API3 Object properties: n/a; tidak ada perubahan request atau response.
- API4 Resource consumption: not found; tidak ada query, batas, atau operasi per baris baru.
- API9 Inventory: n/a; tidak ada perubahan route.
- API10 Third-party APIs: n/a; tidak ada perubahan panggilan pihak ketiga.

Limitations: Saya tidak menjalankan tes atau gate sesuai instruksi. Hasil pemeriksaan penulis berasal dari ledger plan: tes timezone memakai DB `Asia/Jakarta`; suite API penuh dan re-review security masih menunggu. Review ini mencakup hunk dan konteks terdekat, bukan seluruh isi tak terkait dari setiap file.
