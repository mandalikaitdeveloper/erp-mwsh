# Dialog

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/dialog)

The dialog control interrupts the current app process to prompt the user for information or for a response.

<a id="page-sapmdialog"></a>

#### sap.m.Dialog

<a id="tab-usage"></a>

[Sumber Usage](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/dialog/usage)

<a id="usage-intro"></a>

## Intro

The dialog control (sap.m.Dialog) pauses the current app flow to collect a response or decision from the user. It requires explicit input – such as confirmation, cancellation, or data entry – before proceeding.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/dialog/media_1bfac893cc7d441a4bcf48049811930c6153ca430.png?width=750&format=png&optimize=medium)

Dialog

<a id="usage-when-to-use"></a>

## When to Use

Do

Use the dialog:

- To display complex content (that is **not a floorplan**), without leaving the current page.
- To display an additional step or process that needs to be confirmed by a user action.
- To enable users to create an object with a small number of fields.

Don't

Don’t use the dialog:

- To display a simple message. Use the [message box](message-box.md#page-top) instead.
- To confirm a successful action.
- If you don’t want to interrupt the user.
- For creating objects with a large number of fields. Use an [object page](../page-types/floorplans/object-page.md#page-top) instead.
- To display a floorplan. Floorplans are not meant to be displayed inside a dialog.

<a id="usage-anatomy"></a>

## Anatomy

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/dialog/media_1a2e90b9e483c477bbc9da513254ff26f467b4fc7.png?width=750&format=png&optimize=medium)

Dialog anatomy

1. **Header:** Contains the title of the dialog.
2. **Content:** Can contain any component.
3. **Resize handle (optional):** If enabled, the resize handle lets users stretch and shrink the dialog. The resize handle is only available on desktop devices.
4. **Footer:** Can contain actions that affect the entire dialog. The action buttons are right aligned.
5. **Subheader (optional):** Appears below the main header. Since the subheader is not part of the content area, it is not scrollable.

<a id="usage-position-on-the-screen"></a>

### Position on the Screen

The dialog is positioned at the center of the screen. It opens in a modal window to ensure that it attracts the user’s attention when it displays emergency states.

You can use the stretch property to show the dialog in full screen mode on smartphones.

<a id="usage-types"></a>

## Types

<a id="usage-standard-dialog"></a>

### Standard Dialog

Use the standard dialog unless you need one of the specialized dialogs below. The standard dialog has a header with a gray background, and no icon.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/dialog/media_11c7d42ad4927d14fd04dff46ef4b9aa53c8e1d5f.png?width=750&format=png&optimize=medium)

Standard dialog

<a id="usage-message-box"></a>

### Message Box

