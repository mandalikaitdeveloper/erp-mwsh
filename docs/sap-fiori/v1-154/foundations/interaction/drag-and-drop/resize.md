# Drag and Drop – Resize

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/interaction/drag-and-drop/resize)

<a id="page-intro"></a>

## Intro

Elements, components, or containers can be resized in one or two dimensions – or both – depending on the interaction design. Unlike reordering, which requires a specific drop target, resizing is based on the final pointer position to determine the new size.

Resizing inherently provides feedback through the visible change in size. Content and layout adjust automatically to fit the new dimensions, loading additional content when space allows.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/interaction/drag-and-drop/media_16d6ef915cadb703869fbedd178d9d6833c7b141e.png?width=750&format=png&optimize=medium)

*Resizing*

<a id="page-when-to-use"></a>

## When to Use

**Do**

Use drag and drop for resizing:

- To adjust containers, elements, and grids for better content fit and screen usage.
- To adjust UI components and containers for improved readability and interaction.
- To allow users to personalize layouts, dashboards, and workspaces dynamically.

**Don't**

Don’t use drag and drop for resizing:

- If the UI component or container, such as buttons, icons, and form fields, should remain fixed in size to ensure consistency and uniformity.
- If the layout is strictly grid-based with predefined spacing and alignment rules. Use [restricted resizing](resize.md#page-restricted-resizing) instead.

<a id="page-anatomy"></a>

## Anatomy

![](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/interaction/drag-and-drop/media_1319b62551591ea35cc6f617c471623d4f9384cbe.png?width=750&format=png&optimize=medium)

*Drag and drop – resize: anatomy – one-dimensional and two-dimensional resizing*

1. **Resizable element:** An item that can be resized through a drag-and-drop interaction.
2. **Drag handle (optional):** An icon or area on a resizable element that must be grabbed to initiate dragging interaction.

<a id="page-behavior-and-interaction"></a>

## Behavior and Interaction

<a id="page-one-dimensional-resizing"></a>

### One-Dimensional Resizing

**A.** Hovering over the respective area at the element’s edge allows the user to adjust the height and width of the element. The mouse cursor changes to a bi-directional arrow, indicating that resizing is possible.\
\
**B.** Pressing the left mouse button initiates the resizing interaction. When the user drags, the size adjusts in real time, allowing them to see the changes directly. Releasing the left mouse button sets the element to the new size.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/interaction/drag-and-drop/media_1c485d50c5e15151bf54a6f9ec02c25b4d1f2c2ae.png?width=750&format=png&optimize=medium)

*Drag and drop – resize: one-dimensional resizing – flow*

While the general behavior and interaction of one-dimensional resizing are always the same, the availability of the drag handle, and consequently the behavior of the focus, can differ depending on the element being resized.

<a id="page-focusable-drag-handle"></a>

#### Focusable Drag Handle

- The drag handle is always visible.
- The drag handle is focusable.
- Grab and grabbing cursor.
- To initiate the resizing interaction, the user starts dragging the handle.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/interaction/drag-and-drop/media_16671e9204bda35afb449dc87c682419caaf491ec.png?width=750&format=png&optimize=medium)

One-dimensional resizing – focusable drag handle

<a id="page-non-focusable-drag-handle"></a>

#### Non-Focusable Drag Handle

- The drag handle becomes visible when hovering over the respective area.
- The drag handle is not focusable.
- Bi-directional cursor.
- To initiate the resizing interaction, the user starts dragging the handle.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/interaction/drag-and-drop/media_198e44569ebdd4820db998475be55cf2ad2461f1e.png?width=750&format=png&optimize=medium)

One-dimensional resizing – non-focusable drag handle

<a id="page-no-drag-handle"></a>

#### No Drag Handle

- There is no drag handle that appears.
- Bi-directional cursor.
- To initiate the resizing interaction, the user starts dragging the edge of the element.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/interaction/drag-and-drop/media_187654691168d0f81a959d42264a4d0589623a8aa.png?width=750&format=png&optimize=medium)

One-dimensional resizing – no drag handle

<a id="page-two-dimensional-resizing"></a>

### Two-Dimensional Resizing

**A.** Hovering over the drag handle, located in one of the element’s corners, changes the mouse cursor to a diagonal bi-directional arrow. Pressing the left mouse button initiates the resizing interaction.

**B.** When the user drags, the size adjusts in real time, allowing them to see the changes directly.

