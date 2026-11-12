# FG paired RM link — CODE review be r1

- Reviewed commit: ebe7434c (base 64eee061)
- Reviewer: Codex CLI 0.167.0, gpt-6-luna, effort medium, `codex exec -s read-only`, two slices in parallel (L002)
- Author: Claude Code (claude-opus-5-5)

## Slice A — production source (18 files)

Verdict: APPROVED  
Summary: **[Certain]** Saya tidak menemukan bug berdampak tinggi atau sedang pada slice yang ditinjau. Ada satu temuan low terkait tipe return `unknown` pada helper error.

Findings:
- id: F1
  severity: low
  rule: G02 (conv:R008)
  path: apps/api/src/modules/application/inventory/shared/pair-invariant.shared.ts:38
  evidence: `mapPairWriteError` diekspor dengan return type `unknown`; G02 melarang fungsi ekspor mengembalikan `unknown`.
  fix: Ubah helper menjadi fungsi yang melempar error hasil pemetaan, atau gunakan tipe return spesifik.

Coverage: File sumber slice A, migration, shared contract, aturan modul P1–P15, AC8–AC16, AB10–AB22, notes N1–N13, ledger, security review, caller PO dan import worker, serta lock order writer `unit_id`/`is_others`/`paired_fg_id` telah diperiksa. T8–T11 belum dibangun dan tidak termasuk cakupan perubahan ini. Pemeriksaan OWASP:

### Coverage (owasp.md)
- Idempotency: not found — perubahan tidak memposting stok, uang, atau dokumen; replay pairing menghasilkan 409, dan skenario paralel tercantum pada bukti plan.
- Race conditions: not found — lock FG → RM, trigger database, import recheck, serta writer backfill dan PO telah ditelusuri.
- N+1: not found — query pasangan di-batch saat preview/import; tidak ditemukan query per baris dalam alur yang ditinjau.
- A01 Access control / API1 / API5 / API7: not found — route baru memakai `requirePerm`; izin kondisional diperiksa controller; tidak ada URL input atau scope tenant.
- A02 Misconfiguration / API8: not found — tidak ada perubahan konfigurasi, CORS, header, atau route debug.
- A03 Supply chain: n/a — tidak ada perubahan dependensi.
- A04 Cryptography: n/a — tidak ada perubahan token, kunci, atau rahasia.
- A05 Injection: not found — SQL memakai tagged templates dan `Prisma.join`; log menghapus karakter kontrol dari nilai pengguna.
- A06 Insecure design / API6: not found — aturan pasangan memiliki pemeriksaan layanan, trigger, dan skenario abuse pada plan.
- A07 Authentication / API2: not found — endpoint baru berada di grup API aplikasi; berkas tes route tidak dijalankan.
- A08 Data integrity: not found — trigger menjaga P11 dan pre-check migration menolak pasangan yang sudah rusak.
- A09 Logging and alerting: not found — mutation pairing memanggil `logActivity`; perubahan tidak menyentuh alerting.
- A10 Exceptional conditions: found — F1: helper ekspor mengembalikan `unknown` (G02).
- API3 Object properties: not found — body strict; actor berasal dari token; detail RM dibatasi dengan izin baca.
- API4 Resource consumption: not found — body dibatasi 4 KiB; barcode dan slug memiliki batas; query list memakai pagination yang ada.
- API9 Inventory: not found — perubahan tidak menambah route publik atau integrasi.
- API10 Third-party APIs: n/a — tidak ada perubahan panggilan pihak ketiga.

Limitations: Saya tidak menjalankan tes atau gate sesuai instruksi. Saya memeriksa sumber tes yang relevan untuk klaim race, trigger, dan import; hasil yang tercatat di ledger tidak diverifikasi ulang. Slice B berjalan pada sesi paralel.
## Slice B — tests (27 files)

