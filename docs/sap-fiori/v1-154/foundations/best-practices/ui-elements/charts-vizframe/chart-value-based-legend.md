# Chart – Value-Based Legend

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/chart-value-based-legend)

The value-based legend is used to visually represent value ranges through color shades. It is currently available for the heatmap and treemap.

<a id="tab-usage"></a>

[Sumber Usage](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/chart-value-based-legend/usage)

<a id="usage-intro"></a>

## Intro

The value-based legend is used to visually represent value ranges through color shades. It is currently available for the heatmap and treemap.

![Value-based legend example on a heatmap](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/chart-value-based-legend/media_1e4763ff57f9b2e774d8f9c1ccd908f5d9e218b64.png?width=750&format=png&optimize=medium)

*Value-based legend example on a heatmap*

<a id="usage-layout-and-responsiveness"></a>

## Layout and Responsiveness

By default, the value-based legend is positioned to the right of the data plot. If there isn’t enough space (for example, in portrait mode on a smartphone), it moves to the bottom. In this case, it is displayed in a condensed format.

![Responsiveness on a smartphone \- Portrait mode](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/chart-value-based-legend/media_16f17f00908894c32f046b630bc7c54a6f8876079.png?width=750&format=png&optimize=medium)

*Responsiveness on a smartphone \- Portrait mode*

<a id="usage-behavior"></a>

## Behavior

The default value-based legend comprises five segments and uses the first hue of the sequential color palette.

![Default value-based legend](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/chart-value-based-legend/media_1f77a96d5928d5a27001db63b860182c99c2ea8a7.png?width=750&format=png&optimize=medium)

*Default value-based legend*

<a id="usage-customization"></a>

## Customization

<a id="usage-number-of-segments"></a>

### Number of Segments

You can change the number of segments from two to nine. The corresponding value ranges are automatically calculated and assigned to each shade. However, you need to assign the colors to the segments yourself.

<a id="usage-recommended-colors-for-the-sequential-palette"></a>

### Recommended Colors for the Sequential Palette

![Recommended sequential value-based legend from two to nine items](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/chart-value-based-legend/media_1cc0db30a8d045b91abc29e09866fa2a0ff794291.png?width=750&format=png&optimize=medium)

*Recommended sequential value-based legend from two to nine items*

