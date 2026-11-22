# SSO for satellite apps — integration guide

This guide is for the developers of a satellite app (DRP first). It tells you how to log users in
through ERP. ERP is an OpenID Connect provider. Design and rules: `docs/modules/sso/`, ADR
`docs/architecture/0006-erp-oidc-provider.md`.

## What ERP gives you, and what it does not

- ERP proves who the user is, and that the user may open your app.
- Your app keeps its own session. Your app checks every permission on its own server.
- Your app chooses where its permission list lives: in your app only, or in ERP as a permission
  catalog (see "Permission catalog" below). With a catalog, the ERP admin gives your keys to a
  Jabatan, and ERP sends them in `app_permissions`.
- ERP gives you no access token for the ERP API. Read ERP data server to server through the
  Integration API with your API key (`docs/integration/README.md`).

## Before you start

Ask the ERP integration admin to do these steps on your integration client:

1. Turn on SSO and register your redirect URIs (1 to 5, exact strings, `https`). ERP sets the
   access key `sso:<client code>:access` (for DRP: `sso:drp:access`). A client code that equals an
   ERP permission module (for example `purchase`, `system`, `sso`) cannot get SSO.
2. Register your back-channel logout URI and your launch URL.
3. Create an SSO secret. The admin sees it once. Store it on your server only.
4. Give the access key to each Jabatan that may use your app.

Your `client_id` is the integration client code. Your `client_secret` is the SSO secret, not the
Integration API key.

## Endpoints

| Purpose | URL |
|---|---|
| Discovery | `<issuer>/.well-known/openid-configuration` (issuer, for example `https://<erp-host>/api/oidc`) |
| Authorization (browser) | the `authorization_endpoint` of the discovery document (the ERP page `/me/sso/authorize`) |
| Token (your server) | `<issuer>/token`, `client_secret_basic` |
| Keys | `<issuer>/jwks` |

Always read the URLs from the discovery document; do not hard-code them.

## Login flow

1. Your server creates `state`, `nonce`, and a PKCE `code_verifier`. It keeps them in your
   session.
2. Redirect the browser to the authorization endpoint with `response_type=code`,
   `scope=openid`, `client_id`, `redirect_uri`, `state`, `nonce`, `code_challenge`, and
   `code_challenge_method=S256`. ERP refuses `plain`, a missing challenge, and any other
   response type.
3. ERP uses the active ERP session, or shows the ERP login form. Then it redirects to your
   `redirect_uri` with `code` and `state`. When the user has no access, ERP shows a message page
   and does not redirect.
4. Your server checks `state`, then calls the token endpoint with `grant_type=authorization_code`,
   `code`, `redirect_uri`, and `code_verifier`. The code works once and expires after 60 seconds.
5. Verify the `id_token` with the JWKS: algorithm `ES256` only, `iss` = issuer, `aud` = your
   client id, `exp`, and `nonce`. A standard OIDC library does this for you.
6. Start your own session. Store `sid` from the ID token with it.

The token response also has an `access_token`, because OAuth requires the field. It is opaque. No
ERP route accepts it; do not send it anywhere.

## ID token claims

