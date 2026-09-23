import http from "k6/http";
import { check, fail } from "k6";
import {
  BASE_URL,
  assertSafeMutationTarget,
  jsonAuthParams,
  loginOrToken,
  requireEnv,
} from "./support.js";

export const options = {
  vus: 1,
  iterations: 1,
  thresholds: { checks: ["rate==1"] },
};

export function setup() {
  assertSafeMutationTarget();
  if (!__ENV.K6_ACCESS_TOKEN) requireEnv("K6_APPROVER_EMAIL", "K6_APPROVER_PASSWORD");
  requireEnv("K6_PO_SLUG", "K6_PO_VERSION");
  return {
    token: loginOrToken("K6_APPROVER_EMAIL", "K6_APPROVER_PASSWORD"),
    slug: __ENV.K6_PO_SLUG,
    version: Number(__ENV.K6_PO_VERSION),
  };
}

export default function (data) {
  const requests = [1, 2].map(() => ({
    method: "POST",
    url: `${BASE_URL}/api/app/purchase/po/${encodeURIComponent(data.slug)}/approve`,
    body: JSON.stringify({ expected_version: data.version }),
    params: jsonAuthParams(data.token, "approval-race"),
  }));
  const responses = http.batch(requests);
  const statuses = responses.map((response) => response.status).sort((left, right) => left - right);
  const conflictStatus = statuses[1] === 409 || statuses[1] === 422;
  check(responses, {
    "exactly one approval wins and one state/version conflict is returned": () => statuses[0] === 200 && conflictStatus,
  });
  if (!(statuses[0] === 200 && conflictStatus)) {
    fail(`Unexpected concurrent approval statuses: ${statuses.join(", ")}`);
  }
}
