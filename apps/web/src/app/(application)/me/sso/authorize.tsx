import { createFileRoute } from "@tanstack/react-router";
import { SsoAuthorizePage } from "@/features/me/sso/components/sso-authorize-page";

// Self-service (FS01 exception): the shell guard only. The query stays in the URL for the login `next` round trip (AC15).
export const Route = createFileRoute("/(application)/me/sso/authorize")({
    component: SsoAuthorizePage,
});
