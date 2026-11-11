# Drag and Drop – Reorder

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/interaction/drag-and-drop/reorder)

<a id="page-intro"></a>

## Intro

Elements can be reordered by dragging them to a new position within a defined list or grid. Reordering changes the placement of elements relative to other items and requires a specific drop target to finalize the new order of the item set.

Visual feedback should indicate the potential placement before the drop occurs. Once an item is dropped, the surrounding content should smoothly adjust to reflect the updated sequence. Depending on the context, reordering may be reversible, allowing users to undo or cancel the action before finalizing changes.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/interaction/drag-and-drop/media_1dc19d32261b4e99023a1dc36cfc32afd87b41db2.png?width=750&format=png&optimize=medium)

*Drag-and-drop reordering*

<a id="page-when-to-use"></a>

## When to Use

Do

Use drag and drop for reordering:

- To allow users to rearrange items and components within a layout for better organization.
- To let users reorder items based on importance, urgency, or preference.

Don't

Don’t use drag and drop for reordering:

- If the item set must stay in a specific order.
- If the item set consists of thousands of items. Drag and drop becomes inefficient in such large item sets.
- If you need to move the draggable element from one position to another or change the value of the draggable element. Use [Drag and Drop – Move](move.md#page-top) instead.
- If you need to move the draggable element from one component into another component or into another application. Use [Drag and Drop – Data Transfer](data-transfer.md#page-top) instead.

<a id="page-anatomy"></a>

## Anatomy

![](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/interaction/drag-and-drop/media_179e671d776c6c85f89a5a1cd862f94a8ec233b95.png?width=750&format=png&optimize=medium)

*Anatomy of a drag-and-drop reorder type – vertical and horizontal layouts*

1. **Draggable element:** An item that can be dragged to perform a reordering interaction.
2. **Initial position:** An origin or starting point from where the item is dragged.
3. **Ghost element:** The visual representation of the dragged element(s).
4. **Drop target:** The destination area where the draggable element would be dropped.
5. **Cancel area:** Any area that is not defined as a drop target is considered a cancel area.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/interaction/drag-and-drop/media_10fac1326151bb741351cec6bfb35b29270b0efc4.png?width=750&format=png&optimize=medium)

*Anatomy of a drag-and-drop reorder type – grid layout*

<a id="page-behavior-and-interaction"></a>

## Behavior and Interaction

<a id="page-vertical-and-horizontal-layout-reordering"></a>

### Vertical and Horizontal Layout Reordering

Hovering over a draggable element changes the cursor to either a grab cursor or a pointer cursor, depending on whether the element has a separate interaction when clicked.

When a user starts to drag an element, the cursor changes to a grabbing cursor, focus is applied to the element in its initial position, and a ghost element appears. The ghost element stays attached to the cursor, while the original element remains visible in its initial position in a disabled state.

The drop target indicator is positioned dynamically between elements while the cursor is being moved. Dropping the element causes the ghost to disappear, places the element at the current position of the indicator, and removes the element from its initial position. The focus is applied to the element in its new position. The other elements adjust their positions accordingly within the layout.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/interaction/drag-and-drop/media_1d65bc1b82cca940612bc0ec98e84d62fe1e8bcfa.png?width=750&format=png&optimize=medium)

*Drag and drop: reordering flow – vertical layouts*

![](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/interaction/drag-and-drop/media_124896828a220345b3ae67c65c5cb02928eb97915.png?width=750&format=png&optimize=medium)

*Drag and drop: reordering flow – horizontal layouts*

<a id="page-reordering-with-nesting-levels"></a>

#### Reordering with Nesting Levels

**Nesting into Another Item**

Dragging an item onto another allows the user to add the dragged item as a subitem of the drop target. An indicator on the drop target shows that nesting is allowed. The drop target can be either a parent node or a child node.

After dropping an item, the drop target can be either expanded or remain collapsed, depending on the application-level settings for each case. Focus is applied only to the dropped item if the parent is expanded. The position of the dropped item among the subitems is determined by the application.

If you hold the dragged item over a parent item, the parent node expands, allowing you to drop the item into a more specific position.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/interaction/drag-and-drop/media_1891aa68e2072e7643f6425063a1e014b16bb79a6.png?width=750&format=png&optimize=medium)

