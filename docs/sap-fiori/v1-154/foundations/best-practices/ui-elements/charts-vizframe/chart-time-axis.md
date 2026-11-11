# Chart – Time Axis

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/chart-time-axis)

The time axis is compatible with a number of charts and is designed to show the variation of values through time. It can display years, quarters, months, weeks, days, hours, minutes, and seconds.

<a id="tab-usage"></a>

[Sumber Usage](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/chart-time-axis/usage)

<a id="usage-intro"></a>

## Intro

The time axis is compatible with a number of charts and is designed to show the variation of values through time. It can display years, quarters, months, weeks, days, hours, minutes, and seconds.

![Time axis applied to a line chart](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/chart-time-axis/media_1953af858dd184ad6385822ba32554390b99fb831.png?width=750&format=png&optimize=medium)

*Time axis applied to a line chart*

The time axis incorporates three valuable features:

1. All the complexity involved with formatting the labels – including localization – is taken care of automatically
2. The time unit labels behave responsively according to the zoom factor. As you can see below, the time unit labels in the top row change as the zoom increases, while the time unit label in the row below is only displayed once to prevent unnecessary repetition.

![Fully zoomed out](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/chart-time-axis/media_1b7dbdd3443a01a47e19be0393a602d8c5033362f.png?width=750&format=png&optimize=medium)

*Fully zoomed out*

![Medium zoom](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/chart-time-axis/media_16df5fc62f0812334ed82e0e5c0e6c82cd98f42f2.png?width=750&format=png&optimize=medium)

*Medium zoom*

![Fully zoomed in](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/chart-time-axis/media_129f329bbd331fd7e3f1a391a3946cde732d6c415.png?width=750&format=png&optimize=medium)

*Fully zoomed in*

3\. For certain chart types, the physical spacing between your data points accurately respects the time scale being displayed, as opposed to just rendering all your data points equidistantly. We can see what a difference this makes by comparing the charts below. The chart to the left uses the categorical axis and the chart to the right uses the time axis. Even though both charts were generated from exactly the same dataset; they tell completely different stories with respect to how the values have increased over time due to the high concentration of early data points.

![Categorical axis (misleading)](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/chart-time-axis/media_191b6ff59337ba8b709ad0d4b9efc2e8717d2cf91.png?width=750&format=png&optimize=medium)

*Categorical axis (misleading)*

![Time axis (accurate)](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/chart-time-axis/media_1eb7c97b7cf266cdba43a7cf86c9b6d3f0e46e834.png?width=750&format=png&optimize=medium)

*Time axis (accurate)*

<a id="usage-compatible-chart-types"></a>

## Compatible Chart Types

A number of SAP Fiori charts can accommodate the time axis, such as the bubble chart, scatter chart, line chart, column chart, and more.

