# Link

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/link)

A link (also known as a hyperlink) is an interactive text element. It is typically used for navigation, allowing users to move between different pages or sections of an application.

<a id="tab-usage"></a>

[Sumber Usage](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/link/usage)

This guideline now covers both SAPUI5 and SAP Web Components. [Learn more](../discover/get-started/ui-elements-sap-design-system.md#page-transition-to-unified-component-guidelines).

Information

Icon

false

<a id="usage-intro"></a>

## Intro

A link (also known as a hyperlink) is an interactive text element. It is typically used for navigation, allowing users to move between different pages or sections of an application.

![Link example showing the text “Terms of Use” displayed as a clickable hyperlink.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/link/media_1e6da0bfa1119ae44e8ec46832b3605b7dee8de60.png?width=750&format=png&optimize=medium)

Link

<a id="usage-component-availability"></a>

### Component availability

This component is available in the following libraries:

\<div\> \<div data-valign\="middle"\>Library\</div\> \<div data-valign\="middle"\>Technical Name\</div\> \<div data-valign\="middle"\>Identifier\</div\> \</div\> \<div\> \<div data-valign\="middle"\>SAPUI5 Demo Kit\</div\> \<div\>\<a href\="https%3A%2F%2Fui5.sap.com%2F%23%2Fentity%2Fsap.m.Link"\>sap.m.Link\</a\>\</div\> \<div data-valign\="middle"\>\<u\>:badge, info, large, \_, SAPUI5:\</u\>\</div\> \</div\> \<div\> \<div data-valign\="middle"\>SAP Web Components\</div\> \<div data-valign\="middle"\>\<a href\="https%3A%2F%2Fui5.github.io%2Fwebcomponents%2Fcomponents%2FLink%2F"\>ui5-link\</a\>\</div\> \<div data-valign\="middle"\>\<u\>:badge, info, large, \_, SAP Web Components:\</u\>\</div\> \</div\> \<div\> \<div data-valign\="middle"\>SAP Fiori for Web UI Kit (Figma)\</div\> \<div data-valign\="middle"\>\<a href\="https%3A%2F%2Fwww.figma.com%2Fcommunity%2Ffile%2F1494295794601744471"\>Link\</a\>\</div\> \<div data-valign\="middle"\>\<u\>:badge, info, large, \_, Figma:\</u\>\</div\> \</div\>

<a id="usage-when-to-use"></a>

## When to Use

**Do**

Use the link to:

- Navigate to another page.
- Jump to an anchor.
- Open an external URL.

**Don't**

Don't use the link to:

- Тrigger actions (like submitting a form). Use a [button](button.md#page-top) instead.
- Represent the object itself. In this case, use an [object identifier](object-display-elements.md#usage-object-identifier) that displays the object's details in a [quick view](quickview.md#page-top) or a [popover](popover.md#page-top).
- Serve decorative purposes when there is no target or reference to link to.

toptip

- Use meaningful link text that describes the outcome (for example, *View Sales Order*). Avoid generic text such as *Click here* or *Link*.
- Avoid using two icons simultaneously in a link.

<a id="usage-anatomy"></a>

## Anatomy

A link is interactive text, indicated by color and underline.

1. **Text link:** Provides context about what the link refers to.
2. **Underline:** Helps recognize the link by applying an underline based on the link style and the corresponding interaction state.
3. **Icon (optional):** Displays a symbol to help clarify what the link does.

![Anatomy of link with numbered pointers for link text, underline and icon link.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/link/media_1ebf240d38549925d47d4ed50648417593fabc3c2.png?width=750&format=png&optimize=medium)

Anatomy of a link

<a id="usage-types"></a>

## Types

<a id="usage-link-types"></a>

### Link types

**A. Default link:** A standard link style. Use it for regular navigation.

**B. Emphasized link:** A link style with increased visual emphasis. Use it when a link needs stronger visual prominence than default links.

**C. Subtle link:** A link style with reduced visual emphasis. Use it only in tables to distinguish secondary links in dense data lists. Do not use subtle links outside tables.

![Link types: default – regular (A), emphasized – bolded (B), subtle – underlined (C).](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/link/media_1ad5ff0f9e0f23bc914517458d1629e725be7b950.png?width=750&format=png&optimize=medium)

Link types

<a id="usage-link-with-icon"></a>

### Link with icon

Use a link with an icon when the icon helps clarify the link’s purpose and destination, such as a file type (PDF, spreadsheet) or an object type (user, order, attachment).

![Two links showing text "Terms of Use" with a chain icon before the text and another one after the text.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/link/media_1494c6ce884d0f663f5cf226f85bdd5d4ebc876af.png?width=750&format=png&optimize=medium)

Link with icons on the leading and trailing sides

<a id="usage-states"></a>

## States

<a id="usage-component-states"></a>

### Component states

The link component has two states: enabled and disabled.

**A. Enabled state:** The link is interactive.\
**B. Disabled state:** The link is not interactive.

![Link component shown in two states: enabled (A) and disabled (B).](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/link/media_13d6ec9d2acc4737fad6b947310ffd420d8f26f91.png?width=750&format=png&optimize=medium)

Link component states: enabled (A) and disabled (B)

For more information, see [Component States](../foundations/interaction/states/interaction-foundations-component-states.md#page-top).

<a id="usage-interaction-states"></a>

### Interaction states

The link component has four interaction states: regular, hover, visited, and down.

**A. Regular state:** Displays the default interaction state of the component.\
**B. Hover state:** Displays the hover state when the cursor is over an enabled link.\
**C. Visited state:** Displays the visited state after the link has been clicked.\
**D. Down state:** Displays the pressed state while the link is pressed.

![Link in four different interaction states: regular (A), hover (B), visited (C), and down (D).](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/link/media_1bfd68b1eb4a32e1d3023ff2cdf4e8b6828ea3ddc.png?width=750&format=png&optimize=medium)

Link interaction states: regular (A), hover (B), visited (C), and down (D)

For more information, see [Interaction States](../foundations/interaction/states/interaction-foundations-interaction-states.md#page-top).

<a id="usage-focus-states"></a>

### Focus states

The focus state indicates which component is currently focused and ready for keyboard interaction.

**A. Unfocused state:** Displays the unfocused state with no extra highlight.\
**B. Focused state:** Displays the focused state with a visible highlight.

![Link in two focus states: unfocused (A) and focused – – highlighted (B).](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/link/media_17db877c3f1fa52aa3583ab5a5a03df9baca09c31.png?width=750&format=png&optimize=medium)

Link focus states: unfocused (A) and focused (B)

For more information, see [Focus States](../foundations/interaction/states/interaction-foundations-focus-states.md#page-top).

<a id="usage-empty-state-badge-info-large-_-sapui5-only"></a>

### Empty state :badge, info, large, \_, SAPUI5 only:

The empty state indicator uses an en dash (–) line. It is displayed when the link component has no text.

![Link in regular state (A) and empty state – only showing an en dash line (B).](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/link/media_1f0939fd04905ad79e6d4137dd8dbba439e1b3c65.png?width=750&format=png&optimize=medium)

Regular link (A) and empty state of a link (B)

<a id="usage-behavior-and-interaction"></a>

## Behavior and Interaction

<a id="usage-mouse-interaction"></a>

### Mouse interaction

The link appears in its default style when presented (A). When the cursor moves over it, the link provides visual feedback, typically by adding an underline, to indicate that it is interactive (B). When the user clicks the link, it momentarily displays a pressed state to confirm the interaction (C). After the click, the link retains a visible focus indicator (D). This helps maintain orientation, supports keyboard accessibility, and aligns with standard interaction patterns across the system.

![Four-step sequence showing mouse interaction with link: regular (A), hover – underlined (B), pressed – highlighted (C) and focused – highlighted after release (D).](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/link/media_12141d04b5e51aad7c1cb988d5ac8de9bce8f7d1a.png?width=750&format=png&optimize=medium)

Mouse interaction

<a id="usage-canceling-link-activation"></a>

### Canceling link activation

You can cancel the activation of the link before releasing the mouse button during the activation process.

The link appears in its default style when presented (A). As the cursor moves over it, the link offers immediate visual feedback, typically by adding an underline, to indicate that it is interactive (B). If the user presses the mouse button while over the link but then drags the pointer outside the link’s active area before releasing, the link’s activation is canceled (C). In this scenario, the link does not navigate or trigger any action. However, after the mouse button is released, even outside the link boundaries, the link retains a visible focus indicator to reflect the recent interaction (D).

![Four-step sequence showing canceling link activation: regular (A), hover – underlined (B), down (C), focus after release (D).](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/link/media_1cc0f28aeb896aab684c6a6a0e22134c94a1e4614.png?width=750&format=png&optimize=medium)

Canceling link activation

<a id="usage-activating-a-link-via-context-menu"></a>

### Activating a link via context menu

The link appears in its default style when presented (A). As the user moves the cursor over it, the link provides visual feedback to indicate that it is interactive (B). When the user right-clicks the link, it briefly acknowledges the interaction before the context menu opens near the pointer (C). As the user moves through the menu, each item highlights to signal that it is selectable (D). Selecting a menu item triggers the corresponding action, for example, opening the link in a new tab or performing another browser-supported operation. This interaction follows standard platform conventions and does not interrupt the primary workflow.

![Four-step sequence showing link with context menu: regular (A), hover (B), right-click (C), context menu open with hover on item (D).](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/link/media_13b8ea31549ef5eb1012549588ead8be7968854ad.png?width=750&format=png&optimize=medium)

Triggering a link via context menu

<a id="usage-touch-interaction"></a>

### Touch interaction

Tapping the link initiates the interaction. Since hover states are unavailable on touch devices, a single-finger tap gesture is used to initiate the link interaction.

For more information, see [Tap (press and release).](../foundations/interaction/gestures.md#page-tap-press-and-release)

<a id="usage-tooltips"></a>

### Tooltips

Provide a tooltip when the link text is truncated, for text-only links and links with icons.

![Link with truncated text and tooltip showing full text.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/link/media_15334d6e1a5e85cce8685bff2d11e3394e284b090.png?width=750&format=png&optimize=medium)

Link with truncated text and a tooltip

For more information, see [Using Tooltips](../foundations/best-practices/ui-elements/using-tooltips.md#page-top).

<a id="usage-responsiveness"></a>

## Responsiveness

The link does not change size according to the cozy or compact mode.

![Link examples showing three variants—a standard text link, a text link with a trailing link icon, and a text link with a leading link icon.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/link/media_1581f1d263cabfbfc867f9bff7fc281f0bf37bcb6.png?width=750&format=png&optimize=medium)

Link in compact and cozy mode

For more information, see [Content Density](../foundations/visual/cozy-compact.md#page-top).

<a id="usage-accessibility"></a>

## Accessibility

SAP follows international standards, such as WCAG and WAI-ARIA, and strives to make our business solutions accessible and inclusive.

For more information, see [Accessibility in SAP Fiori](https://www.sap.com/design-system/fiori-design-web/discover/sap-design-system/product-standards/accessibility-in-sap-fiori) and the [Accessibility Design Tools Handbook](https://www.sap.com/documents/2023/11/bc210d8b-977e-0010-bca6-c68f7e60039b.html).

<a id="usage-keyboard-navigation"></a>

### Keyboard navigation

The following keyboard combinations are supported by the SAPUI5 Link component.

\<div\> \<div\>Key Combination\</div\> \<div\>What It Does\</div\> \</div\> \<div\> \<div\>\<strong\>Tab\</strong\>\</div\> \<div\>Moves focus to the link. If focus is already there, moves focus to the next UI element.\</div\> \</div\> \<div\> \<div\>\<strong\>Shift \+ Tab\</strong\>\</div\> \<div\>Backward navigation.\</div\> \</div\> \<div\> \<div\>\<strong\>Enter/ Return\</strong\> or \<strong\>Spacebar\</strong\>\</div\> \<div\>Opens the link.\</div\> \</div\> \<div\> \<div\>\<strong\>Shift\</strong\>\</div\> \<div\>If \<strong\>Spacebar\</strong\> is pressed, releases the Link without opening it.\</div\> \</div\>

<a id="usage-screen-reader-support"></a>

### Screen reader support

For additional details on screen reader support and Accessible Rich Internet Applications (ARIA), see the [UI5 Screen Reader Support](https://ui5.sap.com/#/topic/33fae3482358438e93daea5232527093) and [WAI-ARIA Authoring](https://www.w3.org/TR/wai-aria-1.2/).

<a id="usage-content"></a>

## Content

<a id="usage-localization"></a>

### Localization

The link component supports both left-to-right (LTR) and right-to-left (RTL) reading directions.

![One text link and two icon links displayed in left-to-right (LTR) mode.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/link/media_1f539bb4c41161bcd4a74b80e649938f56815411f.png?width=750&format=png&optimize=medium)

Link in left-to-right mode

![Two icon links and one text link displayed in right-to-left (RTL) mode.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/link/media_101db3559337e2f9bd32033b1e9da2b7361142877.png?width=750&format=png&optimize=medium)

Link in right-to-left mode

<a id="usage-wrapping-and-truncation"></a>

### Wrapping and Truncation

The link component supports wrapping and truncation.

**A. Wrapping:** The link text automatically wraps to the next line when there isn’t enough horizontal space, so the full content remains visible on all screen sizes. This is the default behavior of the component.

**B. Truncation:** Avoid truncation. If you truncate the link text, provide the full text in a tooltip.

![Link showing text behavior: (A) text wraps onto multiple lines to remain visible, and (B) long link text is truncated with an ellipsis.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/link/media_12c25d9f995f5a742564682f8cda04835704502b4.png?width=750&format=png&optimize=medium)

Wrapped (A) and truncated (B) link

For more information, see [Wrapping and Truncation](../foundations/interaction/wrapping-and-truncation.md#page-top).

<a id="usage-features"></a>

## Features

<a id="usage-opening-a-popover-and-a-context-menu"></a>

### Opening a popover and a context menu

A link can be configured to open a popover when clicked, revealing additional content or options without navigating away from the current view. Alternatively, users can right-click the link to access a context menu, which provides additional actions based on standard browser behavior.

![Link interaction examples: (A) clicking a “Popover link” opens a popover, and (B) right-clicking a “Context menu link” opens a context menu.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/link/media_1639fadc3eed9bb9de8662aba8e08dab8643597c0.png?width=750&format=png&optimize=medium)

Link opening a popover (A) or a context menu (B)

<a id="usage-target-options"></a>

### Target options

The link supports different target options that define where the linked content opens.

The following target options are available: The link can open the linked document in a new browser window or tab (**blank**), in the parent frame if applicable (**parent**), in the same frame as the current page (**self**), or in the full browser window, replacing any existing frames (**top**).

![Highlighted text link “Open SAP Homepage” is being clicked, opening the linked page in a new browser.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/link/media_171667fcb26ca1f6f3d5b9f896888e8ae48a69daf.png?width=750&format=png&optimize=medium)

Demonstrating interaction with target destination

<a id="usage-framework-comparison"></a>

## Framework Comparison

Some behaviors differ between frameworks due to implementation specifics. The table below summarizes the differences between SAPUI5 and SAP Web Components and lists the framework-specific patterns.

\<div\> \<div\>Features\</div\> \<div\>SAPUI5\</div\> \<div\>SAP Web Components\</div\> \</div\> \<div\> \<div\>The link shows an empty state indicator using an en dash (–) line when no text content is provided. For more information, see \<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fui-elements%2Flink%2F%23empty-state"\>Empty State\</a\>.\</div\> \<div\>Available\</div\> \<div\>Not available\</div\> \</div\>

<a id="usage-related-links"></a>

## Related Links

<a id="usage-guidelines-1"></a>

#### Guidelines

**Components**\
[Button](button.md#page-top)\
[Object Display Components](object-display-elements.md#page-top)\
[Wrapping and Truncating Text](../foundations/interaction/wrapping-and-truncation.md#page-top)

<a id="usage-implementation-1"></a>

#### Implementation

**SAPUI5**\
[Link](https://ui5.sap.com/#/entity/sap.m.Link) (samples)\
[Link](https://ui5.sap.com/#/api/sap.m.Link)(API reference)

**SAP Web Components**\
[Link](https://ui5.github.io/webcomponents/components/Link/)

<a id="usage-ui-kit-figma"></a>

#### UI Kit (Figma)

[SAP Fiori for Web UI Kit](https://www.figma.com/files/859487099279312422/resources/community/file/1494295794601744471) / Link

<!-- SAP Fiori tabs: /design-system/fiori-design-web/v1-154/ui-elements/link/usage -->

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/ui-elements/link": {"": "page-top", "link": "page-top", "usage": "tab-usage", "intro": "usage-intro", "component-availability": "usage-component-availability", "when-to-use": "usage-when-to-use", "anatomy": "usage-anatomy", "types": "usage-types", "link-types": "usage-link-types", "link-with-icon": "usage-link-with-icon", "states": "usage-states", "component-states": "usage-component-states", "interaction-states": "usage-interaction-states", "focus-states": "usage-focus-states", "empty-state-badge-info-large-_-sapui5-only": "usage-empty-state-badge-info-large-_-sapui5-only", "behavior-and-interaction": "usage-behavior-and-interaction", "mouse-interaction": "usage-mouse-interaction", "canceling-link-activation": "usage-canceling-link-activation", "activating-a-link-via-context-menu": "usage-activating-a-link-via-context-menu", "touch-interaction": "usage-touch-interaction", "tooltips": "usage-tooltips", "responsiveness": "usage-responsiveness", "accessibility": "usage-accessibility", "keyboard-navigation": "usage-keyboard-navigation", "screen-reader-support": "usage-screen-reader-support", "content": "usage-content", "localization": "usage-localization", "wrapping-and-truncation": "usage-wrapping-and-truncation", "features": "usage-features", "opening-a-popover-and-a-context-menu": "usage-opening-a-popover-and-a-context-menu", "target-options": "usage-target-options", "framework-comparison": "usage-framework-comparison", "related-links": "usage-related-links", "guidelines-1": "usage-guidelines-1", "implementation-1": "usage-implementation-1", "ui-kit-figma": "usage-ui-kit-figma"}, "/design-system/fiori-design-web/v1-154/ui-elements/link/usage": {"": "tab-usage", "intro": "usage-intro", "component-availability": "usage-component-availability", "when-to-use": "usage-when-to-use", "anatomy": "usage-anatomy", "types": "usage-types", "link-types": "usage-link-types", "link-with-icon": "usage-link-with-icon", "states": "usage-states", "component-states": "usage-component-states", "interaction-states": "usage-interaction-states", "focus-states": "usage-focus-states", "empty-state-badge-info-large-_-sapui5-only": "usage-empty-state-badge-info-large-_-sapui5-only", "behavior-and-interaction": "usage-behavior-and-interaction", "mouse-interaction": "usage-mouse-interaction", "canceling-link-activation": "usage-canceling-link-activation", "activating-a-link-via-context-menu": "usage-activating-a-link-via-context-menu", "touch-interaction": "usage-touch-interaction", "tooltips": "usage-tooltips", "responsiveness": "usage-responsiveness", "accessibility": "usage-accessibility", "keyboard-navigation": "usage-keyboard-navigation", "screen-reader-support": "usage-screen-reader-support", "content": "usage-content", "localization": "usage-localization", "wrapping-and-truncation": "usage-wrapping-and-truncation", "features": "usage-features", "opening-a-popover-and-a-context-menu": "usage-opening-a-popover-and-a-context-menu", "target-options": "usage-target-options", "framework-comparison": "usage-framework-comparison", "related-links": "usage-related-links", "guidelines-1": "usage-guidelines-1", "implementation-1": "usage-implementation-1", "ui-kit-figma": "usage-ui-kit-figma"}} -->
