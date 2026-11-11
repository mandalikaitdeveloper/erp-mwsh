# Visual Filter Bar

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/visual-filter-bar)

The visual filter bar offers a unique way of filtering large datasets through visualizations.

<a id="tab-usage"></a>

[Sumber Usage](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/visual-filter-bar/usage)

information

The *Remove/Close* icons shown in this article do not yet reflect the new *Remove/Close* icon :icon-decline defined in the [product standard for UX consistency](https://wiki.wdf.sap.corp/wiki/display/uxc/UXC-013). We will update this article as soon as the new icon is available in the corresponding controls.

<a id="usage-intro"></a>

## Intro

The visual filter bar offers a unique way of filtering large datasets through visualizations. This helps users to recognize facts and situations, while reducing the number of interaction steps needed to gain insights or to identify significant single instances.

The visual filter bar allows users to combine measures with filter values. For example, a “Product” might have the filter value “Product Name” and the measure might typically be “Revenue”, “Cost”, or “Quantity”. If you opt for the measure “Revenue”, the chart would show the “Revenue by Product”, enabling the user to filter the data by choosing a particular product name and its revenue.

Chart visualization increases the joy of use and helps users to see relevant data more quickly. For filtering, the visual filter bar uses all of the three types of [interactive chart](interactive-chart.md#page-top): [bar chart](interactive-bar-chart.md#page-top), [line chart](interactive-line-chart.md#page-top) and [donut chart](interactive-donut-chart.md#page-top).

![Visual filter bar \- Size L](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/visual-filter-bar/media_18aca500d03f7c65b77c3d319cb939cffd19390a5.png?width=750&format=png&optimize=medium)

*Visual filter bar \- Size L*

<a id="usage-usage"></a>

## Usage

<a id="usage-use-the-visual-filter-bar-if"></a>

### Use the visual filter bar if:

- You are using [analytical list page](../page-types/floorplans/analytical-list-page.md#page-top) floorplan.
- Users need to see both the result and the direct impact of their filter settings in a chart representation.
- You would like to give users a condensed overview of the data in the dataset.

<a id="usage-do-not-use-the-visual-filter-bar-if"></a>

### Do not use the visual filter bar if:

- You are not using the [analytical list page](../page-types/floorplans/analytical-list-page.md#page-top) floorplan.
- Users are not interested in seeing the impact or their filter settings directly in a chart representation.
- Users are not interested in a condensed overview of the data in the dataset.

<a id="usage-responsiveness"></a>

## Responsiveness

The visual filter bar itself is fully responsive. For overall responsiveness within the analytical list page, see the [Analytical List Page](../page-types/floorplans/analytical-list-page.md#usage-responsiveness) article.

<a id="usage-layout"></a>

## Layout

The visual filter bar is a composite control built with other responsive controls, such as the header container and the interactive charts. It is used in the header area of the [analytical list page](../page-types/floorplans/analytical-list-page.md#page-top), which incorporates the [dynamic page layout](../page-types/page-layouts/dynamic-page-layout.md#page-top).

<a id="usage-collapsed-visual-filter-bar"></a>

### Collapsed Visual Filter Bar

The [collapsed](../page-types/floorplans/analytical-list-page.md#usage-collapsed-header) visual filter bar takes up less space, leaving most of the screen for displaying the actual results. However, the variant selector in the upper left corner is still available for switching between [variants](variant-management.md#page-top). The user can expand or collapse the filter bar by clicking the header. If required by the use case, you can expand the filter bar by default.

On desktop and tablet devices, the collapsed filter bar shows a summary of the filters currently applied. The format of the summary text is:

- Either *1 filter active:* or *\<n\> filters active:*, where “n” stands for the number of applied filters.
- A comma-separated list of the currently applied filters for up to five filters. If there are more, an ellipsis (…) shows at the end of the string.

If no filters have been applied, the summary text is: *No filters active*

<a id="usage-expanded-visual-filter-bar"></a>

### Expanded Visual Filter Bar

The [expanded](../page-types/floorplans/analytical-list-page.md#usage-expanded-header) visual filter bar also shows a user-defined filter subset of the selected variant. The *Adapt Filters* link opens the visual filter dialog, where the user can add or hide visual filters. The switch button on the top right switches between the visual filter bar and the standard (input-based) filter bar. The *Go* button triggers the filter. Note that the *Go* button is only shown in manual update mode.

<a id="usage-structure"></a>

## Structure

In order to achieve filtering through visualization, the visual filter bar uses [interactive charts](interactive-chart.md#page-top). Currently, three [interactive chart](interactive-chart.md#page-top) types are available: [bar chart](interactive-bar-chart.md#page-top), [line chart](interactive-line-chart.md#page-top), and [donut chart](interactive-donut-chart.md#page-top). Each chart has a dedicated area for the chart title, the *(x)* link showing the number of applied filters, and the value help icon :icon-value-help. When the user clicks the *(x)* link, a popover containing the selected filter values appears. The value help icon opens a [value help dialog](value-help-dialog.md#page-top).

<a id="usage-filter-title-area"></a>

### Filter Title Area

In addition to the chart title, the filter title area also contains a value help icon :icon-value-help with *(x)* indicator, where “x” stands for the number of applied filters. Clicking the icon opens the value help dialog. The value help dialog can be replaced with the select popover icon :icon-navigation-down-arrow.

Use the following naming convention for the filter title, using title case: \<Measure Name\> by \<Dimension Name\> \| \<Scale Factor\> \<Unit of Measure\>. For example, *Project Costs by Project \| K EUR, Sales Volume by Commodity \| M PC*.

![Visual filter bar \- Title area](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/visual-filter-bar/media_17835f9f64b09f168012cae34805aaba4d6ec00b0.png?width=750&format=png&optimize=medium)

*Visual filter bar \- Title area*

![Visual filter bar \- Title area with selected filter values](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/visual-filter-bar/media_170f0d4f021a119c0920b592fcad011c5084c124d.png?width=750&format=png&optimize=medium)

*Visual filter bar \- Title area with selected filter values*

<a id="usage-bar-chart"></a>

### Bar Chart

The [interactive bar chart](interactive-bar-chart.md#page-top) in the visual filter bar can display only three bars. Based on the measure, they can be sorted ascending or descending. This makes it easy to compare the items and see the highest and lowest values.

![Visual filter bar \- Interactive bar chart](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/visual-filter-bar/media_1e0c914461f1e31733a767f10fdd4142185a47b23.png?width=750&format=png&optimize=medium)

*Visual filter bar \- Interactive bar chart*

<a id="usage-line-chart"></a>

### Line Chart

The [interactive line chart](interactive-line-chart.md#page-top) is used to display variations over a specified period of time. This chart is only used for displaying a time series and can contain only the first or last six time points (for example, last six days, last six months, and so on).

Do not use a [line chart](interactive-line-chart.md#page-top) to show categories. Instead, use a [bar chart](interactive-bar-chart.md#page-top).

![Visual filter bar \- Interactive line chart](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/visual-filter-bar/media_11f82b5d52d5583067780f78ef3a9ea6ebfc30110.png?width=750&format=png&optimize=medium)

*Visual filter bar \- Interactive line chart*

<a id="usage-donut-chart"></a>

### Donut Chart

The [interactive donut chart](interactive-donut-chart.md#page-top) is best used to display up to three slices. Use this chart if the exact value of each slice is not needed for filtering.

In the visual filter bar, only the top or bottom two values are shown; the rest are aggregated into the *Other* section.

![Visual filter bar \- Interactive donut chart](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/visual-filter-bar/media_102605880f1835296638d996d5435f701ed2416b2.png?width=750&format=png&optimize=medium)

*Visual filter bar \- Interactive donut chart*

<a id="usage-visual-filter-selections"></a>

### Visual Filter Selections

Any data point or segment selected in a chart remains selected when the user changes the measure, chart type, or sort order in any of the charts.

If a selected record falls outside the top or bottom three records being displayed, the *(x)* status above the chart shows the number of selected records.

hint

Do not bind a single visual filter (chart) to more than one ID. This will lead to an incorrectly derived item count in the *(x)* link. Define separate visual filters instead. If this split is not desired, create a calculated column (dimension) in the back end to represent this combined ID.

Don't

![Don't use a relative format for time](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/visual-filter-bar/media_121b20b549a443887adc493245d098bd947c2cb49.png?width=750&format=png&optimize=medium)

*Don't use a relative format for time*

Do

![Use titles that give context](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/visual-filter-bar/media_11f1a6de89a6e512cc5c9a3e467f0cf731b5d28b7.png?width=750&format=png&optimize=medium)

*Use titles that give context*

Do

![Add the year in the title if you display only 4 quarters](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/visual-filter-bar/media_1e2149bd7e9c48ee8ddc4c14adbb26475a6a9560c.png?width=750&format=png&optimize=medium)

*Add the year in the title if you display only 4 quarters*

<a id="usage-visual-filter-dialog"></a>

### Visual Filter Dialog

The filter dialog is launched by clicking the *Adapt Filters (number of applied filters)* link in the upper right filter area. In the filter dialog for visual filters, the user can choose which filter fields are shown in the visual filter bar.

In this dialog, the user can make the following changes:

- Add visual filters
- Delete visual filters
- Hide visual filters in the visual filter bar
- Search for visual filters
- Change the sort order of each visual filter
- Change the chart type of each visual filter
- Switch to other measures in the visual filter display

The footer toolbar at the bottom of the dialog provides the following functions:

- ***Save*:** Saves your modified filter set variant. *Save* and *Save As* can be provided.
- ***Cancel*:** Closes the dialog and undoes all changes.
- ***Restore***: Restores the initial variant values. You can hide this button if it does not fit the app use case.
- ***Go*:** Applies the selected filter set.
- ***Clear (optional)*:** Clears all filters. Only use this button if it fits the app use case.

![Visual filter dialog](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/visual-filter-bar/media_1421f97c7a8efcd4c02e5ccce25437d8f1cf53f52.png?width=750&format=png&optimize=medium)

*Visual filter dialog*

**Visual Filter Configuration**

In the filter dialog, users can configure individual visual filters using the icons in the filter title area:

- Change the sort order :icon-sort-descending(not supported for line charts)
- Switch to a different chart type:icon-horizontal-bar-chart-2
- Choose between different measures:icon-measure

![Visual filter configuration \- Sort, chart type, measure](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/visual-filter-bar/media_16c4b42bd2ea65e29b018be3d1713a9df07f22c71.png?width=750&format=png&optimize=medium)

*Visual filter configuration \- Sort, chart type, measure*

<a id="usage-behavior-and-interaction"></a>

## Behavior and Interaction

Unlike [micro charts](micro-chart.md#page-top), the charts in the visual filter bar are [interactive](interactive-chart.md#page-top). If you are using live update mode, selecting a filter value triggers data filtering in the content area. Both single and multiple selection are supported.

<a id="usage-selecting-filters"></a>

### Selecting Filters

In the visual filter, you can make a selection by clicking a chart value. To deselect it, you can either click the same value in the chart again, or click the *(x)* link showing the number of selected filters, such as *(1)*.

<a id="usage-selecting-a-filter-value-in-an-interactive-chart"></a>

#### Selecting a Filter Value in an Interactive Chart

![Selecting a Filter Value in an Interactive Chart](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/visual-filter-bar/media_1d3f312cb9047641236864546abfbcc7440de15cd.png?width=750&format=png&optimize=medium)

![Selecting a Filter Value in an Interactive Chart](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/visual-filter-bar/media_1711b03c5dd452ae405c7ac11e821677beb3cb455.png?width=750&format=png&optimize=medium)

![Selecting a Filter Value in an Interactive Chart](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/visual-filter-bar/media_1903ed53525e1ff3bc83c39cbaf3e894bdc8460c4.png?width=750&format=png&optimize=medium)

Any data point selected in a chart remains selected, even if the user selects a data point in another chart. Filter values also react to each other.

If a selected record in a chart falls outside the displayed filter values, the selection is visible in the *(x)* link above the chart, where *(x)* represents the number of selected records.

Users can select more filter values with the [value help](value-help-dialog.md#page-top) or select popover.

<a id="usage-selecting-a-filter-value-using-the-value-help"></a>

#### Selecting a Filter Value Using the Value Help

![Visual Filter Bar in ALP \- Selected item via value help](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/visual-filter-bar/media_1eca8374b00b5d791f885847ea7331a48d2ed8a8a.png?width=750&format=png&optimize=medium)

![Visual Filter Bar in ALP \- Selected item via value help](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/visual-filter-bar/media_13064e012fcc6730bfcdc27f7b54cd1394768a2b0.png?width=750&format=png&optimize=medium)

![Visual Filter Bar in ALP \- Selected item via value help](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/visual-filter-bar/media_19b91e7bde6bbc0ff9ab3c3c885a56f79ff26d8cb.png?width=750&format=png&optimize=medium)

![Visual Filter Bar in ALP \- Selected item via value help](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/visual-filter-bar/media_14d37dae553c0b144ecab270aa79abf68b85eb8bd.png?width=750&format=png&optimize=medium)

<a id="usage-selecting-a-filter-value-using-select-popover"></a>

#### Selecting a Filter Value Using Select Popover

![Filter selection in Visual Filter Bar \- Select Popover](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/visual-filter-bar/media_17d5920ae18344ad0e56450846a6d4ba7016eca7e.png?width=750&format=png&optimize=medium)

![Filter selection in Visual Filter Bar \- Select Popover](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/visual-filter-bar/media_1ec15ec899db7e9cd6892e0203cafa9ba28653de1.png?width=750&format=png&optimize=medium)

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/visual-filter-bar/media_1ae9eff2e701a89edddb43b74ccb029c6d527007d.png?width=750&format=png&optimize=medium)

![Filter selection in Visual Filter Bar \- Select Popover](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/visual-filter-bar/media_19708c136897197a58e506cb02c202166141d86ab.png?width=750&format=png&optimize=medium)

<a id="usage-personalizing-the-visual-filter-bar"></a>

### Personalizing the Visual Filter Bar

**Add Visual Filter**

Users can add more visual filters via the visual filter dialog. The additional filter groups appear below the *Basic* filter group, which contains the standard filters for the application. While the *Basic* filter group is always visible, the additional filter groups are initially collapsed.

The *More (x)* link in the filter group header indicates the number of filters that have not yet been added, for example *More (2)*. Clicking this link opens a dialog for selecting the additional filter. Once a filter has been selected, it displays under the group header in the visual filter dialog, and the user can customize the individual filter settings (sort order, chart type, measure, display in the visual filter bar).

If all filters in a group have already been added in the visual filter dialog, the *More (x)* link label in the filter group title switches to *Change Filters*.

![Add / Remove Visual Filter](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/visual-filter-bar/media_1749b8d5e5cfd13c99773e14171fb73cdcf5ede4b.png?width=750&format=png&optimize=medium)

![Add / Remove Visual Filter](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/visual-filter-bar/media_1367bb42ec9e404d564695e1a08b46b13ea3423f0.png?width=750&format=png&optimize=medium)

![Add / Remove Visual Filter](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/visual-filter-bar/media_1ec1c17e080626be57f1e0c865e618f6c36457cc2.png?width=750&format=png&optimize=medium)

![Add / Remove Visual Filter](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/visual-filter-bar/media_1d9b749ba4290668cb2e9ee5c9dcdd7b330a3c206.png?width=750&format=png&optimize=medium)

![Add / Remove Visual Filter](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/visual-filter-bar/media_13de837d0f55c111a36a3bb267f06e99eaa484324.png?width=750&format=png&optimize=medium)

**Hide Visual Filter**

Users can hide a filter by deselecting the checkbox next to the relevant filter in the filter dialog. This allows the user to hide filters that are rarely changed from the extended filter bar, giving complex filters a more lightweight appearance.

![Hide Visual Filter](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/visual-filter-bar/media_14f4a601ffd077be9a87e333daabfc56b2bb8e5af.png?width=750&format=png&optimize=medium)

![Hide Visual Filter](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/visual-filter-bar/media_1f6bbaffd2dc2b96858cf622147e3ff235c2e704e.png?width=750&format=png&optimize=medium)

![Hide Visual Filter](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/visual-filter-bar/media_1c02058230c11c35c724b31b337f501d986d36aad.png?width=750&format=png&optimize=medium)

![Hide Visual Filter](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/visual-filter-bar/media_109fb4372bdb151da7a2d7ea498dea8da57762e1c.png?width=750&format=png&optimize=medium)

<a id="usage-guidelines"></a>

## Guidelines

<a id="usage-live-update--manual-update"></a>

### Live Update / Manual Update

The visual filter bar is available in two modes: live update and manual update. In both modes the visual filter charts refresh based on the selection.

**Live Update**

In live update mode, the filter bar reacts instantly to every input change. Because the content area updates automatically whenever the user changes a filter selection, the *Go* button is not necessary, and is not shown.

![Visual filter bar \- Live update mode](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/visual-filter-bar/media_1d45b5c42e0183ccc5a44c08868ab7effac0aa829.png?width=750&format=png&optimize=medium)

*Visual filter bar \- Live update mode* **Manual Update**

In manual update mode, the filter results are only updated when the user clicks the *Go* button that is shown in manual mode. Pressing ENTER on the keyboard also triggers the filter.

![Visual filter bar \- Manual update mode](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/visual-filter-bar/media_1fc05ab3fcb145ee262559e38d851a976297b628e.png?width=750&format=png&optimize=medium)

*Visual filter bar \- Manual update mode* **Recommendation**

In general, use live update mode, which is more convenient for users. However, consider using manual update mode if the user has to configure multiple filters to obtain a useful result set, or if you expect the resulting traffic to be excessively high.

<a id="usage-chart-types"></a>

### Chart Types

Choosing the right chart type as a representation for a particular filter will not only increase the joy of use but also will convey the right information to the user. Inappropriate chart types can mislead the user during the filtering process.

In the visual filter bar, you can choose between three [interactive charts](interactive-chart.md#page-top): [bar chart](interactive-bar-chart.md#page-top), [line chart](interactive-line-chart.md#page-top), and [donut chart](interactive-donut-chart.md#page-top).

**Recommendation**

- If you expect users to be working with a large number of datasets, and your scenario does not depict time periods, consider using a **bar chart**.
- If you want to measure trends and changes over time when filtering, consider using the **line chart**.
- If your scenario requires filtering by parts of a whole and has only a small number of datasets, consider using the **donut chart**.

<a id="usage-filter-selection"></a>

### Filter Selection

In the visual filter, users can make a selection by clicking a chart value or by using the [value help](value-help-dialog.md#page-top) to select data points that are not visible. Depending on the number of available data points, you can use the value help or the select popover.

**Recommendation**

If your scenario involves filtering 200 or more filter values, consider using the value help. For filtering less than 200 values, we recommend using the select popover.

<a id="usage-scaling-factor"></a>

### Scaling Factor

Always use a scaling factor to display values larger than 1000\. The scaling factor is usually displayed in the interactive chart header. Do not repeat the scaling factor inside the chart itself.

**Recommendation**

Due to the limited space inside the chart, we recommend showing a maximum of 3 digits before the decimal point.

![Visual filter bar with scaling factor (M)](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/visual-filter-bar/media_1d3f312cb9047641236864546abfbcc7440de15cd.png?width=750&format=png&optimize=medium)

*Visual filter bar with scaling factor (M)*

<a id="usage-resources"></a>

## Resources

<a id="usage-elements-and-controls"></a>

#### Elements and Controls

- [Analytical List Page](../page-types/floorplans/analytical-list-page.md#page-top) (guidelines)
- [Interactive Chart](interactive-chart.md#page-top) (guidelines)
- [Interactive Bar Chart](interactive-bar-chart.md#page-top) (guidelines)
- [Interactive Donut Chart](interactive-donut-chart.md#page-top) (guidelines)
- Interactive Line Chart (guidelines)
- Value Help Dialog (guidelines)
- [Filter Bar / Smart Filter Bar](filter-bar.md#page-top) (guidelines)
- [Dynamic Page](../page-types/page-layouts/dynamic-page-layout.md#page-top) (guidelines)

<!-- SAP Fiori tabs: /design-system/fiori-design-web/v1-154/ui-elements/visual-filter-bar/usage -->

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/ui-elements/visual-filter-bar": {"": "page-top", "visual-filter-bar": "page-top", "usage": "tab-usage", "intro": "usage-intro", "use-the-visual-filter-bar-if": "usage-use-the-visual-filter-bar-if", "do-not-use-the-visual-filter-bar-if": "usage-do-not-use-the-visual-filter-bar-if", "responsiveness": "usage-responsiveness", "layout": "usage-layout", "collapsed-visual-filter-bar": "usage-collapsed-visual-filter-bar", "expanded-visual-filter-bar": "usage-expanded-visual-filter-bar", "structure": "usage-structure", "filter-title-area": "usage-filter-title-area", "bar-chart": "usage-bar-chart", "line-chart": "usage-line-chart", "donut-chart": "usage-donut-chart", "visual-filter-selections": "usage-visual-filter-selections", "visual-filter-dialog": "usage-visual-filter-dialog", "behavior-and-interaction": "usage-behavior-and-interaction", "selecting-filters": "usage-selecting-filters", "selecting-a-filter-value-in-an-interactive-chart": "usage-selecting-a-filter-value-in-an-interactive-chart", "selecting-a-filter-value-using-the-value-help": "usage-selecting-a-filter-value-using-the-value-help", "selecting-a-filter-value-using-select-popover": "usage-selecting-a-filter-value-using-select-popover", "personalizing-the-visual-filter-bar": "usage-personalizing-the-visual-filter-bar", "guidelines": "usage-guidelines", "live-update--manual-update": "usage-live-update--manual-update", "chart-types": "usage-chart-types", "filter-selection": "usage-filter-selection", "scaling-factor": "usage-scaling-factor", "resources": "usage-resources", "elements-and-controls": "usage-elements-and-controls"}, "/design-system/fiori-design-web/v1-154/ui-elements/visual-filter-bar/usage": {"": "tab-usage", "intro": "usage-intro", "usage": "usage-usage", "use-the-visual-filter-bar-if": "usage-use-the-visual-filter-bar-if", "do-not-use-the-visual-filter-bar-if": "usage-do-not-use-the-visual-filter-bar-if", "responsiveness": "usage-responsiveness", "layout": "usage-layout", "collapsed-visual-filter-bar": "usage-collapsed-visual-filter-bar", "expanded-visual-filter-bar": "usage-expanded-visual-filter-bar", "structure": "usage-structure", "filter-title-area": "usage-filter-title-area", "bar-chart": "usage-bar-chart", "line-chart": "usage-line-chart", "donut-chart": "usage-donut-chart", "visual-filter-selections": "usage-visual-filter-selections", "visual-filter-dialog": "usage-visual-filter-dialog", "behavior-and-interaction": "usage-behavior-and-interaction", "selecting-filters": "usage-selecting-filters", "selecting-a-filter-value-in-an-interactive-chart": "usage-selecting-a-filter-value-in-an-interactive-chart", "selecting-a-filter-value-using-the-value-help": "usage-selecting-a-filter-value-using-the-value-help", "selecting-a-filter-value-using-select-popover": "usage-selecting-a-filter-value-using-select-popover", "personalizing-the-visual-filter-bar": "usage-personalizing-the-visual-filter-bar", "guidelines": "usage-guidelines", "live-update--manual-update": "usage-live-update--manual-update", "chart-types": "usage-chart-types", "filter-selection": "usage-filter-selection", "scaling-factor": "usage-scaling-factor", "resources": "usage-resources", "elements-and-controls": "usage-elements-and-controls"}} -->
