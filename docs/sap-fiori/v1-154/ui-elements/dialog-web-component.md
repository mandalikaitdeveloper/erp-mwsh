# Dialog

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/dialog-web-component)

The dialog component is a modal window that appears temporarily on top of the main screen.

<a id="page-ui5-dialog"></a>

#### ui5-dialog

## Usage

<a id="tab-usage"></a>

[Sumber Usage](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/dialog-web-component/usage)

<a id="usage-intro"></a>

### Intro

The dialog component is a modal window that appears temporarily on top of the main screen. It interrupts the current app process to prompt the user for a response. While the dialog is open, the main screen is dimmed and blocked. A user action or confirmation is required to return to the main window.

*Standard dialog*

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/dialog-web-component/media_12283c89f3952026666f7cb671e0e1c9694cccfa2.png?width=750&format=png&optimize=medium)

<a id="usage-when-to-use"></a>

### When to Use

Do

Use the dialog:

- To display information temporarily.
- To prompt the user for an action or a confirmation.
- To display an additional step or process that needs to be confirmed by a user action.

Don't

Don’t use the dialog:

- If you don’t want to interrupt the user.
- In another dialog. Avoid nesting dialogs within each other.

<a id="usage-anatomy"></a>

### Anatomy

1. **Header**: Contains the title of the dialog.
2. **Content**: Can contain any component.
3. **Footer**: Can contain actions that affect the entire dialog.
4. **Resize handle (optional)**: If enabled, the resize handle lets users stretch and shrink the dialog. The resize handle is only available on desktop devices.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/dialog-web-component/media_117fcf4cb3b766db889a0085f3fe25df009e35c5f.png?width=750&format=png&optimize=medium)

*Anatomy of a dialog*

<a id="usage-behavior-and-interaction"></a>

### Behavior and Interaction

The dialog opens in a modal window at the center of the screen. Completing an action or closing the dialog returns the user to the main screen.

<a id="usage-actions-in-the-footer"></a>

#### Actions in the Footer

By default, the dialog footer contains one or two actions. Depending on the specific use case, more actions are also allowed.

Always use an emphasized button for the primary action in the footer. The dialog footer can have only one primary action.

If the footer contains a single action with a negative path, such as *Close*, use a transparent button. Negative paths navigate away from the dialog without executing any actions.

<a id="usage-additional-options"></a>

#### Additional Options

<a id="usage-resizable-dialog-desktop-only"></a>

##### Resizable Dialog (desktop only)

You can let desktop users change the size of the dialog. If this feature is switched on, a resize handle appears in the bottom-right corner.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/dialog-web-component/media_1f64d7994a34654368bee5979431e1a98b3b09591.png?width=750&format=png&optimize=medium)

*Resizable dialog*

<a id="usage-draggable-dialog-desktop-only"></a>

##### Draggable Dialog (desktop only)

If you switch on the “draggable” feature, users can move the dialog around by clicking and holding on the header.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/dialog-web-component/media_1281fc92c286c6f519ee22da3d94982b29504281a.png?width=750&format=png&optimize=medium)

*Draggable dialog*

<a id="usage-responsive-behavior"></a>

### Responsive Behavior

By default, dialogs appear as modal windows. On mobile devices, you can use the stretch property to show a dialog in full screen mode.

- On small devices, you can use the regular dialog or the full screen dialog.
- On smartphones, we recommend using the full screen dialog.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/dialog-web-component/media_10efcbff9cbbecf1c955228ae2323fe81a017732b.png?width=750&format=png&optimize=medium)

*Full screen dialog on smartphone*

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/dialog-web-component/media_1a0fc5e674d6ea43dee08aa2150551253cd892390.png?width=750&format=png&optimize=medium)

*Regular dialog on smartphone*

<a id="usage-related-links"></a>

### Related Links

- Components
- [Button](button-web-component.md#page-top)
- [Popover](popover-web-component.md#page-top)

<a id="usage-implementation-1"></a>

##### Implementation

- [Dialog](https://sap.github.io/ui5-webcomponents/components/Dialog/)\
  (UI5 Web Components documentation)

## Style

<a id="tab-style"></a>

[Sumber Style](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/dialog-web-component/style)

<a id="style-accessing-the-component-in-the-sap-web-ui-kit"></a>

### Accessing the component in the SAP Web UI Kit

The SAP Web UI Kit represents the visual appearance of the component. Design characteristics such as color, metrics and general states can be directly inspected. All the variants of the component can be turned on and off when used in a design file via the property list on the right side of the canvas.

[https://www.figma.com/proto/sJJYBiIu2FVY2MFYmvM1Gx/%CD%8F?page-id\=239%3A967\&node-id\=239-1519\&viewport\=180%2C282%2C0.59\&t\=VYHZNVMDr94SEBxZ-1\&scaling\=scale-down-width\&content-scaling\=fixed](https://www.figma.com/proto/sJJYBiIu2FVY2MFYmvM1Gx/%CD%8F?page-id=239%3A967&node-id=239-1519&viewport=180%2C282%2C0.59&t=VYHZNVMDr94SEBxZ-1&scaling=scale-down-width&content-scaling=fixed)

<a id="style-related-links"></a>

### Related Links

[Design Language Basics](../foundations/visual/look-feel-and-wording.md#page-top)

Check the Visual Foundations section for design language essentials.

<!-- SAP Fiori tabs: /design-system/fiori-design-web/v1-154/ui-elements/dialog-web-component/usage /design-system/fiori-design-web/v1-154/ui-elements/dialog-web-component/style -->

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/ui-elements/dialog-web-component": {"": "page-top", "dialog": "page-top", "ui5-dialog": "page-ui5-dialog", "usage": "tab-usage", "intro": "usage-intro", "when-to-use": "usage-when-to-use", "anatomy": "usage-anatomy", "behavior-and-interaction": "usage-behavior-and-interaction", "actions-in-the-footer": "usage-actions-in-the-footer", "additional-options": "usage-additional-options", "resizable-dialog-desktop-only": "usage-resizable-dialog-desktop-only", "draggable-dialog-desktop-only": "usage-draggable-dialog-desktop-only", "responsive-behavior": "usage-responsive-behavior", "related-links": "usage-related-links", "implementation-1": "usage-implementation-1", "style": "tab-style", "accessing-the-component-in-the-sap-web-ui-kit": "style-accessing-the-component-in-the-sap-web-ui-kit"}, "/design-system/fiori-design-web/v1-154/ui-elements/dialog-web-component/usage": {"": "tab-usage", "intro": "usage-intro", "when-to-use": "usage-when-to-use", "anatomy": "usage-anatomy", "behavior-and-interaction": "usage-behavior-and-interaction", "actions-in-the-footer": "usage-actions-in-the-footer", "additional-options": "usage-additional-options", "resizable-dialog-desktop-only": "usage-resizable-dialog-desktop-only", "draggable-dialog-desktop-only": "usage-draggable-dialog-desktop-only", "responsive-behavior": "usage-responsive-behavior", "related-links": "usage-related-links", "implementation-1": "usage-implementation-1"}, "/design-system/fiori-design-web/v1-154/ui-elements/dialog-web-component/style": {"": "tab-style", "accessing-the-component-in-the-sap-web-ui-kit": "style-accessing-the-component-in-the-sap-web-ui-kit", "related-links": "style-related-links"}} -->
