# L169 — An SSRF check that resolves, then fetches, leaves DNS rebinding open

Date: 2026-11-16 · Area: security · Source: review · Status: active
Keywords: SSRF, S21, DNS rebinding, lookup, fetch, NAT64, allowlist

## Symptom

The back-channel logout delivery checked the resolved address of the logout URI, then called `fetch(uri)`, which resolved the host again (be r1 b5-F4). A later review found NAT64 and IPv4-compatible IPv6 forms that passed the address check (W-F2).

## Cause

A check-then-fetch has two DNS lookups; an attacker who controls DNS answers differently the second time. The address check knew only plain and `::ffff:` mapped forms.

## Rule

Pin the connection to the address that the SSRF check resolved; never let fetch resolve the host again.

## Guard

`deliverBackchannelLogout` connects with a custom `lookup` that returns the checked address and keeps the TLS server name; `isBlockedAddress` decodes NAT64 `/96`, `/48`, and IPv4-compatible forms. Tests in `apps/api/src/test/oidc/queue/sso-session.queue.test.ts` (allowlist, pinned connection, NAT64).

## Evidence

`docs/reviews/2026-11-16-erp-sso-provider-code-be-r1.md` b5-F4; `-code-be-r2.md` W-F2; S21 exception in `docs/modules/sso/README.md`.
