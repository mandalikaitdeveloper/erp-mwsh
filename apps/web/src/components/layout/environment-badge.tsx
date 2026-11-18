import { Badge } from "@/components/ui/badge";
import { appEnv, type AppEnv, type AppEnvName } from "@/lib/app-env";

const BADGE_CLASSES: Record<Exclude<AppEnvName, "production">, string> = {
    staging: "border-transparent bg-warning text-warning-foreground font-semibold tracking-wide",
    development: "border-transparent bg-success text-success-foreground font-semibold tracking-wide",
};

interface EnvironmentBadgeProps {
    env?: AppEnv;
}

/** Shows a non-production environment badge in the topbar so operators never confuse staging or dev with production. */
export function EnvironmentBadge({ env = appEnv }: EnvironmentBadgeProps) {
    if (env.name === "production" || !env.badgeLabel) {
        return null;
    }

    return (
        <Badge data-env={env.name} className={BADGE_CLASSES[env.name]}>
            {env.badgeLabel}
        </Badge>
    );
}
