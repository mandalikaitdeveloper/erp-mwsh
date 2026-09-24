import http from "k6/http";
import { check } from "k6";
import { BASE_URL, authParams, loginOrToken, requireEnv } from "./support.js";

export const options = {
  scenarios: {
    approval_inbox: {
      executor: "constant-arrival-rate",
      rate: Number(__ENV.K6_PROBE_RATE || 10),
      timeUnit: "1s",
      duration: __ENV.K6_PROBE_DURATION || "10s",
      preAllocatedVUs: Number(__ENV.K6_PROBE_VUS || 5),
      maxVUs: Number(__ENV.K6_PROBE_MAX_VUS || 20),
    },
  },
  thresholds: {
    http_req_failed: ["rate<0.01"],
    http_req_duration: ["p(95)<750"],
    checks: ["rate>0.99"],
  },
};

export function setup() {
  if (!__ENV.K6_ACCESS_TOKEN) requireEnv("K6_APPROVER_EMAIL", "K6_APPROVER_PASSWORD");
  return { token: loginOrToken("K6_APPROVER_EMAIL", "K6_APPROVER_PASSWORD") };
}

export default function (data) {
  const response = http.get(
    `${BASE_URL}/api/app/purchase/po/approvals?page=1&take=25&sort_by=submitted_at&sort_order=desc`,
    authParams(data.token, "approval-inbox-n-plus-one"),
  );
  check(response, {
    "approval inbox returns 200": (res) => res.status === 200,
    "approval inbox returns a bounded page": (res) => {
      if (res.status !== 200) return false;
      const page = res.json()?.data;
      return Array.isArray(page?.items) && page.items.length <= 25 && page.take <= 25;
    },
  });
}
