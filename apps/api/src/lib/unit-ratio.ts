import { BadRequestError } from "./errors.js";

// Exact fraction arithmetic for unit conversion ratios (BR5, D07).
// A value is a bigint numerator over a positive bigint denominator. No step uses Number arithmetic
// on a value, so a path of many levels never loses precision. Only formatRatio rounds.

export type Ratio = { readonly n: bigint; readonly d: bigint };

const DECIMAL_PLACES = 6;
const SCALE = 10n ** BigInt(DECIMAL_PLACES);
const DECIMAL_PATTERN = /^(-?)(\d+)(?:\.(\d{1,6}))?$/;

const gcd = (a: bigint, b: bigint): bigint => {
    let x = a < 0n ? -a : a;
    let y = b < 0n ? -b : b;
    while (y !== 0n) [x, y] = [y, x % y];
    return x;
};

const makeRatio = (n: bigint, d: bigint): Ratio => {
    if (d === 0n) throw new BadRequestError("Pembagi konversi tidak boleh nol", "INVALID_UNIT_RATIO");
    const divisor = gcd(n, d);
    const sign = d < 0n ? -1n : 1n;
    return divisor === 0n ? { n: 0n, d: 1n } : { n: (sign * n) / divisor, d: (sign * d) / divisor };
};

const invalidDecimal = (): BadRequestError =>
    new BadRequestError("Angka konversi harus punya paling banyak 6 desimal", "INVALID_UNIT_RATIO");

// Parse a decimal with at most 6 decimals. A number goes through its shortest decimal text,
// so 0.1 becomes 1/10 exactly. Exponent text such as 1e-7 does not match and is rejected.
export const parseRatio = (value: number | string): Ratio => {
    if (typeof value === "number" && !Number.isFinite(value)) throw invalidDecimal();
    const match = DECIMAL_PATTERN.exec(String(value));
    if (!match) throw invalidDecimal();
    const [, sign, whole = "0", fraction = ""] = match;
    const digits = BigInt(`${whole}${fraction}`);
    return makeRatio(sign === "-" ? -digits : digits, 10n ** BigInt(fraction.length));
};

export const multiplyRatio = (a: Ratio, b: Ratio): Ratio => makeRatio(a.n * b.n, a.d * b.d);

export const divideRatio = (a: Ratio, b: Ratio): Ratio => makeRatio(a.n * b.d, a.d * b.n);

export const compareRatio = (a: Ratio, b: Ratio): -1 | 0 | 1 => {
    const left = a.n * b.d;
    const right = b.n * a.d;
    if (left === right) return 0;
    return left < right ? -1 : 1;
};

// Round half up to 6 decimals (half away from zero for a negative value) and drop trailing zeros.
export const formatRatio = (ratio: Ratio): string => {
    const negative = ratio.n < 0n;
    const magnitude = negative ? -ratio.n : ratio.n;
    const scaled = magnitude * SCALE;
    let rounded = scaled / ratio.d;
    if ((scaled % ratio.d) * 2n >= ratio.d) rounded += 1n;
    if (rounded === 0n) return "0";

    const whole = rounded / SCALE;
    const fraction = (rounded % SCALE).toString().padStart(DECIMAL_PLACES, "0").replace(/0+$/, "");
    return `${negative ? "-" : ""}${whole}${fraction ? `.${fraction}` : ""}`;
};