\<div\> \<div\>\</div\> \<div\>Color Name\</div\> \</div\> \<div\> \<div\>\<strong\>2 values\</strong\>\</div\> \<div\>sapUiChartPaletteSequentialHue1Light2\</div\> \</div\> \<div\> \<div\>\</div\> \<div\>sapUiChartPaletteSequentialHue1\</div\> \</div\> \<div\> \<div\>\<strong\>3 values\</strong\>\</div\> \<div\>sapUiChartPaletteSequentialHue1Light2\</div\> \</div\> \<div\> \<div\>\</div\> \<div\>sapUiChartPaletteSequentialHue1\</div\> \</div\> \<div\> \<div\>\</div\> \<div\>sapUiChartPaletteSequentialHue1Dark2\</div\> \</div\> \<div\> \<div\>\<strong\>4 values\</strong\>\</div\> \<div\>sapUiChartPaletteSequentialHue1Light2\</div\> \</div\> \<div\> \<div\>\</div\> \<div\>sapUiChartPaletteSequentialHue1Light1\</div\> \</div\> \<div\> \<div\>\</div\> \<div\>sapUiChartPaletteSequentialHue1\</div\> \</div\> \<div\> \<div\>\</div\> \<div\>sapUiChartPaletteSequentialHue1Dark1\</div\> \</div\> \<div\> \<div\>\<strong\>5 values\</strong\>\</div\> \<div\>sapUiChartPaletteSequentialHue1Light2\</div\> \</div\> \<div\> \<div\>\</div\> \<div\>sapUiChartPaletteSequentialHue1Light1\</div\> \</div\> \<div\> \<div\>\</div\> \<div\>sapUiChartPaletteSequentialHue1\</div\> \</div\> \<div\> \<div\>\</div\> \<div\>sapUiChartPaletteSequentialHue1Dark1\</div\> \</div\> \<div\> \<div\>\</div\> \<div\>sapUiChartPaletteSequentialHue1Dark2\</div\> \</div\> \<div\> \<div\>\<strong\>6 values\</strong\>\</div\> \<div\>sapUiChartPaletteSequentialHue1Light3\</div\> \</div\> \<div\> \<div\>\</div\> \<div\>sapUiChartPaletteSequentialHue1Light2\</div\> \</div\> \<div\> \<div\>\</div\> \<div\>sapUiChartPaletteSequentialHue1Light1\</div\> \</div\> \<div\> \<div\>\</div\> \<div\>sapUiChartPaletteSequentialHue1\</div\> \</div\> \<div\> \<div\>\</div\> \<div\>sapUiChartPaletteSequentialHue1Dark1\</div\> \</div\> \<div\> \<div\>\</div\> \<div\>sapUiChartPaletteSequentialHue1Dark2\</div\> \</div\> \<div\> \<div\>\<strong\>7 values\</strong\>\</div\> \<div\>sapUiChartPaletteSequentialHue1Light2\</div\> \</div\> \<div\> \<div\>\</div\> \<div\>sapUiChartPaletteSequentialHue1Light1\</div\> \</div\> \<div\> \<div\>\</div\> \<div\>sapUiChartPaletteSequentialHue1\</div\> \</div\> \<div\> \<div\>\</div\> \<div\>sapUiChartPaletteSequentialHue1Dark1\</div\> \</div\> \<div\> \<div\>\</div\> \<div\>sapUiChartPaletteSequentialHue2Light2\</div\> \</div\> \<div\> \<div\>\</div\> \<div\>sapUiChartPaletteSequentialHue2Light1\</div\> \</div\> \<div\> \<div\>\</div\> \<div\>sapUiChartPaletteSequentialHue2\</div\> \</div\> \<div\> \<div\>\<strong\>8 values\</strong\>\</div\> \<div\>sapUiChartPaletteSequentialHue1Light2\</div\> \</div\> \<div\> \<div\>\</div\> \<div\>sapUiChartPaletteSequentialHue1Light1\</div\> \</div\> \<div\> \<div\>\</div\> \<div\>sapUiChartPaletteSequentialHue1\</div\> \</div\> \<div\> \<div\>\</div\> \<div\>sapUiChartPaletteSequentialHue1Dark1\</div\> \</div\> \<div\> \<div\>\</div\> \<div\>sapUiChartPaletteSequentialHue2Light2\</div\> \</div\> \<div\> \<div\>\</div\> \<div\>sapUiChartPaletteSequentialHue2Light1\</div\> \</div\> \<div\> \<div\>\</div\> \<div\>sapUiChartPaletteSequentialHue2\</div\> \</div\> \<div\> \<div\>\</div\> \<div\>sapUiChartPaletteSequentialHue2Dark1\</div\> \</div\> \<div\> \<div\>\<strong\>9 values\</strong\>\</div\> \<div\>sapUiChartPaletteSequentialHue1Light2\</div\> \</div\> \<div\> \<div\>\</div\> \<div\>sapUiChartPaletteSequentialHue1Light1\</div\> \</div\> \<div\> \<div\>\</div\> \<div\>sapUiChartPaletteSequentialHue1\</div\> \</div\> \<div\> \<div\>\</div\> \<div\>sapUiChartPaletteSequentialHue1Dark1\</div\> \</div\> \<div\> \<div\>\</div\> \<div\>sapUiChartPaletteSequentialHue1Dark2\</div\> \</div\> \<div\> \<div\>\</div\> \<div\>sapUiChartPaletteSequentialHue2Light2\</div\> \</div\> \<div\> \<div\>\</div\> \<div\>sapUiChartPaletteSequentialHue2Light1\</div\> \</div\> \<div\> \<div\>\</div\> \<div\>sapUiChartPaletteSequentialHue2\</div\> \</div\> \<div\> \<div\>\</div\> \<div\>sapUiChartPaletteSequentialHue2Dark1\</div\> \</div\>

![Example of a heatmap with an 5-segment sequential value-based legend](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/chart-value-based-legend/media_1115e76d7716d4457755a0163b2f728c6448b6c71.png?width=750&format=png&optimize=medium)

*Example of a heatmap with an 5-segment sequential value-based legend*

