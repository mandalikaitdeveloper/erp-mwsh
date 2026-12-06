import { format, parseISO } from "date-fns";
import { id } from "date-fns/locale";

/** A sales date (`YYYY-MM-DD`, a document date) as "05 Des 2026". The date has no time, so no zone shifts it. */
export const formatSalesDate = (value: string): string => format(parseISO(value), "dd MMM yyyy", { locale: id });
