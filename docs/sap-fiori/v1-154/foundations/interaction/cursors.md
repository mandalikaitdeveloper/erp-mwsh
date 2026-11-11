# Cursors

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/interaction/cursors)

<a id="page-intro"></a>

## Intro

Cursors are visual indicators that show where user interaction is currently focused on the screen. Users can move the cursor and interact with elements on the screen using a mouse, touchpad, or keyboard.

Cursors help users understand what type of action is possible – such as selecting text, clicking a button, resizing a column or dragging an object. The cursor shape changes dynamically based on context to reflect the available interaction.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/interaction/media_19f56a748c4e9dfc1a149bce79f684326c2cdd247.png?width=750&format=png&optimize=medium)

<a id="page-general"></a>

## General

Cursors reflect the system’s response to user motion or interaction on the screen, adapting to different contexts such as idle state (default), hovering over links, loading, or interaction restrictions – such as a disabled button or unavailable option.

<a id="page-default"></a>

### Default

![](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/interaction/media_14f0ace73cd41c51b0b3ae17fc879f45a94084022.png?width=750&format=png&optimize=medium)

Arrow cursor Windows (left) and macOS (right)

The default state of the cursor is platform-dependent. It is usually displayed as an arrow. The visual representation may differ, depending on the operating system.

<a id="page-auto"></a>

### Auto

The auto state is the common cursor state, where the system automatically determines which cursor to display based on the current context.

<a id="page-examples"></a>

#### Examples:

- When hovered over text, the cursor changes to a text selection cursor.
- When placed over a clickable element, the cursor changes to a pointer.

<a id="page-none"></a>

### None

This state is used when the cursor needs to be hidden.

For instance, the cursor might disappear while typing to reduce visual clutter. This is a common scenario in various text editors.

<a id="page-selection"></a>

## Selection

<a id="page-text"></a>

### Text

This cursor appears when a user hovers over text. It usually indicates that the user is allowed to interact with text (highlight, copy, insert text, ...).\
The cursor direction depends on the text orientation. It can be used to select horizontal and vertical lines of text, respectively.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/interaction/media_12ce29dce9e2fbc9c4ecc17ab06d7579b04467207.png?width=750&format=png&optimize=medium)

Text cursor

<a id="page-crosshair"></a>

### Crosshair

This cursor is used when users are allowed to select an area on the screen. This typically occurs when working with graphical tools (for example, to select part of an image or chart).

![](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/interaction/media_18dd7c21202aea1df67905b44fb6cf8691429e6cc.png?width=750&format=png&optimize=medium)

Crosshair cursor

<a id="page-pointer"></a>

### Pointer

Historically, this cursor was mainly used when hovering over links. However, it is now used when the mouse cursor is placed over any type of clickable element. Don’t use this cursor on non-interactive elements.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/interaction/media_113a7b2a2a2a176bf2d830773dfe91cff67e33fab.png?width=750&format=png&optimize=medium)

Pointer cursor

<a id="page-resize"></a>

## Resize

This cursor is used when users can adjust the size of an element by dragging a side or edge. There are two main groups of resize cursors based on their direction: unidirectional and bidirectional.

![Вмъкване на изображение...](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/interaction/media_1bc7d779901d21db1153fcdb6de494b542e2e93ed.png?width=750&format=png&optimize=medium)

Resize cursors

<a id="page-column-resize-and-row-resize"></a>

### Column-Resize and Row-Resize

These cursors are used when users can resize columns or rows in tables. The orientation depends on whether the resizing is applied to a column or a row:

- **Resize column**: Cursor displays with a vertical beam.
- **Resize row**: Cursor displays with a horizontal beam.

![Вмъкване на изображение...](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/interaction/media_14cba16a92f39b5bda1abf125d2aca9f88004444e.png?width=750&format=png&optimize=medium)

Column-resize and row-resize

<a id="page-move"></a>

### Move

Use this cursor when users can rearrange elements.

Both Windows and macOS use the same visual representation for the all-scroll cursor.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/interaction/media_1a13eadc54856e66c6d6c7559ff797ade995f52d8.png?width=750&format=png&optimize=medium)

Move cursor

<a id="page-drag-and-drop"></a>

## Drag and Drop

<a id="page-grab-and-grabbing"></a>

### Grab and Grabbing

