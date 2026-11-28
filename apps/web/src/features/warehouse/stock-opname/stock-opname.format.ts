import { format, parseISO } from "date-fns";
import { id as idLocale } from "date-fns/locale";

/** Formats a stock opname date as "dd MMM yyyy" in Indonesian. Takes an ISO date string or a Date. */
export const formatOpnameDate = (value: Date | string): string =>
    format(typeof value === "string" ? parseISO(value) : value, "dd MMM yyyy", { locale: idLocale });
