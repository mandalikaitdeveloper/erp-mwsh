import http from "k6/http";
import { check, fail } from "k6";

export const BASE_URL = (__ENV.K6_BASE_URL || "http://localhost:3000").replace(/\/$/, "");

export function requireEnv(...names) {
  const missing = names.filter((name) => !__ENV[name]);
  if (missing.length > 0) fail(`Missing required K6 environment variable(s): ${missing.join(", ")}`);
}

export function assertSafeMutationTarget() {
  if (__ENV.K6_ALLOW_MUTATION !== "1") {
    fail("Mutation probes require K6_ALLOW_MUTATION=1");
  }
  const host = BASE_URL.replace(/^https?:\/\//, "").split("/")[0].split(":")[0];
  if (!["localhost", "127.0.0.1"].includes(host)) {
    fail(`Refusing mutation probe against non-local host: ${host}`);
  }
}

export function login(emailEnv, passwordEnv) {
  if (__ENV.K6_ACCESS_TOKEN) return __ENV.K6_ACCESS_TOKEN;
  const email = __ENV[emailEnv];
  const password = __ENV[passwordEnv];
  requireEnv(emailEnv, passwordEnv);

  const response = http.post(
    `${BASE_URL}/api/auth/login`,
    JSON.stringify({ email, password }),
    { headers: { "Content-Type": "application/json" }, tags: { probe: "auth" } },
  );
  check(response, { "login succeeds": (res) => res.status === 200 });
  if (response.status !== 200) fail(`Login failed for ${email}: HTTP ${response.status}`);

  const payload = response.json();
  const token = payload?.data?.accessToken;
  if (typeof token !== "string" || token.length === 0) fail("Login response did not contain data.accessToken");
  return token;
}

export function loginOrToken(emailEnv, passwordEnv) {
  return login(emailEnv, passwordEnv);
}

export function authParams(token, probe) {
  return {
    headers: { Authorization: `Bearer ${token}` },
    tags: { probe },
  };
}

export function jsonAuthParams(token, probe) {
  return {
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    tags: { probe },
  };
}

export function responseData(response) {
  const payload = response.json();
  return payload?.data;
}
