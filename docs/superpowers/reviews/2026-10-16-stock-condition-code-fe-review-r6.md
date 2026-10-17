# Code review r6 — stock condition, track FE (extra round)

- Reviewed commit: `6095f39c`
- Reviewer: Codex CLI `codex exec -s read-only -m gpt-6.1-sol`
- Exit: 0. Extra round above the cap of 5, approved by the user.

```text
Verdict: REVISE
Ringkasan: [Certain] Perbaikan kode F17 dan F18 tertutup pada commit 6095f39c. Namun, test tambahan tidak memverifikasi perbaikan produksi. Tidak ditemukan temuan high/medium lain pada kode produksi yang diperiksa.

Findings:
- id: F19
  severity: medium
  path: apps/web/src/test/inventory/fg/stock/reject/reject-dialog.test.tsx:67
  evidence: Test menjalankan `fileName200Chars.substring(0, 120)` di dalam test sendiri. Test tidak memilih file, mengirim form, atau memeriksa FormData dari komponen. Mengembalikan kode produksi ke `fd.append("title", attachment.name)` tidak menggagalkan assertion tersebut. Test F18 pada kedua `components/__tests__/adjust-dialog.test.tsx:30` juga hanya memeriksa literal lokal. Bukti ini tidak menutup pengujian payload F17 dan bertentangan dengan larangan test yang meniru implementasi.
  fix: Uji pemilihan file bernama panjang melalui FGRejectDialog hingga uploadAttachment menerima FormData. Periksa title maksimal 120 karakter, file asli, expected_version, dan idempotency_key. Ganti test literal F18 dengan pemeriksaan tampilan bulan sebelumnya, atau gunakan verifikasi visual sesuai testing-policy.

Coverage: Membuka seluruh 51 file dalam diff, termasuk 16 file test dan evidence keamanan. Membaca spec penuh terbaru, kontrak terkait, S07/S08/S08R, Amendment A1, ledger FE 53–56, delapan laporan builder, dan review r1–r5. Memeriksa transport, shared schema, query, invalidasi cache, permission, native UI, serta cakupan statis ST-12/ST-14/ST-15. Header RM memakai BARCODE; FG memakai CODE. Bridge FE telah diganti dengan key dari hook. Disposition parsial F15 tetap diperhitungkan.

Limitations: Tidak mengubah file atau menjalankan test maupun gate. Hasil test builder tidak diverifikasi ulang. Browser, responsive, keyboard, dan permission runtime belum diverifikasi; laporan builder menundanya ke S09. Review ini tidak membuktikan integrasi backend atau penyelesaian UIT.
```

## Disposition (coordinator)

- r5 F17 and F18 are closed in production code.
- F19 (medium) — Accepted. Verified: `reject-dialog.test.tsx:67` computes `substring(0, 120)` inside the test, and the adjust-dialog tests check a local literal, so a reverted fix still passes. User decision (2026-10-17): fix the tests with Claude Opus during integration, without a seventh FE round; the mandatory whole-branch Codex review checks them again.
- The FE track is closed for P3. The FE branch is merged into `feature/qc-incoming-po` next.
