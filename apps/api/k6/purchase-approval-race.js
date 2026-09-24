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

const REQUEST_COUNT = Number(__ENV.K6_RACE_REQUESTS || 100);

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
  const requests = Array.from({ length: REQUEST_COUNT }, () => ({
    method: "POST",
    url: `${BASE_URL}/api/app/purchase/po/${encodeURIComponent(data.slug)}/approve`,
    body: JSON.stringify({ expected_version: data.version }),
    params: jsonAuthParams(data.token, "approval-race"),
  }));
  const responses = http.batch(requests);
  const statuses = responses.map((response) => response.status).sort((left, right) => left - right);
  const winners = statuses.filter((status) => status === 200).length;
  const conflicts = statuses.filter((status) => status === 409 || status === 422).length;
  const conflictStatus = winners === 1 && conflicts === REQUEST_COUNT - 1;
  check(responses, {
    "exactly one approval wins and all remaining requests conflict": () => conflictStatus,
  });
  if (!conflictStatus) {
    fail(`Unexpected concurrent approval result: ${winners} winners, ${conflicts} conflicts, expected ${REQUEST_COUNT - 1}`);
  }
}
