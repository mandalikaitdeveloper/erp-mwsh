# FG paired RM link — PLAN review r2

- Reviewed commit: 7de0ae3b
- Reviewer: Codex CLI 0.167.0, gpt-6-luna, effort high, `codex exec -s read-only`
- Author: Claude Code (claude-opus-5-5)

## Reviewer reply

Verdict: REVISE  
Summary: [Certain] Putaran r1 telah menangani F1–F3. Dua celah medium masih terbuka: batas ukuran body endpoint pasangan dan identifikasi RM yang berpasangan dengan FG di Trash.

Findings:
- id: F1
  severity: medium
  rule: S06, S22, API4
  path: docs/plans/2026-11-11-fg-paired-rm-link.md:25
  evidence: T4 merencanakan tes 401–422 dan 200, tetapi tidak menyebut `bodyLimit` atau tes 413. N5 hanya merinci middleware izin dan validasi JSON. `apps/api/src/app.ts:26-79` tidak memasang batas body global. Skenario: pengguna terautentikasi mengirim body JSON sangat besar; server membaca body sebelum schema menolaknya.
  fix: Tambahkan `bodyLimit` pada route pasangan dan verifikasi body berlebih menghasilkan 413.
- id: F2
  severity: medium
  rule: AC16, T11
  path: docs/plans/2026-11-11-fg-paired-rm-link.md:47
  evidence: N9 mengambil proposal lewat filter barcode. N10 mengharuskan UI mengenali RM yang sudah berpasangan. Namun [rm.service.ts:76](/Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/EDIT-FG-Paired/apps/api/src/modules/application/inventory/rm/rm.service.ts:76) mengembalikan `paired_fg: null` saat FG pasangan berada di Trash, dan [rm.schema.ts:86-87](/Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/EDIT-FG-Paired/packages/shared/src/inventory/rm/rm.schema.ts:86) tidak menyediakan status pasangan lain. Skenario: RM aktif dengan barcode yang sama sudah terhubung ke FG di Trash; UI dapat menganggapnya belum berpasangan atau tidak dapat menjelaskan alasan penolakan, padahal [AC16](/Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/EDIT-FG-Paired/docs/modules/inventory/fg/README.md:113) meminta nama RM dan alasannya.
  fix: Sertakan status pasangan yang tetap tersedia saat FG di Trash, lalu verifikasi keadaan tersebut pada query dan UI.

Coverage:
- Berkas yang diperiksa: instruksi repo, feature-plan skill, flow §2–§7, modul FG, rencana lengkap, review PLAN r1, aturan backend/frontend, checklist review/auth/import, `docs/DESIGN.md`, serta kode layanan, route, import, kontrak, UI, cache, dan migrasi yang disebutkan.
- Idempotency: n/a — endpoint ini bukan POST stok, uang, atau dokumen; AB13 mencakup submit ulang dan race.
- Race conditions: not found — memeriksa AB12–AB13, AB17, AB20–AB21, protokol lock, migrasi, serta writer `unit_id`, `is_others`, dan `paired_fg_id`.
- N+1: not found — memeriksa query batch N6/N8, query proposal N9, dan jalur API picker.
- A01 Access control / API1 / API5 / API7: not found — izin route dan pemeriksaan izin kondisional direncanakan; tidak ada URL dari pengguna. Isolasi tenant: n/a menurut S09.
- A02 Misconfiguration / API8: found — F1: batas body endpoint tidak direncanakan; tidak ada batas body global.
- A03 Supply chain: n/a — tidak ada dependensi baru.
- A04 Cryptography: n/a — tidak ada perubahan token, secret, atau penyimpanan kredensial.
- A05 Injection: not found — memeriksa strict schema, SQL bertag pada pola yang direncanakan, dan pembersihan karakter kontrol log.
- A06 Insecure design / API6: found — F2: rencana belum mencakup keadaan RM aktif yang terhubung ke FG di Trash.
- A07 Authentication / API2: not found — autentikasi tetap melalui middleware yang ada; tes 401 direncanakan.
- A08 Data integrity: not found — memeriksa guard layanan, constraint trigger, tes migrasi insert/update, dan pre-check P15.
- A09 Logging and alerting: not found — activity log direncanakan; aturan alerting tidak tersedia dalam katalog.
- A10 Exceptional conditions: not found — memeriksa pemetaan deadlock, serialization, dan trigger error; J02 mencatat ketiadaan outbox.
- API3 Object properties: not found — memeriksa schema strict, DTO, dan detail RM yang dibatasi izin.
- API4 Resource consumption: found — F1: request body belum dibatasi.
- API9 Inventory: not found — Postman collection dan dokumen UIT tercantum di T11.
- API10 Third-party APIs: n/a — tidak ada API pihak ketiga baru; fitur hanya menjadwalkan sinkronisasi Sheet yang sudah ada.

Limitations: Saya tidak menjalankan tes, gate, browser, atau git sesuai instruksi. Saya tidak menerapkan migrasi ke database atau memverifikasi isi commit; review ini berdasarkan berkas workspace yang tersedia.
## Dispositions

- F1 (medium): accepted. Verified `fg.route.ts:42,49`: only the report routes have `bodyLimit`. N5 adds a 4 KiB `bodyLimit` with `PayloadTooLargeError`; T4 tests 413 before validation; api.md names the limit.
- F2 (medium): accepted. Verified `rm.service.ts:76` hides `paired_fg` for a trashed FG, on purpose for the PO destination. N2 adds the additive optional `is_paired` to `ResponseRMSchema`; N6 sets it in `mapResponse` and tests an RM paired to a trashed FG; N10 shows **sudah berpasangan dengan FG di Trash**. api.md and ui.md updated (contract detail only; no rule changes).
