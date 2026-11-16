# CODE review branch r1 — erp-sso-provider

- Reviewed commit: d5a92929f62594a6325e6bfd4f43169f413d32d2 (diff 3adda49a..HEAD without review records, plan, routeTree.gen, Postman, bun.lock), 13 slices of at most 10 files
- Reviewer: Codex CLI 0.169.0, model gpt-6-luna, effort medium, `codex exec -s read-only`, one new session per slice

## Slice s01

Verdict: APPROVED  
Summary: [Certain] Tidak ada temuan high atau medium yang terbuka pada slice s01. Kontrak shared yang diperiksa konsisten dengan route API, service web, dan dokumentasi SSO terkait.

Findings:
- None.


## Slice s02

Verdict: REVISE  
Summary: [Certain] Kontrak layanan web dan API cocok pada jalur otorisasi SSO. Namun, contoh integrasi TypeScript tidak mengirim `client_id`, padahal kontrak bersama mewajibkannya; contoh tersebut gagal saat login.

Findings:
- id: s02-F1
  severity: medium
  rule: -
  path: docs/integration/sso.md:98
  evidence: Contoh `buildAuthorizationUrl` mengirim `redirect_uri`, `scope`, `state`, `nonce`, dan PKCE, tetapi tidak `client_id`. Skema bersama mewajibkan `client_id` di `packages/shared/src/me/sso/sso.schema.ts:5-6`, dan API menolak parameter yang tidak lengkap.
  fix: Sertakan `client_id: process.env.ERP_CLIENT_ID!` pada argumen `buildAuthorizationUrl`.


## Slice s03

Verdict: APPROVED
Summary: [Certain] Tidak ada temuan high atau medium yang terbuka. Ada satu ketidaksesuaian dokumentasi berlevel low pada daftar status endpoint token.

Findings:
- id: s03-F1
  severity: low
  rule: -
  path: docs/modules/sso/api.md:28
  evidence: Daftar error endpoint token mencantumkan `400, 401, 429`, tetapi implementasi mengembalikan `503 temporarily_unavailable` saat Redis gagal mengonsumsi kode ([token.service.ts](/Users/mandalika/Documents/Mandalika/ERP-FLAMBOYAN/apps/api/src/modules/oidc/token/token.service.ts:123)). `docs/integration/sso.md` sudah menyebut respons 503.
  fix: Tambahkan `503` pada daftar error endpoint token di `api.md`.


## Slice s04

Verdict: APPROVED
Summary: **[Certain]** Tidak ada temuan high atau medium yang terbuka pada slice s04. Kontrak endpoint admin SSO cocok antara route API, service web, dan schema `@erp/shared`; dokumentasi yang diperiksa konsisten dengan implementasi.

Findings:
- Tidak ada.


## Slice s05

Verdict: APPROVED
Summary: [Certain] Tidak ada temuan high atau medium yang terbuka pada slice s05. Kontrak authorize dan daftar aplikasi cocok antara API, `@erp/shared`, dan layanan web; perilaku yang diperiksa selaras dengan dokumentasi.

Findings:
- Tidak ada.


## Slice s06

Verdict: APPROVED  
Summary: [Certain] Slice ini konsisten dengan kontrak discovery, JWKS, dan worker yang diperiksa. Ada satu ketidaksesuaian berisiko rendah: worker menerima `204` sebagai sukses, sementara flow dan protokol menyatakan sukses memerlukan `200`.

Findings:
- id: s06-F1
  severity: low
  rule: -
  path: apps/api/src/modules/oidc/queue/sso-session.service.ts:249
  evidence: Kondisi menerima status `204` dan kemudian menandai sesi `SENT`. `docs/modules/sso/flow.md` menyatakan sesi beralih ke `sent` saat satelit menjawab `200`.
  fix: Terima hanya status `200` sebagai sukses, atau selaraskan dokumentasi dan keputusan protokol jika `204` memang didukung.


## Slice s07

Verdict: APPROVED  
Summary: [Certain] No high or medium findings remain. The review found two low-severity accuracy gaps in the flow documentation and token endpoint status table.

Findings:
- id: s07-F1
  severity: low
  rule: -
  path: docs/modules/sso/flow.md:28
  evidence: The flow says the token endpoint uses `GETDEL`. The implementation uses a Lua script that writes a used-code marker, then deletes the code (`apps/api/src/modules/oidc/token/token.service.ts`, `CONSUME_CODE_SCRIPT`).
  fix: Describe the Lua consume-and-mark operation, including its used-code marker.
