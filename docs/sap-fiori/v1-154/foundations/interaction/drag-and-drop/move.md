# Drag and Drop – Move

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/interaction/drag-and-drop/move)

<a id="page-intro"></a>

## Intro

Drag and drop is an intuitive interaction for moving an element from one position to another. In some cases, the draggable element is used as a content container and its position then has no business significance. In other cases, the draggable element represents a business object or value, and moving it changes that value.

These two scenarios result in different drag-and-drop behaviors – one affects layout, the other affects business data.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/interaction/drag-and-drop/media_1643c188053da9dca8b5fbd5814b1eeb11a8df851.png?width=750&format=png&optimize=medium)

<a id="page-when-to-use"></a>

## When to Use

**Do**

Use drag and drop for moving:

- To move the draggable element from one position to another.
- To change the value of the draggable element.

**Don't**

Don’t use drag and drop for moving:

- If the draggable element is part of a list of elements and changing its position only affects how the list is displayed. Instead see [Drag and Drop – Reorder.](reorder.md#page-top)
- If you need to move the draggable element from one component into another or into another application. Instead see [Drag and Drop – Data Transfer](data-transfer.md#page-top).

<a id="page-anatomy"></a>

## Anatomy

<a id="page-move-to-change-position"></a>

### Move to Change Position

1. **Draggable еlement:** A component or container that can be moved to a different position.
2. **Drag handle/area:** A designated part used to initiate a move interaction.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/interaction/drag-and-drop/media_18f37115524fffc202ff9ec234f55ed2e7f4a7ede.png?width=750&format=png&optimize=medium)

Anatomy – move to change position

<a id="page-move-to-change-value"></a>

### Move to Change Value

1. **Draggable element**: A movable element whose position reflects a business-relevant value (for example, a slider thumb).
2. **Value indicator (optional):** Displays the current value of the draggable element.
3. **Value range:** The range of values that the draggable element can represent.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/interaction/drag-and-drop/media_175fdc2905d67e2f2307b2a4b3fe542bfc82c2a4a.png?width=750&format=png&optimize=medium)

Anatomy – move to change value

<a id="page-behavior-and-interaction"></a>

## Behavior and Interaction

<a id="page-move-to-change-position-1"></a>

### Move to Change Position

To enable the movement of a component, a drag handle or drag area needs to be defined at the component level.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/interaction/drag-and-drop/media_11e2afe61ead699d967598c7f6a86533c74af2184.png?width=750&format=png&optimize=medium)

Drag and drop – move: drag handle and drag area – examples

When a component has a header, the header is usually defined as the drag area. (A)

Alternatively, the entire component can act as the drag area, except when hovering over interactive elements. (B)

For components with little non-interactive space, such as a floating toolbar, use a dedicated drag handle. (C)

When the user hovers over the drag area or handle, the cursor changes to a move icon (like a hand) to indicate that the component can be dragged. This interaction cannot be reverted, but the application can offer an undo option, such as **Ctrl \+ Z**.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/interaction/drag-and-drop/media_17f4ead6ab8cb6c3b876418d49d1abdaaf3973914.png?width=750&format=png&optimize=medium)

**Do**

Keep the current keyboard focus unchanged during the move. Dragging a component to reposition it doesn’t affect its data.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/interaction/drag-and-drop/media_1b89b27aee665722943c0fd2c86d4cdee28ea923f.png?width=750&format=png&optimize=medium)

**Don't**

Don’t move the keyboard focus to the drag handle or drag area during the move – it’s not necessary.

<a id="page-move-to-change-value-1"></a>

### Move to Change Value

- The draggable element within a component can represent business value or location information, such as a slider, data points in a scatter chart, or a pin in a map. Moving the draggable element in this context changes its value.
- The draggable element can be focused and has its own interaction states, which are defined at the component level.
- When the mouse hovers over the draggable element, the cursor changes to a grab cursor, indicating that the user can drag this element. When the left mouse button is pressed down on the draggable element, the cursor changes to a grabbing cursor, indicating that the element is grabbed and ready for dragging.
- When the draggable element is moved, the corresponding value changes accordingly.
- The user can press **Esc** key to cancel the interaction for changing the value. The draggable element and its value are reset to the position prior to being focused.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/interaction/drag-and-drop/media_1eea48e46fbebb09ac19964c6cd483fabc0417628.png?width=750&format=png&optimize=medium)

Move to change value – flow

<a id="page-related-links"></a>

## Related Links

<a id="page-elements-and-controls-1"></a>

#### Elements and Controls

- [Drag and Drop – Overview](../drag-and-drop-overview.md#page-top)
- [Dialog](https://experience.sap.com/internal/fiori-design-web/dialog-web-component/)
- [Slider](https://experience.sap.com/internal/fiori-design-web/slider-web-component/)
- [Range Slider](https://experience.sap.com/internal/fiori-design-web/range-slider-web-component/)

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/foundations/interaction/drag-and-drop/move": {"": "page-top", "drag-and-drop--move": "page-top", "intro": "page-intro", "when-to-use": "page-when-to-use", "anatomy": "page-anatomy", "move-to-change-position": "page-move-to-change-position", "move-to-change-value": "page-move-to-change-value", "behavior-and-interaction": "page-behavior-and-interaction", "move-to-change-position-1": "page-move-to-change-position-1", "move-to-change-value-1": "page-move-to-change-value-1", "related-links": "page-related-links", "elements-and-controls-1": "page-elements-and-controls-1"}} -->
