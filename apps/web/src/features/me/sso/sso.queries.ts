import { queryOptions } from "@tanstack/react-query";
import * as service from "./sso.service";

export const SSO_KEY = "me.sso";
export const ssoQueries = {
    apps: () => queryOptions({ queryKey: [SSO_KEY, "apps"], queryFn: () => service.apps() }),
};
