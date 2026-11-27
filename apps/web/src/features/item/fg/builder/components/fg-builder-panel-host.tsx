import { useSearch } from "@tanstack/react-router";
import { FgBuilderPanel } from "./fg-builder-panel";

interface FgBuilderPanelHostProps {
  /** The FG list owns the refresh notice; the panel reports a confirmed save whose refetch failed to it. */
  onSavedRefreshFailed: (message: string) => void;
}

/** Shows the FG Builder side panel while the URL names one: `panel=create` or `panel=edit&id=<id>` (ui.md). */
export function FgBuilderPanelHost({ onSavedRefreshFailed }: FgBuilderPanelHostProps) {
  const { panel, id } = useSearch({ from: "/(application)/item/fg/" });
  if (!panel) return null;
  // The key restarts the form when the URL names another panel or another item.
  return (
    <FgBuilderPanel
      key={`${panel}:${id ?? ""}`}
      mode={panel}
      id={id}
      onSavedRefreshFailed={onSavedRefreshFailed}
    />
  );
}
