# L332 — Select sentinel must not be a code

Date: 2026-11-28 · Area: frontend · Source: browser · Status: active
Keywords: select, sentinel, ALL, channel, option, value, duplicate key, Radix

## Symptom

Live QA of the item issuance lock panel showed the Channel select text "Semua ChannelSemua Channel" and the React warning "Encountered two children with the same key, ALL". The channel ALL could not be locked alone.

## Cause

The "all channels" option used the value "ALL". The channel master holds a real channel with code ALL, seeded as "Semua Channel" (`apps/api/prisma/seed.ts:475`). The test fixtures had no channel ALL, so no test saw the collision.

## Rule

Never use a domain code as a select sentinel; prefix real option values so no code equals it.

## Guard

`apps/web/src/test/item/issuance/ui/issuance-qa-fixes.test.tsx` (channels coded ALL and __all__); option values carry the prefix `channel:` (`features/item/issuance/components/issuance-labels.ts`).

## Evidence

QA report `docs/qa/2026-11-27-item-issuance.md` → QF1, QF1b; fix commits 4a597633a, 0ff29b9be; review `docs/reviews/2026-11-27-item-issuance-code-fe-r1.md` → QA fixes.
