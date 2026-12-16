import { ResponseQCIncomingSchema, type ResponseQCIncomingDTO } from "@erp/shared/qc/incoming/incoming.schema";
import { parseQCResponse } from "./qc-response";

// What the services of the Incoming parts share: incoming, incoming-count, and incoming-decision (.service.ts).
export const INCOMING_BASE = "/qc/incoming";
export const INCOMING_INVALID = "Respons QC Incoming tidak valid. Coba lagi.";

/** The path of one Incoming, or of one action of it. */
export const incomingPath = (slug: string, action?: string): string => `${INCOMING_BASE}/${encodeURIComponent(slug)}${action ? `/${action}` : ""}`;

/** Every write of an Incoming answers its detail. */
export const parseIncoming = (value: unknown): ResponseQCIncomingDTO => parseQCResponse(ResponseQCIncomingSchema, value, INCOMING_INVALID);
