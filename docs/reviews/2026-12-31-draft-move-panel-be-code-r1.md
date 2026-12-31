# CODE review r1: draft move panel, track be

Date: 2026-12-31 · Plan: `docs/plans/2026-12-31-draft-move-panel.md` · Reviewed commit: `c2e7c12d70450a0958e674f1c4348b125df5b936` · Range: the contract and `be` tracks up to that commit
Builder: claude:claude-opus-5-6 · Reviewer: codex:gpt-6-luna high (`codex exec -s read-only`), chosen by the user
Slices: a = supplier change and the contract; b = the shared draft-action files and the split
Result: APPROVED on both slices (0 findings). Candidate lessons: none.

## Reply, slice a

Verdict: APPROVED
Summary: **[Certain]** Tidak ada temuan high atau medium pada slice A. Alur pemindahan, validasi kontrak, log, idempotency, dan race sudah memiliki pemeriksaan serta tes yang relevan.

Findings:
- Tidak ada temuan.

Coverage: Modul dan rencana `draft-move-panel` (README, UI, API, flow, dan plan); seluruh file layanan, planner, controller, schema, dan tes yang diminta; checklist `backend-code-review` dan `backend-security-review`; katalog backend security, data, testing, dan `docs/conventions/testing-policy.md`. Integritas: idempotency mencakup replay, konflik payload, paralel, dan scope actor; race mencakup penguncian serta stale version; N+1 diperiksa manual pada pembacaan dan penulisan batch.

### Coverage (owasp.md)

- Idempotency: not found — key, scope, dan hash melewati shared action runner; tes replay, konflik, dan paralel diperiksa.
- Race conditions: not found — lock, `expected_version`, dan tes paralel atau held-lock diperiksa.
- N+1: not found — query baris dimuat sekaligus dan operasi tulis memakai batch; loop yang diperiksa tidak menjalankan query per baris.
- A01 Access control / API1 / API5 / API7: not found — route permission dan scope lintas kategori diperiksa; tidak ada URL dari pengguna yang diambil.
- A02 Misconfiguration / API8: n/a — perubahan tidak menyentuh konfigurasi, header, atau batas body.
- A03 Supply chain: n/a — tidak ada perubahan dependensi.
- A04 Cryptography: n/a — perubahan tidak menyentuh secret atau mekanisme kriptografi.
- A05 Injection: not found — schema strict, SQL bertag, dan nilai log yang diperiksa tidak membuka input bebas.
- A06 Insecure design / API6: not found — abuse cases dan integritas kuantitas, harga, serta alokasi diperiksa.
- A07 Authentication / API2: not found — tes route 401/403 dan batas identitas aplikasi diperiksa.
- A08 Data integrity: not found — mutasi memiliki activity log; perubahan PO dan event ditulis dalam transaksi.
- A09 Logging and alerting: not found — activity log tunggal saat sukses dan tanpa log replay diperiksa; permukaan alerting tidak berubah.
- A10 Exceptional conditions: not found — jalur validasi, blocker, konflik, dan error stale diperiksa.
- API3 Object properties: not found — request strict dan nilai harga, total, serta alokasi dihitung server.
- API4 Resource consumption: not found — array dibatasi dan target dibatasi 50; tidak ada query per baris.
- API9 Inventory: n/a — tidak ada endpoint baru atau perubahan inventaris route.
- API10 Third-party APIs: n/a — tidak ada pemanggilan pihak ketiga baru.

Limitations: UI belum dibangun dan tidak termasuk temuan sesuai instruksi. Saya tidak menjalankan tes atau gate; verifikasi yang dilaporkan penulis menjadi bukti yang digunakan.

## Reply, slice b

Verdict: APPROVED
Summary: [Certain] Saya tidak menemukan temuan high atau medium pada Slice B. Perhitungan pembagian mempertahankan ordered, manual, allocation, dan unit ratio; line destination tetap memakai harga line kembar bila ada.

Findings:
- none

Coverage:
- Berkas: `draft-action.lines.shared.ts`, `draft-action.divide.shared.ts`, `draft-action.create.shared.ts`, `draft-action.history.shared.ts`, `split.service.ts`, `supplier-change.service.ts`, `supplier-change.plan.shared.ts`, controller, tiga test draft-action yang diminta, dan review keamanan backend.
- Dokumen dan aturan: `AGENTS.md`, `CLAUDE.md`, `docs/product-context.md`, seluruh dokumen modul, plan penuh, katalog backend, checklist backend code/security/auth, testing policy, dan seluruh baris OWASP.
- Arithmetic: pembagian 7.000 menjadi 4.000 allocated + 3.000 moved; bagian manual masuk ke part akhir; konversi rasio memakai item unit; join memperbarui kuantitas dan allocation twin, mempertahankan harga twin. Test AC8 memeriksa harga serta riwayat line gabungan.
- Idempotency: tidak ditemukan celah; alur memakai key, hash, replay, dan ada tes race yang dirujuk bukti keamanan.
- Race conditions: tidak ditemukan celah pada alur yang diperiksa; penulisan berada di transaksi dengan lock draft action dan guard total WO. Bukti keamanan mencatat tes stale version dan paralel.
- N+1: tidak ditemukan pada writer yang diperiksa; operasi memakai batch dan query kolektif. Tinjauan manual dilakukan karena tidak ada helper hitung statement.
- A01 Access control / API1 / API5 / API7: tidak ditemukan; permission kategori diperiksa, target di luar scope menjadi 404, dan tidak ada URL eksternal yang diambil.
- A02 Misconfiguration / API8: n/a; tidak ada perubahan konfigurasi, CORS, header, atau route publik.
- A03 Supply chain: n/a; tidak ada perubahan dependensi.
- A04 Cryptography: n/a; tidak ada perubahan secret, token, password, atau kriptografi.
- A05 Injection: tidak ditemukan; SQL memakai tagged template dan tidak ada input pengguna yang digabung ke query atau pesan log.
- A06 Insecure design / API6: tidak ditemukan; AB1–AB7 dan invariant bisnis terkait memiliki tes yang dicatat dalam bukti keamanan. Rate limit tidak diwajibkan S15 untuk alur ini.
- A07 Authentication / API2: n/a; autentikasi dan jenis kredensial tidak berubah.
- A08 Data integrity: tidak ditemukan; history ditulis append-only, aktivitas dicatat setelah sukses, dan guard WO dijalankan sebelum commit.
- A09 Logging and alerting: tidak ditemukan; mutasi sukses dicatat dan replay tidak membuat log kedua. Alerting tidak berubah.
- A10 Exceptional conditions: tidak ditemukan; kegagalan layanan melempar error terstruktur dan rollback transaksi.
- API3 Object properties: tidak ditemukan; schema strict menolak field harga, total, sign-off, dan Priority dari client.
- API4 Resource consumption: tidak ditemukan; baris request dibatasi 100 dan target dibatasi 50.
- API9 Inventory: tidak ditemukan; tidak ada endpoint baru.
- API10 Third-party APIs: n/a; tidak ada konsumsi API pihak ketiga.
- Split: diff hanya mengubah teks penolakan `NOT_MIXED_PRIORITY`; perubahan helper lain memindahkan logika tanpa mengubah perilaku split.

Limitations: Saya tidak menjalankan test atau gate sesuai instruksi; hasil 2.385 tes, typecheck, conventions, dan arch berasal dari bukti author. Saya tidak menjalankan `git` atau memverifikasi status commit secara mandiri. Frontend tidak direview karena belum dibangun dan dikecualikan dari temuan.
