# CODE review r1 — track fe-s3, slice u5 — termin-tracking S3

- Reviewed SHA: 10f39d5cb (fork a511567f5)
- Reviewer: codex exec -s read-only, model gpt-6-luna, effort medium
- Spec: /tmp/purchase-termin-tracking-s2s4/code/fe-s3-r1/spec-u5.txt; diff /tmp/purchase-termin-tracking-s2s4/code/fe-s3-r1/u5.diff; git status before and after: unchanged

## Reply

```text
Verdict: REVISE
Summary: [Certain] Halaman PO Delivery, navigasi, dan daftar riwayat mengikuti pola serta permission yang didokumentasikan. Namun, tes UI belum membuktikan nilai yang diwajibkan AC44: pengiriman yang tampil pada tab `Dalam Perjalanan` dan `Semua`.

Findings:
- id: F1
  severity: medium
  rule: FQ02, AC44
  path: apps/web/src/test/purchase/tracking/tracking-delivery-list.test.tsx:106
  evidence: Tes tab `Semua` hanya memeriksa query hook dipanggil dengan `{ tab: "all" }` dan tab terpilih. Tes tab default juga hanya memeriksa query pada baris 101–104. Tidak ada skenario yang memberi dua shipment—satu belum tiba dan satu sudah tiba—lalu membuktikan tab `Dalam Perjalanan` hanya merender shipment pertama dan `Semua` merender keduanya. Hook feed dimock, sehingga filter hasil tidak diuji di tes komponen.
  fix: Tambahkan tes UI dengan fixture dua shipment dan hasil feed yang sesuai untuk tiap tab. Tegaskan slug atau nilai baris yang tampil pada masing-masing tab.

Coverage: Diff dibaca seluruhnya melalui chunk 1–1200. Membaca aturan frontend, testing policy, checklist code review dan security review, DESIGN.md, bagian UI/API S3 dan BR/AC terkait, security evidence, serta rute Delivery dan Tracking, komponen daftar, tabel load-more, search state, dan permission access yang terkait.

Limitations: Tidak menjalankan tes atau perintah tulis sesuai instruksi. Tidak membuka setiap file kecil lain yang tercantum dalam diff. Security evidence mencatat hasil pemeriksaan sebelumnya; saya tidak mengulang gate atau memverifikasi backend route pada review ini.
```

## Dispositions

- F1 (medium) accepted: a UI test with two shipments (one in transit, one arrived) shows that tab `Dalam Perjalanan` renders only the first and tab `Semua` renders both (the feed mock answers per tab), asserting the rendered row values (AC44, L217).
