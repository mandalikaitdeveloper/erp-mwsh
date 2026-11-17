# SSO satellite permissions — CODE review be r5

- Reviewed commit: b91aa6f36
- Reviewer: Codex CLI 0.169.0, gpt-6-luna, effort high, read-only
- Scope: delta ded26a1ff..b91aa6f36 (T20, POST end-session, Q1)

## Reviewer reply

Verdict: REVISE  
Summary: [Likely] GET dan POST memakai jalur layanan yang sama untuk validasi hint, rate limit, revokasi, activity log, redirect, dan `Cache-Control`. Parser POST masih menerima sebagian input yang tidak memenuhi format form yang diwajibkan, sehingga hint valid di dalamnya dapat mengakhiri sesi.

Findings:
- id: F1
  severity: medium
  rule: S22
  path: apps/api/src/modules/oidc/logout/logout.controller.ts:34
  evidence: `startsWith` menerima content type selain `application/x-www-form-urlencoded` yang tepat. `URLSearchParams` juga menerima encoding persen yang malformed tanpa menolak seluruh body; misalnya body dengan hint valid dan `state=%ZZ` dapat lolos ke layanan dan mengakhiri sesi.
  fix: Cocokkan media type setelah memisahkan parameter seperti `charset`, lalu tolak body jika encoding form malformed sebelum memanggil `URLSearchParams`.

Coverage: Delta Round 5; `logout.controller.ts`, `logout.route.ts`, `logout.service.ts`, `logout.test.ts`, `oidc-request-log.test.ts`, dan bukti security review yang berubah. Memeriksa Q1, BR20, Q22, GET/POST sanitizer, batas 8 KiB, logging hint, dan perilaku alur logout bersama.  
Limitations: Tidak menjalankan tes atau gate sesuai instruksi.
## Dispositions

- F1 (medium): accepted (cheap). Exact media type and a strict form decode; refused bodies end nothing. Round 5 is the Full cap: one fix-only round r6 closes the loop; a high or medium finding in r6 goes to the user.
