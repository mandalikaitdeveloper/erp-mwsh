# Chart – Number and Time Format

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/chart-numbers-dates-format)

All numbers and time information must comply with the user’s locale settings. For this purpose, you must use the following:                     SAPUI5 number formatters                     SAPUI5 date formatters                     SAPUI5 time formatters

<a id="tab-usage"></a>

[Sumber Usage](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/chart-numbers-dates-format/usage)

<a id="usage-intro"></a>

## Intro

All numbers and time information must comply with the user’s locale settings. For this purpose, you must use the following:

- SAPUI5 [number formatters](../formatting/formatting-numbers.md#page-top)
- SAPUI5 [date formatters](../formatting/formatting-dates.md#page-top)
- SAPUI5 [time formatters](../formatting/formatting-time.md#page-top)

<a id="usage-numbers"></a>

## Numbers

All numbers must comply with the user’s locale setting. Numbers can be visible in the following areas:

- Value axis
- Plot area (value labels that are displayed close to the data points)
- Popover
- Tooltip
- Value-based legend
- Legend for the bubble size

<a id="usage-time"></a>

## Time

All dates and times must comply with the user’s locale setting. Dates and times can be visible in the following areas:

- Time axis
- Categorical axis (if you use standard categories for dates or times)
- Popover
- Tooltip

<a id="usage-developer-hint"></a>

## Developer Hint

In order to use UI5 formats in the chart, you must use the **sap.viz.ui5.format.ChartFormatter.** Just add the 2 lines:

- *var formatterInstance \= sap.viz.ui5.format.ChartFormatter.getInstance();*
- *sap.viz.ui5.api.env.Format.numericFormatter(formatterInstance);*

The ChartFormatter comes with some predefined UI5 patterns listed in “sap.viz.ui5.format.ChartFormatter.DefaultPattern”. Therefore you can use them directly. They will be correctly localized.

Nevertheless, if you need a format pattern than is not in the list, you need to create your own pattern and register it by using **registerCustomFormatter**.

<a id="usage-resources"></a>

## Resources

<a id="usage-elements-and-controls"></a>

#### Elements and Controls

- [Chart](../../../../ui-elements/chart.md#page-top) (guidelines)
- [Formatting Numbers](../formatting/formatting-numbers.md#page-top) (guidelines)
- [Formatting Time](../formatting/formatting-time.md#page-top) (guidelines)
- [Formatting Dates](../formatting/formatting-dates.md#page-top) (guidelines)

<!-- SAP Fiori tabs: /design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/chart-numbers-dates-format/usage -->

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/chart-numbers-dates-format": {"": "page-top", "chart--number-and-time-format": "page-top", "usage": "tab-usage", "intro": "usage-intro", "numbers": "usage-numbers", "time": "usage-time", "developer-hint": "usage-developer-hint", "resources": "usage-resources", "elements-and-controls": "usage-elements-and-controls"}, "/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/chart-numbers-dates-format/usage": {"": "tab-usage", "intro": "usage-intro", "numbers": "usage-numbers", "time": "usage-time", "developer-hint": "usage-developer-hint", "resources": "usage-resources", "elements-and-controls": "usage-elements-and-controls"}} -->
