import { useImperativeHandle, useRef, type ComponentProps, type Ref } from "react";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/dialog/dialog.confirm";

export interface ConfirmOnDemandHandle {
    open: () => void;
}

type ConfirmProps = Omit<ComponentProps<typeof ConfirmDialog>, "trigger">;

interface Props extends ConfirmProps {
    handleRef: Ref<ConfirmOnDemandHandle>;
}

/**
 * `ConfirmDialog` that the parent opens from code (a close request, a select change). The shared
 * dialog has no `open` prop, so a visually hidden trigger opens it.
 */
export function ConfirmOnDemand({ handleRef, ...confirm }: Props) {
    const triggerRef = useRef<HTMLButtonElement>(null);
    useImperativeHandle(handleRef, () => ({ open: () => triggerRef.current?.click() }), []);
    return (
        <ConfirmDialog
            {...confirm}
            trigger={<Button ref={triggerRef} type="button" tabIndex={-1} aria-hidden="true" className="sr-only" />}
        />
    );
}
