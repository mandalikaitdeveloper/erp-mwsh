# Review CODE be r1 — item master data guards

Reviewed commit: `092f7f3ee` (diff `e5005de1c..092f7f3ee`) · Reviewer: Codex CLI `codex exec -s read-only`, gpt-6-luna, effort medium · Builder: worker-be claude-sonnet-5-5

```text
Verdict: REVISE  
Summary: [Certain] Perubahan service sesuai BR5–BR6: konflik duplikat dipetakan ke 409 setelah transaksi, dan indeks unik menjadi pengaman race. Bukti security review belum memenuhi format OWASP wajib; bloknya tidak lengkap dan beberapa label kategorinya keliru.

Findings:
- id: F1
  severity: medium
  rule: backend-code-review / OWASP coverage
  path: docs/reviews/2026-12-07-item-master-data-guards-be-security.md:25
  evidence: Blok Coverage hanya memuat 7 dari 17 baris wajib. Baris 26 melabeli “A03 Injection”, padahal A03 adalah Supply chain; baris 27 melabeli “A05 Security Misconfiguration”, padahal A05 adalah Injection. Lihat juga baris 20–28.
  fix: Ganti blok Coverage dengan seluruh 17 baris dari `owasp.md`, gunakan label yang benar, dan isi tiap baris dengan hasil pemeriksaan atau alasan `n/a`.

Coverage:

### Coverage (owasp.md)
- Idempotency: n/a — create unit bukan operasi stok, uang, atau dokumen; BR9 menetapkan kontrak tanpa `idempotency_key`. AC6 menguji dua create paralel.
- Race conditions: not found — `units.slug` menjadi batasan unik; P2002 dipetakan setelah transaksi ke 409. AC6 menguji dua create paralel. D14 lock tidak diperlukan untuk invariant yang dijaga batasan unik.
- N+1: not found — create/update masing-masing menjalankan paling banyak satu `findFirst`; tidak ada query per baris atau query dalam loop.
- A01 Access control / API1 / API5 / API7: not found — route tidak berubah; test 401 dan 403 tetap ada. Perubahan tidak menambah pemeriksaan objek, URL dari pengguna, atau izin.
- A02 Misconfiguration / API8: n/a — tidak ada perubahan body limit, CORS, security headers, atau route dokumentasi.
- A03 Supply chain: n/a — tidak ada perubahan dependensi.
- A04 Cryptography: n/a — tidak ada perubahan secret, token, password, atau cookie.
- A05 Injection: not found — perubahan memakai Prisma query builder; tidak ada SQL mentah, sort dinamis, atau output CSV/sheet.
- A06 Insecure design / API6: not found — aturan nama dijaga oleh indeks unik dan pemeriksaan service; tidak ada alur bisnis sensitif baru.
- A07 Authentication / API2: n/a — autentikasi dan refresh tidak berubah.
- A08 Data integrity: not found — `logActivity` tetap dipanggil controller setelah service berhasil; operasi multi-tulis tidak ditambahkan; perubahan tidak menyentuh catatan posted atau tabel history.
- A09 Logging and alerting: not found — mutasi tetap mencatat aktivitas; tidak ada secret atau nilai pengguna baru yang dimasukkan ke log.
- A10 Exceptional conditions: not found — P2002 dipetakan ke `ConflictError` setelah transaksi; error Prisma lain diteruskan.
- API3 Object properties: not found — schema dan DTO tidak berubah; response tetap dipetakan melalui `mapResponse`.
- API4 Resource consumption: not found — tidak ada input baru, kerja paralel tak terbatas, atau perubahan paginasi.
- API9 Inventory: n/a — tidak ada route publik atau integrasi yang ditambahkan.
- API10 Third-party APIs: n/a — tidak ada panggilan API pihak ketiga.

Limitations: Saya membaca diff tersimpan dan berkas yang diminta; tidak menjalankan tes, gate, scan keamanan, atau Git. `team:whoami` gagal karena `origin/staging` tidak terjangkau.```

## Dispositions

- F1 (medium): accepted. Sent back to the be worker: full OWASP block from `owasp.md` with the correct labels.
