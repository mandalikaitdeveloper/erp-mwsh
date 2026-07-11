import { Hono } from "hono";
import { validate } from "../../../lib/validator.js";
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

const meRoute = new Hono();

meRoute.get("/", getProfileHandler);
meRoute.patch(
    "/",
    validate("json", RequestMeProfileSchema.partial()),
    updateProfileHandler,
);
meRoute.post("/photo", uploadPhotoHandler);
meRoute.delete("/photo", deletePhotoHandler);
meRoute.patch(
    "/password",
    validate("json", RequestMePasswordSchema),
    changePasswordHandler,
);

meRoute.route("/addresses", addressRoute);

export default meRoute;
