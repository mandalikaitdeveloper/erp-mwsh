# CODE review r1 — compare dialog idempotency key

Reviewed commit: dff7c7b0b (diff e98ada312..dff7c7b0b)
Reviewer: Codex CLI 0.169.0, model gpt-6-luna, effort medium, `codex exec -s read-only`
Plan: docs/plans/2026-11-19-compare-dialog-idempotency-key.md
Stage: CODE (Bug tier), round 1

## Reviewer reply

Verdict: REVISE  
Summary: [Certain] Tes kedua mereproduksi skenario tutup lalu buka kembali setelah add gagal, dan hook sudah mereset key saat `open` berubah menjadi true. Tes pertama tidak membuktikan reset setelah sukses secara terpisah: pembukaan ulang sendiri sudah mereset key, sehingga tes tetap lolos jika reset `onSuccess` dihapus.

Findings:
- id: F1
  severity: medium
  rule: FS10, FQ07
  path: apps/web/src/test/purchase/po/candidates/components/rm-supplier-compare-dialog.test.tsx:658-668
  evidence: Tes menunggu sukses, lalu merender `open=false` dan `open=true` sebelum add kedua. Hook mereset key pada pembukaan (`use.candidates.ts:73-75`), jadi mutasi yang menghapus `resetKey()` dari `onSuccess` (`use.candidates.ts:84`) tetap menghasilkan key berbeda dan lolos. Ini tidak membuktikan klaim judul dan plan bahwa sukses mereset key.
  fix: Tambahkan assertion terpisah untuk dua add sukses dalam satu siklus `open` tanpa menutup dialog, atau ubah klaim cakupan tes pertama agar hanya menyatakan skenario sukses lalu tutup dan buka kembali. Pertahankan tes kedua untuk mengisolasi reset saat dialog dibuka kembali.

Coverage: [Certain] Membaca `AGENTS.md`, `CLAUDE.md`, seluruh plan mini termasuk `## Record` dan Ledger, diff yang ditentukan, tes tetangga dan dua tes baru, logika hook, serta penanganan open dan add dialog. Memeriksa kebijakan tes, FS10, FQ03/FQ07; idempotency: tes retry tetangga membuktikan pemakaian ulang key dan tes gagal lalu buka ulang membuktikan key baru untuk payload sama. Race condition: n/a, diff tidak mengubah write atau alur konkurensi. N+1: tidak ditemukan; tes memeriksa dua panggilan add tetap, tanpa loop atau panggilan per baris. OWASP: A01/API1/API5/API7 n/a, tidak mengubah otorisasi, akses objek, atau URL; A02/API8 n/a, tidak mengubah konfigurasi; A03 n/a, tidak mengubah dependensi; A04 n/a, tidak mengubah kriptografi atau kredensial; A05 n/a, tidak menambah pemrosesan input; A06/API6 n/a, tidak mengubah aturan bisnis atau alur layanan; A07/API2 n/a, tidak mengubah autentikasi; A08 n/a, tidak mengubah pencatatan atau persistensi; A09 n/a, tidak mengubah log atau alert; A10 n/a, tidak mengubah penanganan error produksi; API3 n/a, tidak mengubah properti kontrak; API4 n/a, tidak mengubah batas sumber daya; API9 n/a, tidak mengubah inventaris endpoint; API10 n/a, tidak mengubah integrasi pihak ketiga.

Limitations: Tidak menjalankan tes atau gate sesuai instruksi. Tidak memeriksa ulang bukti Ledger secara eksekusi.
## Dispositions

- F1 — accepted. The author mutation check removed the `open` reset alone and both resets
  together, never the `onSuccess` reset alone. With only `onSuccess` reset removed, the reopen
  still renews the key, so test 1 stays green. Fix: test 1 adds a second add after the success
  while the dialog stays open, and asserts a new key; then it closes, reopens, and asserts a
  third key. Mutation check: remove only the `onSuccess` reset; test 1 must fail.

## Candidate lessons

- A mutation check must remove each guarded branch on its own, not only all branches together.
  Two resets that cover the same scenario hide each other.
