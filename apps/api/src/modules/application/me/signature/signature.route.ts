import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { PayloadTooLargeError } from "../../../../lib/errors.js";
import {
    getSignatureHandler,
    uploadSignatureHandler,
    deleteSignatureHandler,
} from "./signature.controller.js";

const signatureRoute = new Hono();

signatureRoute.get("/", getSignatureHandler);
signatureRoute.post(
    "/",
    bodyLimit({
        maxSize: 3 * 1024 * 1024,
        onError: () => { throw new PayloadTooLargeError("Ukuran multipart tanda tangan melebihi batas"); },
    }),
    uploadSignatureHandler,
);
signatureRoute.delete("/", deleteSignatureHandler);

export default signatureRoute;
