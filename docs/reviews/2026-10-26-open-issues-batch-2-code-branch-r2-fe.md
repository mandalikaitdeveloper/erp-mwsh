# CODE review r2 slice fe — open issues batch 2 Part A

Reviewer: Codex CLI `gpt-6-luna`, effort medium, `codex exec -s read-only`. Builder: Claude Code (claude-opus-5-5). Reviewed commit: `952d9142` (no apps/web change since `8afdc6b4`). Earlier round: `2026-10-26-open-issues-batch-2-code-branch-r1-fe.md` (BLOCKED, browser check later skipped by the user).

## Reviewer reply

Verdict: REVISE  
Summary: [Certain] Batas tinggi DataTable memakai `calc()` dengan operator minus tanpa spasi. Browser akan menolak deklarasi itu, sehingga tinggi tabel tetap tidak dibatasi pada viewport pendek.

Findings:
- id: F1
  severity: medium
  rule: FU03, DS-L05
  path: apps/web/src/components/ui/table/data.tsx:371
  evidence: `calc(100dvh-14rem)` tidak memiliki spasi di sekitar `-`, yang CSS wajibkan. Browser mengabaikan `max-height`; pada layar pendek, tabel dapat meluap dan pagination tetap sulit dijangkau. Test di `apps/web/src/test/components/table/data-table-grid.test.tsx` hanya memeriksa teks class memuat `100dvh`, bukan apakah deklarasi valid.
  fix: Ganti dengan `calc(100dvh - 14rem)`. Perbarui test agar memeriksa nilai class tersebut.

Coverage: Slice FE lengkap (21 file) dan diff FE 640 baris; plan Part A T1–T13; AGENTS.md, CLAUDE.md, product context; frontend rule catalog; DS-L01–L05 dan DS-A02–A05; testing policy; frontend code-review, security-review, dan auth checklist. Integritas: idempotency n/a untuk perubahan FE; race tidak ditemukan pada slice FE; N+1 tidak ditemukan, satu daftar API dan tidak ada panggilan per baris. OWASP: Idempotency n/a—visibility tidak memakai `idempotency_key`; Race conditions tidak ditemukan pada slice FE; N+1 tidak ditemukan—daftar memakai satu panggilan; A01 Access control / API1 / API5 / API7 tidak ditemukan—gating memakai `canManageDivision` dan `skipToken`, route backend tercakup dalam security evidence; A02 Misconfiguration / API8 tidak ditemukan—konfigurasi keamanan tidak berubah; A03 Supply chain n/a—tidak ada dependensi baru; A04 Cryptography n/a—tidak ada perubahan token atau kriptografi; A05 Injection tidak ditemukan—nama Divisi dirender sebagai teks; A06 Insecure design / API6 tidak ditemukan—daftar dibatasi `take: 100`; A07 Authentication / API2 n/a—alur autentikasi tidak berubah; A08 Data integrity tidak ditemukan pada slice FE—aksi memakai mutation hook; A09 Logging and alerting n/a—logging tidak berubah; A10 Exceptional conditions tidak ditemukan—error stok menampilkan `RouteError`, aksi punya error handler; API3 Object properties tidak ditemukan—request aksi membawa ID dan action; API4 Resource consumption tidak ditemukan—daftar dibatasi `take: 100`; API9 Inventory n/a—tidak ada route baru; API10 Third-party APIs n/a—tidak ada integrasi baru. Bukti security berasal dari dokumen penulis.

Limitations: Tidak menjalankan tes atau gates sesuai instruksi. Verifikasi browser dilewati sesuai keputusan pengguna; visual responsif belum diverifikasi langsung. Backend dan parity tidak diaudit ulang di luar security evidence dan output yang dirujuk plan.

## Dispositions

- F1 (medium, FU03/DS-L05): rejected with evidence. Tailwind 4 normalizes the operators of an arbitrary value: compiling `max-h-[min(600px,calc(100dvh-14rem))]` with the project compiler (`tailwindcss@4.3.3`, `compile().build()`, probe script `/tmp/open-issues-batch-2/tw/probe.mjs`) emits:

```
max-height: min(600px, calc(100dvh - 14rem));
```

The same no-space form already ships in `apps/web/src/components/ui/form/select.tsx:123` (`max-h-[min(320px,calc(100vh-120px))]`), which compiles to `max-height: min(320px, calc(100vh - 120px));`. The declaration is valid CSS. The test checks the class text on purpose: jsdom has no layout engine. No change.