`iss`, `sub` (ERP account id), `aud`, `exp` (5 minutes), `iat`, `nonce`, `sid`, `email`, `name`,
`erp_is_system`, `erp_division` (slug), `erp_position` (Jabatan slug), and `app_permissions` (the
 active keys of your catalog that the user's Jabatan holds; `[]` without a catalog). Map `sub` to your user. Use
the division and Jabatan slugs only as a hint for your own roles. `erp_is_system: true` means an
ERP system Jabatan (DEV); your app decides whether it skips its own RBAC. ERP logs every login of
such an account.

## Permission catalog

Skip this section when your app keeps its permission list itself.

1. Define each permission key in your own code, with the prefix `<client code>:`, for example
   `ecommerce:order:read`. Your server checks it on every request.
2. Write a manifest file (JSON) from that list at build time. Shape:

   ```json
   {
     "format": 1,
     "app": "ecommerce",
     "permissions": [
       { "key": "ecommerce:order:read", "description": "Lihat order", "group": "Order", "level": "view", "depends_on": [] },
       { "key": "ecommerce:order:refund", "description": "Refund order", "group": "Order", "level": "full", "depends_on": ["ecommerce:order:read"] }
     ]
   }
   ```

   Limits: at most 200 keys; a key at most 100 characters (`<app>(:[a-z0-9_-]+)+`); a description
   1–100 and a group 1–50 characters, without control characters; `level` is `view`, `manage`, or
   `full`; `depends_on` holds at most 20 keys of the same file, without a cycle. The file is at
   most 512 KiB. One failed check refuses the whole file.
3. After each deploy that changes the list, give the file to the ERP integration admin. The admin
   uploads it in the SSO part of your integration client, checks the preview, and applies it.
   "Unduh katalog" downloads the stored list in the same shape.
4. A new key belongs to no Jabatan until the admin gives it. A key that the new file does not list
   leaves `app_permissions`. ERP keeps it as retired while a Jabatan still holds it, and removes it
   when none does. A later file that lists it makes it active again.

Until the admin uploads the file, a new key in your code is held by nobody: the feature stays
closed. No session ends when the catalog changes; the next login carries the new list.

## Back-channel logout

ERP posts a form field `logout_token` to your back-channel logout URI when the ERP session ends
(logout, revocation) or when the account is suspended, changes Jabatan, or gets a password reset.

1. Verify the logout token with the JWKS: `ES256`, `iss`, `aud`, `iat`, a `jti` you have not
   seen, the `events` member `http://schemas.openid.net/event/backchannel-logout`, and no
   `nonce`.
2. End every session of yours with that `sid`.
3. Answer `200` (or `204`). A `4xx` answer ends the delivery as failed without retry. A timeout or a `5xx`
   answer is retried.

The ERP operator must list your logout host in `OIDC_BACKCHANNEL_ALLOWED_HOSTS` when the host
resolves to a private address. ERP never follows a redirect from that URI.

## TypeScript example (Bun, `openid-client` v6)

```ts
import * as client from "openid-client";

const config = await client.discovery(
  new URL(process.env.ERP_OIDC_ISSUER!),
  process.env.ERP_CLIENT_ID!,
  process.env.ERP_CLIENT_SECRET!,
  client.ClientSecretBasic(process.env.ERP_CLIENT_SECRET!),
);

// 1–2: start the login
export async function loginUrl(session: { state: string; nonce: string; verifier: string }) {
  session.verifier = client.randomPKCECodeVerifier();
  session.state = client.randomState();
  session.nonce = client.randomNonce();
  return client.buildAuthorizationUrl(config, {
    client_id: process.env.ERP_CLIENT_ID!,
    redirect_uri: process.env.ERP_REDIRECT_URI!,
    scope: "openid",
    state: session.state,
    nonce: session.nonce,
    code_challenge: await client.calculatePKCECodeChallenge(session.verifier),
    code_challenge_method: "S256",
  });
}

// 4–6: the callback
export async function callback(currentUrl: URL, session: { state: string; nonce: string; verifier: string }) {
  const tokens = await client.authorizationCodeGrant(config, currentUrl, {
    pkceCodeVerifier: session.verifier,
    expectedState: session.state,
    expectedNonce: session.nonce,
  });
  const claims = tokens.claims()!; // verified: ES256, iss, aud, exp, nonce
  return { sub: claims.sub, sid: claims.sid as string, email: claims.email as string };
}
```

Check the exact function names against the `openid-client` version you install.

## Errors you can see

| Where | Answer | Meaning |
|---|---|---|
| ERP page | "Permintaan login dari aplikasi tidak valid" | Unknown client, unregistered `redirect_uri`, or a refused parameter |
| ERP page | "Anda tidak punya akses ke …" | The Jabatan lacks your access key |
| ERP page | "… sedang tidak aktif di ERP" | Your client is suspended or SSO is off |
| Token | `401 invalid_client` | Wrong or revoked secret, SSO off, or client suspended |
| Token | `400 invalid_grant` | Code unknown, used, or expired; `redirect_uri` or verifier mismatch |
| Token | `503 temporarily_unavailable` | Try the login again |
| Token | `429` | Too many requests; wait for `Retry-After` |
