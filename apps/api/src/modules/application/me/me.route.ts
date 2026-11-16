import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { validate } from "../../../lib/validator.js";
import { PayloadTooLargeError } from "../../../lib/errors.js";
import {
    getProfileHandler,
    updateProfileHandler,
    uploadPhotoHandler,
    deletePhotoHandler,
    changePasswordHandler,
} from "./me.controller.js";
import {
    RequestMeProfileSchema,
    RequestMePasswordSchema,
} from "./me.schema.js";

import addressRoute from "./address/address.route.js";
import signatureRoute from "./signature/signature.route.js";
import ssoRoute from "./sso/sso.route.js";

const meRoute = new Hono();

meRoute.get("/", getProfileHandler);
meRoute.patch(
    "/",
    validate("json", RequestMeProfileSchema.partial()),
    updateProfileHandler,
);
meRoute.post(
    "/photo",
    bodyLimit({
        maxSize: 6 * 1024 * 1024,
        onError: () => { throw new PayloadTooLargeError("Ukuran multipart foto melebihi batas"); },
    }),
    uploadPhotoHandler,
);
meRoute.delete("/photo", deletePhotoHandler);
meRoute.patch(
    "/password",
    validate("json", RequestMePasswordSchema),
    changePasswordHandler,
);

meRoute.route("/addresses", addressRoute);
meRoute.route("/signature", signatureRoute);
meRoute.route("/sso", ssoRoute);

export default meRoute;