You can find the full list of charts that can accommodate the time axis in the [chart types](chart-types.md#page-top) article.

![Bubble chart with time axis](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/chart-time-axis/media_130283aba6a98271e4f471a55044e98b9713b6b28.png?width=750&format=png&optimize=medium)

*Bubble chart with time axis*

![Column chart with time axis](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/chart-time-axis/media_1a8b9f872d2131d28258d3ca17ebad65c052f6675.png?width=750&format=png&optimize=medium)

*Column chart with time axis*

<a id="usage-customization"></a>

## Customization

<a id="usage-choosing-which-time-units-are-displayed"></a>

### Choosing Which Time Units are Displayed

By default, the time axis displays day, month, year. However, you can display different time units to suit your dataset using one of 18 recommended combinations:

- Second, minute, hour
- Second, minute, hour, day, month
- Second, minute, hour, day, month, year
- Minute, hour
- Minute, hour, day, month
- Minute, hour, day, month, year
- Day, month
- Day, month, quarter
- Day, month, year
- Week, year
- Week
- Month, year
- Month, quarter, year
- Month, quarter
- Month
- Quarter, year
- Quarter
- Year

Any other custom combinations will likely lead to undesirable results.

hint

*Define which time units are displayed using the **timeAxis.levels** property.*

<a id="usage-define-the-layout-of-your-time-unit-labels"></a>

### Define the Layout of Your Time Unit Labels

By default, your time unit labels will be displayed in one or two rows depending on the zoom factor that is applied to the time axis at any given time. You will notice below that the time unit labels are not repeated in the bottom row so there is no unnecessary repetition of time unit labels.

![Time axis with two rows of time unit labels](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/chart-time-axis/media_1b7dbdd3443a01a47e19be0393a602d8c5033362f.png?width=750&format=png&optimize=medium)

*Time axis with two rows of time unit labels*

It is technically possible to force the labels so that they are displayed in just one row as illustrated below, although this will only work in a satisfactory way for two time unit combinations: “year, month” and “quarter, year”.

![Time axis with just one row of time unit labels](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/chart-time-axis/media_1d24f226cf7cb1e3b71ee56c1e6ae528b74d1c0dc.png?width=750&format=png&optimize=medium)

*Time axis with just one row of time unit labels*

If your chart is going to be displayed in a small space, you can choose to display the first date and the last date in your dataset as illustrated below.

![Time axis displaying first date and last date only](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/chart-time-axis/media_147bc8e35a67f721fb324fe33029640b2756c49d3.png?width=750&format=png&optimize=medium)

*Time axis displaying first date and last date only*

hint

*Define the number of time unit label rows using the **timeAxis.levelConfig** property.*

*Just display the first date/time and the last date/time using the **timeAxis.label.showFirstLastDateOnly** property.*

<a id="usage-formatting-the-time-units"></a>

### Formatting the Time Units

By default, the date unit labels follow [SAP UI5 medium date formats](../formatting/formatting-dates.md#page-top) which localizes the order of the time unit labels e.g. “7 Aug, 2016” (British) or “Aug 7, 2016” (American). However, three combinations will always be displayed in the same order: “year, quarter”, “year, week” and “quarter, week”. This is because these combinations are not supported by CLDR (Common Local Data Repository) localization standards.

You can use any of the other formats available in SAPUI5 such as “August”, “A” and “08”. However, due to the responsive behavior of the time axis, the zoom factor will affect the way that your time units are displayed. Therefore, you must create and register a format for all potential permutations. For example; if you want to display ‘year, month, day’ you need to create and register separate formats for “year, month, day”, “month, day” and “year”.

hint

*In order to apply standard SAPUI5 formatting to your dates and times, you must use the **ChartFormatter** and include the following lines of code:*

*var formatterInstance \= sap.viz.ui5.format.ChartFormatter.getInstance(); sap.viz.ui5.api.env.Format.numericFormatter(formatterInstance).*

*This will apply the SAPUI5 Medium Time Format to your dates and times, for example Aug 7, 2017\.*

*If you do not want to use the MediumTime Format, you need to create a custom format and register it using registerCustomFormatter and then apply it in timeAxis.levelConfig or timeAxis.CombinationConfig.*

<a id="usage-defining-the-initial-view"></a>

### Defining the Initial View

By default, the time axis will render your chart from your first data point, with a scrollbar if necessary. However, you can decide which data points (or a specific time period) is initially displayed.

hint

*In order to define the initial view, you must:*

- *Set the **window.start** property to a specific date or time, or you can simply set it to **firstDataPoint**.*
- *Set the **window.end** property to a specific date or time, or you can simply set it to **lastDataPoint**.*

<a id="usage-managing-null-or-missing-values-in-a-line-chart"></a>

### Managing Null or Missing Values in a Line Chart

If there are going to be null or missing values in your dataset, you can connect the available data points, or create a clear break between them.

![Ignore missing values](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/chart-time-axis/media_1b7f1a07964fffd854edb3e3eeed57a8d33cdb479.png?width=750&format=png&optimize=medium)

*Ignore missing values*

![Break missing values](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/chart-time-axis/media_1e161fbb7725166f1dbb25c76ba85a35a052e4fbf.png?width=750&format=png&optimize=medium)

*Break missing values*

hint

*Set the **plotArea.dataPoint.invalidity** property to:*

- ***Ignore**, so it connects the data points that are available.*
- ***Break**, so the line is broken between data points.*

<a id="usage-resources"></a>

## Resources

<a id="usage-elements-and-controls"></a>

#### Elements and Controls

- [Chart](../../../../ui-elements/chart.md#page-top) (guidelines)

<a id="usage-implementation"></a>

#### Implementation

- [Time Axis](https://ui5.sap.com/#/sample/sap.viz.sample.TimeAxis/preview) (SAPUI5 samples)

<!-- SAP Fiori tabs: /design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/chart-time-axis/usage -->

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/chart-time-axis": {"": "page-top", "chart--time-axis": "page-top", "usage": "tab-usage", "intro": "usage-intro", "compatible-chart-types": "usage-compatible-chart-types", "customization": "usage-customization", "choosing-which-time-units-are-displayed": "usage-choosing-which-time-units-are-displayed", "define-the-layout-of-your-time-unit-labels": "usage-define-the-layout-of-your-time-unit-labels", "formatting-the-time-units": "usage-formatting-the-time-units", "defining-the-initial-view": "usage-defining-the-initial-view", "managing-null-or-missing-values-in-a-line-chart": "usage-managing-null-or-missing-values-in-a-line-chart", "resources": "usage-resources", "elements-and-controls": "usage-elements-and-controls", "implementation": "usage-implementation"}, "/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/chart-time-axis/usage": {"": "tab-usage", "intro": "usage-intro", "compatible-chart-types": "usage-compatible-chart-types", "customization": "usage-customization", "choosing-which-time-units-are-displayed": "usage-choosing-which-time-units-are-displayed", "define-the-layout-of-your-time-unit-labels": "usage-define-the-layout-of-your-time-unit-labels", "formatting-the-time-units": "usage-formatting-the-time-units", "defining-the-initial-view": "usage-defining-the-initial-view", "managing-null-or-missing-values-in-a-line-chart": "usage-managing-null-or-missing-values-in-a-line-chart", "resources": "usage-resources", "elements-and-controls": "usage-elements-and-controls", "implementation": "usage-implementation"}} -->