*Nesting into another item flow*

**Nesting a Parent Item**

When dragging a parent item, whether the subitems move with it should be defined at an application level, aligning with the corresponding selection mode.

If the subitems are moved together with the parent item, the ghost element will display the item with a parent node sign. If the parent is expanded, the ghost element shows a collapsed version of the parent while dragging, even if the original remains expanded in place. After dropping, it can be defined per use case whether the dropped subitems should be shown as expanded or collapsed.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/interaction/drag-and-drop/media_1e8fe6bbc3a6a33cb3ab065cefcd2e0faf85981bc.png?width=750&format=png&optimize=medium)

Nesting a parent item flow – with subitems

If the subitems are not moved together with the parent item, the ghost element will display the item without a parent node sign. The application will need to define how to display the subitems of the dragged item.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/interaction/drag-and-drop/media_13a2b5d9a98aa65b9d5b0fc8b141f1774d22b6122.png?width=750&format=png&optimize=medium)

Nesting a parent item flow – without subitems

<a id="page-grid-layout-reordering"></a>

### Grid-Layout Reordering

![](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/interaction/drag-and-drop/media_15e161f055ee99313a935c764cef21c324580d8fb.png?width=750&format=png&optimize=medium)

*Reordering flow – grid layouts*

Hovering over a draggable element changes the cursor to a grab cursor. When you start dragging, the cursor changes to a grabbing cursor, and a ghost element appears, which sticks to the cursor. The element remains visible in its initial position in a disabled state.\
\
Unlike horizontal and vertical layouts, the element in its initial position remains visible only as long as no drop target indicator is shown. In this case, the drop target indicator appears in the form of the elements, already triggering the reordering of the elements around it.

How the elements are reordered depends on the rules, which must be defined at the component level.\
\
Releasing the left mouse button drops the element at the current position of the indicator.

<a id="page-reordering-of-multiple-items"></a>

### Reordering of Multiple Items

Multi-selection reordering enables users to rearrange selected items as a group within a component. This allows efficient batch adjustments to the item order.\
\
How the selection of multiple items works needs to be defined at the component level.\
Selecting multiple items and dragging them triggers the movement of all selected items as a group. The ghost element displays the number of items in the batch. After dropping, the items retain their selected states by default, allowing users to continue moving them in case they are placed in the wrong position.\
\
Everything else behaves as it does for single selection reordering.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/interaction/drag-and-drop/media_1fa0094735bc1c48ab7292ae5faf4d52f9d3944c2.png?width=750&format=png&optimize=medium)

Reordering of multiple items

<a id="page-canceling"></a>

### Canceling

Canceling a reordering interaction allows users to abandon the current drag action and revert items back to their initial positions without making changes.

The ESC key can cancel the reordering in every situation, causing the element to snap back to its initial position.

Another way to cancel is by moving the element to a cancel area and releasing it there, which also makes the element snap back to its initial position.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/interaction/drag-and-drop/media_112ccde5c40ddeb5b08758df3815fe856a4fb1e7f.png?width=750&format=png&optimize=medium)

Canceling a reordering interaction – grid layout example

<a id="page-related-links"></a>

## Related Links

<a id="page-elements-and-controls-1"></a>

#### Elements and Controls

- [Drag and Drop – Overview](../drag-and-drop-overview.md#page-top)
- [List](../../../ui-elements/list-web-component.md#page-top)
- [Table](../../../ui-elements/table-web-component.md#page-top)
- [Tab Bar](../../../ui-elements/tab-bar-web-component.md#page-top)

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/foundations/interaction/drag-and-drop/reorder": {"": "page-top", "drag-and-drop--reorder": "page-top", "intro": "page-intro", "when-to-use": "page-when-to-use", "anatomy": "page-anatomy", "behavior-and-interaction": "page-behavior-and-interaction", "vertical-and-horizontal-layout-reordering": "page-vertical-and-horizontal-layout-reordering", "reordering-with-nesting-levels": "page-reordering-with-nesting-levels", "grid-layout-reordering": "page-grid-layout-reordering", "reordering-of-multiple-items": "page-reordering-of-multiple-items", "canceling": "page-canceling", "related-links": "page-related-links", "elements-and-controls-1": "page-elements-and-controls-1"}} -->
