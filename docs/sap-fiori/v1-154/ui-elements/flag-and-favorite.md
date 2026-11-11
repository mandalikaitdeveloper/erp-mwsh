# Flag and Favorite

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/flag-and-favorite)

You can let users flag objects for follow-up, or mark frequently-used objects as favorites.

<a id="tab-usage"></a>

[Sumber Usage](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/flag-and-favorite/usage)

<a id="usage-intro"></a>

## Intro

You can let users **flag** objects for follow-up, or mark frequently-used objects as **favorites**. When an object is flagged or marked as a favorite, the corresponding [object marker](object-display-elements.md) appears next to it:

- A small flag indicates that the object is flagged.
- A small star indicates that the object is marked as a favorite.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/flag-and-favorite/media_165a342b5a1cd4e8caa1f2056ffea6b211160c6f2.png?width=750&format=png&optimize=medium)

*"Flag" and "Favorite" icons*

![Object marked as a favorite](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/flag-and-favorite/media_1fdafc66b5b8b1d5e88e9fe6ef4718665d1ff95e5.png?width=750&format=png&optimize=medium)

*Object marked as a favorite*

<a id="usage-usage"></a>

## Usage

- Offer the *Flag* option if users need to flag objects for later reference and follow-up.
- Offer the *Favorite* option if users need to mark frequently-used objects.

information

The flag and favorite behavior is not support by SAP Fiori Elements

information

The markFlagged and markFavorite properties are deprecated for the object header (sap.m.ObjectHeader) and the object list item (sap.m.ObjectListItem). When using these controls, please use the marker aggregation of sap.m.ObjectMarker instead.

<a id="usage-responsiveness"></a>

## Responsiveness

The *Flag* and *Favorite* markers are normally displayed as icons (rather than text) on all screen sizes. If you implement the [overflow toolbar](https://sapui5nightly.int.sap.eu2.hana.ondemand.com/#/api/sap.m.OverflowToolbar), you can specify how the *Flag* and *Favorite* actions are handled when there is a shortage of space on the toolbar (move to overflow menu as necessary, always show on toolbar, always show in the overflow menu). For more information, see the [toolbar overview](toolbar-overview.md).

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/flag-and-favorite/media_1975e77a46a73f8ff133a25ad3333668f0c77ea52.png?width=750&format=png&optimize=medium)

![Favorite icon shown in the overflow](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/flag-and-favorite/media_15dcb9cfb58740a94683be7900eab3a1d893a09fb.png?width=750&format=png&optimize=medium)

*Favorite icon shown in the overflow*

<a id="usage-layout"></a>

## Layout

The position of the flag or favorite marker depends on the UI control or floorplan. The button for making the setting appears in the relevant toolbar.

<a id="usage-object-header-object-page"></a>

### Object Header (Object Page)

In the [object header](https://www.sap.com/internal/fiori-design-web/object-header/#objectmarker), the markers appear right next to object title. The icon button for setting the status appears in the [header toolbar](header-toolbar.md#page-top).

![Object marked as a favorite in the object header](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/flag-and-favorite/media_1fdafc66b5b8b1d5e88e9fe6ef4718665d1ff95e5.png?width=750&format=png&optimize=medium)

*Object marked as a favorite in the object header*

<a id="usage-object-list-item"></a>

### Object List item

In an [object list item](object-list-item.md#page-top), the marker appears in the first status line.

![Flagged item in an object list](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/flag-and-favorite/media_17341873f9737d614bf1de0bb4c3f840154ef6bf8.png?width=750&format=png&optimize=medium)

*Flagged item in an object list*

<a id="usage-tables"></a>

### Tables

In [tables](../foundations/best-practices/ui-elements/tables/table-overview.md#page-top) and [list reports](../page-types/floorplans/list-report-floorplan-sap-fiori-element.md#page-top), the marker for a line item shows right beside the checkbox. To make the settings, users need to drill down into the object itself.

![List report item marked as a favorite](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/flag-and-favorite/media_12f67be72bac5510d5f4e8246fe8df055f7f86abb.png?width=750&format=png&optimize=medium)

*List report item marked as a favorite*

<a id="usage-custom-list-item"></a>

### Custom List Item

In custom lists, the position of the *Flag* or *Favorite* icon depends on whether it is read-only or interactive:

- If the *Flag* or *Favorite* marker is **read-only**, place it **after the text**.
- If the *Flag* or *Favorite* marker is **interactive**, place it **before the text**.

<a id="usage-behavior-and-interaction"></a>

## Behavior and Interaction

Users switch the setting on or off by clicking the *Flag* or *Favorite* button (icon), which behaves as a toggle.

<a id="usage-resources"></a>

## Resources

<a id="usage-elements-and-controls-1"></a>

#### Elements and Controls

- [Object Display Components](object-display-elements.md#page-top) (guidelines)
- [Toggle Button](button.md#page-top) (guidelines)
- [Object Header](https://www.sap.com/internal/fiori-design-web/object-header/) (guidelines)
- [Object List Item](object-list-item.md#page-top) (guidelines)
- [List Report](../page-types/floorplans/list-report-floorplan-sap-fiori-element.md#page-top) (guidelines)
- [Message Toast](message-toast.md#page-top) (guideines)

<a id="usage-implementation-1"></a>

#### Implementation

- [Flag and Favorite](https://ui5.sap.com/#/sample/sap.m.sample.ObjectHeaderFavFlag) (SAPUI5 samples)
- [Toggle Button](https://ui5.sap.com/#/entity/sap.m.ToggleButton) (SAPUI5 samples)
- [Toggle Button](https://ui5.sap.com/#/api/sap.m.ToggleButton) (SAPUI5 API reference)
- [Message Toast](https://ui5.sap.com/#/entity/sap.m.MessageToast) (SAPUI5 samples)
- [Object Marker](https://ui5.sap.com/#/entity/sap.m.ObjectMarker) (SAPUI5 samples)

<!-- SAP Fiori tabs: /design-system/fiori-design-web/v1-154/ui-elements/flag-and-favorite/usage -->

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/ui-elements/flag-and-favorite": {"": "page-top", "flag-and-favorite": "page-top", "usage": "tab-usage", "intro": "usage-intro", "responsiveness": "usage-responsiveness", "layout": "usage-layout", "object-header-object-page": "usage-object-header-object-page", "object-list-item": "usage-object-list-item", "tables": "usage-tables", "custom-list-item": "usage-custom-list-item", "behavior-and-interaction": "usage-behavior-and-interaction", "resources": "usage-resources", "elements-and-controls-1": "usage-elements-and-controls-1", "implementation-1": "usage-implementation-1"}, "/design-system/fiori-design-web/v1-154/ui-elements/flag-and-favorite/usage": {"": "tab-usage", "intro": "usage-intro", "usage": "usage-usage", "responsiveness": "usage-responsiveness", "layout": "usage-layout", "object-header-object-page": "usage-object-header-object-page", "object-list-item": "usage-object-list-item", "tables": "usage-tables", "custom-list-item": "usage-custom-list-item", "behavior-and-interaction": "usage-behavior-and-interaction", "resources": "usage-resources", "elements-and-controls-1": "usage-elements-and-controls-1", "implementation-1": "usage-implementation-1"}} -->
