# Size of the Chart Container

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/size-of-the-chartcontainer)

The property “autoAdjustHeight” helps to correctly manage the sizes of charts contained in a chart container.

<a id="tab-usage"></a>

[Sumber Usage](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/size-of-the-chartcontainer/usage)

<a id="usage-intro"></a>

## Intro

The property “**autoAdjustHeight**” helps to correctly manage the sizes of charts contained in a chart container.

<a id="usage-size"></a>

## Size

The width and height of the chart container are never defined explicitly by the app. They are always set by the container itself.

- The width of the chart container is always resized to spread 100% of the width of its parent.
- The height of the chart container depends on the property “**autoAdjustHeight**“, as explained below.

<a id="usage-width"></a>

## Width

The chart container automatically sets the width of the charts to 100%, regardless of the width manually set to each individual chart. That means when using the chart container, the app cannot change the width of the charts.

<a id="usage-height"></a>

## Height

You can choose to have the height of the chart automatically adjusted by the chart container, depending on the property **autoAdjustHeight**.

<a id="usage-use-of-autoadjustheight--false"></a>

### Use of autoAdjustHeight \= false

Always use **autoAdjustHeight \= false** when the charts are embedded in a vertically scrolled page.

When **autoAdjustHeight \= false**, the size of each chart needs to be set manually and the height of the chart container will adapt to the height of each chart.

- For charts that scroll horizontally, use a height in pixel.
- For charts that scroll vertically, use a height in pixel big enough so that there is no vertical scrolling.

![Chart in a vertically-scrolled page](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/size-of-the-chartcontainer/media_111621734db3f0437d3160bbad0d25405e0a19f0e.png?width=750&format=png&optimize=medium)

*Chart in a vertically-scrolled page*

<a id="usage-use-of-autoadjustheight--true"></a>

### Use of autoAdjustHeight \= true

Always use **autoAdjustHeight \= true** when the charts are embedded in a frame.

When **autoAdjustHeight \= true**, the height of the chart container is set to 100% of its parent.

Each chart is automatically resized so that it uses 100% of the chart container.

No setting is required on the chart level, since everything is done automatically.

![Chart in a frame](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/size-of-the-chartcontainer/media_10bab0ed3564bad594787c25de9316ee9418a6be1.png?width=750&format=png&optimize=medium)

*Chart in a frame*

Please consider:

- The property **autoAdjustHeight \= true** only works correctly if the page property **enableScrolling** is set to **false.**
- Frames can be coded with the SAPUI5 control FixFlex.

For more details refer to the resources below.

<a id="usage-resources"></a>

## Resources

<a id="usage-elements-and-controls"></a>

#### Elements and Controls

- [Chart](../../../../ui-elements/chart.md#page-top) (guidelines)

<a id="usage-implementation"></a>

#### Implementation

- [FixFlex](https://ui5.sap.com/#/entity/sap.ui.layout.FixFlex/samples) (SAPUI5 samples)
- [Chart container](https://ui5.sap.com/#/entity/sap.suite.ui.commons.ChartContainer/samples) (SAPUI5 samples)

<!-- SAP Fiori tabs: /design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/size-of-the-chartcontainer/usage -->

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/size-of-the-chartcontainer": {"": "page-top", "size-of-the-chart-container": "page-top", "usage": "tab-usage", "intro": "usage-intro", "size": "usage-size", "width": "usage-width", "height": "usage-height", "use-of-autoadjustheight--false": "usage-use-of-autoadjustheight--false", "use-of-autoadjustheight--true": "usage-use-of-autoadjustheight--true", "resources": "usage-resources", "elements-and-controls": "usage-elements-and-controls", "implementation": "usage-implementation"}, "/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/size-of-the-chartcontainer/usage": {"": "tab-usage", "intro": "usage-intro", "size": "usage-size", "width": "usage-width", "height": "usage-height", "use-of-autoadjustheight--false": "usage-use-of-autoadjustheight--false", "use-of-autoadjustheight--true": "usage-use-of-autoadjustheight--true", "resources": "usage-resources", "elements-and-controls": "usage-elements-and-controls", "implementation": "usage-implementation"}} -->
