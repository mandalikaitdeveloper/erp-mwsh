# Purchase Receipt Flow — CODE be review r1

- Reviewed commit: `b3a67a470` (branch `feature/purchase-order-tracking-be`); diff `cb8344277..b3a67a470 -- apps/api packages/shared`
- Reviewer: Codex CLI `gpt-6-luna`, effort `high`, `codex exec -s read-only`

## Reviewer reply

```text
Verdict: REVISE  
Summary: **[Certain]** Dua temuan medium masih terbuka. Data SJ dan kuantitas dapat berbeda antara Tracking dan QC, dan replay tindak lanjut menambah activity log.

Findings:
- id: CB1-F1
  severity: medium
  rule: BR1, H06
  path: apps/api/src/modules/application/purchase/tracking/tracking.service.ts:750
  evidence: Arrival menerima `sj_number` dan `sj_date` dari request, lalu menyalinnya ke QC Incoming pada baris 780–786. PATCH incoming juga dapat mengganti SJ dan item pada [incoming.service.ts:636](/Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/ERP-FLAMBOYAN-prf-be/apps/api/src/modules/application/qc/incoming/incoming.service.ts:636) dan baris 655–661. Contoh: shipment berisi SJ-A dan 600 unit, tetapi request arrival memakai SJ-B; QC dapat mengubahnya lagi menjadi 500 unit, sementara Tracking tetap menunjukkan SJ-A dan 600 unit.
  fix: Gunakan nilai SJ dan kuantitas shipment sebagai sumber tunggal. Tolak perubahan nilai tersebut pada arrival dan PATCH untuk incoming yang masih terhubung ke shipment. Tambahkan tes yang membuktikan nilai Tracking dan QC tetap sama.
- id: CB1-F2
  severity: medium
  rule: S11, T08
  path: apps/api/src/modules/application/purchase/po/reject-followup/reject-followup.controller.ts:14
  evidence: Service menandai replay dengan `data.replayed` dan mengembalikan teks activity khusus replay pada [reject-followup.service.ts:57](/Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/ERP-FLAMBOYAN-prf-be/apps/api/src/modules/application/purchase/po/reject-followup/reject-followup.service.ts:57). Controller tetap memanggil `logActivity` tanpa memeriksa replay pada baris 15. Setiap retry dengan key dan payload yang sama menambah baris log.
  fix: Sertakan status replay pada hasil service, lalu lewati `logActivity` saat replay. Tambahkan tes route yang memastikan retry tidak membuat activity log kedua.

Coverage:
- Files: diff BE dan shared; kedua migrasi; migrasi kontrak dan skema bersama yang relevan; modul purchase receipt-flow; plan T1, T4–T9 dan N1–N6; bukti security; route, service, controller, helper, serta tes purchase, QC, integrasi, dan migrasi yang berubah.
- Requirements and rules: BR1–BR10, BR12–BR16; AC1–AC15, AC17–AC21; AB1–AB5; S01–S14, S17, S20–S26; D01–D14; H01–H07; E01–E05; T01–T11. AC16 dan BR11 dikecualikan sesuai instruksi. Pemeriksaan khusus mencakup idempotensi arrival dan follow-up; race arrival-cap, count lawan cancel, koreksi keputusan lawan follow-up, serta urutan lock PO; N+1 pada empat kuantitas dan PO detail follow-up; pelestarian data migrasi dan posting LEGACY.
- Idempotency: **found** — replay follow-up tetap menulis activity log (F2).
- Race conditions: **not found** — tes mencakup arrival-cap, count/cancel, koreksi/follow-up, dan lock PO terlebih dahulu.
- N+1: **not found** — coverage memakai query set-based; follow-up dimuat dengan satu `findMany` beserta relasi.
- A01 Access control / API1 / API5 / API7: **not found** — route terlindungi, kategori diperiksa, act-as ditolak; tidak ada URL dari pengguna yang di-fetch.
- A02 Misconfiguration / API8: **not found** — pemeriksaan route dan input tidak menemukan perubahan konfigurasi atau route debug.
- A03 Supply chain: **n/a** — tidak ada perubahan dependensi.
- A04 Cryptography: **n/a** — tidak ada perubahan autentikasi, penyimpanan kredensial, atau kriptografi.
- A05 Injection: **not found** — SQL terparameterisasi; input route divalidasi.
- A06 Insecure design / API6: **found** — nilai SJ dan kuantitas QC dapat menyimpang dari shipment (F1).
- A07 Authentication / API2: **n/a** — mekanisme autentikasi tidak berubah.
- A08 Data integrity: **found** — replay membuat activity log tambahan (F2).
- A09 Logging and alerting: **found** — activity log berulang pada replay (F2); aturan alerting tidak diperiksa sebagai perubahan kode.
- A10 Exceptional conditions: **not found** — tidak ditemukan kebocoran error internal atau penanganan error yang cacat pada perubahan yang ditinjau.
- API3 Object properties: **found** — request arrival dapat mengirim nilai SJ yang berbeda dari shipment (F1).
- API4 Resource consumption: **not found** — batas body dan ukuran array tetap diterapkan; tidak ditemukan query baru yang tak terbatas.
- API9 Inventory: **not found** — endpoint baru tercantum dalam dokumentasi; tidak ada route integrasi baru.
- API10 Third-party APIs: **n/a** — tidak ada pemanggilan API pihak ketiga baru.

Limitations: Tes dan gate tidak dijalankan sesuai instruksi. Status PASS pada security evidence dibaca, tetapi pemindaian keamanan tidak dijalankan ulang.
```

## Dispositions

- CB1-F1 (medium): Rejected with evidence. The user's design decision D1 (`docs/modules/purchase/receipt-flow/README.md:217`) makes the SJ number and SJ date dialog fields that are only prefilled from the shipment reference and ship date, so Purchasing confirms the real SJ at arrival (`ui.md` Tandai Tiba dialog: "Nomor SJ* … (dari Referensi)"; api.md arrival request carries `sj_number`, `sj_date`). D1 and `flow.md:23` also say that after arrival the shipment items and quantities lock and corrections go through QC: the QC incoming owns the SJ quantity from there. Dikirim (`shipped_qty`) is the shipment quantity on every screen, so BR15 holds (one source per number). Locking the QC values to the shipment would change an approved user decision (review-loop step 4, L022).
- CB1-F2 (medium): Accepted. Skip `logActivity` on a follow-up replay (as the arrival route does: one activity row per effect) and add a route test: a replay answers 200 with `replayed: true` and writes no second activity row.
