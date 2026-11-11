# Chart Popover

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/pop-over)

A chart popover is used to display information or an action related to the selected data points of a chart.By default, the chart popover:                     Displays dimension members and measure values fed into the chart that relate to the data point.                     Displays the number of selected items when in multiselection mode.                     Does not display related actions.                     The entire content of the popover can be changed or a related action can be added at the end.

<a id="tab-usage"></a>

[Sumber Usage](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/pop-over/usage)

<a id="usage-intro"></a>

## Intro

A chart popover is used to display information or an action related to the selected data points of a [chart](../../../../ui-elements/chart.md#page-top).

By default, the chart popover:

- Displays dimension members and measure values fed into the chart that relate to the data point.
- Displays the number of selected items when in multiselection mode.
- Does not display related actions.

The entire content of the popover can be changed or a related action can be added at the end.

<a id="usage-selection-and-popover"></a>

## Selection and Popover

The content displayed in the popover depends on the [selection mode](selection.md#page-top); in other words, whether the chart is in single-selection or multiselection mode.

When the user clicks an item that is not selected, the popover appears displaying information about this selected item only. The item that was previously selected becomes deselected.

<a id="usage-in-single-selection-mode"></a>

### In Single-Selection Mode

When the user clicks an item that is not selected, the popover appears with information about this selected item only. The item that was previously selected becomes deselected.

![Popover in single-selection mode](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/pop-over/media_1f4435945d3dc5f915f2d8e10bf14e9b0546b54be.png?width=750&format=png&optimize=medium)

*Popover in single-selection mode*

<a id="usage-in-multiselection-mode"></a>

### In Multiselection Mode

When the user clicks an item that is not selected, the item is added to the selection. The popover appears with information about the last selected item and any other selected items. When the user clicks an item that is already selected, this item is removed from the selection. If there are no more selected items, the popover disappears.

![Popover in multiselection mode](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/pop-over/media_15dd369c0a317895abe934ba69db0d0136687eaf4.png?width=750&format=png&optimize=medium)

*Popover in multiselection mode*

<a id="usage-structure"></a>

## Structure

The following image provides an overview of the popover structure:

1. Related information about last selected item
2. Number of selected items
3. Related actions

For more information, see the table below.

![Popover structure](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/pop-over/media_13bf29f5205ae5fe7db39ab18e92fe9ebd9e7ad6d.png?width=750&format=png&optimize=medium)

*Popover structure*

\<div\> \<div\>Section\</div\> \<div\>Explanation\</div\> \<div\>Provided by default\</div\> \<div\>Customizable\</div\> \</div\> \<div\> \<div\>\<strong\>Related information about last selected item\</strong\>\</div\> \<div\>Contains all related information about the last selected item. In single-selection mode, this is the single selected item. In multiselection mode, this is the last item added to the selection.\</div\> \<div\>Yes\</div\> \<div\>Yes. If the app developer wants different information, this section should be replaced entirely. Text only cannot be changed and another value cannot be added.\</div\> \</div\> \<div\> \<div\>\<strong\>Number of selected items\</strong\>\</div\> \<div\>Displays the number of items in the selection. Only used when multiple items are selected.\</div\> \<div\>Yes\</div\> \<div\>No\</div\> \</div\> \<div\> \<div\>\<strong\>Related actions\</strong\>\</div\> \<div\>Displays actions that act on all selected items.\</div\> \<div\>No\</div\> \<div\>Yes. The app developer can add its own actions. See the section below about related actions.\</div\> \</div\>

<a id="usage-default-information"></a>

## Default Information

By default, the chart popover displays all information related to the last selected item. The first row displays dimension members. A color marker is displayed and uses the same color as the selected item in the chart. Measures are displayed below with their associated values.

![Default display](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/pop-over/media_1b27805333ae253b98655ffd937c6031a854cab1f.png?width=750&format=png&optimize=medium)

*Default display*

With multiple dimensions, the dimension members are concatenated and displayed in the following order:

- Firstly, the dimensions displayed in the legend.
- Secondly, the dimension displayed in the axis. If there is more than one dimension in the axis, the dimension closest to the axis is displayed first.

The first row is wrapped if necessary.

![Multiple dimensions display](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/pop-over/media_11bafb4cc0d9041d53df928617fa354615467ef61.png?width=750&format=png&optimize=medium)

*Multiple dimensions display*

If the selected item contains multiple measures, all measures are displayed above the category.

![Multiple measures display](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/pop-over/media_1bc80a30cbf3e8f0f942b098680c33f5251cbd0fb.png?width=750&format=png&optimize=medium)

*Multiple measures display*

<a id="usage-number-of-selected-items"></a>

### Number of Selected Items

If multiselection is possible, the popover displays the number of items that have been selected. If multiple items have been selected, it is not possible to display the values of all selected items. If you need to display these values, you will have to develop your own solution. For example, you can add a *Compare Values* or *Display Values* button at the bottom of the popover. This button is only displayed when multiple items have been selected.

<a id="usage-related-actions"></a>

## Related Actions

You can add related actions at the end of the popover. These related actions may vary depending on the current selection. Related actions can generally be used to do the following:

- Display more information.
- Display another type of visualization.
- Display another dataset.
- Navigate to another page or app.

If an action is dedicated to showing more detailed information about the selection, use the *View Details* label. Actions that are specific to the entire chart or to the app should not be provided in the popover. In this case, it is better to provide them at app level, such as in the [app toolbar](../../../../ui-elements/toolbar-overview.md#page-top).

![Examples of popovers with one and three related actions](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/pop-over/media_144381193a88ae3be01fb2843fa7fea402fa1bb3c.png?width=750&format=png&optimize=medium)

*Examples of popovers with one and three related actions*

<a id="usage-group-of-actions"></a>

### Group of Actions

Do not display more than four actions in the popover. If more are needed, use in-place navigation.

![Example of in-place navigation](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/pop-over/media_10af33afc11ff26bce893b572d6db6c0bdb17bd5e.png?width=750&format=png&optimize=medium)

*Example of in-place navigation*

<a id="usage-customization-and-ui-controls"></a>

## Customization and UI Controls

The UI controls for customizing the popover are listed below.

sap.m.responsivePopover:

1. Use SAPUI5-formatters (currency included)
2. sap.m.ActionListItem

In-Place Navigation:

1. sap.m.List with sap.m.StandardListItem type\=”Navigation”
2. sap.m.NavContainer for the animation (left to right and right to left)
3. sap.m.Page for the scroll bar

![UI controls for customization – sap.m.responsivePopover](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/pop-over/media_176a1b76ec7355eba053deabcbb65784a8ae6f4d4.png?width=750&format=png&optimize=medium)

*UI controls for customization – sap.m.responsivePopover*

![UI controls for customization – In-place navigation](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/pop-over/media_10ca98fcbf9c596a60883ea4711641ecb2f4cac9a.png?width=750&format=png&optimize=medium)

*UI controls for customization – In-place navigation*

<a id="usage-resources"></a>

## Resources

<a id="usage-elements-and-controls"></a>

#### Elements and Controls

- [Chart](../../../../ui-elements/chart.md#page-top) (guidelines)

<a id="usage-implementation"></a>

#### Implementation

[Cross Feature Popover](https://sapui5nightly.int.sap.eu2.hana.ondemand.com/#/entity/sap.viz.ui5.controls.VizFrame/sample/sap.viz.sample.CustomPopover) (SAPUI5 sample)

<!-- SAP Fiori tabs: /design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/pop-over/usage -->

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/pop-over": {"": "page-top", "chart-popover": "page-top", "usage": "tab-usage", "intro": "usage-intro", "selection-and-popover": "usage-selection-and-popover", "in-single-selection-mode": "usage-in-single-selection-mode", "in-multiselection-mode": "usage-in-multiselection-mode", "structure": "usage-structure", "default-information": "usage-default-information", "number-of-selected-items": "usage-number-of-selected-items", "related-actions": "usage-related-actions", "group-of-actions": "usage-group-of-actions", "customization-and-ui-controls": "usage-customization-and-ui-controls", "resources": "usage-resources", "elements-and-controls": "usage-elements-and-controls", "implementation": "usage-implementation"}, "/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/pop-over/usage": {"": "tab-usage", "intro": "usage-intro", "selection-and-popover": "usage-selection-and-popover", "in-single-selection-mode": "usage-in-single-selection-mode", "in-multiselection-mode": "usage-in-multiselection-mode", "structure": "usage-structure", "default-information": "usage-default-information", "number-of-selected-items": "usage-number-of-selected-items", "related-actions": "usage-related-actions", "group-of-actions": "usage-group-of-actions", "customization-and-ui-controls": "usage-customization-and-ui-controls", "resources": "usage-resources", "elements-and-controls": "usage-elements-and-controls", "implementation": "usage-implementation"}} -->
