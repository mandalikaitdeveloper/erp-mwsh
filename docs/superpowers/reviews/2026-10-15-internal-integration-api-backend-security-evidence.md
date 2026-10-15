# Internal integration API — backend security evidence

Scope: apps/api — `src/lib/integration-key.ts`, `src/lib/integration-auth-registry.ts`, `src/lib/integration-catalog.ts`, `src/lib/integration-openapi.ts`, `src/middleware/integration-auth.ts`, `src/middleware/integration-scope.ts`, `src/middleware/rate.limit.ts` (opsi `skip`/`identify`), `src/modules/integration/**`, `src/modules/application/integration-client/**`, dan test terkait.

Skill: backend-security-review (checklist §1–§6), branch `feature/internal-integration-api`, kode sampai commit `0d7714d5`.

## Review

| Area | Check | Result |
|---|---|---|
| §1 Authorization (admin) | 8 route `/api/app/integration-clients` masing-masing punya `requirePerm` eksplisit (`system:integration:read` untuk GET, `system:integration:manage` untuk mutasi); mount di bawah `authenticate` + `requireActive`. Test: 401 tanpa token, 403 tanpa permission, read-only tidak bisa mutasi. | Pass |
| §1 Authorization (consumer) | `/api/integration/v1/*` di-guard `authenticateIntegration` + rate limit per client + `requireScope` per route. Token PASETO user di path integrasi → 401; API key di `/api/app/*` → 401 (test). Client suspended → 403; tanpa scope → 403. | Pass |
| §1 IDOR | `revokeKey` mencari `key_prefix` **dan** `client.code`; key milik client lain → 404 (test). | Pass |
| §2 Database | Satu `$queryRaw` (`SELECT … FOR UPDATE`, tagged template ber-parameter `${code}`); tanpa `$queryRawUnsafe`. Filter katalog lewat Prisma `where`, tanpa interpolasi. | Pass |
| §3 Input | Semua route `validate("query"/"json"/"param")`. Tanpa `sortBy` dinamis. `codes` ≤ 100 item, `search` ≤ 100, `take` ≤ 500, schema query `.strict()` (parameter tak dikenal → 422). Cursor di-decode dan divalidasi Zod; cursor rusak/lintas-mode → 422. | Pass |
| §4 Exposure | Response admin tidak memuat `key_hash` (kolom tidak dipilih; schema `.strict()`); plaintext key hanya di response `POST /:code/keys`. Item katalog `.strict()` tanpa `id`/`updated_by`/`forecast_*`/`supplies`. Request logger hanya merekam query + body **request** (tanpa header, tanpa response) sehingga `Authorization` dan `api_key` tidak pernah masuk log; `logActivity` hanya memuat kode client + `key_prefix`. Pesan 401 seragam `"Invalid API key"`; alasan rinci hanya di log server. | Pass |
| §4 Kriptografi | Key 256-bit acak (`randomBytes(32)`), hanya SHA-256 yang disimpan; lookup memakai hash (tanpa perbandingan secret langsung). | Pass |
| §4 Race / invalidasi | Generation counter global; registry ditulis di bawah generasi yang dibaca sebelum query DB. Test mensimulasikan urutan baca-DB → revoke+INCR → tulis-registry-lama: ditolak 401. `createKey`/revoke/suspend/update menaikkan generasi setelah commit. | Pass |
| §4 Rate limit | Limiter global dilewati hanya untuk key terverifikasi milik client ACTIVE (sebelum block check). Key palsu, key client suspended, tanpa key → tetap dihitung per IP; test: IP terblokir tidak memblokir key sah. Per client 600/menit, `429` + `Retry-After`. | Pass |
| §5 File upload | Tidak ada upload/import. | N/A |
| §6 Queue | Tidak ada worker/queue baru. | N/A |

Findings:
- **Informasional (ditangani):** pola redaksi log (`lib/logger.ts`) tidak mencakup `api_key`. Ditambahkan ke `SENSITIVE_KEY` di `3905f8d6` dengan test RED→GREEN.
- **Rendah:** `search` memakai `contains` Prisma; karakter `%`/`_` dari pemanggil bertindak sebagai wildcard LIKE (bukan injeksi; hanya memperluas pencocokan di dalam data katalog yang memang boleh dibaca client).
- **Rendah:** saat registry belum dibangun (awal proses / setelah INCR), request konkuren masing-masing membaca DB sekali sebelum registry terisi (thundering herd terbatas; setelah terisi key palsu tidak menyentuh DB).
- **Informasional:** `last_used_ip` di belakang reverse proxy berisi IP proxy (didokumentasikan di README; tidak dipakai untuk keputusan akses).
- **Di luar scope (sudah ada sebelumnya):** dua test `forecast-growth.seed.test.ts` gagal di `main` murni (`f855e6f1`) karena guard `SEED_TARGET_DB`; bukan akibat perubahan ini.

Remediation: tidak ada temuan blokir. Redaksi `api_key` ditambahkan (`3905f8d6`); catatan rendah `search` (wildcard LIKE), cold-start registry, dan `last_used_ip` diterima apa adanya.

Re-review: scan otomatis `bun run check:security` semula 8 temuan BSEC001 (`requirePerm` dideklarasikan lewat variabel `read`/`manage`, bukan inline per route). Guard sebenarnya ada (test 401/403 lulus); diubah menjadi inline di `fd1b09f4`, scan ulang 0 temuan, 38 test integrasi + gate API lulus. Redaksi `api_key` diverifikasi test logger; gate API lulus.

Keputusan user (2026-10-15): gate disetujui; perbaiki redaksi `api_key`; catatan lain diterima.

Status: PASS

## Addendum re-review (2026-10-15, HEAD `01dbff7c`)

Delta `0d7714d5..HEAD` pada `apps/api/src`: `fd1b09f4`, `3905f8d6` (sudah tercakup di atas), `30b0ac1f` (OpenAPI `format: double`, dokumentasi saja), `c1081269`, `01dbff7c` (test).

| Perubahan | Penilaian keamanan |
|---|---|
| `integration-auth.ts`: skema `Bearer` tidak sensitif huruf besar-kecil (`/^bearer\s+(\S+)$/i`) | Regex linear tanpa backtracking berbahaya; token tetap lewat `parseIntegrationKey` (format + hash lookup). Pesan 401 tetap seragam. Tidak melonggarkan auth. |
| `rate.limit.ts`: `Retry-After` dari `ttl` blok | Hanya di jalur yang sudah diblokir; satu `TTL` Redis tambahan, tanpa input pengguna di key (identity dari IP/client terverifikasi). Urutan skip → block check tidak berubah. |
| `integration-client.controller.ts`: `Cache-Control: no-store` pada `POST /:code/keys` | Memperkuat §4 (plaintext key tidak di-cache browser/proxy). |
| `integration-openapi.ts` / test | Dokumentasi dan test; tidak ada perubahan perilaku runtime. |

Verifikasi: `bun run check:security` PASS (0 temuan); 33 test (integration-auth, rate.limit, logger) lulus, 0 gagal. Tidak ada temuan baru; status tetap **PASS**.