The message box is a special type of dialog that is used to display messages quickly. For each type of message, you can decide when to use a dialog. For success messages, use the message toast (sap.m.MessageToast). For more information, see [Message Box](message-box.md#page-top).

<a id="usage-other-types-of-dialog"></a>

### Other Types of Dialog

- [Table personalization dialog](table-personalization-dialog.md#page-top)
- [Select dialog](select-dialog.md#page-top)
- [Table select dialog](table-select-dialog.md#page-top)
- [Value help dialog](value-help-dialog.md#page-top)
- [View settings dialog](view-settings-dialog.md#page-top)
- [Busy dialog](busydialog.md#page-top)

<a id="usage-behavior-and-interaction"></a>

## Behavior and Interaction

The dialog opens in a modal window at the center of the screen. Completing an action or closing the dialog returns the user to the main screen.

<a id="usage-actions-in-the-footer"></a>

### Actions in the Footer

By default, the dialog footer contains one or two actions. Depending on the specific use case, more actions are also allowed.

Always use an emphasized button for the primary action in the footer. The dialog footer can have only one primary action.

If the footer contains a single action with a negative path, such as *Close*, use a transparent button. Negative paths navigate away from the dialog without executing any actions.

<a id="usage-navigation-in-a-dialog"></a>

### Navigation in a Dialog

Dialogs can support navigation between internal views within the same pop-up. Users can move from a primary to a secondary screen inside the dialog. A back arrow at the top lets users return to the previous view without leaving the dialog.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/dialog/media_1d9d2f33e0c77190b49d691deaebd3e6305c6edb5.png?width=750&format=png&optimize=medium)

*Navigation pattern list*

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/dialog/media_1282c80bc6291969af2a12be7c83067b925361bb3.png?width=750&format=png&optimize=medium)

*Navigation pattern details*

<a id="usage-resizable"></a>

### Resizable

The dialog can be made resizable by setting the resizable property to “true”. When enabled, a resize handle appears in the bottom-right corner, allowing users to adjust the dialog size.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/dialog/media_18a50d0ced5f35e8fa7cd642d8d678d27dd70e97b.png?width=750&format=png&optimize=medium)

Resizable indicator in the bottom right-hand corner

<a id="usage-draggable"></a>

### Draggable

Users can reposition the dialog by clicking and dragging its header. This behavior is enabled by setting the draggable property to “true”.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/dialog/media_14cf0ceeea2edc56f3974b397c38cee4c853c8aab.png?width=750&format=png&optimize=medium)

Draggable indicator in the header

<a id="usage-messaging-within-a-dialog"></a>

### Messaging Within a Dialog

When a dialog contains a scrollable form, use a message popover to surface any messages that may otherwise be hidden during scrolling.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/dialog/media_177f4f38bf3146bbb5e1d4eea17a64c7bcb2d4efa.png?width=750&format=png&optimize=medium)

*Dialog with message popover*

warning

Don’t use a message popover in small dialogs where the popover might obscure form fields that are in focus.

<a id="usage-editing-and-saving-content"></a>

### Editing and Saving Content

If a dialog is used for editing, keep it simple. If you need a large number of editable fields, consider other solutions instead, such as navigation to a details page.

The data in the dialog is only saved when the user clicks *Create* or *Save*. Use form field validation within the dialog to make users aware of any errors.

The data in the dialog is lost if the page is refreshed during the editing process (also in the draft scenario), or if the user chooses *Cancel*.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/dialog/media_14ea57c6ba7840428d9427f6ca2c4d227a50206f1.png?width=750&format=png&optimize=medium)

*Highlighted form fields in a dialog \- Size S*

<a id="usage-emphasized-buttons-in-a-dialog"></a>

### Emphasized Buttons in a Dialog

Always use an emphasized [button](button.md#page-top) for the primary action. Emphasizing the main action in the dialog toolbar helps users to focus on the most likely choice. This saves users time and gives new users a sense of orientation.

Never use an emphasized button for *Cancel*. If the footer contains a single action with a negative path, such as *Close*, use a transparent button. Negative paths navigate away from the dialog without executing any actions.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/dialog/media_11c7d42ad4927d14fd04dff46ef4b9aa53c8e1d5f.png?width=750&format=png&optimize=medium)

*Emphasized button in the dialog footer*

<a id="usage-responsiveness"></a>

## Responsiveness

The dialog provides different behavior on a smartphone than on a tablet or desktop. We distinguish between “cozy” and “compact” dialogs. For more information, see [content density](../foundations/visual/cozy-compact.md#page-top).

<a id="usage-size-s-smartphone"></a>

### Size S (Smartphone)

<a id="usage-full-screen-dialog"></a>

#### Full Screen Dialog

We recommend displaying dialogs in S size in full screen mode to help users focus on the content of the dialog (property stretch \= “true”). The toolbar containing the actions is positioned at the bottom of the dialog.

<a id="usage-when-to-open-full-screen-or-modal"></a>

#### When to Open Full Screen or Modal

Always display message dialogs as modals. There is no need to display a simple message in a full screen dialog. If you want to display a simple message, use the [message box](message-box.md#page-top) instead.

If you use standard dialogs, such as [value help](value-help-dialog.md#page-top), open them in full screen mode to help the user can focus on the content of the message. The dialog control offers a stretch property for full screen behavior.

<a id="usage-size-m-tablet"></a>

### Size M (Tablet)

Use cozy mode on tablet devices.

If the content height increases or is set to more than the screen height, the dialog height stops at 4 rem from the top and bottom. The user can then scroll through the content area.

<a id="usage-size-l-desktop"></a>

### Size L (Desktop)

Use compact mode to ensure that the padding and margins are optimized for desktop devices.

If the content height increases or is set to more than the screen height, the dialog height stops at 4 rem from the top and bottom. The user can then scroll through the content area.

<a id="usage-localization"></a>

## Localization

The dialog component supports both left-to-right (LTR) and right-to-left (RTL) languages. In left-to-right contexts, content is left-aligned and action buttons (*OK* and *Cancel*) are placed on the right. In right-to-left contexts, text is right-aligned and buttons appear on the left.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/dialog/media_185ac776da09ed6b9ef9f5444dbfa27b75bcb3aae.png?width=750&format=png&optimize=medium)

*Text is left-aligned, buttons are right-aligned*

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/dialog/media_14f018d35b6684d26631ba4be8506f1ed14c30c3b.png?width=750&format=png&optimize=medium)

*Text is right-aligned, buttons are left-aligned*

<a id="usage-related-links"></a>

## Related Links

<a id="usage-elements-and-controls-1"></a>

#### Elements and Controls

- [Toolbar](toolbar-overview.md#page-top) (guidelines)

<a id="usage-implementation-1"></a>

#### Implementation

- [Dialog](https://ui5.sap.com/#/entity/sap.m.Dialog) (SAPUI5 samples)
- [Toolbar](https://ui5.sap.com/#/entity/sap.m.Toolbar) (SAPUI5 samples)
- [Message Box](https://ui5.sap.com/#/entity/sap.m.MessageBox) (SAPUI5 samples)
- [Toolbar](https://ui5.sap.com/#/api/sap.m.Toolbar) (SAPUI5 API reference)
- [Dialog](https://ui5.sap.com/#/api/sap.m.Dialog) (SAPUI5 API reference)

<!-- SAP Fiori tabs: /design-system/fiori-design-web/v1-154/ui-elements/dialog/usage -->

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/ui-elements/dialog": {"": "page-top", "dialog": "page-top", "sapmdialog": "page-sapmdialog", "usage": "tab-usage", "intro": "usage-intro", "when-to-use": "usage-when-to-use", "anatomy": "usage-anatomy", "position-on-the-screen": "usage-position-on-the-screen", "types": "usage-types", "standard-dialog": "usage-standard-dialog", "message-box": "usage-message-box", "other-types-of-dialog": "usage-other-types-of-dialog", "behavior-and-interaction": "usage-behavior-and-interaction", "actions-in-the-footer": "usage-actions-in-the-footer", "navigation-in-a-dialog": "usage-navigation-in-a-dialog", "resizable": "usage-resizable", "draggable": "usage-draggable", "messaging-within-a-dialog": "usage-messaging-within-a-dialog", "editing-and-saving-content": "usage-editing-and-saving-content", "emphasized-buttons-in-a-dialog": "usage-emphasized-buttons-in-a-dialog", "responsiveness": "usage-responsiveness", "size-s-smartphone": "usage-size-s-smartphone", "full-screen-dialog": "usage-full-screen-dialog", "when-to-open-full-screen-or-modal": "usage-when-to-open-full-screen-or-modal", "size-m-tablet": "usage-size-m-tablet", "size-l-desktop": "usage-size-l-desktop", "localization": "usage-localization", "related-links": "usage-related-links", "elements-and-controls-1": "usage-elements-and-controls-1", "implementation-1": "usage-implementation-1"}, "/design-system/fiori-design-web/v1-154/ui-elements/dialog/usage": {"": "tab-usage", "intro": "usage-intro", "when-to-use": "usage-when-to-use", "anatomy": "usage-anatomy", "position-on-the-screen": "usage-position-on-the-screen", "types": "usage-types", "standard-dialog": "usage-standard-dialog", "message-box": "usage-message-box", "other-types-of-dialog": "usage-other-types-of-dialog", "behavior-and-interaction": "usage-behavior-and-interaction", "actions-in-the-footer": "usage-actions-in-the-footer", "navigation-in-a-dialog": "usage-navigation-in-a-dialog", "resizable": "usage-resizable", "draggable": "usage-draggable", "messaging-within-a-dialog": "usage-messaging-within-a-dialog", "editing-and-saving-content": "usage-editing-and-saving-content", "emphasized-buttons-in-a-dialog": "usage-emphasized-buttons-in-a-dialog", "responsiveness": "usage-responsiveness", "size-s-smartphone": "usage-size-s-smartphone", "full-screen-dialog": "usage-full-screen-dialog", "when-to-open-full-screen-or-modal": "usage-when-to-open-full-screen-or-modal", "size-m-tablet": "usage-size-m-tablet", "size-l-desktop": "usage-size-l-desktop", "localization": "usage-localization", "related-links": "usage-related-links", "elements-and-controls-1": "usage-elements-and-controls-1", "implementation-1": "usage-implementation-1"}} -->