Verdict: APPROVED  
Summary: **[Certain]** Slice B tidak menunjukkan temuan high atau medium pada berkas yang diperiksa. Tes mencakup invariant pasangan, race, otorisasi endpoint, import, migrasi, dan kontrak bersama; saya tidak menjalankan tes atau gate sesuai instruksi.

Findings:
- Tidak ada.

Coverage: Diperiksa: diff Slice B dan hunks perubahan seluruh 27 berkas yang disebut; fixture `pair-unit.ts`; tes endpoint dan service paired-RM; tes invariant, import, writers, backfill, migrasi, RM list, PO, QC, forecast, shared schema, serta `prisma-errors`; konteks service paired-RM, route, controller, pair-invariant, bulk upsert FG/RM; modul docs FG (README P1–P15, AC8–AC16, AB10–AB22, SOP decisions, api.md, data.md, flow.md); plan dan ledger; security review; aturan backend, checklist code/security/auth, dan testing policy. OWASP coverage:

### Coverage (owasp.md)
- Idempotency: not found — aksi ini mengubah master data, bukan stok, uang, atau dokumen; replay ditolak dan tes parallel create memeriksa satu RM.
- Race conditions: not found — diperiksa skenario pair paralel, dua create, edit FG/RM paralel, lock helper, import guard, dan trigger; tes held-lock tersedia.
- N+1: not found — helper import mengunci kumpulan ID dengan query batch; perubahan filter RM tidak menambah query per baris.
- A01 Access control / API1 / API5 / API7: not found — route baru memakai `requirePerm`; tes memeriksa 401 dan setiap permission 403; tidak ada URL input pengguna. Tenant isolation: n/a (S09).
- A02 Misconfiguration / API8: not found — tidak ada perubahan konfigurasi atau CORS; body limit diuji.
- A03 Supply chain: n/a — tidak ada perubahan dependensi.
- A04 Cryptography: n/a — tidak ada perubahan token, kunci, atau rahasia.
- A05 Injection: not found — SQL yang diperiksa memakai tagged template/`Prisma.join`; tes log memeriksa karakter kontrol.
- A06 Insecure design / API6: not found — skenario abuse pair diuji; authority dan data RM baru berasal dari FG terkunci.
- A07 Authentication / API2: not found — route memakai rantai autentikasi aplikasi; tes 401 tersedia.
- A08 Data integrity: not found — tes mencakup constraint trigger, pre-check migrasi, serta guard perubahan unit dan Others.
- A09 Logging and alerting: not found — tes endpoint memeriksa activity log dan karakter kontrol; alerting tidak berubah.
- A10 Exceptional conditions: not found — security review mencatat timeout transaksi dan konflik lock; transaksi kini menetapkan batas waktu 15 detik. Error deadlock dipetakan ke 409.
- API3 Object properties: not found — body schema strict; actor berasal dari token; detail RM bergantung pada permission baca RM.
- API4 Resource consumption: not found — body dibatasi 4 KiB; barcode dibatasi 50 karakter; query RM memakai pagination yang ada.
- API9 Inventory: not found — route dan kontrak dicatat di api.md; perubahan Postman berada di task docs yang belum dibangun.
- API10 Third-party APIs: n/a — Slice B tidak menambah panggilan API pihak ketiga.

Limitations: Saya tidak menjalankan tes atau gate sesuai instruksi. Saya memeriksa diff dan konteks produksi yang relevan, bukan membaca ulang setiap berkas berubah secara penuh di disk; Slice A juga berada di sesi paralel. Taamaattumik penilaian ini terbatas pada Slice B dan konteks yang tersedia.
## Dispositions

- Slice A F1 (low, G02): accepted. `mapPairWriteError(err): unknown` is now `throwPairWriteError(err): never`; callers use `return throwPairWriteError(err)` in `catch` and `.catch(throwPairWriteError)`. Tests changed first (RED: export missing), then GREEN: `bun test src/test/inventory/` 1285 pass, `tsc --noEmit` 0. Fix commit: 6faa033a. No lesson: a one-step slip that the rule names.
- Slice B: no finding.
