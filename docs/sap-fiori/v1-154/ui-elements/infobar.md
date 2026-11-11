# Infobar

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/infobar)

The infobar is a type of toolbar that appears above a list or panel, and shows filter or selection settings.

<a id="page-sapuicommonstoolbar--sapmsampletoolbaractivetoolbar--sapmselectdialog"></a>

#### sap.ui.commons.Toolbar \| sap.m.sample.ToolbarActive.Toolbar \| sap.m.SelectDialog

<a id="tab-usage"></a>

[Sumber Usage](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/infobar/usage)

<a id="usage-intro"></a>

## Intro

The infobar is a type of [toolbar](toolbar-overview.md#page-top) that appears above a list or panel, and shows filter or selection settings:

- **Filter criteria**: The infobar indicates the filter criteria that have been applied for a filter, for example on a table or list. Do not show the infobar if no filter is applied.
- **Selected items:** In a [multi-select](select-dialog.md#page-top) dialog, the infobar shows the number of selected items.

![The infobar is placed above the content and shows the applied filters](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/infobar/media_1ba75fd9c7d23b91ad5f00a6e5de73ed8dbcf1b28.png?width=750&format=png&optimize=medium)

*The infobar is placed above the content and shows the applied filters*

<a id="usage-responsiveness"></a>

## Responsiveness

The bar has the same height, text size, and icon size in both cozy and compact formats. The text inside the bar is truncated if there’s not enough space.

<a id="usage-types"></a>

## Types

The infobar is shown in the following situations:

- After a general filter has been applied
- After the user has selected multiple items in a select dialog

<a id="usage-general-filter"></a>

### General Filter

All applied filters are shown as labels in the infobar.

*Infobar after a filter has been applied*

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/infobar/media_1d9081ddbaf7d18cdec6b94394c8dd0a1a5d0a008.png?width=750&format=png&optimize=medium)

<a id="usage-multiple-selection"></a>

### Multiple Selection

If the user selects multiple items, the infobar shows the number of selected items. For more information, see [select dialog](select-dialog.md#page-top).

![Infobar after multiple items have been selected](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/infobar/media_138930506ffea9fe797690e005aa71beaf660e394.png?width=750&format=png&optimize=medium)

*Infobar after multiple items have been selected*

<a id="usage-components"></a>

## Components

The infobar is a [toolbar](toolbar-overview.md#page-top) that consists of a label on the left side and an icon on the right side.

The label shows the filter criteria, and the icon selected depends on the use case.

<a id="usage-general-filter-and-multiple-selection"></a>

### General Filter and Multiple Selection

No icon is shown. The only exception is the *Cancel* icon, which is used to reset the current filter criteria. For more information, see the [responsive table](responsive-table.md#usage-filter).

![Infobar with optional 'Cancel' icon](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/infobar/media_17889997d9e68d13af6fea89da7fc68accb8d8661.png?width=750&format=png&optimize=medium)

*Infobar with optional 'Cancel' icon*

<a id="usage-behavior-and-interaction"></a>

## Behavior and Interaction

The bar can have two active areas: either the entire bar can be active, or if an icon is added, it creates a second active area. We recommend that you use the active behavior for the bar and the icon.

<a id="usage-bar-area"></a>

### Bar Area

When the user clicks the bar, the filter dialog from the [view settings dialog](view-settings-dialog.md#page-top) is shown. If only one filter is applied, the filter can be changed directly in the detailed filter selection. If more than one filter is applied, the filter dialog shows a list with general filter categories.

![Clicking the infobar with a single filter shows the detailed filter selection](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/infobar/media_13f50a83f3d303e008c9ab0d9d2e898f1e5685c28.png?width=750&format=png&optimize=medium)

*Clicking the infobar with a single filter shows the detailed filter selection*

![Clicking the infobar with multiple filters shows the filter categories](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/infobar/media_1d42c41c5db8246f7d9f273748791711aec141a0a.png?width=750&format=png&optimize=medium)

*Clicking the infobar with multiple filters shows the filter categories*

<a id="usage-icon-area"></a>

### Icon Area

*Cancel*: The user clicks the icon to delete the current filter settings. We recommend using the cancel icon.

<a id="usage-states"></a>

### States

The infobar has two states – active and non-active (non-clickable). If set to non-active, the whole bar turns gray and the user cannot interact with it.

*Infobar \- Active state*

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/infobar/media_1d9081ddbaf7d18cdec6b94394c8dd0a1a5d0a008.png?width=750&format=png&optimize=medium)

*Infobar \- Non-active state*

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/infobar/media_168bf91dbffc52cc72eca94d5e653ac1b65c47886.png?width=750&format=png&optimize=medium)

<a id="usage-properties"></a>

## Properties

The infobar is not a separate control. If you want to build an infobar, you need to use the [sap.m.Toolbar](https://sapui5nightly.int.sap.eu2.hana.ondemand.com/test-resources/testsuite/testframe.html#/sapui5-sdk-dist/test-resources/sap/m/Toolbar.html) control.

To achieve the infobar design, set the design property of the toolbar to “info”.

<a id="usage-resources"></a>

## Resources

<a id="usage-elements-and-controls-1"></a>

#### Elements and Controls

- [Select Dialog](select-dialog.md#page-top) (guidelines)
- [Toolbar](toolbar-overview.md#page-top) (guidelines)
- [View Settings Dialog](view-settings-dialog.md#page-top) (guidelines)

<a id="usage-implementation-1"></a>

#### Implementation

- [Table View Settings Dialog](https://ui5.sap.com/#/entity/sap.m.Table/sample/sap.m.sample.TableViewSettingsDialog) (SAPUI5 samples)
- [Multi Select Dialog](https://ui5.sap.com/#/entity/sap.m.SelectDialog/sample/sap.m.sample.SelectDialog) (SAPUI5 samples)
- [Toolbar](https://ui5.sap.com/#/entity/sap.m.OverflowToolbar/sample/sap.m.sample.ToolbarActive) (SAPUI5 samples)
- [Toolbar](https://ui5.sap.com/#/api/sap.ui.commons.Toolbar) (SAPUI5 API reference)

<!-- SAP Fiori tabs: /design-system/fiori-design-web/v1-154/ui-elements/infobar/usage -->

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/ui-elements/infobar": {"": "page-top", "infobar": "page-top", "sapuicommonstoolbar--sapmsampletoolbaractivetoolbar--sapmselectdialog": "page-sapuicommonstoolbar--sapmsampletoolbaractivetoolbar--sapmselectdialog", "usage": "tab-usage", "intro": "usage-intro", "responsiveness": "usage-responsiveness", "types": "usage-types", "general-filter": "usage-general-filter", "multiple-selection": "usage-multiple-selection", "components": "usage-components", "general-filter-and-multiple-selection": "usage-general-filter-and-multiple-selection", "behavior-and-interaction": "usage-behavior-and-interaction", "bar-area": "usage-bar-area", "icon-area": "usage-icon-area", "states": "usage-states", "properties": "usage-properties", "resources": "usage-resources", "elements-and-controls-1": "usage-elements-and-controls-1", "implementation-1": "usage-implementation-1"}, "/design-system/fiori-design-web/v1-154/ui-elements/infobar/usage": {"": "tab-usage", "intro": "usage-intro", "responsiveness": "usage-responsiveness", "types": "usage-types", "general-filter": "usage-general-filter", "multiple-selection": "usage-multiple-selection", "components": "usage-components", "general-filter-and-multiple-selection": "usage-general-filter-and-multiple-selection", "behavior-and-interaction": "usage-behavior-and-interaction", "bar-area": "usage-bar-area", "icon-area": "usage-icon-area", "states": "usage-states", "properties": "usage-properties", "resources": "usage-resources", "elements-and-controls-1": "usage-elements-and-controls-1", "implementation-1": "usage-implementation-1"}} -->
