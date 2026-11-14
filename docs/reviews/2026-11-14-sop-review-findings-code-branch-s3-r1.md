# Whole-branch CODE review, slice 3 (docs) r1: sop-review-findings

Reviewed commit: `ce87df47e` · Reviewer: Codex CLI 0.166.0, `gpt-6-luna`, effort high, `codex exec -s read-only` · Author: Claude Code (`claude-opus-5-5`)

## Reviewer reply

Verdict: APPROVED  
Summary: [Certain] Dokumen sesuai dengan route dan tes yang diperiksa. Tiga temuan rendah terkait ledger dan cakupan rujukan tes; tidak ada temuan tinggi atau sedang.

Findings:
- id: F1
  severity: low
  rule: -
  path: `docs/plans/2026-11-14-sop-review-findings.md:167`
  evidence: Baris T7 menyebut bukti visual masih menunggu izin. Baris 172 mencatat UIT selesai setelah pengguna menyetujui browser run.
  fix: Perbarui catatan T7 agar merujuk hasil visual di baris 172.
- id: F2
  severity: low
  rule: -
  path: `docs/plans/2026-11-14-sop-review-findings.md:178`
  evidence: Ledger berakhir dengan CODE FE r2. Bukti yang diberikan menyebut CODE BE r2 APPROVED, tetapi ledger tidak mencatat ronde itu.
  fix: Tambahkan baris ledger untuk CODE BE r2 beserta commit dan rekaman review.
- id: F3
  severity: low
  rule: T11
  path: `docs/modules/master/exchange-rate/README.md:62`
  evidence: AB5 mencakup fallback ke rate tersimpan, tetapi hanya merujuk `worker.test.ts`. Tes fallback ada di `apps/api/src/test/master/exchange-rate/service.test.ts:117`.
  fix: Tambahkan rujukan tes fallback pada AB5.

Coverage: Membaca `AGENTS.md`, `CLAUDE.md`, `docs/product-context.md`, plan lengkap, seluruh file docs pada diff, modul exchange-rate dan forecast, testing policy, rule catalog, checklist backend/frontend review dan auth, serta OWASP Top 10.

### Coverage (owasp.md)
- Idempotency: n/a; refresh hanya mengambil dan menyimpan snapshot kurs, bukan transaksi stok, uang, atau dokumen.
- Race conditions: n/a; slice tidak mengubah transisi status atau check-then-act.
- N+1: tidak ditemukan; tidak ada query per baris atau API call dalam loop pada perubahan docs.
- A01 Access control / API1 / API5 / API7: tidak ditemukan; GET mengikuti pengecualian global lookup, refresh memakai permission, dan tes 401/200/403 tersedia. Tidak ada tenant scope atau URL dari pengguna.
- A02 Misconfiguration / API8: n/a; tidak ada perubahan konfigurasi.
- A03 Supply chain: n/a; tidak ada perubahan dependency.
- A04 Cryptography: n/a; tidak ada perubahan token, password, atau enkripsi.
- A05 Injection: tidak ditemukan pada docs dan kode yang diperiksa; worker memakai URL BI tetap dan tidak mengubah SQL.
- A06 Insecure design / API6: tidak ditemukan; refresh dibatasi 5 kali per 60 detik dan tes 429 tersedia.
- A07 Authentication / API2: tidak ditemukan; middleware aplikasi mewajibkan autentikasi dan akun aktif.
- A08 Data integrity: tidak ditemukan; controller mencatat activity log setelah refresh berhasil.
- A09 Logging and alerting: refresh mencatat activity log; slice tidak mengubah logging atau alerting.
- A10 Exceptional conditions: tidak ditemukan; fallback rate tersimpan dan kondisi tanpa rate menghasilkan 503.
- API3 Object properties: tidak ditemukan; shared response schema hanya memuat IDR, rates, `fetched_at`, dan `stale`.
- API4 Resource consumption: tidak ditemukan; rate limit dan batas respons 256 KiB tercatat serta punya tes.
- API9 Inventory: n/a; slice tidak menambah route publik atau integrasi.
- API10 Third-party APIs: tidak ditemukan; fetch BI memiliki timeout 15 detik, batas ukuran, dan tes.

Limitations: Tidak menjalankan git, tes, gate, atau browser. UIT dan bukti commit berasal dari catatan yang diberikan; saya tidak memverifikasinya secara independen.
## Dispositions

- F1 (low) accepted. The T7 ledger row now points to the `visual` row.
- F2 (low) accepted. The ledger has a `CODE be r2` row (commit `3c8fab7f0`, APPROVED).
- F3 (low) accepted. AB5 also names `service.test.ts` "returns stale data from DB when fetchFn throws".