When you use the sequential color palette, you can also change the recommended hue illustrated above (still based on the SAP Fiori chart color palette). If you do so, follow this example for the choice of shades.

<a id="usage-recommended-colors-for-the-semantic-palette"></a>

### Recommended Colors for the Semantic Palette

![Recommended semantic value-based legend from two to nine items](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/chart-value-based-legend/media_13833b6c50a7b3f902f64d18ac534dbc22f825b85.png?width=750&format=png&optimize=medium)

*Recommended semantic value-based legend from two to nine items*

\<div\> \<div\>\</div\> \<div\>Color Name\</div\> \</div\> \<div\> \<div\>\<strong\>2 values\</strong\>\</div\> \<div\>sapUiChartPaletteSemanticGoodLight2\</div\> \</div\> \<div\> \<div\>\</div\> \<div\>sapUiChartPaletteSemanticGood\</div\> \</div\> \<div\> \<div\>\<strong\>3 values\</strong\>\</div\> \<div\>sapUiChartPaletteSemanticGoodLight2\</div\> \</div\> \<div\> \<div\>\</div\> \<div\>sapUiChartPaletteSemanticGood\</div\> \</div\> \<div\> \<div\>\</div\> \<div\>sapUiChartPaletteSemanticGoodDark2\</div\> \</div\> \<div\> \<div\>\<strong\>4 values\</strong\>\</div\> \<div\>sapUiChartPaletteSemanticGoodLight2\</div\> \</div\> \<div\> \<div\>\</div\> \<div\>sapUiChartPaletteSemanticGood1Light1\</div\> \</div\> \<div\> \<div\>\</div\> \<div\>sapUiChartPaletteSemanticGood\</div\> \</div\> \<div\> \<div\>\</div\> \<div\>sapUiChartPaletteSemanticGoodDark1\</div\> \</div\> \<div\> \<div\>\<strong\>5 values\</strong\>\</div\> \<div\>sapUiChartPaletteSemanticGoodLight2\</div\> \</div\> \<div\> \<div\>\</div\> \<div\>sapUiChartPaletteSemanticGoodLight1\</div\> \</div\> \<div\> \<div\>\</div\> \<div\>sapUiChartPaletteSemanticGood\</div\> \</div\> \<div\> \<div\>\</div\> \<div\>sapUiChartPaletteSemanticGoodDark1\</div\> \</div\> \<div\> \<div\>\</div\> \<div\>sapUiChartPaletteSemanticGoodDark2\</div\> \</div\> \<div\> \<div\>\<strong\>6 values\</strong\>\</div\> \<div\>sapUiChartPaletteSemanticGoodLight3\</div\> \</div\> \<div\> \<div\>\</div\> \<div\>sapUiChartPaletteSemanticGoodLight2\</div\> \</div\> \<div\> \<div\>\</div\> \<div\>sapUiChartPaletteSemanticGoodLight1\</div\> \</div\> \<div\> \<div\>\</div\> \<div\>sapUiChartPaletteSemanticGood\</div\> \</div\> \<div\> \<div\>\</div\> \<div\>sapUiChartPaletteSemanticGoodDark1\</div\> \</div\> \<div\> \<div\>\</div\> \<div\>sapUiChartPaletteSemanticGoodDark2\</div\> \</div\> \<div\> \<div\>\<strong\>7 values\</strong\>\</div\> \<div\>sapUiChartPaletteSemanticGoodLight2\</div\> \</div\> \<div\> \<div\>\</div\> \<div\>sapUiChartPaletteSemanticGoodLight1\</div\> \</div\> \<div\> \<div\>\</div\> \<div\>sapUiChartPaletteSemanticGoodHue1\</div\> \</div\> \<div\> \<div\>\</div\> \<div\>sapUiChartPaletteSemanticGoodDark1\</div\> \</div\> \<div\> \<div\>\</div\> \<div\>sapUiChartPaletteSemanticBadLight2\</div\> \</div\> \<div\> \<div\>\</div\> \<div\>sapUiChartPaletteSemanticBadLight1\</div\> \</div\> \<div\> \<div\>\</div\> \<div\>sapUiChartPaletteSemanticBad\</div\> \</div\> \<div\> \<div\>\<strong\>8 values\</strong\>\</div\> \<div\>sapUiChartPaletteSemanticGoodLight2\</div\> \</div\> \<div\> \<div\>\</div\> \<div\>sapUiChartPaletteSemanticGoodLight1\</div\> \</div\> \<div\> \<div\>\</div\> \<div\>sapUiChartPaletteSemanticGood\</div\> \</div\> \<div\> \<div\>\</div\> \<div\>sapUiChartPaletteSemanticGoodDark1\</div\> \</div\> \<div\> \<div\>\</div\> \<div\>sapUiChartPaletteSemanticBadLight2\</div\> \</div\> \<div\> \<div\>\</div\> \<div\>sapUiChartPaletteSemanticBadLight1\</div\> \</div\> \<div\> \<div\>\</div\> \<div\>sapUiChartPaletteSemanticBad\</div\> \</div\> \<div\> \<div\>\</div\> \<div\>sapUiChartPaletteSemanticBadDark1\</div\> \</div\> \<div\> \<div\>\<strong\>9 values\</strong\>\</div\> \<div\>sapUiChartPaletteSemanticGoodLight2\</div\> \</div\> \<div\> \<div\>\</div\> \<div\>sapUiChartPaletteSemanticGoodLight1\</div\> \</div\> \<div\> \<div\>\</div\> \<div\>sapUiChartPaletteSemanticGood\</div\> \</div\> \<div\> \<div\>\</div\> \<div\>sapUiChartPaletteSemanticGoodDark1\</div\> \</div\> \<div\> \<div\>\</div\> \<div\>sapUiChartPaletteSemanticGoodDark2\</div\> \</div\> \<div\> \<div\>\</div\> \<div\>sapUiChartPaletteSemanticBadLight2\</div\> \</div\> \<div\> \<div\>\</div\> \<div\>sapUiChartPaletteSemanticBadLight1\</div\> \</div\> \<div\> \<div\>\</div\> \<div\>sapUiChartPaletteSemanticBad\</div\> \</div\> \<div\> \<div\>\</div\> \<div\>sapUiChartPaletteSemanticBadDark1\</div\> \</div\>

