import { ApiClientError, apiFetch } from "@/lib/api";
import { isSafeFileUrl } from "@/lib/file-url";
import { isPrintableImage } from "@/lib/utils/print-report";
import {
  ResponseQCIncomingSamplingPlansSchema,
  type QCSamplingPlanPurposeDTO,
  type ResponseQCIncomingDTO,
  type ResponseQCIncomingSamplingPlansDTO,
} from "@erp/shared/qc/incoming/incoming.schema";
import {
  QC_DECISION_PAYLOAD_FIELD,
  QC_DECISION_PHOTOS_FIELD,
  ResponseQCDecisionPhotoLinksSchema,
  ResponseQCDefectPhotoLinkSchema,
  type RequestQCIncomingDecisionDTO,
  type RequestQCIncomingFinalDecisionDTO,
  type ResponseQCDecisionPhotoLinksDTO,
  type ResponseQCDefectPhotoLinkDTO,
} from "@erp/shared/qc/incoming/incoming-decision.schema";
import { INCOMING_INVALID, incomingPath, parseIncoming } from "./incoming-request";
import { parseQCResponse } from "./qc-response";

// The plan of each decidable lot from one PUBLISHED version that the user chose (sampling-standard-simplify BR12).
// Without a purpose the server reads VISUAL; SPECIAL builds the special plan key (special-test BR5).
export const samplingPlans = async (
  slug: string,
  standard: string,
  isCurrent: () => boolean,
  purpose?: QCSamplingPlanPurposeDTO,
): Promise<ResponseQCIncomingSamplingPlansDTO> =>
  parseQCResponse(
    ResponseQCIncomingSamplingPlansSchema,
    await apiFetch<unknown>(incomingPath(slug, "sampling-plans"), { searchParams: purpose ? { standard, purpose } : { standard }, isCurrent }),
    INCOMING_INVALID,
  );

// One multipart request (lot-inspection api.md → Decision request): the part `payload` holds the JSON text, and `photos` holds
// the new files in the order that the baris reject name by `file_position`.
// A lost answer is reported as ApiOutcomeUnknownError (throwOnUnknownOutcome), so the hook keeps the attempt (FS12).
export const decide = async (
  slug: string,
  payload: RequestQCIncomingDecisionDTO,
  photos: readonly File[],
  isCurrent: () => boolean,
): Promise<ResponseQCIncomingDTO> => {
  const formData = new FormData();
  formData.append(QC_DECISION_PAYLOAD_FIELD, JSON.stringify(payload));
  for (const photo of photos) formData.append(QC_DECISION_PHOTOS_FIELD, photo);
  return parseIncoming(await apiFetch<unknown>(incomingPath(slug, "decisions"), {
    method: "POST", formData, isCurrent, throwOnUnknownOutcome: true,
  }));
};

/** "Keputusan Akhir": the samples of one lot. The server computes every total and moves the rest to its destination (final-decision BR18, BR19). */
export const decideFinal = async (slug: string, body: RequestQCIncomingFinalDecisionDTO, isCurrent: () => boolean): Promise<ResponseQCIncomingDTO> =>
  parseIncoming(await apiFetch<unknown>(incomingPath(slug, "final-decisions"), { method: "POST", json: body, isCurrent, throwOnUnknownOutcome: true }));

// DS-W03: what happened and what to do. The user cannot fix a link, so the next step is the admin.
const UNSAFE_PHOTO_LINK = "Tautan foto tidak aman. Hubungi admin untuk memeriksa tautan foto.";

/** The short-lived link of one photo of a baris cacat (AB12). An unsafe address is refused before a component shows it. */
export const defectPhotoLink = async (slug: string, photoSlug: string, isCurrent: () => boolean): Promise<ResponseQCDefectPhotoLinkDTO> => {
  const link = parseQCResponse(
    ResponseQCDefectPhotoLinkSchema,
    await apiFetch<unknown>(incomingPath(slug, `defect-photos/${encodeURIComponent(photoSlug)}`), { isCurrent }),
    INCOMING_INVALID,
  );
  if (!isSafeFileUrl(link.url)) throw new ApiClientError(502, UNSAFE_PHOTO_LINK);
  return link;
};

/** The short-lived links of every photo of one decision, for the BA print (final-decision BR52). An unsafe address refuses all. */
export const decisionPhotoLinks = async (slug: string, decisionSlug: string, isCurrent: () => boolean): Promise<ResponseQCDecisionPhotoLinksDTO> => {
  const links = parseQCResponse(
    ResponseQCDecisionPhotoLinksSchema,
    await apiFetch<unknown>(incomingPath(slug, `decisions/${encodeURIComponent(decisionSlug)}/defect-photos`), { isCurrent }),
    INCOMING_INVALID,
  );
  // The print shows only an absolute http(s) address: refuse here what it would print as an empty box (CODE branch r1 S2-02).
  if (links.photos.some((photo) => !isSafeFileUrl(photo.url) || !isPrintableImage(photo.url))) throw new ApiClientError(502, UNSAFE_PHOTO_LINK);
  return links;
};
