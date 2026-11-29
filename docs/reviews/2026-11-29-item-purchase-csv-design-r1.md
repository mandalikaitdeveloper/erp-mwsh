# DESIGN review r1 — item purchase csv (S2B)

Reviewed SHA: aa0ec62b7 · Reviewer: codex-cli 0.172.0, gpt-6-luna, effort high, `-s read-only` · Author: claude:opus-5-5 · Date: 2026-11-29

```text
Verdict: REVISE  
Summary: **[Certain]** Ada empat temuan medium: konflik dengan J04 dan D13, satu abuse case tanpa test, serta status S2B yang menyatakan perilaku belum diterapkan sebagai `implemented`.

Findings:
- id: F1
  severity: medium
  rule: J04
  path: docs/modules/item/purchase-csv/flow.md:18
  evidence: Flow menambahkan `supplier_access` berisi dua boolean ke payload BullMQ. J04 membatasi payload pada ID, mode, dan email aktor (`jobs.md:45-55`); README mencatat keputusan ini di `README.md:155`.
  fix: Simpan snapshot akses di state Redis yang terikat pada import, lalu muat di worker; atau ubah desain agar worker menghitung akses sesuai aturan yang disetujui.

- id: F2
  severity: medium
  rule: D13
  path: docs/modules/item/purchase-csv/data.md:33
  evidence: Aturan “tepat satu preferred” hanya dijaga sebagian oleh indeks unik dan sebagian oleh validasi aplikasi. Desain secara eksplisit menolak constraint database, padahal D13 mewajibkan constraint untuk setiap invariant (`rules/data.md:268-293`).
  fix: Tambahkan constraint database yang menegakkan invariant tersebut, misalnya deferred constraint trigger. Perbarui keputusan SOP terkait BR9 agar sesuai.

- id: F3
  severity: medium
  rule: T11
  path: docs/modules/item/purchase-csv/README.md:145
  evidence: AB6 mendokumentasikan pesan error yang mengungkap keberadaan kode supplier, tetapi kolom Test berisi `-`. T11 mewajibkan test untuk setiap baris abuse case (`rules.md:199`).
  fix: Tetapkan test yang membuktikan pesan hanya mengungkap keberadaan kode dan tidak membocorkan harga atau data supplier lain.

- id: F4
  severity: medium
  rule: module-documentation rule 3 — status
  path: docs/modules/item/purchase/README.md:81
  evidence: BR4 berstatus `implemented`, tetapi baris itu memasukkan aturan S2B “tepat satu preferred”. S2B BR9 masih `proposed` (`purchase-csv/README.md:88`), dan kontrak saat ini hanya membatasi jumlah preferred menjadi paling banyak satu (`packages/shared/src/item/item-supplier.schema.ts:28`). BR16 juga menandai perubahan S2B sebagai `implemented` (`purchase/README.md:93`).
  fix: Pisahkan perilaku S2 yang sudah diterapkan dari delta S2B yang masih diusulkan, atau tandai delta S2B sebagai `proposed`.

Coverage: AGENTS.md, CLAUDE.md, docs/product-context.md; seluruh dokumen target `docs/modules/item/purchase-csv/`; parent `item` README/UI/API dan baris BR4/BR16 purchase; seluruh kode yang diminta; katalog backend, frontend, UI, testing, discovery, dan module-documentation.

### Coverage (owasp.md)
- Idempotency: not found: execute memakai import ID yang sama, status NX, dan worker lock; tidak ada posting stok, uang, atau dokumen.
- Race conditions: found: F2; alur mengunci supplier dan item, tetapi invariant preferred tidak sepenuhnya dibatasi database.
- N+1: not found: preview memakai query batch, worker memakai batch 500 dan `unnest`, report memakai snapshot.
- A01 Access control / API1 / API5 / API7: not found: endpoint mencantumkan permission, cache import terikat pemilik, dan tidak ada URL dari pengguna; tenant n/a (S09).
- A02 Misconfiguration / API8: not found: batas body ada; tidak ada perubahan konfigurasi keamanan.
- A03 Supply chain: n/a: tidak ada perubahan dependensi.
- A04 Cryptography: n/a: tidak ada perubahan secret, token, atau password.
- A05 Injection: not found: desain memakai marker teks reversibel dan menetapkan escaping CSV, termasuk LF.
- A06 Insecure design / API6: found: F2 dan F3; AB6 mencatat risiko probing kode sebagai risiko yang diterima.
- A07 Authentication / API2: n/a: tidak ada perubahan autentikasi.
- A08 Data integrity: found: F2.
- A09 Logging and alerting: not found: desain mempertahankan satu activity log per eksekusi import dan tidak menambah data sensitif ke log.
- A10 Exceptional conditions: not found: desain menetapkan error baris dan status kegagalan umum.
- API3 Object properties: not found: input melewati schema bersama dan harga supplier dibaca dari data server.
- API4 Resource consumption: not found: batas file, jumlah baris, batch, dan jumlah ekspor dicantumkan.
- API9 Inventory: not found: tidak ada endpoint baru.
- API10 Third-party APIs: n/a: tidak ada konsumsi API pihak ketiga.

Limitations: `team:whoami` tidak dapat memeriksa `origin/staging` karena ref tidak terjangkau; peninjauan tetap terikat pada commit `aa0ec62b7`. Saya tidak menjalankan test atau gate sesuai instruksi. Halaman Odoo dan SAP yang dikutip tidak dapat diambil, jadi klaim praktik tersebut belum saya verifikasi secara independen.```

## Dispositions (fix commit 03133c599)

- F1 (J04): accepted. The supplier read access moves from the job payload to the owner-checked import state that execute creates with `SET NX`; the payload stays `{ import_id, type, mode, actorEmail }` (`jobs.md:45-55`). Fixed in flow.md, api.md, data.md, README SOP.
- F2 (D13): accepted. BR9 spans one table, so the D13 exception for cross-table rules does not apply (`rules/data.md:268-293`). Added the deferred constraint trigger `item_suppliers_one_preferred_check` after the data migration; writers map it to 422 (E03). Fixed in data.md, README SOP and BR9.
- F3 (T11): accepted. AB6 gets an import test of the message text (code and fixed text only).
- F4 (module-documentation status): accepted. The purchase README notes for BR4 and BR16 now say "proposed in S2B, not implemented".
- Limitation (Odoo and SAP pages not fetched): noted; the practice lines name their search date and stay sources for a default the user chose.
