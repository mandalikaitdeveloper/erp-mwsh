import { bodyLimit } from "hono/body-limit";
import { PayloadTooLargeError } from "../../../../lib/errors.js";

// rm-supplier-limit BR7: the largest valid RM or FG builder request (100 supplier rows, 50
// recipe items) fits well under 512 KB; a larger body is refused before it is parsed (S06).
const RM_WRITE_MAX_BODY_BYTES = 512 * 1024;

export const rmWriteBodyLimit = bodyLimit({
    maxSize: RM_WRITE_MAX_BODY_BYTES,
    onError: () => { throw new PayloadTooLargeError("Body permintaan melebihi 512 KB"); },
});
