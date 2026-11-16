import { expect, test } from "bun:test";
import {
  RequestSsoAuthorizeSchema,
  ResponseSsoAppSchema,
  ResponseSsoAuthorizeSchema,
} from "./sso.schema.js";

const challenge = "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM";
const validAuthorize = {
  client_id: "drp",
  redirect_uri: "https://drp.example.com/auth/callback",
  response_type: "code",
  scope: "openid profile",
  state: "xyz",
  nonce: "n-0S6_WzA2Mj",
  code_challenge: challenge,
  code_challenge_method: "S256",
};

test("BR1: a complete authorize request passes", () => {
  expect(RequestSsoAuthorizeSchema.safeParse(validAuthorize).success).toBe(true);
});

test("BR1: response_type must be code", () => {
  for (const response_type of ["token", "id_token", "code token", ""]) {
    expect(RequestSsoAuthorizeSchema.safeParse({ ...validAuthorize, response_type }).success, response_type).toBe(false);
  }
});

test("BR1: only the S256 challenge method passes", () => {
  for (const code_challenge_method of ["plain", "s256", "S512", ""]) {
    expect(RequestSsoAuthorizeSchema.safeParse({ ...validAuthorize, code_challenge_method }).success, code_challenge_method).toBe(false);
  }
});

test("BR1: scope must contain openid as one whole token", () => {
  expect(RequestSsoAuthorizeSchema.safeParse({ ...validAuthorize, scope: "openid" }).success).toBe(true);
  expect(RequestSsoAuthorizeSchema.safeParse({ ...validAuthorize, scope: "profile openid email" }).success).toBe(true);
  for (const scope of ["profile", "email profile", "openidx", "myopenid", ""]) {
    expect(RequestSsoAuthorizeSchema.safeParse({ ...validAuthorize, scope }).success, scope).toBe(false);
  }
});

test("BR1: every required parameter must be present and not empty", () => {
  for (const field of ["client_id", "redirect_uri", "response_type", "scope", "state", "nonce", "code_challenge", "code_challenge_method"]) {
    const { [field]: _removed, ...rest } = validAuthorize as Record<string, string>;
    expect(RequestSsoAuthorizeSchema.safeParse(rest).success, `missing ${field}`).toBe(false);
    expect(RequestSsoAuthorizeSchema.safeParse({ ...validAuthorize, [field]: "" }).success, `empty ${field}`).toBe(false);
  }
});

test("the code challenge is 43 to 128 base64url characters (RFC 7636 §4.2)", () => {
  expect(RequestSsoAuthorizeSchema.safeParse({ ...validAuthorize, code_challenge: "a".repeat(43) }).success).toBe(true);
  expect(RequestSsoAuthorizeSchema.safeParse({ ...validAuthorize, code_challenge: "a".repeat(128) }).success).toBe(true);
  expect(RequestSsoAuthorizeSchema.safeParse({ ...validAuthorize, code_challenge: "a".repeat(42) }).success).toBe(false);
  expect(RequestSsoAuthorizeSchema.safeParse({ ...validAuthorize, code_challenge: "a".repeat(129) }).success).toBe(false);
  expect(RequestSsoAuthorizeSchema.safeParse({ ...validAuthorize, code_challenge: `${"a".repeat(42)}=` }).success).toBe(false);
});

test("the redirect URI is not parsed here: the service matches it by exact string (BR2)", () => {
  expect(RequestSsoAuthorizeSchema.parse({ ...validAuthorize, redirect_uri: "https://drp.example.com/cb?x=1" }).redirect_uri)
    .toBe("https://drp.example.com/cb?x=1");
  expect(RequestSsoAuthorizeSchema.safeParse({ ...validAuthorize, redirect_uri: "x".repeat(501) }).success).toBe(false);
});

test("state and nonce have a length cap", () => {
  expect(RequestSsoAuthorizeSchema.safeParse({ ...validAuthorize, state: "s".repeat(512) }).success).toBe(true);
  expect(RequestSsoAuthorizeSchema.safeParse({ ...validAuthorize, state: "s".repeat(513) }).success).toBe(false);
  expect(RequestSsoAuthorizeSchema.safeParse({ ...validAuthorize, nonce: "n".repeat(513) }).success).toBe(false);
});

test("the authorize response carries only redirect_to and stays strict", () => {
  expect(ResponseSsoAuthorizeSchema.safeParse({ redirect_to: "https://drp.example.com/cb?code=a&state=b" }).success).toBe(true);
  expect(ResponseSsoAuthorizeSchema.safeParse({}).success).toBe(false);
  expect(ResponseSsoAuthorizeSchema.safeParse({ redirect_to: "https://x.test", code: "leak" }).success).toBe(false);
});

test("the app list item holds code, name, and sso_launch_url only", () => {
  const app = { code: "drp", name: "DRP", sso_launch_url: "https://drp.example.com/login/erp" };
  expect(ResponseSsoAppSchema.safeParse(app).success).toBe(true);
  expect(ResponseSsoAppSchema.safeParse({ ...app, sso_launch_url: null }).success).toBe(false);
  expect(ResponseSsoAppSchema.safeParse({ ...app, sso_redirect_uris: [] }).success).toBe(false);
  expect(ResponseSsoAppSchema.safeParse({ code: "drp", name: "DRP" }).success).toBe(false);
});