![Example of a heatmap with an 5-segment semantic value-based legend](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/chart-value-based-legend/media_1e9440d9781dff9a40d2025759fb4d2bbd642213c.png?width=750&format=png&optimize=medium)

*Example of a heatmap with an 5-segment semantic value-based legend*

<a id="usage-range"></a>

### Range

Finally, you can manually set the range for each segment. Note that for a given segment number, “segment number \+ 1” values are needed (example: \[0,8,9,10,11,20\] for five segments).

If the overall range being defined is different from the real data range, the “\>” and “\<” signs are displayed in the legend.

<a id="usage-resources"></a>

## Resources

Want to dive deeper? Follow the links below to find out more about related controls, the SAPUI5 implementation, and the visual design.

<a id="usage-elements-and-controls-1"></a>

#### Elements and Controls

- [Chart](../../../../ui-elements/chart.md#page-top) (guidelines)

<!-- SAP Fiori tabs: /design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/chart-value-based-legend/usage -->

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/chart-value-based-legend": {"": "page-top", "chart--value-based-legend": "page-top", "usage": "tab-usage", "intro": "usage-intro", "layout-and-responsiveness": "usage-layout-and-responsiveness", "behavior": "usage-behavior", "customization": "usage-customization", "number-of-segments": "usage-number-of-segments", "recommended-colors-for-the-sequential-palette": "usage-recommended-colors-for-the-sequential-palette", "recommended-colors-for-the-semantic-palette": "usage-recommended-colors-for-the-semantic-palette", "range": "usage-range", "resources": "usage-resources", "elements-and-controls-1": "usage-elements-and-controls-1"}, "/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/chart-value-based-legend/usage": {"": "tab-usage", "intro": "usage-intro", "layout-and-responsiveness": "usage-layout-and-responsiveness", "behavior": "usage-behavior", "customization": "usage-customization", "number-of-segments": "usage-number-of-segments", "recommended-colors-for-the-sequential-palette": "usage-recommended-colors-for-the-sequential-palette", "recommended-colors-for-the-semantic-palette": "usage-recommended-colors-for-the-semantic-palette", "range": "usage-range", "resources": "usage-resources", "elements-and-controls-1": "usage-elements-and-controls-1"}} -->
