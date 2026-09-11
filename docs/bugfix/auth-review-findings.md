# Auth Review Findings

Review basis: source at commit `d0affb2`.

Dokumen ini hanya mencatat temuan review. Rencana perbaikan terpisah ada di [`docs/superpowers/plans/2026-09-11-auth-hardening-remediation.md`](../superpowers/plans/2026-09-11-auth-hardening-remediation.md).

## Temuan tervalidasi

| ID | Severity | Lokasi | Status |
|---|---|---|---|
| A1 | Critical | `apps/api/src/middleware/rate.limit.ts:81` | Global limiter dan `/refresh` memakai Redis request/block namespace yang sama. Kuota serta temporary block dapat saling memengaruhi. |
| A2 | High | `apps/api/src/modules/auth/auth.service.ts:181-195` | Logout tidak memeriksa row refresh token aktif sebelum revoke family. Token stale yang masih dapat didecrypt dapat memicu session-DoS; bukan account takeover. |
| A3 | Critical | `apps/api/src/modules/auth/auth.controller.ts:62` | `deleteCookie` tidak memakai production `domain`, sehingga cookie domain-scoped dapat tetap tersimpan. |
| A4 | High | `apps/api/src/modules/auth/auth.service.ts:20-24` | Login-attempt counter hanya keyed by email dan dinaikkan sebelum account lookup, sehingga email korban dapat dikunci dari IP penyerang. |
| A5 | Medium | `apps/api/src/modules/auth/auth.service.ts:153` | `findUniqueOrThrow` dapat mengubah kondisi account hilang menjadi HTTP 500, bukan 401. |
| A6 | Medium | `apps/api/src/modules/auth/auth.controller.ts:33`, `apps/api/prisma/schema.prisma:178` | User-Agent mentah dapat melampaui `VarChar(500)` dan menyebabkan kegagalan persistence. |
| A7 | Medium | `apps/api/src/modules/auth/auth.route.ts:20` | Rate limiter `/refresh` memakai default `enableBlocking: true` di environment non-test. |
| A8 | Medium | `apps/api/src/modules/auth/auth.service.ts:35-44` | Password verification dilewati untuk account tidak ada/nonaktif, sehingga timing dapat membedakan status account. |
| A9 | Medium | `apps/api/src/modules/auth/auth.service.ts:98-100,185-188` | Bare catch menyamakan token invalid dengan error konfigurasi/dekripsi dan mengurangi observability. |
| A10 | Not a bug by design | `apps/api/src/modules/auth/auth.controller.ts:49-55` | Refresh tidak ditulis ke `logging_activities` karena rotasi token berfrekuensi tinggi dan sudah memiliki audit trail di `refresh_tokens`; R002 mempertahankan exemption `refreshHandler` yang terdokumentasi. |
| A11 | Low | `apps/api/src/modules/auth/auth.service.ts:106-108` | Komentar `<=` menyatakan clock-skew tolerance, padahal exact expiry boundary ditolak. |
| A12 | Low | `apps/api/src/lib/paseto.ts:25-26`, `apps/api/src/config/env.ts:28-29` | TTL `0` memakai fallback satu jam di PASETO tetapi tidak di DB; env juga belum mewajibkan TTL positif. |
| A13 | Documentation | `apps/api/docs/AUTH.md` | Nama cookie dan requirement Bearer untuk logout tidak sesuai implementasi. |
| A14 | Low | `apps/api/src/modules/auth/auth.schema.ts:3-4` | Access/Refresh claims lokal tidak dipakai dan divergen dari tipe canonical di `lib/paseto.ts`. |

## Klaim yang tidak terbukti sebagai bug

### Login-CSRF melalui cross-site HTML form

`POST /api/auth/login` memang tidak memakai `originGuard`, tetapi route memakai `validate('json', RequestLoginSchema)`. Cross-site HTML form tidak dapat mengirim `application/json`; cross-origin JavaScript yang mengirim JSON akan membutuhkan preflight/CORS.

Temuan ini tidak dimasukkan sebagai bug wajib. Regression test tetap direncanakan untuk menjaga kontrak JSON tersebut.

## Temuan struktural

Pemeriksaan account `ACTIVE` tersebar di `login`, `refresh`, dan `me` dengan efek samping berbeda. Policy origin guard dan rate limiter juga belum tersentralisasi. Ini merupakan risiko konsistensi dan alasan refactoring kecil direncanakan, bukan alasan untuk melakukan rewrite auth.

## Verification notes

- `cd apps/api && bun run gate`: conventions `0 error, 0 warn`; architecture `20 pass, 0 fail`; typecheck lulus.
- Auth runtime tests belum dapat dijadikan bukti karena PostgreSQL dan Redis lokal tidak aktif pada sesi review.
- `auth.route.test.ts` juga melaporkan penggunaan `beforeAll()` di top-level saat dijalankan dengan Bun.
