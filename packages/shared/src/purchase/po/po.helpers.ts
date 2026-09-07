import { z } from "zod";

export const PurchaseQuantitySchema = z
  .number().finite().min(0.01).max(1_000_000_000)
  .refine((value) => Math.abs(value * 100 - Math.round(value * 100)) < 1e-8, "Maksimal 2 angka desimal");

export const PurchaseExchangeRateSchema = z
  .number().finite().min(0.000001).max(1_000_000)
  .refine((value) => Math.abs(value * 1_000_000 - Math.round(value * 1_000_000)) < 1e-6, "Maksimal 6 angka desimal");

export const PurchasePercentSchema = z
  .number().finite().min(0.01, "Persentase minimal 0.01").max(100, "Persentase maksimal 100")
  .refine((value) => Number.isInteger(Math.round(value * 100)), "Maksimal 2 angka di belakang koma");
