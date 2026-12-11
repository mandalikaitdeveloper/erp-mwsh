// Payment allocation of a purchase order (docs/modules/purchase/termin-tracking/flow.md#allocation).
// One pure function: the service writes its result (authority); the dialog shows it as a preview.
// Money and rates are decimal strings. The arithmetic runs on BigInt minor units: no float anywhere (R013).

const MONEY_SCALE = 2;
const RATE_SCALE = 6;
const RATE_UNIT = 10n ** BigInt(RATE_SCALE);

export type AllocationTermInput = {
  /** Stable identity of the term (its slug or id). Legacy payments pin to it. */
  key: string;
  planned_amount: string;
  planned_amount_idr: string;
};

export type AllocationPaymentInput = {
  id: string;
  source: "MANUAL" | "LEGACY";
  amount: string;
  /** Calendar date, `YYYY-MM-DD`. */
  paid_on: string;
  /** ISO timestamp. Omitted for the new payment of a preview: it sorts after every stored payment of the same `paid_on`. */
  created_at?: string;
  /** `key` of the pinned term; required for `LEGACY`, null for `MANUAL`. */
  legacy_term_key: string | null;
};

export type AllocationInput = {
  /** Terms in `sort_order`. */
  terms: readonly AllocationTermInput[];
  /** Active payments only. A cancelled payment is not an input. */
  payments: readonly AllocationPaymentInput[];
  /** Locked exchange rate of the PO, at most 6 decimals. */
  exchange_rate: string;
};

export type AllocatedTerm = {
  key: string;
  amount: string;
  amount_idr: string;
  paid_amount: string;
  paid_amount_idr: string;
  closed: boolean;
  /** The payment that closed the term; null while the term is open. */
  closing_payment_id: string | null;
  /** Display only: `round2(amount / Σ amount × 100)`, at least `0.01`. */
  percent_of_total: string;
};

export type AllocationResult = {
  terms: AllocatedTerm[];
  /** Money of the payments that no open term could take. The service refuses a payment above the remaining payable, so this is `0.00` there. */
  unallocated_amount: string;
};

function parseScaled(value: string, scale: number, label: string): bigint {
  const match = /^(\d+)(?:\.(\d+))?$/.exec(value.trim());
  const fraction = match?.[2] ?? "";
  if (match === null || fraction.length > scale) {
    throw new RangeError(`${label} must be a non-negative decimal with at most ${scale} decimals: "${value}"`);
  }
  return BigInt(match[1]! + fraction.padEnd(scale, "0"));
}

function formatScaled(value: bigint, scale: number): string {
  const unit = 10n ** BigInt(scale);
  const fraction = (value % unit).toString().padStart(scale, "0");
  return `${(value / unit).toString()}.${fraction}`;
}

const parseMoney = (value: string, label: string): bigint => parseScaled(value, MONEY_SCALE, label);
const formatMoney = (value: bigint): string => formatScaled(value, MONEY_SCALE);

/** `round2(amount × rate)`, half up, on minor units. */
function toIdr(amountMinor: bigint, rate: bigint): bigint {
  return (amountMinor * rate + RATE_UNIT / 2n) / RATE_UNIT;
}

type TermState = {
  key: string;
  amount: bigint;
  amountIdr: bigint;
  paid: bigint;
  closed: boolean;
  closingPaymentId: string | null;
};

function compareManual(left: AllocationPaymentInput, right: AllocationPaymentInput): number {
  if (left.paid_on !== right.paid_on) return left.paid_on < right.paid_on ? -1 : 1;
  if (left.created_at !== right.created_at) {
    if (left.created_at === undefined) return 1;
    if (right.created_at === undefined) return -1;
    return left.created_at < right.created_at ? -1 : 1;
  }
  if (left.id === right.id) return 0;
  return left.id < right.id ? -1 : 1;
}

export function allocatePurchaseOrderPayments(input: AllocationInput): AllocationResult {
  const rate = parseScaled(input.exchange_rate, RATE_SCALE, "exchange_rate");
  // A term with planned amount 0 starts closed: it has nothing to pay, so it takes no money and no moved remainder.
  const states: TermState[] = input.terms.map((term) => {
    const amount = parseMoney(term.planned_amount, "planned_amount");
    return {
      key: term.key,
      amount,
      amountIdr: parseMoney(term.planned_amount_idr, "planned_amount_idr"),
      paid: 0n,
      closed: amount === 0n,
      closingPaymentId: null,
    };
  });

  // Step 2: a LEGACY payment keeps its pinned term paid in full, even behind an unpaid term (BR12).
  for (const payment of input.payments) {
    if (payment.source !== "LEGACY") continue;
    parseMoney(payment.amount, "payment amount");
    const pinned = states.find((state) => state.key === payment.legacy_term_key);
    if (pinned === undefined) throw new RangeError(`LEGACY payment ${payment.id} pins an unknown term`);
    if (pinned.closed) continue;
    pinned.paid = pinned.amount;
    pinned.closed = true;
    pinned.closingPaymentId = payment.id;
  }

  // Step 3: MANUAL payments in date, creation, id order.
  let unallocated = 0n;
  const manualPayments = input.payments.filter((payment) => payment.source === "MANUAL").sort(compareManual);
  for (const payment of manualPayments) {
    let money = parseMoney(payment.amount, "payment amount");
    for (let index = 0; index < states.length && money > 0n; index += 1) {
      const term = states[index]!;
      if (term.closed) continue;
      const remainder = term.amount - term.paid;
      if (money >= remainder) {
        term.paid = term.amount;
        term.closed = true;
        term.closingPaymentId = payment.id;
        money -= remainder;
        continue;
      }
      const nextIndex = states.findIndex((candidate, candidateIndex) => candidateIndex > index && !candidate.closed);
      if (nextIndex < 0) {
        term.paid += money;
        money = 0n;
        break;
      }
      // Underpay with a later open term: close at what the term holds, move the rest (BR6), keep the IDR total (BR8).
      const next = states[nextIndex]!;
      const closedAmount = term.paid + money;
      const closedIdr = toIdr(closedAmount, rate);
      next.amount += term.amount - closedAmount;
      next.amountIdr += term.amountIdr - closedIdr;
      term.amount = closedAmount;
      term.amountIdr = closedIdr;
      term.paid = closedAmount;
      term.closed = true;
      term.closingPaymentId = payment.id;
      money = 0n;
    }
    unallocated += money;
  }

  const total = states.reduce((sum, term) => sum + term.amount, 0n);
  return {
    terms: states.map((term) => {
      const paidIdr = term.closed ? term.amountIdr : min(toIdr(term.paid, rate), term.amountIdr);
      return {
        key: term.key,
        amount: formatMoney(term.amount),
        amount_idr: formatMoney(term.amountIdr),
        paid_amount: formatMoney(term.paid),
        paid_amount_idr: formatMoney(paidIdr),
        closed: term.closed,
        closing_payment_id: term.closingPaymentId,
        percent_of_total: formatMoney(percentHundredths(term.amount, total)),
      };
    }),
    unallocated_amount: formatMoney(unallocated),
  };
}

const min = (left: bigint, right: bigint): bigint => (left < right ? left : right);

/** `round2(amount / total × 100)` as hundredths of a percent, at least 0.01 for the term CHECK (`percent_of_total > 0`). */
function percentHundredths(amount: bigint, total: bigint): bigint {
  if (total === 0n) return 1n;
  const rounded = (amount * 10_000n * 2n + total) / (total * 2n);
  return rounded < 1n ? 1n : rounded;
}
