# Chart – Selection

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/selection)

The user can select one or more data points. They are generally selected to display related information about the respective points or to trigger actions that relate to them. There are several ways in which the user can select items.

<a id="tab-usage"></a>

[Sumber Usage](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/selection/usage)

<a id="usage-intro"></a>

## Intro

The user can select one or more data points. They are generally selected to display related information about the respective points or to trigger actions that relate to them. There are several ways in which the user can select items.

<a id="usage-default-selection"></a>

## Default Selection

The charts provide three types of selections:

<a id="usage-no-selection"></a>

### No Selection

In this mode, data points cannot be selected individually and therefore no actions can be triggered from a data point.

- When the user clicks a data point, nothing happens.
- When a user with a mouse device hovers the pointer over a data point, nothing happens.

<a id="usage-single-selection"></a>

### Single Selection

In single-selection mode, the user clicks a data point to select it. Clicking another data point selects this data point and deselects the previously selected one.

Clicking a blank area deselects a selected data point.

![Example of single selection](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/selection/media_188fc7a9855f9e6def451d159186c534e10e3e1f0.png?width=750&format=png&optimize=medium)

*Example of single selection*

<a id="usage-multiselection"></a>

### Multiselection

<a id="usage-this-is-the-default-mode"></a>

#### This is the default mode.

In multiselection mode, the user clicks a data point to add it to the selection.

Clicking a blank area deselects all selected data points.

![Example of multiselection (default mode)](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/selection/media_1495b2744dfb269c503028ff5d0563a6d0755c0a9.png?width=750&format=png&optimize=medium)

*Example of multiselection (default mode)*

<a id="usage-shortcut-for-multiselection"></a>

#### Shortcut for Multiselection

The following actions are shortcuts for selecting multiple data points:

- Click a category label: All associated data points are selected.
- Click a legend item: All associated data points are selected.
- Rubber-band-like lasso selection: All data points within the lasso are selected.

![Example of multiselection (shortcut)](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/selection/media_15d711da50bbd7f302f527e323118e154ec2a2d8d.png?width=750&format=png&optimize=medium)

*Example of multiselection (shortcut)*

<a id="usage-selection-by-api"></a>

## Selection by API

The way in which data points are selected when they are clicked can also be changed through the **vizSelection** (aPoints, oAction) API.

<a id="usage-example-category-selection"></a>

### Example: Category Selection

You can implement category selection by using the vizSelection (aPoints, oAction) API. When the user clicks a data point, all data points in the same category are selected.

**Example with stacked bars**:

When the user clicks a bar, all bars in the same stack are selected.

![Example of category selection \- First click](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/selection/media_1d5dfce8bf64e1271c87032b966d326f5ef9d9ff8.png?width=750&format=png&optimize=medium)

*Example of category selection \- First click*

When the user clicks another stack, this stack is added to the selection. The selection then contains all items of the two selected stacks.

![Example of category selection \- Second click](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/selection/media_153cae5d6a86996b34cc845bf51ffbe315eb35384.png?width=750&format=png&optimize=medium)

*Example of category selection \- Second click*

<a id="usage-example-series-selection"></a>

### Example: Series Selection

You can implement series selection by using the vizSelection (aPoints, oAction) API. When the user clicks a data point, all data points in the same series are selected.

**Example with Line Chart**:

When the user clicks a data point, all data points in the same line (series) are selected.

![Example of series selection \- First click](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/selection/media_166927b41f15531569d70c2b7c96c171f2facc0a0.png?width=750&format=png&optimize=medium)

*Example of series selection \- First click*

When the user clicks another line, this line is added to the selection. The selection then contains all items of the two selected lines.

![Example of series selection \- Second click](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/selection/media_1895a2f994f09eed1144811bc479807740c780dc8.png?width=750&format=png&optimize=medium)

*Example of series selection \- Second click*

<a id="usage-deselection"></a>

## Deselection

Clicking a selected item deselects it again.

Clicking a blank area of the chart deselects all data points that are currently selected.

<a id="usage-appearance"></a>

## Appearance

Selected and non-selected items differ in terms of their appearance as follows:

- Selected items are highlighted by using a darker color.
- Non-selected items have a lighter color.

<a id="usage-resources"></a>

## Resources

<a id="usage-elements-and-controls"></a>

#### Elements and Controls

- [Chart](../../../../ui-elements/chart.md#page-top) (guidelines)

<!-- SAP Fiori tabs: /design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/selection/usage -->

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/selection": {"": "page-top", "chart--selection": "page-top", "usage": "tab-usage", "intro": "usage-intro", "default-selection": "usage-default-selection", "no-selection": "usage-no-selection", "single-selection": "usage-single-selection", "multiselection": "usage-multiselection", "this-is-the-default-mode": "usage-this-is-the-default-mode", "shortcut-for-multiselection": "usage-shortcut-for-multiselection", "selection-by-api": "usage-selection-by-api", "example-category-selection": "usage-example-category-selection", "example-series-selection": "usage-example-series-selection", "deselection": "usage-deselection", "appearance": "usage-appearance", "resources": "usage-resources", "elements-and-controls": "usage-elements-and-controls"}, "/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/selection/usage": {"": "tab-usage", "intro": "usage-intro", "default-selection": "usage-default-selection", "no-selection": "usage-no-selection", "single-selection": "usage-single-selection", "multiselection": "usage-multiselection", "this-is-the-default-mode": "usage-this-is-the-default-mode", "shortcut-for-multiselection": "usage-shortcut-for-multiselection", "selection-by-api": "usage-selection-by-api", "example-category-selection": "usage-example-category-selection", "example-series-selection": "usage-example-series-selection", "deselection": "usage-deselection", "appearance": "usage-appearance", "resources": "usage-resources", "elements-and-controls": "usage-elements-and-controls"}} -->
