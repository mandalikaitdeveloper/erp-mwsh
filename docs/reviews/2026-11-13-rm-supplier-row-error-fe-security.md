# Frontend security review: RM supplier row error

Scope: `apps/web/src/features/inventory/rm/components/rm-supplier-table.tsx`

## Coverage

- Authorization: no routes, permissions, or mutation paths changed.
- Tokens and session: no auth state or persistence changed.
- Transport and errors: no API calls or error transport changed.
- Env and bundle: no environment values changed.
- Untrusted rendering: the component displays a fixed Zod validation message as React text.
- Redirects: no navigation changed.
- Error handling: no server or internal error details are rendered.
- Client integrity: this change only presents existing form validation feedback.
- Uploads and downloads: no file handling changed.

## Findings

None. The added supplier-row message is form validation text rendered through React's escaped text path.