The grab cursor (open hand) is used to indicate that users can drag an item. When users “grab” the item by clicking, the cursor automatically changes to a closed hand to show that the item is being “held”.\
Use this cursor to indicate that the hovered item can be dragged and repositioned.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/interaction/media_167b89de92337207f64b049fd4557dc9676d1b4d7.png?width=750&format=png&optimize=medium)

Grab and grabbing

<a id="page-not-allowed-or-no-drop"></a>

### Not Allowed or No Drop

This cursor is used to indicate that dropping an item is not allowed in the current position.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/interaction/media_11ad2b46a8275a57dac2988ac63a1efd3bb18a4de.png?width=750&format=png&optimize=medium)

‘Not allowed' in Windows (left) and macOS (right)

<a id="page-zoom"></a>

## Zoom

<a id="page-zoom-in-and-zoom-out"></a>

### Zoom In and Zoom Out

This cursor indicates that users can zoom in or out within a specific area on the screen, allowing them to adjust the view to show the desired level of detail.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/interaction/media_10f2168d9c43ae356c4cec3a93000915d5768e19b.png?width=750&format=png&optimize=medium)

Zoom in and zoom out

<a id="page-rarely-used-cursors"></a>

## Rarely Used Cursors

The following cursors are rarely used, but they can be a good solution in certain situations. Consider whether a specific cursor style would be beneficial for your use case.

<a id="page-copy"></a>

### Copy

This cursor is used to indicate that a copy of the item will be created after dropping it.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/interaction/media_1332940825eefd3694db4fa7d88288ef69e9dad27.png?width=750&format=png&optimize=medium)

Copy in Windows (left) and macOS (right)

<a id="page-alias"></a>

### Alias

This cursor is used to indicate that dragging an item will create an alias or a shortcut.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/interaction/media_16890847802d5779d9c20b8d1d219d818eaa07712.png?width=750&format=png&optimize=medium)

Alias in Windows (left) and macOS (right)

<a id="page-progress-and-wait"></a>

### Progress and Wait

“Progress” and “wait” cursors are rarely used in the SAP Design System. For situations where these cursors might be relevant, see the [Busy Indicator](../../ui-elements/busy-indicator-web-component.md#page-top) guideline.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/interaction/media_19967b3630a79b07475469b40ce5a1a6f0e20d449.png?width=750&format=png&optimize=medium)

Alias in Windows (left) and macOS (right)

<a id="page-help"></a>

### Help

This cursor is used to indicate that in-app help is available. The help can either be displayed immediately (for example, as a tooltip), or require an additional action to be accessed.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/interaction/media_1ee47c6f7771dbf348b6f94f42b08e286a5797241.png?width=750&format=png&optimize=medium)

Help in Windows (left) and macOS (right)

<a id="page-context-menu"></a>

### Context Menu

The context menu cursor is intended to help users discover context menus. This cursor CSS is available on macOS, but not on Windows.

To ensure consistency across different devices and operating systems, use of this cursor is **not recommended**.

![Вмъкване на изображение...](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/interaction/media_1081aff0543194e578c7d3670c91d34cf67731289.png?width=750&format=png&optimize=medium)

Context menu cursor

<a id="page-additional-information"></a>

## Additional Information

The visual representation of the cursor depends on the specifics of the operating system (OS), such as macOS or Windows.

Cursors can be customized at the OS settings level. Personalization options include changing the shape, size, and color. These alterations might be used to improve the cursor’s visibility and thus enhance accessibility features.

<a id="page-related-links"></a>

##

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/foundations/interaction/cursors": {"": "page-top", "cursors": "page-top", "intro": "page-intro", "general": "page-general", "default": "page-default", "auto": "page-auto", "examples": "page-examples", "none": "page-none", "selection": "page-selection", "text": "page-text", "crosshair": "page-crosshair", "pointer": "page-pointer", "resize": "page-resize", "column-resize-and-row-resize": "page-column-resize-and-row-resize", "move": "page-move", "drag-and-drop": "page-drag-and-drop", "grab-and-grabbing": "page-grab-and-grabbing", "not-allowed-or-no-drop": "page-not-allowed-or-no-drop", "zoom": "page-zoom", "zoom-in-and-zoom-out": "page-zoom-in-and-zoom-out", "rarely-used-cursors": "page-rarely-used-cursors", "copy": "page-copy", "alias": "page-alias", "progress-and-wait": "page-progress-and-wait", "help": "page-help", "context-menu": "page-context-menu", "additional-information": "page-additional-information", "related-links": "page-related-links"}} -->
