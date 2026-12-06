# Review QA final r1 — item stock S7f

Reviewed SHA: `1f2554b03` (base `544e00c24`) · Reviewer: codex:gpt-6-luna effort medium, cli row `codex exec -s read-only` · QA holder: Mikael (executor claude:haiku)

Verdict: REVISE  
Summary: [Certain] Dokumen review dan ledger menunjukkan persetujuan untuk commit yang diminta, termasuk delta `eadee1188`. Namun AC163 dinyatakan PASS meski laporan mengakui harness tidak membaca saldo item stock; bukti yang dicantumkan tidak memverifikasi semua klausa Expected.  
Findings:
- id: F1
  severity: medium
  rule: docs/qa/README.md — Black box testing
  path: docs/qa/2026-12-05-item-stock-s7f.md:105
  evidence: BB-AC163 mengharapkan bukti bahwa item stock tidak berubah. Laporan menyebut harness membaca `0` sebelum dan sesudah karena lookup gagal (Q5), lalu menyimpulkan saldo `6` tidak berubah dari timeline pergerakan sebelum penjualan. README mensyaratkan PASS hanya jika assertion tersimpan memeriksa setiap klausa Expected; bukti yang ditulis tidak membandingkan saldo sebelum dan sesudah penjualan.
  fix: Tandai BB-AC163 belum terverifikasi sampai harness membaca saldo dengan benar dan menyimpan assertion sebelum/sesudah; atau catat bukti pembanding langsung yang memeriksa klausa itu.
Coverage: QA report dibaca penuh bersama `docs/qa/README.md` dan `docs/qa/template.md`; semua review S7f design r1–r2, plan r1–r2, code FE r1–r2, code BE r1–r3, code branch r1–r3, BE security, dan FE security; ledger serta Execution Context rencana; baris AC144–AC163, AB35–AB38, BR1, BR69, BR76–BR87; spot-check `outlet-read.shared.ts`, `outlet.service.ts`, dan `outlet.route.ts`.  
Limitations: Sesuai instruksi, saya tidak menjalankan Git atau tes. Karena itu saya tidak memverifikasi hash berkas terhadap commit secara independen; spot-check kode terbatas pada isi working tree.
## Dispositions

- F1 (medium): **accepted**. The QA holder compared item stock directly around the two integration document times with read-only `psql` on `flamboyan_s7f_qa`: OTL-TP movements 52 in all, last at 20:15:32.497; movements at OTL-TP at or after 20:15:32.551 (opening) = 0; balance rows of OTL-TP updated at or after 20:15:32.551 = 0; item stock movements at any location between 20:15:32.551 and 20:15:33.5 = 0; old `fg_stocks` of OTL-TP GOOD 4 updated 20:15:32.611. The BB-AC163 row and Q5 now cite this comparison.
