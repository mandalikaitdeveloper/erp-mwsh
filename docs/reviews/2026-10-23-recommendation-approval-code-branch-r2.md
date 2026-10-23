# CODE review r2 — branch slice A (feature/recommendation-approval)

Reviewer: Codex CLI `gpt-6.1-sol`, effort medium, `codex exec -s read-only`, new session. Builder: Claude Code (claude-opus-5.5). Reviewed commit: `d6e62338` (round 1: `5dbe58c5`). Fix diff: `/tmp/recommendation-approval/review-d6e62338-A-fix.diff`.

Verdict: APPROVED
Summary: [Certain] Review fix pada `d6e62338`: F1, F2, F4 closed; F3 open severity low karena klaim replay kurang akurat. Tidak ada finding high/medium terbuka atau regresi baru yang ditemukan.

Findings:

- id: F3
  severity: low
  rule: frontend-security-review §Report; owasp.md
  path: docs/reviews/2026-10-23-recommendation-approval-security.md:51
  evidence: Blok lengkap, tetapi menyatakan replay ketiga aksi menghasilkan 409. Setelah DELETE berhasil, replay menemukan koreksi kosong. `apps/api/src/modules/application/forecast/rm/internal/rm-work-order.shared.ts:193` melempar `NotFoundError`, menghasilkan 404 sebelum pemeriksaan versi.
  fix: Bedakan hasil replay: perubahan dengan versi lama menghasilkan 409; DELETE atas koreksi terhapus menghasilkan 404. Sesuaikan klaim serupa pada baris 32.

Coverage:

- F1 closed — `index.tsx:118–124` membersihkan `reviewSlug`. `planning-state.ts:4–8` mencakup periode, group, visibility, search, status, page, take, horizon, dan sort. Refetch dengan konteks sama mempertahankan key serta dialog; row dibaca dari data terbaru. Reset tidak mengubah dependensi key, sehingga tidak membentuk loop.
- F2 closed — `recommendation-columns.tsx:206–211` mengikuti sel terlihat, melewati `select`. Signature sesuai `data-table-grid.tsx:11`; DataTable menambahkan `select` tanpa metadata warna. TanStack menggabungkan sel left→center→right. `layoutKey` mencakup urutan, visibility, dan sisi pin; perubahan memicu render ulang `BodyRow`. `getVisibleCells()` memakai memo; `.find()` berhenti pada sel data pertama. Tidak ditemukan biaya kuadratik baru pada konfigurasi ini.
- F3 open — kelengkapan blok terpenuhi; akurasi replay masih perlu koreksi di atas.
- F4 closed — plan baris 81 mencatat mode `1`, jawaban pengguna, dan tanggal sesi.
- Seluruh enam file fix dibaca. Tes baru memeriksa hasil DOM: dialog tertutup tanpa terbuka kembali; strip mengikuti reorder/hiding dan melewati `select`. Keduanya membedakan perilaku sebelum fix, sesuai evidence RED author.

Coverage (owasp.md):

- Idempotency: not found pada kode fix; ketidakakuratan dokumentasi dicatat sebagai F3.
- Race conditions: not found; reset konteks serta transaksi/lock jalur candidate diperiksa.
- N+1: not found; fix tidak menambah query atau request.
- A01 Access control / API1 / API5 / API7: not found pada fix; category scope dan gating diperiksa. Tenant n/a, S09; SSRF n/a.
- A02 Misconfiguration / API8: n/a; konfigurasi tidak berubah.
- A03 Supply chain: n/a; dependency tidak berubah.
- A04 Cryptography: n/a; cryptography tidak berubah.
- A05 Injection: not found; fix tidak menambah SQL atau HTML.
- A06 Insecure design / API6: not found; target dialog dibersihkan saat konteks berubah.
- A07 Authentication / API2: n/a; autentikasi tidak berubah.
- A08 Data integrity: not found; version checks dan reset target diperiksa.
- A09 Logging and alerting: not found; controller candidate mencatat `logActivity`. Alerting tidak berubah.
- A10 Exceptional conditions: not found pada fix; pemetaan error panel diperiksa.
- API3 Object properties: n/a pada fix; request/response tidak berubah.
- API4 Resource consumption: not found; biaya callback sel diperiksa.
- API9 Inventory: n/a; endpoint tidak berubah.
- API10 Third-party APIs: n/a; integrasi tidak berubah.

Limitations: Tanpa perubahan file, git, tes, gate, atau browser. Binding commit mengikuti diff yang diberikan; HEAD tidak diverifikasi. Hasil 113 pass, tsc, conventions, arch, dan RED berasal dari author. Refetch, pinning, serta hiding kolom TESTER diperiksa statis; tes baru belum menjalankan skenario tersebut langsung. `RTK.md` tidak ditemukan. Memory hanya membantu prosedur review; kesimpulan memakai sumber sesi ini.


  Disposition (F3, low): accepted. Both Idempotency lines of the security evidence now separate 409 (approve and save with an old version) from 404 (delete replay after a success, `rm-work-order.shared.ts:193`). Docs-only change; no code changed after `d6e62338`.
