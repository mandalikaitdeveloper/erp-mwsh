# Drag and Drop – Overview

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/interaction/drag-and-drop-overview)

<a id="page-intro"></a>

## Intro

Drag and drop is a simple and intuitive interaction that lets users to reorder, resize, and move elements or transfer data while getting real time visual feedback. It is used in many contexts, each with specific needs and requirements depending on the use case.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/interaction/media_1d2914f3017fd3cb4c9c60e3f5074543c1c31e081.png?width=750&format=png&optimize=medium)

*Drag and drop used in different contexts, such as reordering list items, resizing components, or moving elements.*

<a id="page-types"></a>

## Types

The drag and drop interactions are categorized into 4 main use cases based on the purpose of the interaction.

<a id="page-reordering"></a>

### Reordering

Elements can be reordered by dragging them to a new position within a defined list or grid. Reordering changes the placement of elements relative to other items and requires a specific drop target to finalize the new order of the item set.

For details, see [Drag and Drop – Reorder](drag-and-drop/reorder.md#page-top).

![](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/interaction/media_154e5d4ff2ce14b5ba35f045bf33aca43b492465d.png?width=750&format=png&optimize=medium)

<a id="page-resizing"></a>

### Resizing

Elements, components, or containers can be resized in either a one-dimensional or two-dimensional manner, with both options potentially available simultaneously for the same component. Unlike reordering, which requires a specific drop target, resizing relies on the final positioning to determine the new size of the item.

For details, see [Drag and Drop – Resize](drag-and-drop/resize.md#page-top).

![](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/interaction/media_1603b7ef7afea1f7a644a7cdea8960333b080356f.png?width=750&format=png&optimize=medium)

<a id="page-moving"></a>

### Moving

Drag and drop is an intuitive interaction for moving an element from one position to another. In some cases, the draggable element is used as a content container and its position then has no business significance. In other cases, the draggable element represents a business object or business value, and moving the position of the element changes its value.

For details, see [Drag and Drop – Move](drag-and-drop/move.md#page-top).

![](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/interaction/media_1b27445739e4297965aecde5b3ad0543d2aaaa86b.png?width=750&format=png&optimize=medium)

<a id="page-data-transfer"></a>

### Data Transfer

The drag and drop interaction can occur between components within an application or across different applications. This means users can transfer data from a source component to a target component, which may involve transforming the data format or data uploading if the transfer is across applications.

For details, see [Drag and Drop – Data Transfer](drag-and-drop/data-transfer.md#page-top).

![](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/interaction/media_186ff9ddaf7bf95bc29e59ae4e849e20a041f67e5.png?width=750&format=png&optimize=medium)

<a id="page-behavior-and-interaction"></a>

## Behavior and Interaction

<a id="page-scrolling"></a>

### Scrolling

Scrolling while dragging an element should always be possible, allowing the user to reach the desired drop area. When the draggable element is dragged close to the scroll edge, auto-scrolling should begin.

<a id="page-gestures"></a>

### Gestures

For smaller devices that allow touch interactions, the general behavior and interactions remain the same as those specified for mouse interactions, except that the finger tap replaces the left mouse click. Drag handles, which in some cases are designed to appear only on hover, aren’t supported by touch screens.\
\
A dedicated design should be provided for touch screens at a component level.

<a id="page-localization"></a>

### Localization

The drag and drop interactions support both left-to-right (LTR) and right-to-left (RTL) reading directions

<a id="page-undo-and-confirmation"></a>

### Undo and Confirmation

Some use cases might require undoing the drag and drop interaction right after its completion or triggering an additional confirmation dialog once an element has been dropped.

The undo and confirmation behaviors need to be defined at the application level.

For keyboard users, the **Ctrl\+Z** combination is reserved for undoing, which reverts the last change.

<a id="page-drag-and-drop-alternatives"></a>

## Drag and Drop Alternatives

<a id="page-context-menu"></a>

### Context Menu

As an alternative to the drag-and-drop interactions, users can right-click on a specific item to open a context menu, containing a list of alternative actions for the respective drag-and-drop use cases.

The detailed specification for the context menu needs to be part of the component specifications.

**Example 1: Expanded text in place**

![](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/interaction/media_11bcf4c4fff9c856f6aa809fb6802e72221fff990.png?width=750&format=png&optimize=medium)

*Example: Context menu in the tab bar for reordering*

**Example 2: Full text in a popover**

![](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/interaction/media_1827f034af10f56f62220c1cb20b626a754e1b6fd.png?width=750&format=png&optimize=medium)

*Example: Context menu in the dialog for moving and resizing*

<a id="page-on-screen-keyboard-and-click-lock"></a>

### On-Screen Keyboard and Click Lock

As an alternative to the drag-and-drop interactions, users should be able to use both the physical keyboard and the on-screen keyboard to perform the required actions.\
\
On-screen keyboards can be used to perform single-click inputs or keyboard-based commands on focused UI elements. Shortcuts refer to the time-sensitive nature of certain key combinations, where keys must be pressed simultaneously or within a specific timeframe to execute an action correctly.

Such keyboards and their operating systems often offer “click lock” settings to lock modifier keys, also known as “sticky keys”. This feature enables the on-screen keyboard to be used with single-pointer input. First, the user locks the modifier key, and then they press the character or number key.\
\

<a id="page-related-links"></a>

## Related Links

<a id="page-guidelines-1"></a>

#### Guidelines

- [Drag and Drop – Reorder](drag-and-drop/reorder.md#page-top)
- [Drag and Drop – Resize](drag-and-drop/resize.md#page-top)
- [Drag and Drop – Move](drag-and-drop/move.md#page-top)
- [Drag and Drop – Data Transfer](drag-and-drop/data-transfer.md#page-top)

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/foundations/interaction/drag-and-drop-overview": {"": "page-top", "drag-and-drop--overview": "page-top", "intro": "page-intro", "types": "page-types", "reordering": "page-reordering", "resizing": "page-resizing", "moving": "page-moving", "data-transfer": "page-data-transfer", "behavior-and-interaction": "page-behavior-and-interaction", "scrolling": "page-scrolling", "gestures": "page-gestures", "localization": "page-localization", "undo-and-confirmation": "page-undo-and-confirmation", "drag-and-drop-alternatives": "page-drag-and-drop-alternatives", "context-menu": "page-context-menu", "on-screen-keyboard-and-click-lock": "page-on-screen-keyboard-and-click-lock", "related-links": "page-related-links", "guidelines-1": "page-guidelines-1"}} -->
