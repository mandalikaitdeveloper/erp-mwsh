# CODE review r1 — bugfix/fg-list-pinned-columns (issue #256)

- Reviewed commit: 1ffabbc4 (diff `origin/main..1ffabbc4`, review records excluded)
- Reviewer: codex 0.167.0, gpt-6-luna, effort medium, `-s read-only`, two slices in parallel
- Sessions: code 01a1d338-6b7b-74c3-86fd-9a78c8441155; docs 01a1d338-6b7b-7e50-8a6e-7ad29d2a0f82
- Builder: claude:claude-fable-5-2 (939eb284, plan), claude:claude-opus-5-5 (T1–T5)
- Inputs: bug report and slice file lists in `/tmp/fg-pin-256/review/`

## Slice code — reply

Verdict: REVISE  
Summary: [Certain] I found one medium frontend regression: the default FG pins remain active on narrow screens after they have been saved on a wide screen. The unit route authorization, shared query limits, and security-checker allowlist match the plan.

Findings:
- id: F1
  severity: medium
  rule: FS01
  path: apps/web/src/components/ui/table/use-column-pinning.ts:25
  evidence: [Certain] On a wide screen, the hook saves the default pins and a `${key}-default` marker (lines 54–55). On a later narrow-screen load, `readPreference` sees that marker and skips `tableDefault`, returning the saved pins (lines 25, 30–31). The existing narrow-screen test covers only a browser that starts narrow, so it misses the sequence wide → narrow. This conflicts with the documented `md` breakpoint behavior and can keep the FG columns pinned on mobile.
  fix: Apply the breakpoint to previously seeded defaults on every load and viewport change, while preserving user-selected pins; add a regression test for wide → narrow → wide.

Coverage: `AGENTS.md`, `CLAUDE.md`, `docs/product-context.md`; the bug report and full plan copy; all listed code-slice files, including tests; `docs/modules/master/unit/README.md`, `api.md`, and `ui.md`; backend and frontend rule catalogs and the relevant auth, security, code-review, testing, and design guidance. I checked S01/T02, H03/S22, FS01, shared-contract parity, activity logging, idempotency, race conditions, N+1, and the OWASP rows below. No tests or gates were run, as requested.

### Coverage (owasp.md)
- Idempotency: n/a — no stock, money, document, or mutation POST changed.
- Race conditions: n/a — no state transition or concurrent write changed.
- N+1: not found — no per-row query or API call was added; the changed unit list behavior uses the existing handler.
- A01 Access control / API1 / API5 / API7: not found — checked the list exception, authentication tests, and retained permissions on detail and writes; no scoped objects or user-supplied URLs changed.
- A02 Misconfiguration / API8: not found — no middleware, CORS, or security-header configuration changed.
- A03 Supply chain: n/a — no dependency changed.
- A04 Cryptography: n/a — no credential or cryptographic behavior changed.
- A05 Injection: not found — checked query validation and the security checker; no raw SQL, unsafe HTML, or user-controlled header was added.
- A06 Insecure design / API6: not found — no sensitive business flow or authority field changed.
- A07 Authentication / API2: not found — checked token-required route tests; authentication behavior remains in the application middleware.
- A08 Data integrity: n/a — no mutation or history behavior changed.
- A09 Logging and alerting: not found — no logging behavior changed; no alerting rule applies to this slice.
- A10 Exceptional conditions: not found — no error-handling path changed.
- API3 Object properties: not found — the shared response remains mapped to the existing unit fields; no request authority fields were added.
- API4 Resource consumption: not found — bounded search text is enforced for the three changed query schemas; no other resource limit changed.
- API9 Inventory: not found — updated the Postman unit description; no route was added.
- API10 Third-party APIs: n/a — no outbound API integration changed.

Limitations: [Certain] I did not run tests or gates. The reported wide-to-narrow pinning issue follows directly from the hook’s saved-state logic; the supplied tests do not cover that sequence.

## Slice docs — reply

Verdict: REVISE  
Summary: [Certain] Route dan checker konsisten: hanya `GET /` pada empat file allowlist yang dikecualikan, sementara autentikasi dan status aktif tetap berlaku. Saya menemukan dua ketidakkonsistenan dokumentasi berprioritas rendah.

Findings:
- id: F1
  severity: low
  rule: S01
  path: .agents/skills/frontend-security-review/SKILL.md:18
  evidence: Kalimat “except the S01 exceptions, `backend-auth`” merujuk ke pengecualian tanpa menyebut keduanya. Salinan aturan lain menyebut rute self-service `me/` dan daftar global lookup read.
  fix: Sebut kedua pengecualian di kalimat ini, atau arahkan langsung ke bagian S01 yang menjelaskan keduanya.
- id: F2
  severity: low
  rule: -
  path: docs/plans/2026-11-13-master-unit-global-read.md:19
  evidence: Plan menyatakan daftar unit mengembalikan `id`, `name`, `slug`, dan timestamps. `ResponseUnitSchema` di `packages/shared/src/master/unit/unit.schema.ts` hanya mengembalikan `id`, `slug`, dan `name`.
  fix: Hapus timestamps dari catatan plan agar sesuai dengan kontrak aktual.

Coverage: Saya membaca bug report, salinan plan, diff, `AGENTS.md`, `CLAUDE.md`, `docs/product-context.md`, dokumen modul unit, UIT, lesson, dokumen testing, serta salinan aturan S01 yang diubah. Saya memeriksa `scripts/check-security-quality.ts`, route unit, dan schema respons unit. Pemeriksaan mencakup pengecualian S01, allowlist BSEC001, serta kesesuaian dokumentasi modul dengan kode. Saya tidak menjalankan test atau gate.

Limitations: Saya tidak membaca seluruh file katalog OWASP dan backend/frontend karena slice ini hanya mengubah dokumentasi dan tidak mengubah perilaku implementasi selain route serta checker yang diperiksa. Saya tidak memeriksa implementasi frontend pinning karena itu berada di slice reviewer lain.

## Dispositions

- code F1 (medium): accepted. Scenario: a phone that first opens the list in landscape (844 px)
  saves the default pins; in portrait (390 px) Kode, Nama, and select (about 489 px) cover the
  table. Fix: the marker `<tableId>-pinning-default` holds the default ids the user has not
  chosen; `useColumnPinning` hides them below `md` and follows `matchMedia` change events. A
  pin change on a narrow viewport keeps the hidden ids; a hidden id the user pins becomes the
  user's choice; a default id unpinned on a wide viewport stops being a default. Tests: 4 new
  cases in `use-column-pinning.test.ts` (failed first, 33 pass now). Browser: 1440 → 390 → 1440
  px shows pins select+code+name → select → select+code+name, saved pins unchanged.
- docs F1 (low): accepted. `frontend-security-review/SKILL.md` names both S01 exceptions.
- docs F2 (low): accepted. The plan design note lists `id`, `slug`, `name` only.
