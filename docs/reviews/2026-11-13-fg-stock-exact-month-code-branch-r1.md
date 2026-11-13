# CODE review r1 — fg-stock-exact-month (whole branch, three slices)

Reviewed commit: c81de9b2 (base f813b050)
Reviewer: Codex CLI 0.167.0, model `gpt-6-luna`, effort `medium`, `codex exec -s read-only` (plan Execution Context)
Author: Claude Code (claude-opus-5-5)

| Slice | Files | Verdict |
|---|---|---|
| a — backend source, contract, docs | 26 | APPROVED |
| b — backend and contract tests | 16 | APPROVED |
| c — frontend source and tests | 7 | REVISE (F1 medium) |

## Slice a — reviewer reply

Verdict: APPROVED  
Summary: [Certain] Saya tidak menemukan temuan pada slice backend, kontrak bersama, dan dokumentasi yang diperiksa. Pembacaan stok memakai bulan tepat; jalur penulisan tetap memakai saldo carry-forward sesuai keputusan pengguna.

Findings:
- Tidak ada.

Coverage: File yang diperiksa: `AGENTS.md`, `CLAUDE.md`, `docs/product-context.md`, plan lengkap beserta notes dan ledger, README modul RM/FG, diff slice, layanan stok RM/FG, forecast, outlet dan Integration API, parser angka, skema bersama, dokumentasi API dan integrasi, serta bukti security dan UIT. Aturan yang diperiksa mencakup katalog backend, checklist review backend dan security, checklist frontend dan security untuk marker, serta kebijakan testing. Saya menelusuri pemakaian `rm_stocks` dan `fg_stocks` untuk mencari pembaca carry-forward yang tersisa. Saya juga memeriksa skenario idempotency, race, dan N+1.

### Coverage (owasp.md)
- Idempotency: n/a — slice ini tidak menambah endpoint penulisan; preview impor hanya memvalidasi data.
- Race conditions: n/a — perubahan yang diperiksa hanya mengubah pembacaan; jalur tulis tidak berubah.
- N+1: not found — saldo terakhir dibaca melalui query batch per halaman; daftar Forecast RM menambah satu query batch, detail satu query.
- A01 Access control / API1 / API5 / API7: n/a — tidak ada perubahan route, scope, identitas, atau URL fetch; tenant tidak berlaku menurut S09.
- A02 Misconfiguration / API8: n/a — tidak ada perubahan konfigurasi, CORS, header, atau route dokumentasi.
- A03 Supply chain: n/a — tidak ada perubahan dependency.
- A04 Cryptography: n/a — tidak ada perubahan secret, token, atau kriptografi.
- A05 Injection: not found — SQL memakai tagged template dan fragmen Prisma; input angka hanya dipakai untuk validasi.
- A06 Insecure design / API6: not found — aturan impor menolak format angka ambigu; tidak ada alur bisnis baru yang menulis stok.
- A07 Authentication / API2: n/a — tidak ada perubahan autentikasi atau rate limit.
- A08 Data integrity: not found — writer, ledger, lock, dan movement tidak berubah; keluaran pembaca mengikuti aturan bulan tepat.
- A09 Logging and alerting: n/a — tidak ada perubahan logging atau alerting.
- A10 Exceptional conditions: not found — query baru mengembalikan DTO stok; tidak ada jalur error baru yang terekspos.
- API3 Object properties: not found — field saldo terakhir bersifat informatif dan memakai izin baca stok yang sama.
- API4 Resource consumption: not found — query saldo terakhir dibatasi ID halaman; tidak ada query per baris.
- API9 Inventory: not found — tidak ada route baru; dokumentasi Integration API diperbarui.
- API10 Third-party APIs: n/a — tidak ada pemanggilan API pihak ketiga.

Limitations: Saya tidak menjalankan git, tes, atau gate sesuai instruksi. Karena itu, hasil dan klaim kelulusan pada ledger serta bukti security tidak diverifikasi ulang dalam sesi ini.
## Slice b — reviewer reply

Verdict: APPROVED
Summary: [Likely] Saya tidak menemukan temuan pada perubahan tes dan kontrak slice b. Ekspektasi yang berubah sesuai aturan bulan tepat, nilai saldo terakhir, cakupan lokasi, dan penolakan angka ambigu.

Findings:
- Tidak ada.

