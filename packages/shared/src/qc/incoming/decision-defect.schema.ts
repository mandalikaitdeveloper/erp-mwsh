import { z } from "zod";
import { QCDefectSourceEnumSchema } from "../../enums.js";

// One stored baris cacat with its photos (lot-inspection BR41, BR45). A photo opens through its short-lived link. The shape is
// in its own file because po.schema.ts reads it through reject-followup.schema.ts, and incoming.schema.ts imports po.schema.ts:
// an import of incoming.schema.ts there is a cycle.
export const ResponseQCDecisionDefectSchema = z.object({
  position: z.number().int().positive(),
  source: QCDefectSourceEnumSchema,
  defect_qty: z.number().finite().positive(),
  reason: z.string(),
  photos: z.array(z.object({ slug: z.string(), position: z.number().int().positive(), original_name: z.string() })),
  // Additive (special-test N10): the position of the special test of this line; null is a line of the visual test. Absent in a
  // result stored before the change.
  special_test_position: z.number().int().min(1).max(3).nullable().optional(),
});
export type ResponseQCDecisionDefectDTO = z.infer<typeof ResponseQCDecisionDefectSchema>;
