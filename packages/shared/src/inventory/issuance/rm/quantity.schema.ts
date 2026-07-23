import { z } from "zod";

const hasAtMostTwoDecimalPlaces = (value: number): boolean => {
  const [coefficient = "", exponentText = "0"] = value.toString().toLowerCase().split("e");
  const decimalIndex = coefficient.indexOf(".");
  const fractionDigits = decimalIndex === -1 ? 0 : coefficient.length - decimalIndex - 1;
  const exponent = Number(exponentText);
  return Math.max(0, fractionDigits - exponent) <= 2;
};

export const RMIssuanceQtySchema = z.coerce.number().finite().min(0, "QTY harus >= 0").refine(
  hasAtMostTwoDecimalPlaces,
  "QTY maksimal dua angka desimal",
);
export type RMIssuanceQtyDTO = z.input<typeof RMIssuanceQtySchema>;