**C.** Releasing the left mouse button sets the element to its new size.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/interaction/drag-and-drop/media_115b988df667dd3b05a2473fffa43eb05b35162d6.png?width=750&format=png&optimize=medium)

*Drag and drop – resize: two-dimensional resizing – flow*

<a id="page-keeping-the-aspect-ratio"></a>

#### Keeping the Aspect Ratio

Holding the Shift key while dragging enables uniform two-dimensional resizing, meaning that height and width are adjusted proportionally. If an element only allows resizing while maintaining its aspect ratio, this shortcut is not needed.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/interaction/drag-and-drop/media_12b1474a9c8a61203f919912c4a25584be6215497.png?width=750&format=png&optimize=medium)

*Drag and drop – resize: keeping the aspect ratio – holding the **Shift** key while dragging*

<a id="page-restricted-resizing"></a>

### Restricted Resizing

Some applications or components may need to restrict resizing options for users. These restrictions help ensure alignment, prevent layout breakage, and provide users with predictable interaction behavior. There are different ways to implement resizing restrictions.

<a id="page-directional-constraints"></a>

#### Directional Constraints

In some elements, resizing is intentionally limited to specific edges, corners, or directions to maintain layout integrity and user experience consistency. This means that users may only be able to resize an element from certain edges or corners, depending on the design intent.

<a id="page-minimum-and-maximum"></a>

#### Minimum and Maximum

Predefined minimum and maximum dimensions (height and width) limit how far a component can be resized. These boundaries help maintain a usable layout and consistent visual design. The interaction begins when the user starts dragging the resize handle (A). When a boundary is reached, resizing stops (C) – even if the user continues dragging the mouse (B). This behavior applies to both horizontal and vertical resizing.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/interaction/drag-and-drop/media_1544761ea8c92d078d3a54afbe70c841fd673e1f7.png?width=750&format=png&optimize=medium)

Drag and drop – resize: restricted resizing – minimum and maximum

<a id="page-snapping-to-predefined-sizes"></a>

#### Snapping to Predefined Sizes

Another way to restrict resizing is to define specific allowed sizes, which means the height or width can only change in fixed steps. During a resizing interaction, the user starts dragging the handle (A), and the component temporarily stretches as the drag continues (B). Once the next predefined size is reached, the component snaps into place (C). Other elements within the layout automatically adjust to accommodate the new size.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/interaction/drag-and-drop/media_16231f53597d17723f37d410fe1522daa68e90a76.png?width=750&format=png&optimize=medium)

Drag and drop – resize: restricted resizing – snapping

<a id="page-related-links"></a>

## Related Links

<a id="page-elements-and-controls-1"></a>

#### Elements and Controls

- [Drag and Drop – Overview](../drag-and-drop-overview.md#page-top)
- [Table](../../../ui-elements/table-web-component.md#page-top)
- [Dialog](../../../ui-elements/dialog-web-component.md#page-top)
- [Popover](../../../ui-elements/popover-web-component.md#page-top)
- [Grid List](../../../ui-elements/grid-list.md#page-top)
- [Message Popover](../../../ui-elements/message-popover.md#page-top)
- [Variant Management](../../../ui-elements/variant-management.md#page-top)
- [Flexible Column Layout](../../../page-types/page-layouts/flexible-column-layout-web-component.md#page-top)
- [Overview Page](../../../page-types/floorplans/overview-page.md#page-top)
- [Fiori Launchpad Home Page](../../integration-and-services/sap-fiori-launchpad/home-page.md#page-top)

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/foundations/interaction/drag-and-drop/resize": {"": "page-top", "drag-and-drop--resize": "page-top", "intro": "page-intro", "when-to-use": "page-when-to-use", "anatomy": "page-anatomy", "behavior-and-interaction": "page-behavior-and-interaction", "one-dimensional-resizing": "page-one-dimensional-resizing", "focusable-drag-handle": "page-focusable-drag-handle", "non-focusable-drag-handle": "page-non-focusable-drag-handle", "no-drag-handle": "page-no-drag-handle", "two-dimensional-resizing": "page-two-dimensional-resizing", "keeping-the-aspect-ratio": "page-keeping-the-aspect-ratio", "restricted-resizing": "page-restricted-resizing", "directional-constraints": "page-directional-constraints", "minimum-and-maximum": "page-minimum-and-maximum", "snapping-to-predefined-sizes": "page-snapping-to-predefined-sizes", "related-links": "page-related-links", "elements-and-controls-1": "page-elements-and-controls-1"}} -->
