import type { ComponentProps } from "react";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";

export type TrackingIconButtonProps = Omit<ComponentProps<typeof Button>, "aria-label" | "title"> & {
    /** The action name: it is the accessible name and the tooltip text. */
    label: string;
};

/** An icon-only button. The tooltip shows the action name on hover and on keyboard focus. */
export function TrackingIconButton({ label, children, variant = "outline", size = "icon", ...props }: TrackingIconButtonProps) {
    return (
        <Tooltip>
            <TooltipTrigger asChild>
                <Button type="button" variant={variant} size={size} aria-label={label} {...props}>{children}</Button>
            </TooltipTrigger>
            <TooltipContent>{label}</TooltipContent>
        </Tooltip>
    );
}
