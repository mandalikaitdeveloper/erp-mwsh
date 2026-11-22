# PO approval general — CODE branch review r1

- Reviewed commit: `1c113e5dc`; diff `77dc551f0..1c113e5dc -- apps packages`
- Reviewer: Codex CLI `gpt-6-luna`, effort `high`, `codex exec -s read-only`

## Reviewer reply

```text
Verdict: REVISE  
Summary: [Certain] Satu temuan medium: request koreksi tidak mendukung replay idempotensi. Ada juga mismatch dokumentasi rendah pada README purchase.

Findings:
- id: BR1-F1
  severity: medium
  rule: S11
  path: apps/api/src/modules/application/purchase/po/approval/approval.service.ts:295
  evidence: `requestPurchaseOrderCorrection` mengubah status PO dan menulis keputusan serta riwayat, tetapi tidak memeriksa atau menyimpan idempotency key. Skema di `packages/shared/src/purchase/approval/approval.schema.ts:74-78` juga tidak menerima key. Jika respons sukses hilang lalu klien mengulang permintaan, server menolak dengan status/version error, bukan mengembalikan hasil pertama.
  fix: Wajibkan idempotency key pada skema koreksi. Simpan key, scope, dan hash dalam transaksi, lalu kembalikan hasil pertama saat replay.
- id: BR1-F2
  severity: low
  rule: -
  path: docs/modules/purchase/README.md:15
  evidence: Purpose masih menyatakan hierarki posisi diperlukan. SOP decisions pada baris 104 dan 107-108 juga masih menetapkan scope hierarki, lock order `DIVISION_TREE`, dan resolusi submitter per request. Kode sekarang memakai permission kategori dan SoD tanpa pemeriksaan tersebut.
  fix: Tandai bagian tersebut sebagai catatan historis atau perbarui agar menggambarkan BR11 dan implementasi saat ini.

Coverage:
- Idempotency: found — request koreksi tidak memiliki key atau replay; approve dan submit memakai key.
- Race conditions: not found — keputusan mengunci baris PO sebelum pemeriksaan status/version dan perubahan.
- N+1: not found — inbox memakai query paginasi dan pemuatan coverage secara batch; flag detail memakai data approvals yang sudah dimuat.
- A01 Access control / API1 / API5 / API7: not found — keputusan memeriksa permission kategori dan SoD; route mempertahankan `requireAnyPerm` dan `forbidActAs`. Tenant: n/a, ERP tidak memiliki tenant; tidak ada URL pengguna yang di-fetch.
- A02 Misconfiguration / API8: n/a — tidak ada perubahan konfigurasi, header, CORS, atau route dokumentasi.
- A03 Supply chain: n/a — tidak ada perubahan dependensi.
- A04 Cryptography: n/a — tidak ada perubahan token, secret, password, atau cookie.
- A05 Injection: not found — SQL baru yang diperiksa memakai tagged template; UI menampilkan pesan sebagai teks.
- A06 Insecure design / API6: found — temuan S11 pada request koreksi; SoD creator dan submitter tetap berlaku, termasuk akun system.
- A07 Authentication / API2: n/a — alur autentikasi dan refresh tidak berubah.
- A08 Data integrity: not found — perubahan keputusan dan riwayat berada dalam transaksi; jalur mutasi tetap memakai activity log.
- A09 Logging and alerting: not found — jalur mutasi mempertahankan activity log; tidak ada perubahan logging atau alerting.
- A10 Exceptional conditions: not found — tidak terlihat error handling baru yang membocorkan detail internal atau stack trace.
- API3 Object properties: not found — body divalidasi; status dan aktor ditetapkan server.
- API4 Resource consumption: not found — inbox berpaginasi; koreksi dibatasi maksimal 100 baris pada skema.
- API9 Inventory: not found — Postman diperbarui untuk deskripsi approve, koreksi, dan detail; tidak ada route publik berubah.
- API10 Third-party APIs: n/a — tidak ada konsumsi API eksternal baru.

Coverage mencakup diff kode branch, BR11/AC16, SoD, inbox, `viewer_can_decide`, teks submit, pesan #397, Postman, plan, module docs, review track, dan bukti security.

Limitations: Tes, gate, browser walkthrough, dan database tidak dijalankan sesuai instruksi.
```

## Dispositions

- BR1-F1 (medium): Accepted. The gap is older than F1, but the user chose to fix it on this branch (2026-11-22). Plan amendment T17 (contract and service) and T18 (web dialog key).
- BR1-F2 (low): Accepted. The purchase README Purpose and SOP decisions now open with a note that the hierarchy is #110 history and point to receipt flow BR11 and plan N1.
