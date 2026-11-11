# Line Chart

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/line-chart)

A line chart displays information as a series of data points connected by straight lines.

<a id="tab-usage"></a>

[Sumber Usage](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/line-chart/usage)

<a id="usage-intro"></a>

## Intro

A line chart displays information as a series of data points connected by straight lines. It is a basic type of chart that is common in many areas. Line charts are typically used to visualize a data trend over intervals of time, so the line is often drawn chronologically.

![Line chart with time axis](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/line-chart/media_1953af858dd184ad6385822ba32554390b99fb831.png?width=750&format=png&optimize=medium)

*Line chart with time axis*

<a id="usage-usage"></a>

## Usage

<a id="usage-use-the-line-chart-if"></a>

### Use the line chart if:

- You want to display trends over time, where the focus is on the trend, not on the individual values.
- You want to help users see dependencies between two or more variables.
- You want to show higher and lower values (like prices or workloads).

<a id="usage-do-not-use-the-line-chart-if"></a>

### Do not use the line chart if:

- The y axis has a set of distinct (not successive) categories (not a timeline). In this case, use a bar chart, or a line chart with separate horizontal lines.

<a id="usage-color-palette"></a>

## Color Palette

By default, the line chart automatically uses colors from the [qualitative palette](../foundations/best-practices/ui-elements/charts-vizframe/color-palettes.md#usage-qualitative-palette). However, you can also customize the colors (for example, if you want to differentiate between categories).

![Line chart using the qualitative palette](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/line-chart/media_1f5f22ded7887a078d04aa3a9438d5e52930340d5.png?width=750&format=png&optimize=medium)

*Line chart using the qualitative palette*

<a id="usage-selection-and-popover"></a>

## Selection and Popover

When the user clicks on a data point in the line chart, the associated value is displayed in the [popover](../foundations/best-practices/ui-elements/charts-vizframe/pop-over.md#page-top). The popover can also be customized to display other information and actions.

![Popover is displayed when you select a data point](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/line-chart/media_1f8324ec7772d20e599f152e7de8baca18bbdbc48.png?width=750&format=png&optimize=medium)

*Popover is displayed when you select a data point*

<a id="usage-axes"></a>

## Axes

Line charts can be used with 3 types of axes:

- [Time axis](../foundations/best-practices/ui-elements/charts-vizframe/chart-time-axis.md#page-top)
- Categorical axis
- Dual axis

<a id="usage-using-the-time-axis"></a>

## Using the Time Axis

If the horizontal axis represents time and you want to show the variation of values over time, you can use the [time axis](../foundations/best-practices/ui-elements/charts-vizframe/chart-time-axis.md#page-top).

It can display years, quarters, months, weeks, days, hours, minutes, and seconds.

The time axis has three main advantages:

- It allows you to display dates and times in a responsive manner.
- All the complexity involved with formatting the axis labels is automatically taken care of.
- The physical spacing between the data points accurately represents the time scale, as opposed to being equidistant.

If you do not need the advantages offered by the time axis, you can use a horizontal categorical axis instead.

![Line chart with time axis](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/line-chart/media_1953af858dd184ad6385822ba32554390b99fb831.png?width=750&format=png&optimize=medium)

*Line chart with time axis*

<a id="usage-choosing-the-corrects-axis"></a>

### Choosing the Corrects Axis

For certain chart types, the physical spacing between your data points accurately reflects the time scale being displayed, as opposed to just rendering all your data points equidistantly. We can see what a difference this makes by comparing the charts below. The chart on the left uses the categorical axis, and the chart on the right uses the time axis. Even though both charts were generated from exactly the same dataset, the high concentration of early data points means they tell completely different stories about how the values have increased over time.

Don't

![Categorical axis (misleading)](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/line-chart/media_191b6ff59337ba8b709ad0d4b9efc2e8717d2cf91.png?width=750&format=png&optimize=medium)

*Categorical axis (misleading)*

Do

![Time axis (accurate)](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/line-chart/media_1eb7c97b7cf266cdba43a7cf86c9b6d3f0e46e834.png?width=750&format=png&optimize=medium)

*Time axis (accurate)*

<a id="usage-customization"></a>

## Customization

<a id="usage-managing-null-or-missing-values-in-a-line-chart"></a>

### Managing Null or Missing Values in a Line Chart

If you expect to have null values or missing values in your dataset, you can connect the available data points, or show a clear break between them.

![Ignore missing values](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/line-chart/media_1b7f1a07964fffd854edb3e3eeed57a8d33cdb479.png?width=750&format=png&optimize=medium)

*Ignore missing values*

![Break missing values](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/line-chart/media_1e161fbb7725166f1dbb25c76ba85a35a052e4fbf.png?width=750&format=png&optimize=medium)

*Break missing values*

<a id="usage-resources"></a>

## Resources

<a id="usage-elements-and-controls-1"></a>

#### Elements and Controls

- [Chart](chart.md#page-top) (guidelines)
- [Chart – Time Axis](../foundations/best-practices/ui-elements/charts-vizframe/chart-time-axis.md#page-top) (guidelines)
- [Chart – Popover](../foundations/best-practices/ui-elements/charts-vizframe/pop-over.md#page-top) (guidelines)

<a id="usage-implementation-1"></a>

#### Implementation

- [Line Chart](https://ui5.sap.com/#/sample/sap.viz.sample.Line/preview) (SAPUI5 samples)
- [Time Axis](https://ui5.sap.com/#/sample/sap.viz.sample.TimeAxis/preview) (SAPUI5 samples)
- [Chart Popover](https://ui5.sap.com/#/sample/sap.viz.sample.CustomPopover/preview) (SAPUI5 samples)

<!-- SAP Fiori tabs: /design-system/fiori-design-web/v1-154/ui-elements/line-chart/usage -->

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/ui-elements/line-chart": {"": "page-top", "line-chart": "page-top", "usage": "tab-usage", "intro": "usage-intro", "use-the-line-chart-if": "usage-use-the-line-chart-if", "do-not-use-the-line-chart-if": "usage-do-not-use-the-line-chart-if", "color-palette": "usage-color-palette", "selection-and-popover": "usage-selection-and-popover", "axes": "usage-axes", "using-the-time-axis": "usage-using-the-time-axis", "choosing-the-corrects-axis": "usage-choosing-the-corrects-axis", "customization": "usage-customization", "managing-null-or-missing-values-in-a-line-chart": "usage-managing-null-or-missing-values-in-a-line-chart", "resources": "usage-resources", "elements-and-controls-1": "usage-elements-and-controls-1", "implementation-1": "usage-implementation-1"}, "/design-system/fiori-design-web/v1-154/ui-elements/line-chart/usage": {"": "tab-usage", "intro": "usage-intro", "usage": "usage-usage", "use-the-line-chart-if": "usage-use-the-line-chart-if", "do-not-use-the-line-chart-if": "usage-do-not-use-the-line-chart-if", "color-palette": "usage-color-palette", "selection-and-popover": "usage-selection-and-popover", "axes": "usage-axes", "using-the-time-axis": "usage-using-the-time-axis", "choosing-the-corrects-axis": "usage-choosing-the-corrects-axis", "customization": "usage-customization", "managing-null-or-missing-values-in-a-line-chart": "usage-managing-null-or-missing-values-in-a-line-chart", "resources": "usage-resources", "elements-and-controls-1": "usage-elements-and-controls-1", "implementation-1": "usage-implementation-1"}} -->
