# Chart – Range Selector

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/range-selector)

The range selector is a user interface control that enables the user to select a range of data points in a dataset. The control gives a visual preview of the dataset in the form of a chart.

<a id="page-sapvizui5controlsvizslider"></a>

#### sap.viz.ui5.controls.VizSlider

<a id="tab-usage"></a>

[Sumber Usage](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/range-selector/usage)

<a id="usage-intro"></a>

## Intro

The range selector is a user interface control that enables the user to select a range of data points in a dataset. The control gives a visual preview of the dataset in the form of a chart.

![Range selector with column chart](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/range-selector/media_1731b780d42d8a9101799e2a3b477059481afda33.png?width=750&format=png&optimize=medium)

*Range selector with column chart*

<a id="usage-usage"></a>

## Usage

<a id="usage-use-the-range-selector-if"></a>

### Use the range selector if:

- You have a large dataset and want to focus on a certain range of data points.
- The dataset is combined with a chart above (preferable).
- You intend to use the same chart visualization in the control and above it.
- You are using a column chart or line chart.

<a id="usage-do-not-use-the-range-selector-if"></a>

### Do not use the range selector if:

- It is for decoration only.
- You have a small dataset.
- You intend to use different chart visualizations in the control and above it.
- You want to use the range selector instead of a chart.
- You are using chart types other than a column chart or line chart.

<a id="usage-responsiveness"></a>

## Responsiveness

The range selector is responsive. The layout of the control is identical on both desktop and mobile devices. On a mobile device, the range selector has a maximum height of 7.5 rem.

![Size S](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/range-selector/media_1d583abebacf5dde7f8748a62ec21e447864a1d54.png?width=750&format=png&optimize=medium)

*Size S*

![Size M](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/range-selector/media_1fae2f49966b933da1abbd287d6a92e30f2bae777.png?width=750&format=png&optimize=medium)

*Size M*

![Size L](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/range-selector/media_1d1828b1f995e322be2fec92e539532bac582e358.png?width=750&format=png&optimize=medium)

*Size L*

<a id="usage-behavior-and-interaction"></a>

## Behavior and Interaction

<a id="usage-changing-values"></a>

### Changing Values

The user can change the range in two ways:

- By using drag and drop to adjust the grips.
- By clicking the bar outside the selected range. The corresponding grip then moves to the new position.

<a id="usage-moving-the-entire-range"></a>

### Moving the Entire Range

Users can move the entire selected range by dragging it. When you hover over the selected range, the cursor changes to indicate that the range can be dragged.

<a id="usage-positioning-and-overlapping"></a>

### Positioning and Overlapping

The grips of the range selector cannot be positioned on the same value. The grips cannot overlap.

<a id="usage-properties"></a>

## Properties

- You can use the vizType property to choose the type of chart that will be displayed in the range selector. The supported charts are column chart and line chart.
- You can use the width and height properties to set the size of the range selector. On a mobile device, the range selector has a maximum height of 7.5 rem.
- You can use the valueAxisVisible property to show or hide the value axis.
- You can use showStartEndLabel to set a start and end label for the range selector.

<a id="usage-resources"></a>

## Resources

<a id="usage-elements-and-controls-1"></a>

#### Elements and Controls

- [Column Chart](../../../../ui-elements/column-chart.md#page-top) (guidelines)
- [Line Chart](../../../../ui-elements/line-chart.md#page-top) (guidelines)

<a id="usage-implementation-1"></a>

#### Implementation

- [Range Selector](https://ui5.sap.com/#/sample/sap.viz.sample.RangeSlider/preview) (SAPUI5 samples)

<!-- SAP Fiori tabs: /design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/range-selector/usage -->

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/range-selector": {"": "page-top", "chart--range-selector": "page-top", "sapvizui5controlsvizslider": "page-sapvizui5controlsvizslider", "usage": "tab-usage", "intro": "usage-intro", "use-the-range-selector-if": "usage-use-the-range-selector-if", "do-not-use-the-range-selector-if": "usage-do-not-use-the-range-selector-if", "responsiveness": "usage-responsiveness", "behavior-and-interaction": "usage-behavior-and-interaction", "changing-values": "usage-changing-values", "moving-the-entire-range": "usage-moving-the-entire-range", "positioning-and-overlapping": "usage-positioning-and-overlapping", "properties": "usage-properties", "resources": "usage-resources", "elements-and-controls-1": "usage-elements-and-controls-1", "implementation-1": "usage-implementation-1"}, "/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/range-selector/usage": {"": "tab-usage", "intro": "usage-intro", "usage": "usage-usage", "use-the-range-selector-if": "usage-use-the-range-selector-if", "do-not-use-the-range-selector-if": "usage-do-not-use-the-range-selector-if", "responsiveness": "usage-responsiveness", "behavior-and-interaction": "usage-behavior-and-interaction", "changing-values": "usage-changing-values", "moving-the-entire-range": "usage-moving-the-entire-range", "positioning-and-overlapping": "usage-positioning-and-overlapping", "properties": "usage-properties", "resources": "usage-resources", "elements-and-controls-1": "usage-elements-and-controls-1", "implementation-1": "usage-implementation-1"}} -->
