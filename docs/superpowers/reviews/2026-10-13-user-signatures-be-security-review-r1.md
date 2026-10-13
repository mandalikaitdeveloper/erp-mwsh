# User Signatures — BE Security Review, Round 1

- Reviewed commit: `7a3a6e71` (diff `284e1931..7a3a6e71 -- apps/api`)
- Reviewer: fresh read-only subagent (OpenCode `ask`, session `ses_ecbf19786ffeNukIMyRD36u0CI`); builder: OpenCode (cc/claude-opus-5-5)
- Skill: `backend-security-review`

## Verdict

APPROVED — no high or medium findings. Two low findings: S1 (CONFIRMED), S2 (PLAUSIBLE).

## Findings

### S1 — low — CONFIRMED
- Path: `apps/api/src/modules/application/me/signature/signature.service.ts:41`, `apps/api/src/lib/image.ts:14`
- Evidence: the MIME allowlist checks `File.type`. Bun derives that from the filename extension, so the client controls it; only sharp actually inspects the content. A non-image named `.png` → `ImageProcessError` → **500**, not 422. SVG/GIF/TIFF/HEIF/AVIF content is rasterized to WebP. The output is sanitized, but decoders beyond PNG/JPEG/WebP still see untrusted input.
- Fix proposed: check `sharp(buf).metadata().format ∈ {png, jpeg, webp}` (or magic bytes) and return 422 otherwise.
- Disposition: **FIXED** (user-approved). Service now checks PNG/JPEG/WebP magic bytes before any decoder runs (no `sharp().metadata()`, so SVG/GIF/TIFF never reach a decoder); mismatch → `ValidationError` 422. TDD: 3 new tests (service: non-image `.png`, GIF renamed `.png`; route: non-image `.png` → 422) RED then GREEN.

### S2 — low — PLAUSIBLE
- Path: `apps/api/src/lib/image.ts:14-18`
- Evidence: `sharp(buffer)` uses the default `limitInputPixels` (~268 MP). A ≤2 MB decompression-bomb image can cost a lot of CPU and RAM. `/me/photo` shares this helper, so the issue already exists there.
- Fix proposed: pass a `limitInputPixels` option (for example 4096×4096); consider rate limiting.
- Disposition: **DEFERRED** (user-approved) — handoff item. `toWebp` is shared with `/me/photo`; adding `limitInputPixels` changes that endpoint too and needs its own decision.

## Coverage (reviewer)

Route/controller/service/schema diff, auth chain (`app.routes.ts:16` `authenticate` + `requireActive`; `/me` mounted at `/api/app`), migration and `schema.prisma`, `s3.ts` (presign GET only), `image.ts`, `errors.ts`, `prisma-errors.ts`, `me.shared.ts`, `me.controller.ts`, spec §6, and test names.

## Limitations (reviewer)

Read-only: no runtime check of Bun multipart or sharp behavior; production librsvg/SVG support not verified; test bodies only skimmed.
