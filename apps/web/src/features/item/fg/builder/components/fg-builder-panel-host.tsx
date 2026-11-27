import { useSearch } from "@tanstack/react-router";
import { FgBuilderPanel } from "./fg-builder-panel";

/** Shows the FG Builder side panel while the URL names one: `panel=create` or `panel=edit&id=<id>` (ui.md). */
export function FgBuilderPanelHost() {
  const { panel, id } = useSearch({ from: "/(application)/item/fg/" });
  if (!panel) return null;
  // The key restarts the form when the URL names another panel or another item.
  return <FgBuilderPanel key={`${panel}:${id ?? ""}`} mode={panel} id={id} />;
}
