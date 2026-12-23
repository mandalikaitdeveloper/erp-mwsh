/** 44 px targets and 16 px text on a phone (lot-inspection ui.md → Accessibility). */
export const touchField = "max-sm:h-11 max-sm:text-base";
/**
 * The same for a `DatePickerForm`, set on its wrapper: the shared control keeps its size elsewhere. The trigger is 44 px
 * high and keeps 48 px on its right for the clear button, the sibling after the trigger, which gets a 44 px square.
 */
export const dateTouchField = [
  "max-sm:[&_[aria-haspopup=dialog]]:h-11 max-sm:[&_[aria-haspopup=dialog]]:pr-12 max-sm:[&_[aria-haspopup=dialog]]:text-base",
  "max-sm:[&_[aria-haspopup=dialog]~button]:right-0 max-sm:[&_[aria-haspopup=dialog]~button]:size-11",
  "max-sm:[&_[aria-haspopup=dialog]~button]:inline-flex max-sm:[&_[aria-haspopup=dialog]~button]:items-center max-sm:[&_[aria-haspopup=dialog]~button]:justify-center",
].join(" ");
export const sectionTitle = "text-xs font-bold text-foreground";
