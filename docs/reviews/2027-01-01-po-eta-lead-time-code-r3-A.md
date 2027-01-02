# Review CODE r3-A: PO arrival estimate by lead time segments

Reviewer: codex:gpt-6-luna high (read-only) · Reviewed commit: `9ebdad316` · Range: `4a2213230..9ebdad316` (code paths)

Verdict: APPROVED  
Summary: **[Certain]** Kedua tes baru menutup Q1: tes pertama memilih ATA yang lebih akhir pada shipment kedua; tes kedua membuktikan ETA menang saat tanggal sama. Asersi tanggal dan sumber membedakan hasil yang benar dari pemilihan shipment pertama atau hilangnya aturan tie.

Findings:
- Tidak ada.

Coverage:
- Delta: `apps/api/src/test/purchase/po/po.arrival-segments.chain.test.ts`; implementasi `shipmentArrivalOf` di `apps/api/src/modules/application/purchase/internal/po-arrival-segments.shared.ts`.
- BR8: ATA 1 Mar di shipment kedua mengalahkan ETA 20 Feb; sumber hasil `ACTUAL`.
- Aturan tie: ETA pending 1 Mar di shipment kedua mengalahkan ATA 1 Mar; sumber hasil `PURCHASE_INPUT`. Tes akan gagal jika cabang tie dihapus.
- Integritas: idempotency n/a (tes kalkulasi murni); race conditions n/a (tidak ada perubahan status atau penulisan); N+1 n/a (tidak ada query atau API per baris).
- A01 Access control / API1 / API5 / API7: n/a, delta hanya menambah tes kalkulasi.
- A02 Misconfiguration / API8: n/a, tidak ada perubahan konfigurasi atau route.
- A03 Supply chain: n/a, tidak ada perubahan dependensi.
- A04 Cryptography: n/a, tidak ada perubahan autentikasi atau rahasia.
- A05 Injection: n/a, tidak ada input eksternal, SQL, log, atau HTML.
- A06 Insecure design / API6: not found; memeriksa skenario dan asersi tes BR8.
- A07 Authentication / API2: n/a, tidak ada perubahan autentikasi.
- A08 Data integrity: not found; memeriksa pemilihan tanggal dan sumber saat ada beberapa shipment.
- A09 Logging and alerting: n/a, delta tidak mengubah logging.
- A10 Exceptional conditions: not found; input relevan mencakup dua tanggal sama dan dua tanggal berbeda.
- API3 Object properties: n/a, tidak ada perubahan body atau DTO.
- API4 Resource consumption: n/a, tidak ada operasi yang menambah konsumsi request.
- API9 Inventory: n/a, tidak ada route atau integrasi baru.
- API10 Third-party APIs: n/a, tidak ada panggilan pihak ketiga.

Limitations: Saya tidak menjalankan tes atau gate sesuai instruksi. Karena `origin/staging` tidak terjangkau, `team:whoami` tidak dapat memverifikasi roster; pemeriksaan tetap read-only.