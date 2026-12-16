import type { ComponentProps } from "react";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";

type QCIconButtonProps = Omit<ComponentProps<typeof Button>, "aria-label" | "type" | "size"> & { label: string };

/** An icon button with its name for a screen reader and as a tooltip (DS-B05). The touch target is 44 px. */
export function QCIconButton({ label, className, variant = "ghost", ...props }: QCIconButtonProps) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button type="button" variant={variant} size="icon" className={cn("size-9 shrink-0 max-sm:size-11", className)} aria-label={label} {...props} />
      </TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  );
}
