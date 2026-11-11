# Busy Dialog

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/busydialog)

The busy dialog informs the user about an ongoing operation.

<a id="page-sapmbusydialog"></a>

#### sap.m.BusyDialog

<a id="tab-usage"></a>

[Sumber Usage](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/busydialog/usage)

<a id="usage-intro"></a>

## Intro

The busy dialog informs the user about an ongoing operation. During the operation, the entire screen is blocked.

<a id="usage-usage"></a>

## Usage

<a id="usage-use-the-busy-dialog-if"></a>

### Use the busy dialog if:

- The user should not be able to start any other activity during an operation, and the screen needs to be blocked while the operation is ongoing.
- The operation lasts more than one second.
- You want to indicate loading in a page-to-page navigation.

<a id="usage-do-not-use-the-busy-dialog-if"></a>

### Do not use the busy dialog if:

- The operation lasts less than one second.
- The screen is not supposed to be blocked. In this case, use the [busy indicator](busy-indicator.md#page-top) or [busy state](busy-state.md#page-top) of the control instead.

<a id="usage-responsiveness"></a>

## Responsiveness

The busy dialog is fully responsive and can be shown in [compact and cozy](../foundations/visual/cozy-compact.md#page-top) mode.

![Busy dialog \- Compact mode](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/busydialog/media_13aa5ff9f7de0c020ee6a30a41f3be54ff221703b.png?width=750&format=png&optimize=medium)

*Busy dialog \- Compact mode*

![Busy dialog \- Cozy mode](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/busydialog/media_186064157915601ff5b3c694f478d5771fdd54ca3.png?width=750&format=png&optimize=medium)

*Busy dialog \- Cozy mode*

![Busy dialog on smartphone](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/busydialog/media_17a2592d510aba2f822f4f44112bf7486c864f735.png?width=750&format=png&optimize=medium)

*Busy dialog on smartphone*

hint

To switch to compact mode for a dialog, you need to use:

jQuery.sap.syncStyleClass(“sapUiSizeCompact”, this.getView(), this.\_oDialog);

For more information, see the [SAPUI5 Demo Kit](https://sapui5.hana.ondemand.com/guide/13e6f3bfc54c4bd7952403e20ff447e7.html).

<a id="usage-components"></a>

## Components

The busy dialog can consist of several components and is configurable. The following properties can be set:

- **Title**: By default, it has no title. Define a title if you need to provide more context.
- **Text**: Additional text can be added above the busy animation.
- **Cancel**:(Property:showCancelButton) A *Cancel* button is displayed. There is no *Cancel* button by default. The label is also configurable via Property.cancelButtonText.
- **Icon**: A custom animation icon can be set via Property:customIcon.

If no title, text, or *Cancel* button is set, the busy dialog displays only the busy icon (busy dialog, lightweight version).

![Busy dialog with 'Cancel' button](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/busydialog/media_186064157915601ff5b3c694f478d5771fdd54ca3.png?width=750&format=png&optimize=medium)

*Busy dialog with 'Cancel' button*

![Busy dialog without 'Cancel' button](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/busydialog/media_1bf77012207483c20a949c7329bb5218dd6142c9d.png?width=750&format=png&optimize=medium)

*Busy dialog without 'Cancel' button*

![Busy dialog \- Lightweight version](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/busydialog/media_10ca2e7461c87026a6b5520d00abc2f1a51642c7d.png?width=750&format=png&optimize=medium)

*Busy dialog \- Lightweight version*

<a id="usage-guidelines"></a>

## Guidelines

<a id="usage-lightweight-version-no-title-text-or-cancel-button"></a>

### Lightweight Version (No Title, Text, or Cancel Button)

- Use the lightweight version for page navigation (see [live example](https://sapui5nightly.int.sap.eu2.hana.ondemand.com/#/sample/sap.m.sample.BusyDialogLight/preview)).
- If you do not show a title or text, use the invisible text control ([sap.ui.core.InvisibleText](https://www.sap.com/internal/fiori-design-web/invisible-text-2/)) to provide the reason for the busy state to users with assistive technologies.

hint

The additional text should be associated to the busy dialog using ariaLabelledBy association.

<a id="usage-busy-dialog-with-text"></a>

### Busy Dialog with Text

- Do not use the title of the busy dialog.
- If a busy dialog is triggered directly by the user, provide a precise text describing the operation. The text can be as short as one verb:

  - *Loading…*
  - *Refreshing…*
  - *Sending…*
- If the busy dialog is not directly initiated by the end user, use at least one sentence to describe the operation. Start either the first or the last sentence with *Please wait.* For example: *The system is busy searching data. Please wait until data is loaded.*
- Recommendation: Do not use the invisible text control when you show text in the busy dialog.

<a id="usage-busy-dialog-with-text-and-cancel-button"></a>

### Busy Dialog with Text and Cancel Button

- Offer *Cancel* if you expect the process to run more than 10 seconds. In addition, always display text that precisely describes the ongoing operation.
- Do not change the mouse cursor to indicate the ongoing operation.
- Recommendation: Do not use the invisible text control when you show text in the busy dialog.

<a id="usage-timing-and-duration"></a>

### Timing and Duration

We recommend displaying the busy dialog one second after the process has been triggered and for a minimum time of 500 ms to avoid flickering. For processes that last less then one second, a busy dialog is not displayed at all.

Example: A process takes 1.3 s in total. After one second, the busy dialog is displayed. The process finishes in 1.3 seconds. To avoid flickering, you should display the busy dialog for at least 500 ms, so you will need to add 200 ms to avoid flickering.

<a id="usage-related-links"></a>

## Related Links

<a id="usage-elements-and-controls-1"></a>

#### Elements and Controls

- [Busy Indicator](busy-indicator.md#page-top) (guidelines)
- [Busy State](busy-state.md#page-top) (guidelines)

<a id="usage-implementation-1"></a>

#### Implementation

- [Busy Dialog](https://ui5.sap.com/#/entity/sap.m.BusyDialog) (SAPUI5 samples)
- [Busy Dialog](https://ui5.sap.com/#/api/sap.m.BusyDialog) (SAPUI5 API reference)

<!-- SAP Fiori tabs: /design-system/fiori-design-web/v1-154/ui-elements/busydialog/usage -->

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/ui-elements/busydialog": {"": "page-top", "busy-dialog": "page-top", "sapmbusydialog": "page-sapmbusydialog", "usage": "tab-usage", "intro": "usage-intro", "use-the-busy-dialog-if": "usage-use-the-busy-dialog-if", "do-not-use-the-busy-dialog-if": "usage-do-not-use-the-busy-dialog-if", "responsiveness": "usage-responsiveness", "components": "usage-components", "guidelines": "usage-guidelines", "lightweight-version-no-title-text-or-cancel-button": "usage-lightweight-version-no-title-text-or-cancel-button", "busy-dialog-with-text": "usage-busy-dialog-with-text", "busy-dialog-with-text-and-cancel-button": "usage-busy-dialog-with-text-and-cancel-button", "timing-and-duration": "usage-timing-and-duration", "related-links": "usage-related-links", "elements-and-controls-1": "usage-elements-and-controls-1", "implementation-1": "usage-implementation-1"}, "/design-system/fiori-design-web/v1-154/ui-elements/busydialog/usage": {"": "tab-usage", "intro": "usage-intro", "usage": "usage-usage", "use-the-busy-dialog-if": "usage-use-the-busy-dialog-if", "do-not-use-the-busy-dialog-if": "usage-do-not-use-the-busy-dialog-if", "responsiveness": "usage-responsiveness", "components": "usage-components", "guidelines": "usage-guidelines", "lightweight-version-no-title-text-or-cancel-button": "usage-lightweight-version-no-title-text-or-cancel-button", "busy-dialog-with-text": "usage-busy-dialog-with-text", "busy-dialog-with-text-and-cancel-button": "usage-busy-dialog-with-text-and-cancel-button", "timing-and-duration": "usage-timing-and-duration", "related-links": "usage-related-links", "elements-and-controls-1": "usage-elements-and-controls-1", "implementation-1": "usage-implementation-1"}} -->
