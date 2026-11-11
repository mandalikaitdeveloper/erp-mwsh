# Drag and Drop – Data Transfer

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/interaction/drag-and-drop/data-transfer)

<a id="page-intro"></a>

## Intro

The drag and drop interaction can occur between components within an application or across different applications. This means users can transfer data from a source component to a target component, which may involve transforming the data format or data uploading if the transfer is across applications.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/interaction/drag-and-drop/media_1f1bc0128b250dd4f12379fa465795df5661c14fb.png?width=750&format=png&optimize=medium)

<a id="page-when-to-use"></a>

## When to Use

Do

Use drag and drop for data transfer:

- If the drag and drop interaction occurs across components or applications.
- To upload files into a target application.

Don't

Don’t use drag and drop for data transfer:

- If the drag and drop interaction is performed within a single component, such as dropping one item between others or onto another to create hierarchies. For more information, see [Drag and Drop \- Reorder](reorder.md#page-top).

<a id="page-anatomy"></a>

## Anatomy

Data transfer – anatomy

![](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/interaction/drag-and-drop/media_115d156cebcbb11aad1570a74d7c5ca76f83adc57.png?width=750&format=png&optimize=medium)

1. **Source component:** The component from which the draggable elements are dragged out.
2. **Draggable element:** An item that can be dragged to transfer.
3. **Target component:** The component that hosts the dragged elements.
4. **Initial position**: The origin or starting point from where the item is dragged.

1. **Ghost element:** The visual representation of the dragged element.
2. **Drop target:** The destination area where the draggable element is dropped.
3. **Cancel area:** Any area not defined as a drop target.

<a id="page-behavior-and-interaction"></a>

## Behavior and Interaction

<a id="page-contextual-awareness"></a>

### Contextual Awareness

Contextual awareness is required in data transfer interactions. This means the system needs to understand and respond appropriately to the context in which a user performs a drag and drop action. This includes recognizing the nature of the item being dragged, the target destination, and the intent or purpose behind the action, and then providing feedback or functionality that aligns with that context.

<a id="page-cursors"></a>

### Cursors

When the mouse hovers over the draggable element, the cursor changes to a grab cursor or to а pointing cursor if the draggable element itself has a separate interaction triggered by a click, indicating that user can drag this element. When the left mouse button is pressed down on the draggable element, the cursor changes to the grabbing cursor, indicating that the element is grabbed and ready for dragging.

If the element is moved to a cancel area, a not-allowed or no-drop cursor appears.

For the data uploading use case, the copy cursor appears as soon as the item is dragged into the area of the target component.

<a id="page-empty-states"></a>

### Empty States

When the target component is empty, a ‘no data’ text or an [illustrated message](https://experience.sap.com/internal/fiori-design-web/illustrated-message-web-component/) is helpful to indicate that items can be added into the component via a drag-and-drop interaction.

Additional information, such as maximum file size, can be included in the ‘no data’ text or illustrated message.

For more information, see [Empty States Guideline.](https://experience.sap.com/internal/fiori-design-web/designing-for-empty-states/)

![](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/interaction/drag-and-drop/media_1503c120e78dde0b6f47a63dafaada1f23a644ccd.png?width=750&format=png&optimize=medium)

Empty states for various data transfer use cases – examples

<a id="page-drop-target"></a>

### Drop Target

**A.** When reordering is enabled for the target component:

- Users can directly move the draggable elements to an exact position in the target component.
- The drop target indicator can be displayed between the items, before the first item, or after the last item (see the example below).
- After dropping, users can rearrange the items in the target component again. Refer to the [reordering type of drag and drop](reorder.md#page-top) for a detailed guideline on reordering in the target component.

**B.** When reordering is not enabled for the target component:

- The drop target indicator covers the entire content area of the target component. The dropped items will be placed in a position defined by the application.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/interaction/drag-and-drop/media_1dd0d338965268ffe2a93fbb01e626924c5e135c9.png?width=750&format=png&optimize=medium)

*Drag and drop – data transfer: drop target indicators – A. Reorderable target – the drop target indicator appears between list items; B. Fixed target – the indicator covers the full area and items are inserted in a predefined location.*

<a id="page-data-format-transformation"></a>

### Data Format Transformation

The data format needs to be transformed according to the format in the target component.

- While dragging, the ghost element remains visually identical to the source component.
- After dropping, the draggable element transforms into the format defined by the target component (see example below: the list item transforms into a grid list item).

![](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/interaction/drag-and-drop/media_18bbf29a59ae8de02c7cfa15ad9ba97213599b283.png?width=750&format=png&optimize=medium)

Drag and drop – data transfer: dragging an item from a list (A) and dropping it into a grid list (B).

<a id="page-file-uploading"></a>

### File Uploading

When users drag files from the local operating system and drop them into the target application, it enables them to upload files to the designated component within the application.

- Dropping the file in the target component initiates the file upload.
- The ghost elements visualization depends on the file type (image, document, and so on) as well as on the operating system.
- Files that are currently uploading should be marked accordingly, for example, with a busy indicator.
- If there are already uploaded files in the target component, they will be displayed with high transparency when dragging additional files over the component.
- When dragging multiple files, the focus is on the last file in the target component after dropping.

There are several components that allow data transfer and file upload via drag and drop, such as file uploader, table, list and grid list. Below is an example of using a list as the target component for file uploading.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/interaction/drag-and-drop/media_1d16fddb4acd5655d1ae5b8e9c205ec32bb4476b1.png?width=750&format=png&optimize=medium)

*Uploading files (A) by dragging them into a list and showing their placement during the drop (B), and after drop completion (C).*

<a id="page-canceling"></a>

### Canceling

Users can cancel a drag-and-drop operation in two ways: by dropping items into a designated **cancel area** or by pressing the **Esc key** during the interaction.

Dropping items in the cancel area allows users to abandon the current data transfer and revert items to their initial positions without making changes.\
\
If the items are dragged into the possible drop area, pressing the **Esc key** cancels the action and snaps the items back to their initial positions.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/interaction/drag-and-drop/media_16a86f657ac3105df09f16ad06040e935912218d1.png?width=750&format=png&optimize=medium)

Drag and drop – data transfer canceling

<a id="page-related-links"></a>

## Related Links

<a id="page-elements-and-controls-1"></a>

#### Elements and Controls

- [Drag and Drop – Overview](../drag-and-drop-overview.md#page-top)
- [List](../../../ui-elements/list-web-component.md#page-top)
- [Table](https://experience.sap.com/internal/fiori-design-web/table-web-component/)
- [Grid List](https://experience.sap.com/internal/fiori-design-web/grid-list/)

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/foundations/interaction/drag-and-drop/data-transfer": {"": "page-top", "drag-and-drop--data-transfer": "page-top", "intro": "page-intro", "when-to-use": "page-when-to-use", "anatomy": "page-anatomy", "behavior-and-interaction": "page-behavior-and-interaction", "contextual-awareness": "page-contextual-awareness", "cursors": "page-cursors", "empty-states": "page-empty-states", "drop-target": "page-drop-target", "data-format-transformation": "page-data-format-transformation", "file-uploading": "page-file-uploading", "canceling": "page-canceling", "related-links": "page-related-links", "elements-and-controls-1": "page-elements-and-controls-1"}} -->
