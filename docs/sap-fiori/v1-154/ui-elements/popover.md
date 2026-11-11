# Popover

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/popover)

The popover displays additional information for an object in a compact way and without leaving the page.

<a id="tab-usage"></a>

[Sumber Usage](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/popover/usage)

This guideline now covers both SAPUI5 and SAP Web Components. [Learn more](../discover/get-started/ui-elements-sap-design-system.md#page-transition-to-unified-component-guidelines).

Information

Icon

false

<a id="usage-intro"></a>

## Intro

The popover is a small overlay window that appears on top of an existing UI element. It displays additional information for an object in a compact way and without leaving the page. The popover can contain various UI elements such as fields, tables, images, and charts. It can also include actions in the footer.

![Popover showing a small newsletter subscription form with an email field and a Subscribe button.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/popover/media_112a827781ac163a0df24e6cbc727b7d91c1c10b3.png?width=750&format=png&optimize=medium)

Popover

<a id="usage-component-availability"></a>

### Component availability

This component is available in the following libraries:

\<div\> \<div data-valign\="middle"\>Library\</div\> \<div data-valign\="middle"\>Technical Name\</div\> \<div data-valign\="middle"\>Identifier\</div\> \</div\> \<div\> \<div data-valign\="middle"\>SAPUI5 Demo Kit\</div\> \<div\>\<a href\="https%3A%2F%2Fui5.sap.com%2F%23%2Fentity%2Fsap.m.Popover"\>sap.m.Popover\</a\>\</div\> \<div data-valign\="middle"\>:badge, info, large, \_, SAPUI5:\</div\> \</div\> \<div\> \<div data-valign\="middle"\>SAP Web Components\</div\> \<div data-valign\="middle"\>\<a href\="https%3A%2F%2Fui5.github.io%2Fwebcomponents%2Fcomponents%2FPopover%2F"\>ui5-popover\</a\>\</div\> \<div data-valign\="middle"\>:badge, info, large, \_, SAP Web Components:\</div\> \</div\> \<div\> \<div data-valign\="middle"\>SAP Fiori for Web UI Kit (Figma)\</div\> \<div data-valign\="middle"\>\<a href\="https%3A%2F%2Fwww.figma.com%2Fcommunity%2Ffile%2F1494295794601744471%2Fsap-fiori-for-web-ui-kit"\>Popover\</a\>\</div\> \<div data-valign\="middle"\>:badge, info, large, \_, Figma:\</div\> \</div\>

<a id="usage-when-to-use"></a>

## When to Use

**Do**

Use the popover to:

- Define a custom structure when the [quick view](quickview.md#page-top) component does not meet the requirements.
- Show UI elements that are not supported by the [quick view](quickview.md#page-top) component.
- Display lightweight, contextual content.
- Show details for a list item, contact information, or a short preview without leaving the current view.
- Let users stay in context while viewing or editing related information.
- Present content that is directly related to a specific UI element.
- Provide quick, non-disruptive actions without navigating away.

**Don't**

Don’t use a popover to:

- Display content that is better suited for a [quick view](quickview.md#page-top) component.
- Display object details in a list-detail layout (these details belong in the dedicated details area).
- Display content that requires full user focus or involves complex interaction.
- Interrupt the user's flow by requiring explicit input or confirmation. Instead, use a [dialog.](dialog.md#page-top)
- Create modal behavior where the background is not interactive. Instead, use a [dialog.](dialog.md#page-top)
- Provide information that is not directly related to a specific UI element.
- Present content that takes up more than one-third of the phone screen. Use a responsive popover instead.
- Show large or scroll-heavy content.

toptip

- Include a header or footer when the popover needs a title or action. Leave them out if the content is clarified by the context provided by the triggering element, is clear on its own, or doesn't require any action.
- Place the popover directly beside its trigger element, keeping the trigger visible so the relationship is obvious.
- Ensure the popover can be dismissed based on your scenario: by clicking outside of it, re-clicking its trigger, or by selecting an action within it, and make sure user focus returns to the trigger element afterward.
- Use popovers for navigation flows when showing nested details.
- Consider using responsive popovers for larger screens where full-screen display and touch interactions are supported.

<a id="usage-anatomy"></a>

## Anatomy

1. **Header (optional):** Contains a title and a back button when navigation is available.
2. **Content area:** Can contain any component.
3. **Resize handle (optional):** The resize handle is visible when the popover is resizable.
4. **Footer (optional):** Contains one or more actions.
5. **Arrow (optional):** Visually connects the popover to its trigger element.

![Anatomy of popover with numbered pointers referencing the header, content area, resize handle, footer, and an arrow.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/popover/media_188b02664ef7d2ace17f88374110945656f0fa3ac.png?width=750&format=png&optimize=medium)

Anatomy of a popover

information

You can define a fixed height for the popover. If the content exceeds that height, a scrollbar appears automatically.

<a id="usage-types"></a>

## Types

<a id="usage-popover-with-or-without-header-and-footer"></a>

### Popover with or without header and footer

The popover can include a header, a footer, or both. A header and footer are useful if you need to contextualize the information with a title or add any actions to the footer (A). In contrast, a popover without a header or footer is ideal for simple content that is already clarified by the surrounding context provided by the triggering element, is inherently clear, and doesn't require a title or additional actions (B).

![Examples of popovers with header and footer (A) and without either (B).](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/popover/media_1a10efbdaafd5e15a89b3ab1bbafb260793ccfaab.png?width=750&format=png&optimize=medium)

Examples of popovers with a header and footer, and without either

<a id="usage-popover-with-a-custom-header"></a>

### Popover with a custom header

A popover with a custom header is useful when the standard header doesn't meet specific application requirements. You can place any component inside a custom header, such as adding an alternative way to dismiss the popover using a *Close* button at the end of the header (A). Additionally, you can use a header that provides back navigation to a previous page. In this scenario, you might also include options for additional actions at the end of the header (B).

![Examples of popover with custom header including close button (A) and back navigation (B).](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/popover/media_134e3537b4eb62cf0cbb45d1a39cc24ce8eff3fed.png?width=750&format=png&optimize=medium)

Examples of a popover with custom headers

<a id="usage-popover-with-a-subheader"></a>

### Popover with a subheader

The popover can include an additional subheader that may contain any component (A). It is also possible to use the popover without a main header, having only the subheader instead (B).

![Two popovers shown side by side: one with both a header and a subheader (A), and one with only a subheader and no main header (B).](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/popover/media_168ff35a16f3b1f12214dbfaf2be9c50f32319577.png?width=750&format=png&optimize=medium)

Popover with both a header and a subheader, and another with only a subheader

<a id="usage-states"></a>

## States

The popover doesn’t have its own states. When the popover opens, focus moves to the first interactive element within it. Initial focus can be configured to land on a specific element.

<a id="usage-focus-state"></a>

### Focus State

The focus state determines which component receives the user input when using an input device, for example, a keyboard.

**A. Focus state:** Appears with a visible outline around the interactive element, for example, a button.

**B. Unfocused state:** Applies to all elements that are not focused.

![Popover showing focused and unfocused buttons, with one button highlighted by a visible focus outline (A) and another shown without focus (B).](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/popover/media_1d3fabd28dc46a61ded8d10864c954cdeccdf688b.png?width=750&format=png&optimize=medium)

A popover with both focused and unfocused buttons

For more information, see [Focus States](../foundations/interaction/states/interaction-foundations-focus-states.md#page-top).

<a id="usage-behavior-and-interaction"></a>

## Behavior and Interaction

<a id="usage-opening-a-popover"></a>

### Opening a popover

A popover opens when users click the element that triggers it, such as a link or button. The popover then positions itself next to the trigger element, ensuring the trigger element remains visible and accessible. This behavior is typically designed to maintain context for the user, allowing users to still see that element and click it again if needed.

Hovering over the trigger element displays the hover state before opening the popover (A). Clicking the trigger opens the popover (B).

![Sequence showing hover state on an Open Popover button with a cursor over it (A) and a popover opening on click (B) to the right.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/popover/media_1ad914962220e7a475cb28eb29a11e5ecbb44bc97.png?width=750&format=png&optimize=medium)

Opening a popover when clicking a button

<a id="usage-closing-a-popover"></a>

### Closing a popover

The popover can be dismissed as follows: by clicking outside its boundaries (A), by clicking the trigger element again (B), or by selecting an action within the popover (C). When the popover closes, focus returns to its trigger element.

![Sequence showing closing popover by clicking outside (A), on Open Popover button (B), and on Cancel button (C).](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/popover/media_129a1d25d2f9ae60656322170b6edc6b0ccda1561.png?width=750&format=png&optimize=medium)

Closing a popover by clicking outside of it, on the trigger element, or by clicking a “Cancel” button

<a id="usage-navigation-flow"></a>

### Navigation flow

The popover supports a navigation flow when additional details or nested content are needed for a selected item.

Clicking the trigger element (A) opens the popover as an overlay (B), displaying the content within while keeping the trigger visible.

![Sequence showing clicking on Open Popover button (A), opening a popover and selecting an item to show details (B).](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/popover/media_172dea03c458cdabff4ddd654642ba4161917ff82.png?width=750&format=png&optimize=medium)

Opening a popover and selecting an item

The selected item (B) reveals its detailed view (C) with a back arrow button in the header. The content area provides contextually relevant information. Clicking on the back arrow (C) returns to the full list view (D), allowing users to select a different item.

![Sequence showing clicking the back arrow in popover details header (C) and returning to list view (D).](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/popover/media_10a8f71aa561eb0a5c5b90828ef12641166f348fc.png?width=750&format=png&optimize=medium)

Clicking on the back arrow button, the popover displays the full list again

<a id="usage-resizing-a-popover-badge-info-large-_-sapui5-only"></a>

### Resizing a popover :badge, info, large, \_, SAPUI5 only:

A popover can be resizable, depending on the implementation. When resizing is enabled, a handle, such as one in the bottom-right corner, appears, allowing the user to drag and adjust the popover’s dimensions.

![Sequence showing how a popover (A) can be resized by dragging an arrow in the bottom right corner (B) and then releasing it (C) to take in its new form.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/popover/media_161d504bead1f9737ae3bc9204bfa767644263c5a.png?width=750&format=png&optimize=medium)

Resizing a popover

<a id="usage-responsiveness"></a>

## Responsiveness

The popover behaves differently on mobile phones than on tablet and desktop devices.

**Desktop and tablet devices:** Opens as a standard-sized popover.\
**Mobile phones:** Opens as a full-screen dialog. This behavior applies to both portrait and landscape orientations.\
**Touch devices:** Touch interactions work similarly to mouse interactions: [tap gestures](../foundations/interaction/gestures.md#page-tap-press-and-release) open and close the popover, while [drag gestures](../foundations/interaction/gestures.md#page-drag-tap-and-hold-move-and-release) resize it.

![Responsive popover on a mobile device – appears as a full-screen dialog with a header title at the top, a close button in the top right, a scrollable content area, and two action buttons at the bottom.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/popover/media_17fa1453fba1647e4fdeb8f6accb8cfe37e72456f.png?width=750&format=png&optimize=medium)

Responsive popover on a mobile phone

<a id="usage-accessibility"></a>

## Accessibility

SAP follows international standards, such as WCAG and WAI-ARIA, and strives to make our business solutions accessible and inclusive.

For more information, see [Accessibility in SAP Fiori](https://www.sap.com/design-system/fiori-design-web/discover/sap-design-system/product-standards/accessibility-in-sap-fiori) and the [Accessibility Design Tools Handbook](https://www.sap.com/documents/2023/11/bc210d8b-977e-0010-bca6-c68f7e60039b.html).

<a id="usage-keyboard-navigation"></a>

### Keyboard Navigation

The following keyboard combinations are supported by the SAPUI5 Popover component.

\<div\> \<div\>Key Combination\</div\> \<div\>What It Does\</div\> \</div\> \<div\> \<div\>\<strong\>Tab\</strong\>\</div\> \<div\>Navigates inside the popup. If the focus is on the last active element, it moves to the first one, staying inside the popup.\</div\> \</div\> \<div\> \<div\>\<strong\>Shift \+ Tab\</strong\>\</div\> \<div\>Backward navigation.\</div\> \</div\> \<div\> \<div\>\<strong\>Escape\</strong\>\</div\> \<div\> \<p\>Cancels and closes the Dialog.\</p\> \<p\>By default, the focus goes to the \<strong\>Cancel\</strong\> button, if available.\</p\> \</div\> \</div\>

<a id="usage-screen-reader-support"></a>

### Screen Reader Support

For additional details on screen reader support and Accessible Rich Internet Applications (ARIA), see [UI5 Screen Reader Support](https://ui5.sap.com/#/topic/33fae3482358438e93daea5232527093) and [WAI-ARIA Authoring](https://www.w3.org/TR/wai-aria-1.2/).

<a id="usage-content"></a>

## Content

<a id="usage-localization"></a>

### Localization

Popover supports both left-to-right (LTR) and right-to-left (RTL) reading directions. The layout automatically mirrors to match the language direction.

![Popover in a left-to-right (LTR) layout with left aligned text and elements, and OK and Cancel buttons in the bottom right corner of the footer.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/popover/media_17167a1293292cb130f2026106ea45e6a3f6d21a9.png?width=750&format=png&optimize=medium)

Left-to-right text directions

![Popover in a right-to-left (RTL) layout with right aligned text and elements, and OK and Cancel buttons in the bottom left corner of the footer.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/popover/media_134b962bb19ed5b7bc14db8cb426d07db71cc6418.png?width=750&format=png&optimize=medium)

Right-to-left text directions

<a id="usage-features"></a>

## Features

<a id="usage-placement"></a>

### Placement

A popover can appear without an arrow (A) or with an arrow (pointing left, right, top, or bottom) to visually connect to the trigger element (B).

![Popover without an arrow (A) compared to a popover with directional arrows (B) (pointing left, right, top and bottom) to visually connect to a trigger element like Open Popover.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/popover/media_1ad168e61fb91783a54808662d586b9698778c669.png?width=750&format=png&optimize=medium)

Arrow placement options

<a id="usage-resize-handle-positioning"></a>

### Resize handle positioning

The resize handle is always positioned on the opposite side of the arrow to maintain usability and prevent visual interference. When the arrow is centered on any side of the popover, the handle appears in the opposite corner. The exact placement (up/down or left/right) depends on the initial position of the arrow, ensuring optimal interaction space and clear visual separation between the arrow and the resize handle.

![Popover examples with the arrow positioned on the left (A) and on the top (B), with a resize handle in the bottom right corner.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/popover/media_193694e04951a3b9966a925a275f936e9890a602a.png?width=750&format=png&optimize=medium)

The arrow is positioned at the left (A) and top (B), with the resize handle appearing on the opposite side

<a id="usage-modal-behavior"></a>

### Modal behavior

Modal behavior determines whether clicking outside the popover closes it or leaves it open. If modal behavior is disabled, clicking anywhere outside the popover automatically closes it. If enabled, outside clicks are ignored, and the popover remains open. In this case, it can only be dismissed via an available action within the popover or by activating a trigger element, such as a button or link.

<a id="usage-framework-comparison"></a>

## Framework Comparison

Some behaviors differ between frameworks due to implementation specifics. The table below summarizes the differences between SAPUI5 and SAP Web Components and lists the framework-specific patterns.

\<div\> \<div\>Feature\</div\> \<div\>SAPUI5\</div\> \<div\>SAP Web Components\</div\> \</div\> \<div\> \<div\>A popover can be made resizable by displaying a handle in the bottom-right corner, allowing its dimensions to be adjusted dynamically. For more information, see \<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fui-elements%2Fpopover%2F%23resizing-a-popover"\>Resizing a popover\</a\>.\</div\> \<div\>Available\</div\> \<div\>Not available\</div\> \</div\>

<a id="usage-related-links"></a>

## Related Links

<a id="usage-guidelines-1"></a>

#### Guidelines

**Components**\
[Quick View](quickview.md#page-top)

<a id="usage-implementation-1"></a>

#### Implementation

**SAPUI5**\
[Popover](https://ui5.sap.com/#/entity/sap.m.Popover) (samples)\
[Responsive Popover](https://ui5.sap.com/#/entity/sap.m.ResponsivePopover) (samples)

**SAP Web Components**\
[Popover](https://ui5.github.io/webcomponents/components/Popover/)

<a id="usage-ui-kit-figma"></a>

#### UI Kit (Figma)

[SAP Fiori for Web UI Kit](https://www.figma.com/community/file/1494295794601744471) / Popover

<!-- SAP Fiori tabs: /design-system/fiori-design-web/v1-154/ui-elements/popover/usage -->

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/ui-elements/popover": {"": "page-top", "popover": "page-top", "usage": "tab-usage", "intro": "usage-intro", "component-availability": "usage-component-availability", "when-to-use": "usage-when-to-use", "anatomy": "usage-anatomy", "types": "usage-types", "popover-with-or-without-header-and-footer": "usage-popover-with-or-without-header-and-footer", "popover-with-a-custom-header": "usage-popover-with-a-custom-header", "popover-with-a-subheader": "usage-popover-with-a-subheader", "states": "usage-states", "focus-state": "usage-focus-state", "behavior-and-interaction": "usage-behavior-and-interaction", "opening-a-popover": "usage-opening-a-popover", "closing-a-popover": "usage-closing-a-popover", "navigation-flow": "usage-navigation-flow", "resizing-a-popover-badge-info-large-_-sapui5-only": "usage-resizing-a-popover-badge-info-large-_-sapui5-only", "responsiveness": "usage-responsiveness", "accessibility": "usage-accessibility", "keyboard-navigation": "usage-keyboard-navigation", "screen-reader-support": "usage-screen-reader-support", "content": "usage-content", "localization": "usage-localization", "features": "usage-features", "placement": "usage-placement", "resize-handle-positioning": "usage-resize-handle-positioning", "modal-behavior": "usage-modal-behavior", "framework-comparison": "usage-framework-comparison", "related-links": "usage-related-links", "guidelines-1": "usage-guidelines-1", "implementation-1": "usage-implementation-1", "ui-kit-figma": "usage-ui-kit-figma"}, "/design-system/fiori-design-web/v1-154/ui-elements/popover/usage": {"": "tab-usage", "intro": "usage-intro", "component-availability": "usage-component-availability", "when-to-use": "usage-when-to-use", "anatomy": "usage-anatomy", "types": "usage-types", "popover-with-or-without-header-and-footer": "usage-popover-with-or-without-header-and-footer", "popover-with-a-custom-header": "usage-popover-with-a-custom-header", "popover-with-a-subheader": "usage-popover-with-a-subheader", "states": "usage-states", "focus-state": "usage-focus-state", "behavior-and-interaction": "usage-behavior-and-interaction", "opening-a-popover": "usage-opening-a-popover", "closing-a-popover": "usage-closing-a-popover", "navigation-flow": "usage-navigation-flow", "resizing-a-popover-badge-info-large-_-sapui5-only": "usage-resizing-a-popover-badge-info-large-_-sapui5-only", "responsiveness": "usage-responsiveness", "accessibility": "usage-accessibility", "keyboard-navigation": "usage-keyboard-navigation", "screen-reader-support": "usage-screen-reader-support", "content": "usage-content", "localization": "usage-localization", "features": "usage-features", "placement": "usage-placement", "resize-handle-positioning": "usage-resize-handle-positioning", "modal-behavior": "usage-modal-behavior", "framework-comparison": "usage-framework-comparison", "related-links": "usage-related-links", "guidelines-1": "usage-guidelines-1", "implementation-1": "usage-implementation-1", "ui-kit-figma": "usage-ui-kit-figma"}} -->