Coverage:
- Berkas yang ditinjau: plan lengkap, README modul lengkap, diff slice b lengkap, bukti keamanan BE dan FE, `AGENTS.md`, `CLAUDE.md`, `docs/product-context.md`, katalog backend, checklist code review backend, dan `owasp.md`. Saya memeriksa perubahan pada tes Forecast, outlet, Integration API, stok RM/FG, tes import, serta kontrak bersama.
- Persyaratan: AC1–AC10, BR7–BR10 yang relevan, catatan N1–N5, dan tes untuk exact-month, `last_balance`, `stock_last_balance`, lokasi, QC, Kertas Tester, dan angka ambigu.
- Integritas: idempotency dan race tidak berubah dalam slice tes ini; perubahan perilaku tulis tidak terlihat. N+1: tes menghitung satu query tambahan per halaman Forecast RM, bukan per RM. Tes hitung query tidak dijalankan.
- OWASP:
  - Idempotency: n/a — slice berisi tes dan kontrak; tidak menambah endpoint atau efek tulis.
  - Race conditions: n/a — slice tidak mengubah write path.
  - N+1: not found — tes hitung query Forecast RM menyatakan satu query batched tambahan; tidak ada query per baris dalam perubahan yang ditinjau.
  - A01 Access control / API1 / API5 / API7: n/a — tidak ada route, scope, atau outbound URL baru dalam slice.
  - A02 Misconfiguration / API8: n/a — konfigurasi dan route tidak berubah.
  - A03 Supply chain: n/a — dependensi tidak berubah.
  - A04 Cryptography: n/a — rahasia dan autentikasi tidak berubah.
  - A05 Injection: not found — perubahan yang ditinjau adalah tes dan kontrak; tidak ada SQL atau HTML baru pada slice.
  - A06 Insecure design / API6: not found — skenario tes mengikuti keputusan stok bulanan dan tidak menambah alur bisnis.
  - A07 Authentication / API2: n/a — autentikasi tidak berubah.
  - A08 Data integrity: not found — tes mempertahankan cakupan nilai nol, bulan tepat, dan pembacaan saldo; tidak ada mutasi produksi pada slice.
  - A09 Logging and alerting: n/a — logging tidak berubah.
  - A10 Exceptional conditions: not found — tes menguji input angka ambigu dan kontrak nullable/optional.
  - API3 Object properties: not found — tes kontrak memverifikasi bentuk, tipe, dan kompatibilitas field saldo.
  - API4 Resource consumption: not found — pola query batched diuji; tidak ada pekerjaan atau endpoint baru pada slice.
  - API9 Inventory: n/a — tidak ada permukaan API baru.
  - API10 Third-party APIs: n/a — tidak ada konsumsi API pihak ketiga.
- Keterbatasan: Saya tidak menjalankan Git, tes, atau gate sesuai instruksi. Output pembacaan satu tes kontrak FG terpotong; perubahan file tersebut tetap tercakup dalam diff lengkap. Saya tidak memverifikasi implementasi produksi slice lain.
## Slice c — reviewer reply

Verdict: REVISE  
Summary: **[Certain]** UI marker sesuai BR8–BR9, dan tes mencakup perilaku marker. Ada satu pelanggaran aturan format angka pada komponen stok.

Findings:
- id: F1
  severity: medium
  rule: FD08
  path: apps/web/src/features/inventory/stock-condition/stock-total-cell.tsx:6
  evidence: `formatQty` memakai `value.toLocaleString()` langsung, padahal FD08 mewajibkan helper format dari `@/lib/utils`.
  fix: Gunakan `formatQuantity(value)` dari `@/lib/utils`.

Coverage: Files checked: semua tujuh file slice, diff slice c, plan lengkap, README modul, kedua bukti keamanan, AGENTS.md, CLAUDE.md, product context, katalog frontend/backend, checklist review, DESIGN.md, dan testing policy. Requirements checked: BR7–BR10, AC7–AC10, SOP decisions, D09, D12–D14, FD08, DS-M, dan kebijakan tes.

```markdown
### Coverage (owasp.md)
- Idempotency: n/a — tidak ada mutasi. Skenario: render marker berulang tidak mengirim write.
- Race conditions: n/a — tidak ada write atau transisi status yang berubah.
- N+1: not found — komponen hanya merender data baris; tidak memanggil API per baris.
- A01 Access control / API1 / API5 / API7: not found — diff UI tidak mengubah akses, scope, route, atau redirect. Tenant: n/a (S09).
- A02 Misconfiguration / API8: n/a — tidak ada konfigurasi transport atau server yang berubah.
- A03 Supply chain: n/a — tidak ada dependensi yang berubah.
- A04 Cryptography: n/a — tidak ada secret, token, atau operasi kriptografi yang berubah.
- A05 Injection: not found — nilai ditampilkan sebagai teks React; tidak ada HTML mentah atau URL pengguna.
- A06 Insecure design / API6: not found — perubahan hanya menampilkan status stok; tidak mengubah alur bisnis sensitif.
- A07 Authentication / API2: n/a — autentikasi dan sesi tidak berubah.
- A08 Data integrity: not found — perubahan hanya presentasi; data tidak dikirim sebagai otoritas.
- A09 Logging and alerting: n/a — tidak ada logging atau alert yang berubah.
- A10 Exceptional conditions: not found — tidak ada error internal atau stack trace yang dirender.
- API3 Object properties: not found — UI hanya membaca field DTO stok yang ditentukan kontrak.
- API4 Resource consumption: not found — tidak ada request atau pemrosesan tak terbatas yang ditambahkan.
- API9 Inventory: n/a — tidak ada endpoint atau permukaan API yang berubah.
- API10 Third-party APIs: n/a — tidak ada konsumsi API pihak ketiga yang berubah.
```

Limitations: Saya tidak menjalankan Git, tes, gate, atau browser sesuai instruksi. Kode backend/shared tidak ditinjau dalam slice ini; bukti keamanannya dibaca sebagai konteks.
## Dispositions

- c-F1 (FD08, `stock-total-cell.tsx:6`, a local `toLocaleString` formatter): accepted. The cell now
  uses `formatQuantity` from `@/lib/utils`. The output text is the same ("3.119,5", "1.200"), so the
  two column tests stay unchanged and pass (35 pass). No lesson: a one-step slip, caught by the
  catalog rule.

Next: round 2 on slice c, scope-limited to the fix diff.
