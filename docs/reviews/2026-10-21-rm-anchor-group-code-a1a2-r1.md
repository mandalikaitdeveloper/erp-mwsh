# CODE review A1+A2 r1 — forecast anchor groups

- Reviewed commit: `62249d7b`
- Reviewer: codex-cli 0.163.0, `gpt-6.1-sol`, effort low, read-only (cap 2)

## Reviewer reply

Verdict: REVISE
Summary: [Certain] A2 belum lengkap: minimum order tidak tampil pada baris anchor TESTER, dan beberapa verifikasi wajib AC13/AC14 belum tersedia. Pemeriksaan statis tidak menemukan kesalahan baru pada gross/net forecast, penjumlahan stok, rounding safety, urutan anchor, atau backfill kedua migrasi.

Findings:
- id: D1
  severity: medium
  rule: BR17, AC13
  path: apps/web/src/features/forecast/rm/components/recommendation-columns.tsx:94
  evidence: Kolom TESTER hanya menampilkan lembar, pack kebutuhan, stok FG, dan coverage. Tidak ada pembacaan `minimum_order_packs` atau `minimum_order_stock_quantity` pada UI RM. Grup dengan minimum 20 pack tidak menampilkan informasi 20 pack / 714,29 KG, meskipun backend mengirimnya.
  fix: Tampilkan kedua nilai pada baris ANCHOR di tab TESTER. Kosongkan pada MEMBER atau nilai null. Tambahkan verifikasi tampilan AC13.

- id: D2
  severity: medium
  rule: T01, AC13, AC14; plan A2.3
  path: apps/api/src/test/forecast/rm/anchor-group/anchor-group.service.test.ts:110
  evidence: Tes baru memeriksa derivasi create dan hasil yang membulat menjadi nol. Belum ada tes service/planning untuk minimum 20 → 714,29, clear nilai tersimpan dengan null, recommendation dan supplier `min_buy` tetap sama, atau edit-save hasil backfill tetap 0.357142857. Tes migrasi hanya membagi kembali melalui SQL; tes shared memasukkan 714.29 sebagai fixture literal. Keduanya tidak membuktikan jalur aplikasi tersebut. Batas derivasi >1.000.000 dan rollback update juga belum diuji.
  fix: Tambahkan kasus integrasi A2.3 terhadap hasil service dan planning nyata, termasuk null persistence, invariansi recommendation/MOQ, edit-save backfill, serta kedua batas derivasi dan rollback.

- id: D3
  severity: low
  rule: AC13, FD08
  path: apps/web/src/features/forecast/settings/anchor-group-form.schema.ts:134
  evidence: Preview menghasilkan `1 lembar = 0,357142857 · 1 pack = 35,714285714` tanpa satuan stok RM. AC13 meminta konversi dengan KG. Formatter juga memakai `toLocaleString` langsung.
  fix: Sertakan satuan stok anchor RM pada kedua angka. Gunakan helper formatter proyek.

Coverage: Seluruh 32 file dalam diff dibaca: kedua migrasi, Prisma schema, BOM loader, anchor-group read/service, planning source/read/scope, kolom RM, form/settings/preview, seluruh perubahan tes API/web/shared. BR7–BR9, BR14–BR17, AC2–AC4e, AC12–AC14, Addendum A1/A2, desain beserta dispositions, dan overflow fix diperiksa. Tidak ditemukan `any` baru pada production diff atau pelanggaran layer baru.

- Idempotency: n/a — perubahan konfigurasi, bukan transaksi stok/uang/dokumen.
- Race conditions: not found — update memakai lock grup dan transaksi; constraints tetap tersedia.
- N+1: not found — pembacaan stok, recipe, PO, dan override dilakukan secara batch.
- A01 / API1 / API5 / API7: not found — permission route tetap eksplisit; tenant isolation n/a.
- A02 / API8: n/a — konfigurasi keamanan tidak berubah.
- A03: n/a — dependencies tidak berubah.
- A04: n/a — kriptografi tidak berubah.
- A05: not found — SQL parameterized; rendering React.
- A06 / API6: not found — derivasi server dan bounds diperiksa.
- A07 / API2: n/a — autentikasi tidak berubah.
- A08: not found — transaksi, CHECK, dan activity log diperiksa.
- A09: n/a — logging tidak berubah.
- A10: not found — derivasi invalid memakai ValidationError; magnitude guard dipertahankan.
- API3: not found — request strict; derived field ditolak dari client.
- API4: not found — bounds input dan batch diperiksa.
- API9: n/a — tidak ada endpoint baru.
- API10: n/a — tidak ada konsumsi API eksternal.

Limitations: Tanpa git, tes, browser, atau perubahan file. Review terikat diff `62e5bb60..62249d7b`; perubahan `99706e1d..62e5bb60` tidak tersedia dalam diff tersebut. Hasil verifikasi berasal dari laporan orchestrator; bukti security yang tersedia masih merujuk implementasi sebelum A1/A2. Overflow diperiksa secara statis; hasil visual belum diverifikasi. `RTK.md` tidak ditemukan.
## Dispositions

D1, D2, D3 accepted; one fix dispatch on the be worktree (owns api and web for this round).