- id: s07-F2
  severity: low
  rule: -
  path: docs/modules/sso/api.md:28
  evidence: The token endpoint can return `503 temporarily_unavailable` when `consumeCode` fails, but the documented error statuses omit 503. The integration guide also tells callers to expect 503.
  fix: Add 503 to the token endpoint error statuses.


## Slice s08

Verdict: APPROVED  
Summary: [Certain] Slice s08 adds backend tests for SSO authorization, secret handling, OIDC signing, rate limits, and session logout. I found no open high or medium findings.

Findings:
- None.


## Slice s09

Verdict: APPROVED  
Summary: [Certain] Tidak ada temuan terbuka tingkat tinggi atau menengah pada slice s09. Jalur layanan SSO web cocok dengan route API dan DTO shared yang diperiksa.

Findings:
- Tidak ada.


## Slice s10

Verdict: REVISE  
Summary: [Certain] Alur SSO web yang diperiksa cocok dengan route API dan schema `@erp/shared`. Ada satu ketidaksesuaian: halaman menampilkan nilai `client_id` dari URL sebagai nama aplikasi setelah menerima `SSO_ACCESS_DENIED`, meski dokumentasi menyebut pesan itu memakai kode klien yang dikonfirmasi server.

Findings:
- id: s10-F1
  severity: medium
  rule: FS09
  path: apps/web/src/features/me/sso/components/sso-authorize-page.tsx:35
  evidence: `app` diisi dari `request?.client_id`, lalu dipakai oleh `MESSAGES[refusal](app)` untuk `access_denied`. API melempar `SSO_ACCESS_DENIED` setelah menemukan klien, tetapi respons error tidak menyertakan kode tersebut. Karena itu, tautan dengan `client_id` palsu yang valid secara format dapat menampilkan teks buatan pengguna di halaman ERP. `docs/modules/sso/ui.md` baris 60 dan 70 menyatakan kode itu server-confirmed, sedangkan kode di sini berasal dari query.
  fix: Gunakan pesan akses ditolak yang generik, atau ubah kontrak API agar mengembalikan kode klien terverifikasi dan tampilkan nilai tersebut.


## Slice s11

Verdict: APPROVED
Summary: Tidak ada temuan high atau medium yang terbuka pada slice s11. Path, method, request, response, dan permission SSO yang diperiksa konsisten dengan route API dan kontrak `@erp/shared`.

Findings:
- Tidak ada.


## Slice s12

Verdict: APPROVED  
Summary: [Certain] Pemeriksaan slice ini tidak menemukan temuan terbuka berprioritas tinggi atau sedang. Path, method, request, dan response SSO di web sesuai dengan route API dan schema shared yang diperiksa.

Findings:
- None.


## Slice s13

Verdict: APPROVED
Summary: [Certain] Tidak ada temuan terbuka pada slice s13. Tes baru mencakup perilaku retry, reset cache, daftar aplikasi, dan klasifikasi izin SSO.

Findings:
- None.


## Dispositions

- s10-F1 (medium, FS09): rejected with evidence. `apps/api/src/modules/application/me/sso/sso.service.ts:55-59` finds the client by exact code after the shared schema trims `client_id` (the web page parses the query with the same schema); an unknown client gives `SSO_INVALID_REQUEST` (no client data on the page). `SSO_CLIENT_INACTIVE` (`:70`) and `SSO_ACCESS_DENIED` (`:86`) are thrown only after the client is found, so the page shows a real client code. The fe security review (finding 1) and ui.md record this choice.
- s02-F1 (medium): accepted. The guide example passes `client_id` explicitly. [Likely] `openid-client` v6 adds it from the configuration anyway; the explicit value is harmless.
- s03-F1 = s07-F2 (low): accepted. api.md lists 503 `temporarily_unavailable` for the token endpoint.
- s07-F1 (low): accepted. data.md, flow.md, and README describe the consume script instead of `GETDEL`.
- s06-F1 (low): accepted as a doc fix. OIDC Back-Channel Logout 1.0 §2.8 says a framework may answer 204 for a successful logout; flow.md and the guide accept 200 or 204.

Verdict r1: REVISE (1 medium accepted and fixed in docs; 1 medium rejected).
