# Bullet Chart

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/bullet-chart)

The bullet chart is used to compare primary and secondary (comparison) values.

<a id="tab-usage"></a>

[Sumber Usage](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/bullet-chart/usage)

<a id="usage-intro"></a>

## Intro

The bullet chart is used to compare primary and secondary (comparison) values.

<a id="usage-encoded-values"></a>

## Encoded Values

<a id="usage-primary-values"></a>

#### Primary Values

Frequently used for actual values, primary values can also be used for any type of value that you want to compare to the secondary/comparison value.

<a id="usage-secondarycomparison-values"></a>

#### Secondary/Comparison Values

Frequently used for target and plan values, comparison values can also be used to compare the primary value with any other value. There are use cases where the comparison value is used to express a forecast, a competitor, or a specific year.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/bullet-chart/media_1dd7215ee201a4115b41b6fdf27261cefe4b21765.png?width=750&format=png&optimize=medium)

<a id="usage-additional-values"></a>

#### Additional Values

The bullet chart can also express an additional value so long as it’s directly related to the primary value.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/bullet-chart/media_129fea46029c324f291756d2346cce5a0d2a76972.png?width=750&format=png&optimize=medium)

<a id="usage-orientation"></a>

## Orientation

The bullet chart can be orientated horizontally or vertically. It’s best to orientate it vertically for time series.

![Horizontal bullet chart](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/bullet-chart/media_154c19691936102b9f3d1205b85b7001a20d872b8.png?width=750&format=png&optimize=medium)

*Horizontal bullet chart*

![Vertical bullet chart](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/bullet-chart/media_1d157d241b4da5133d418456694170515cba19299.png?width=750&format=png&optimize=medium)

*Vertical bullet chart*

<a id="usage-color-palette"></a>

## Color Palette

If nothing is customised, the bullet chart will automatically use colors from the [qualitative palette](../foundations/best-practices/ui-elements/charts-vizframe/color-palettes.md#usage-qualitative-palette).

However, it is also possible to customize the colors (for example, if you want to differentiate between categories). For more information, check out the article on [bullet chart colors](../foundations/best-practices/ui-elements/charts-vizframe/colors-for-primary-bar-only.md#page-top).

![SAP Fiori chart palettes](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/bullet-chart/media_11931feef7fb1e4d8c4966569f5eaf866ba25f5cf.png?width=750&format=png&optimize=medium)

*SAP Fiori chart palettes*

<a id="usage-selection-and-popover"></a>

## Selection and Popover

Unlike other charts, when the user clicks on a bullet, all the associated values are displayed in the [popover](../foundations/best-practices/ui-elements/charts-vizframe/pop-over.md#page-top) – primary value, comparison value along with additional value, projected value, and qualitative ranges (if used). The popover can also be customized to display other information and actions if you wish.

![Popover](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/bullet-chart/media_12daa268d3ecdb2789c79f3de2213a20e55ce3ef8.png?width=750&format=png&optimize=medium)

*Popover*

<a id="usage-legend"></a>

## Legend

As with all other charts, when you customize the colors, the text of each legend item must also be manually maintained because the chart component cannot guess the meaning of each color.

For more information, see [legend](../foundations/best-practices/ui-elements/charts-vizframe/legend.md#page-top).

![Legend](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/bullet-chart/media_18fbccc3d0dbe1e61ead6975289b618782e538e3d.png?width=750&format=png&optimize=medium)

*Legend*

<a id="usage-negative-values"></a>

## Negative Values

The horizontal and the vertical bullet charts can support negative values. Negative values can be applied to both the primary and the secondary (comparison) values.

![Horizontal bullet chart with negative values](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/bullet-chart/media_1845287b185fa013cb4755c0f20379f93bba29a95.png?width=750&format=png&optimize=medium)

*Horizontal bullet chart with negative values*

<a id="usage-related-links"></a>

## Related Links

<a id="usage-elements-and-controls"></a>

#### Elements and Controls

- [Chart](chart.md#page-top) (guidelines)
- [Bullet Chart – Color Use for Primary Values](../foundations/best-practices/ui-elements/charts-vizframe/colors-for-primary-bar-only.md#page-top) (guidelines)

<a id="usage-implementation"></a>

#### Implementation

- [Vertical Bullet Chart](https://ui5.sap.com/#/sample/sap.viz.sample.VerticalBullet/preview) (SAPUI5 samples)
- [Horizontal Bullet Chart](https://ui5.sap.com/#/sample/sap.viz.sample.Bullet/preview) (SAPUI5 samples)
- [Bullet Chart with Negative Values](https://ui5.sap.com/#/sample/sap.viz.sample.NegativeValues/preview) (SAPUI5 samples)
- [Popover](https://ui5.sap.com/#/sample/sap.viz.sample.CustomPopover/preview) (SAPUI5 samples)

<!-- SAP Fiori tabs: /design-system/fiori-design-web/v1-154/ui-elements/bullet-chart/usage -->

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/ui-elements/bullet-chart": {"": "page-top", "bullet-chart": "page-top", "usage": "tab-usage", "intro": "usage-intro", "encoded-values": "usage-encoded-values", "primary-values": "usage-primary-values", "secondarycomparison-values": "usage-secondarycomparison-values", "additional-values": "usage-additional-values", "orientation": "usage-orientation", "color-palette": "usage-color-palette", "selection-and-popover": "usage-selection-and-popover", "legend": "usage-legend", "negative-values": "usage-negative-values", "related-links": "usage-related-links", "elements-and-controls": "usage-elements-and-controls", "implementation": "usage-implementation"}, "/design-system/fiori-design-web/v1-154/ui-elements/bullet-chart/usage": {"": "tab-usage", "intro": "usage-intro", "encoded-values": "usage-encoded-values", "primary-values": "usage-primary-values", "secondarycomparison-values": "usage-secondarycomparison-values", "additional-values": "usage-additional-values", "orientation": "usage-orientation", "color-palette": "usage-color-palette", "selection-and-popover": "usage-selection-and-popover", "legend": "usage-legend", "negative-values": "usage-negative-values", "related-links": "usage-related-links", "elements-and-controls": "usage-elements-and-controls", "implementation": "usage-implementation"}} -->
