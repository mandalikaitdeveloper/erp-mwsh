# Using Tooltips

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/using-tooltips)

<a id="page-intro"></a>

## Intro

Tooltips appear next to the mouse pointer when it hovers over an element that offers a tooltip. Tooltips are shown only for elements that do not have a label or, in rare cases, to display additional information.

Since tooltips are handled by the browser, the form of tooltips depends on the platform, the browser, and the respective platform and browser versions.

![Tooltip for 'Notifications' button](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/media_1dd38bfc64a884844c90532d7384523cda110c084.png?width=750&format=png&optimize=medium)

*Tooltip for 'Notifications' button*

<a id="page-usage"></a>

## Usage

<a id="page-use-a-tooltip-if"></a>

### Use a tooltip if:

- You have an element without a [label](../../../ui-elements/label.md#page-top).
- You are showing an icon-only [button](../../../ui-elements/button.md#page-top).
- You want to show in-place information within a [map](../../../ui-elements/maps.md#page-top).
- You are showing a button that contains only an icon and a number.

<a id="page-do-not-use-a-tooltip-if"></a>

### Do not use a tooltip if:

- You want to show the full text for a truncated item. Instead, make more space for the item.\
- Text is truncated on a control that doesn’t support wrapping. Instead, show the full content with one click in a popup. See [Wrapping and Truncating Text](../../writing-and-wording/ux-writing/wrapping-and-truncating-text.md#page-use-truncation-if).
- You don’t want to use a [label](../../../ui-elements/label.md#page-top). You should always use a label.
- You want to offer an explanation or provide help. Instead, use [SAP Companion](../../writing-and-wording/web-assistant.md#page-top).
- The content of the tooltip would be redundant.
- The corresponding UI element is static, such as layout containers, [labels](../../../ui-elements/label.md#page-top) or inactive [toolbars](../../../ui-elements/toolbar-overview.md#page-top). Only add tooltips to interactive elements, such as [buttons](../../../ui-elements/button.md#page-top) on [toolbars](../../../ui-elements/toolbar-overview.md#page-top).
- On column headers of [tables](tables/table-overview.md#page-top).\
  **SAP S/4HANA Only:**\
  You can opt to offer tooltips for the column headers of tables. This allows users to read the full column header text without resizing.
- To display a shortcut for a button. Use the [corresponding options](../../../ui-elements/button.md) instead.

hint

Short cuts for buttons are added via [sap.ui.core.CommandExecution](https://ui5.sap.com/#/api/sap.ui.core.CommandExecution).

Don't

![Don't duplicate text in a tooltip.](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/media_111cc1ee2a70310574a042582375052124bec1cdf.png?width=750&format=png&optimize=medium)

*Don't duplicate text in a tooltip.*

Don't

![](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/media_181820cd5c4dee6caa818768805927e53255608ad.png?width=750&format=png&optimize=medium)

<a id="page-responsiveness"></a>

## Responsiveness

Tooltips are usually invoked by a mouseover event, which is why they are limited to desktop devices. Most touch-only devices have no way of showing tooltips.

Because tooltips cannot be displayed on all devices, they should never contain critical information. They should also not contain redundant information.

<a id="page-types"></a>

## Types

<a id="page-icon-only-buttons"></a>

### Icon-Only Buttons

Icon-only buttons must have a tooltip to indicate the action the button will trigger.

![Sort button with tooltip](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/media_1169f06f67fff1b8c44dcf0b16543df427d421715.png?width=750&format=png&optimize=medium)

*Sort button with tooltip*

<a id="page-icon-only-buttons-with-amounts"></a>

### Icon-Only Buttons with Amounts

Icon-only [buttons](../../../ui-elements/button.md#page-top) that contain numbers, but no text, must also have a tooltip.

![Button with icon and number](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/media_1a6e7237d0e9f48603990c43b863e06da4c71c089.png?width=750&format=png&optimize=medium)

*Button with icon and number*

![Button with icon and badge](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/media_173ac3df83779d6c6743cb98cad75dc12b0c0e021.png?width=750&format=png&optimize=medium)

*Button with icon and badge*

<a id="page-maps"></a>

### Maps

Within [maps](../../../ui-elements/maps.md#page-top), different areas and hotspots can show different tooltips to elaborate the current position.

![Tooltips on a map](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/media_15ddd762f9e336431e153e24c3500c3535c16a041.png?width=750&format=png&optimize=medium)

*Tooltips on a map*

<a id="page-guidelines"></a>

## Guidelines

<a id="page-overwriting-standard-icon-tooltips"></a>

### Overwriting standard icon tooltips

The icon within an icon-only button usually comes with a standard tooltip. However, this default tooltip contains the technical icon name, which may not be the right term for the icon in your context. Always check all icons and overwrite the default tooltip texts with suitable texts for your specific use case.

Do

![Icon with app-specific tooltip (default overwritten)](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/media_17faa09e304f12813e00b492e82c75e0a6c7f0af3.png?width=750&format=png&optimize=medium)

*Icon with app-specific tooltip (default overwritten)*

Don't

![Icon with standard tooltip (default)](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/media_183832a6ecaa97b525562a37dadfdfb52bfb7738c.png?width=750&format=png&optimize=medium)

*Icon with standard tooltip (default)*

warning

Ensure that your tooltips are maintained properly at all times, since they are also invoked for disabled items. Some browsers even invoke tooltips for keyboard actions, such as tabbing through the links.

<a id="page-related-links"></a>

## Related Links

<a id="page-elements-and-controls-1"></a>

#### Elements and Controls

- [Icons](../../visual/iconography/icons.md#page-top) (guidelines)
- [Map](../../../ui-elements/maps.md#page-top) (guidelines)

<a id="page-implementation-1"></a>

#### Implementation

- [Icon](https://ui5.sap.com/#/entity/sap.ui.core.Icon) (SAPUI5 samples)
- [Geo Map](https://ui5.sap.com/#/entity/sap.ui.vbm.GeoMap) (SAPUI5 samples)
- [Analytical Map](https://ui5.sap.com/#/entity/sap.ui.vbm.AnalyticMap) (SAPUI5 samples)

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/using-tooltips": {"": "page-top", "using-tooltips": "page-top", "intro": "page-intro", "usage": "page-usage", "use-a-tooltip-if": "page-use-a-tooltip-if", "do-not-use-a-tooltip-if": "page-do-not-use-a-tooltip-if", "responsiveness": "page-responsiveness", "types": "page-types", "icon-only-buttons": "page-icon-only-buttons", "icon-only-buttons-with-amounts": "page-icon-only-buttons-with-amounts", "maps": "page-maps", "guidelines": "page-guidelines", "overwriting-standard-icon-tooltips": "page-overwriting-standard-icon-tooltips", "related-links": "page-related-links", "elements-and-controls-1": "page-elements-and-controls-1", "implementation-1": "page-implementation-1"}} -->
