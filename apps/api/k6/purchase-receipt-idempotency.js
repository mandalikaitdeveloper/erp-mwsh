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

const REQUEST_COUNT = Number(__ENV.K6_IDEMPOTENCY_REQUESTS || 100);

export function setup() {
  assertSafeMutationTarget();
  requireEnv(
    "K6_PO_SLUG",
    "K6_PO_VERSION",
    "K6_WAREHOUSE_SLUG",
    "K6_PO_ITEM_SLUG",
  );
  if (!__ENV.K6_ACCESS_TOKEN) requireEnv("K6_RECEIVER_EMAIL", "K6_RECEIVER_PASSWORD");
  return {
    token: loginOrToken("K6_RECEIVER_EMAIL", "K6_RECEIVER_PASSWORD"),
    slug: __ENV.K6_PO_SLUG,
    version: Number(__ENV.K6_PO_VERSION),
    warehouse: __ENV.K6_WAREHOUSE_SLUG,
    item: __ENV.K6_PO_ITEM_SLUG,
    idempotencyKey: __ENV.K6_IDEMPOTENCY_KEY || `k6-${Date.now()}-${Math.random()}`,
  };
}

export default function (data) {
  const body = JSON.stringify({
    expected_version: data.version,
    idempotency_key: data.idempotencyKey,
    warehouse_slug: data.warehouse,
    receipt_date: new Date().toISOString(),
    items: [{ po_item_slug: data.item, qty: Number(__ENV.K6_RECEIPT_QTY || 1) }],
  });
  const responses = http.batch(Array.from({ length: REQUEST_COUNT }, () => ({
    method: "POST",
    url: `${BASE_URL}/api/app/purchase/po/${encodeURIComponent(data.slug)}/receipts`,
    body,
    params: jsonAuthParams(data.token, "receipt-idempotency"),
  })));
  const payloads = responses.map((response) => response.json()?.data);
  const receiptSlugs = payloads.map((payload) => payload?.slug).filter((slug) => typeof slug === "string");
  check(responses, {
    "all idempotent requests succeed": (items) => items.length === REQUEST_COUNT && items.every((response) => response.status === 201),
    "all requests return the same receipt": () => receiptSlugs.length === REQUEST_COUNT && receiptSlugs.every((slug) => slug === receiptSlugs[0]),
  });
  if (responses.some((response) => response.status !== 201) || receiptSlugs.length !== REQUEST_COUNT || !receiptSlugs.every((slug) => slug === receiptSlugs[0])) {
    fail(`Idempotency probe did not replay one receipt across ${REQUEST_COUNT} requests`);
  }
}
