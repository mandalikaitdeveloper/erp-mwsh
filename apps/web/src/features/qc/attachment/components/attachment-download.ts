export function navigateToAttachment(url: string): void {
  const frame = document.createElement("iframe");
  frame.hidden = true;
  frame.tabIndex = -1;
  frame.setAttribute("aria-hidden", "true");
  frame.src = url;
  document.body.append(frame);
  window.setTimeout(() => frame.remove(), 60_000);
}
