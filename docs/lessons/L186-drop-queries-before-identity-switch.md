# L186 — A render-time query gate lost to a refetch after a token switch

Date: 2026-11-18 · Area: frontend · Source: browser · Status: active
Keywords: resetQueries, removeQueries, skipToken, token, identity, act-as, refetch, race

## Symptom

The QA browser check showed the toast "Aksi ini tidak tersedia saat act-as" at every act-as start. The network log had `GET /api/app/me/act-as/targets` → 403 `ACT_AS_BLOCKED` right after `POST /me/act-as/session` 201. All unit and component tests were green.

## Cause

`begin()` switched to the act-as token and then called `resetQueries()`. That refetched the mounted target-list observer with the query function of its last render, while `apiFetch` read the token at send time. The first fix gated the query by `isActAsAtom` at render time, so it could not win the synchronous refetch. Its test set the act-as state before the render and did not reproduce the order.

## Rule

Before switching the token, remove the queries the new identity cannot call; a render-time gate is too late.

## Guard

The test `use.act-as-session.targets.test.tsx` mounts the target list, starts a session, and checks that no targets call carries the act-as token. No skill line yet; it needs its own `docs/` branch and a reviewer.

## Evidence

`docs/qa/2026-11-17-act-as.md` finding Q2; screenshots `06-start-spurious-toast-Q2.png` and `09-start-after-Q2-fix.png` in `.design-board/act-as-qa/`. Fix 1 `b237a8356` (did not hold in the browser), fix 2 `2702f0b19`.
