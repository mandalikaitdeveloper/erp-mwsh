# Busy Indicator

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/busy-indicator)

The busy indicator informs the user about an ongoing operation.

<a id="page-sapmbusyindicator"></a>

#### sap.m.BusyIndicator

<a id="tab-usage"></a>

[Sumber Usage](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/busy-indicator/usage)

<a id="usage-intro"></a>

## Intro

The busy indicator informs the user about an ongoing operation.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/busy-indicator/media_1a63dbb512eb4de5785591c6c7d773261d5bc0e86.png?width=750&format=png&optimize=medium)

Busy indicator

<a id="usage-when-to-use"></a>

## When to Use

**Do**

Use the busy indicator if:

- You need to indicate an unspecified amount of wait time that is longer than 1 second.
- A progress can’t be estimated or doesn’t need to be visualized in detail.
- Only part of the application or a particular component is affected.

**Don't**

Don’t use the busy indicator if:

- The operation takes less than 1 second.
- The progress can be measured. In this case, use the [progress indicator](progress-indicator.md#page-top) instead.
- You need to indicate that a larger part of the screen is loading, such as during a page load. Use a [placeholder loading](placeholder-loading.md#page-top) animation instead.
- You need to block the screen to prevent the user from interacting with the app. Use a [busy dialog](busydialog.md#page-top) instead.

<a id="usage-examples"></a>

### Examples

<a id="usage-file-upload"></a>

#### File Upload

The file upload dialog contains multiple upload operations. The user must be able to cancel each operation. Since the operation is related only to one row and not to the full app, there is no need to block the whole screen. The user still needs to be able to interact with the system, and as shown in this case, select the next file to upload.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/busy-indicator/media_14894b9d2874e374ffb2eb4fcef88b2c9b508a143.png?width=750&format=png&optimize=medium)

Busy indicator for file upload

<a id="usage-table-rows"></a>

#### Table Rows

Each row in the table has an action related to the table item. Clicking the *Run* button in a specific row changes status of the current item. The user is still able to work on the other items or cancel the current operation. Since each SAPUI5 control provides a busy state by default, you could also set the busy state at row level. In this case, however, there would be no option to cancel the operation.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/busy-indicator/media_18d60f7d58eefb753bfeafd19db52c400c68eb4fe.png?width=750&format=png&optimize=medium)

Busy indicator in table rows

toptip

- Do not change the mouse cursor to show progress.
- Do not use a custom progress indicator icon.
- Avoid showing multiple busy indicators simultaneously.

<a id="usage-anatomy"></a>

## Anatomy

The busy indicator component consists of two parts:

1. **Busy icon:** Animated dots that indicate the ongoing operation.
2. **Text (optional):** Provides details about the current operation.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/busy-indicator/media_13d6789b59a529a81b1031ca8b4ff55dacd7f577a.png?width=750&format=png&optimize=medium)

Anatomy of the busy indicator

information

If the space is limited, avoid using a busy indicator text. For example, when placing the indicator near a button in a small area, the text may overlap with the button label.

If you choose to show text, place the busy indicator inside a container like a toast or dialog, and allow the text to wrap. This keeps the text clear and readable.

<a id="usage-types"></a>

## Types

<a id="usage-sizes"></a>

### Sizes

The busy indicator supports three predefined sizes:\
\
**Small:** For areas smaller than 3×3 rem, such as when reloading images or within compact components like table rows.\
**Medium:** For areas larger than 3×3 rem, including list items, tiles, dialogs, or block overlays within components.\
**Large:** Use within a full screen block overlay.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/busy-indicator/media_149b5b9c30ec6afedbf6c5737d386348354bea1b1.png?width=750&format=png&optimize=medium)

Small, medium, and large busy indicators without text

<a id="usage-variants"></a>

### Variants

The busy indicator comes with two predefined (optional) variants:\
\
**Without text:** Use text below the busy indicator in all three sizes to add details about the ongoing process.\
**With text:** Use the busy indicator standalone without any text added below it.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/busy-indicator/media_1acd49a316f9e1d0d239dd69693969b787f4f2cc3.png?width=750&format=png&optimize=medium)

Small, medium, and large busy indicators with text

<a id="usage-localization"></a>

## Localization

Busy indicator is also available for right-to-left (RTL) usage. All its functionality and features are fully available in the RTL version.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/busy-indicator/media_1b130001ff6552ae270c7e84ffdc0fd85f8eb8c19.png?width=750&format=png&optimize=medium)

Busy indicator for file upload in a left-to-right mode

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/busy-indicator/media_1ce2b9d809cd8da1371fcd159bdaa5cf1806f37cc.png?width=750&format=png&optimize=medium)

Busy indicator for file upload in a right-to-left mode

<a id="usage-related-links"></a>

## Related Links

<a id="usage-elements-and-controls-1"></a>

#### Elements and Controls

- [Busy Dialog](busydialog.md#page-top) (guidelines)

<a id="usage-implementation-1"></a>

#### Implementation

- [Busy Indicator](https://ui5.sap.com/#/entity/sap.m.BusyIndicator/sample/sap.m.sample.BusyIndicator) (SAPUI5 samples)
- [Busy Indicator](https://ui5.sap.com/#/api/sap.m.BusyIndicator) (SAPUI5 API reference)

<!-- SAP Fiori tabs: /design-system/fiori-design-web/v1-154/ui-elements/busy-indicator/usage -->

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/ui-elements/busy-indicator": {"": "page-top", "busy-indicator": "page-top", "sapmbusyindicator": "page-sapmbusyindicator", "usage": "tab-usage", "intro": "usage-intro", "when-to-use": "usage-when-to-use", "examples": "usage-examples", "file-upload": "usage-file-upload", "table-rows": "usage-table-rows", "anatomy": "usage-anatomy", "types": "usage-types", "sizes": "usage-sizes", "variants": "usage-variants", "localization": "usage-localization", "related-links": "usage-related-links", "elements-and-controls-1": "usage-elements-and-controls-1", "implementation-1": "usage-implementation-1"}, "/design-system/fiori-design-web/v1-154/ui-elements/busy-indicator/usage": {"": "tab-usage", "intro": "usage-intro", "when-to-use": "usage-when-to-use", "examples": "usage-examples", "file-upload": "usage-file-upload", "table-rows": "usage-table-rows", "anatomy": "usage-anatomy", "types": "usage-types", "sizes": "usage-sizes", "variants": "usage-variants", "localization": "usage-localization", "related-links": "usage-related-links", "elements-and-controls-1": "usage-elements-and-controls-1", "implementation-1": "usage-implementation-1"}} -->
