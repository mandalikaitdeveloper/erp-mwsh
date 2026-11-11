# Status Indicator

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/status-indicator)

The status indicator uses a filled shape to visualize a single value.

<a id="page-sapsuiteuicommonsstatusindicator"></a>

#### sap.suite.ui.commons.StatusIndicator

<a id="tab-usage"></a>

[Sumber Usage](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/status-indicator/usage)

<a id="usage-intro"></a>

## Intro

The status indicator uses a filled shape to visualize a single value. Unlike the progress indicator or the radial micro chart, the indicator provides the user with a meaningful association through its use of icons. You can embed the status indicator in other controls.

![Selection of status indicators](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/status-indicator/media_1204bd3d1e927fceef6f0f4c80ec470ebbd23a39d.png?width=750&format=png&optimize=medium)

*Selection of status indicators*

<a id="usage-usage"></a>

## Usage

<a id="usage-use-the-status-indicator-if"></a>

### Use the status indicator if:

- You need to display a single value with an icon that describes its context.
- You need to display a single value that can be updated in real time without reloading the page.

<a id="usage-do-not-use-the-status-indicator-if"></a>

### Do not use the status indicator if:

- You need to display a single value within a table. Use the [progress indicator](progress-indicator.md#page-top) or [radial micro chart](radial-micro-chart.md#page-top) instead.
- You need to show a rating. Use the [rating indicator](rating-indicator.md#page-top) instead.
- The status indicator does not provide the user with any meaningful information and would be for decoration only.

<a id="usage-responsiveness"></a>

## Responsiveness

The status indicator provides four different sizes: small (size S), medium (size M), large (size L), and extra-large (size XL).

For the small size, the partial fill is replaced by a fully-filled shape that can only indicate the semantic per threshold reached.

<a id="usage-predefined-sizes-of-the-status-indicator-s-m-l-xl"></a>

#### Predefined Sizes of the Status Indicator (S, M, L, XL)

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/status-indicator/media_15bc3422137adb9cf41537de64ffe446bfd6096a3.png?width=750&format=png&optimize=medium)

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/status-indicator/media_1f735b2873558ee1b6cfce1f49dafdcaebecd30b6.png?width=750&format=png&optimize=medium)

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/status-indicator/media_14b60dd8c7c12aa9d5822ef019eb71ea6cb3610b5.png?width=750&format=png&optimize=medium)

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/status-indicator/media_168132515273f6d2884664b2c6252e5a67de8ab03.png?width=750&format=png&optimize=medium)

<a id="usage-layout"></a>

## Layout

A status indicator can consist of a scalable vector graphics (SVG) shape and additional information, such as a label. The status indicator can be configured as a shape only (default), or as a shape with a fixed label.

<a id="usage-shape-only"></a>

### Shape Only

By default, the status indicator consists of a single shape. We recommend using this type of status indicator when you need to display a fraction of a value, rather than a specific value.

![Status indicator \- Shape only](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/status-indicator/media_1dc209317f38d78d789c7637cd7390da57d89f6ef.png?width=750&format=png&optimize=medium)

*Status indicator \- Shape only*

<a id="usage-shape-with-a-fixed-label"></a>

### Shape with a Fixed Label

This type of status indicator includes not only a shape, but also a label that uses semantic colors defined for the the value thresholds of the status indicator. In addition, you can switch between different alignment options, such as left, right, top, or bottom. We recommended using this type of status indicator when the user needs to see the exact value.

![Status indicator \- Shape and label](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/status-indicator/media_150a198c50d5f9a272bcb263d79ab052e7c7e5080.png?width=750&format=png&optimize=medium)

*Status indicator \- Shape and label*

<a id="usage-types"></a>

## Types

<a id="usage-linear-fill"></a>

### Linear Fill

Most shapes can be filled linearly. You can set the shape to be filled from the left, right, top, or bottom, or define a specific angle for filling.

<a id="usage-status-indicator-with-linear-fill"></a>

#### Status indicator with linear fill

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/status-indicator/media_197db13d318675876a430bc76e759867ea33a2352.png?width=750&format=png&optimize=medium)

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/status-indicator/media_102e69815372e5e58ae1ced7c66508dcd375712a5.png?width=750&format=png&optimize=medium)

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/status-indicator/media_1555e0e82e3584e33296506dd117507c750f32a1f.png?width=750&format=png&optimize=medium)

<a id="usage-circular-fill"></a>

### Circular Fill

For round shapes, you can use the circular fill.

<a id="usage-status-indicator-with-circular-fill"></a>

#### Status indicator with circular fill

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/status-indicator/media_191864d402a17664f168bbf7c9de3e202f3eecd4e.png?width=750&format=png&optimize=medium)

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/status-indicator/media_19786133a33b3fcde7fb692d31be3069581ae88d1.png?width=750&format=png&optimize=medium)

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/status-indicator/media_10f0dc198510eddbf5f9d7adb97a6b34cd4f52897.png?width=750&format=png&optimize=medium)

<a id="usage-filling-sequence"></a>

### Filling Sequence

The sequential fill option is useful when the shape consists of multiple parts. You can fill the parts sequentially one by one, or set your own filling order.

<a id="usage-status-indicator-with-filling-sequence"></a>

#### Status indicator with filling sequence

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/status-indicator/media_19dd353350f8def85f4e9ed3f81371c8a105eb0d2.png?width=750&format=png&optimize=medium)

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/status-indicator/media_17cd7be61770a7b271d1d1f0ca7f9d7fdd8ced605.png?width=750&format=png&optimize=medium)

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/status-indicator/media_161926d52358428b67574c522de19081448267b0d.png?width=750&format=png&optimize=medium)

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/status-indicator/media_1441c0fbb827b8181193e457a6fce4a4182d0bd17.png?width=750&format=png&optimize=medium)

<a id="usage-grouping"></a>

### Grouping

You can group several shapes together and decide how the filling should be orchestrated among the shapes in this group.

![Status indicator grouping](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/status-indicator/media_12904eb296a9b31c7e7f80e9127167bc276c662ca.png?width=750&format=png&optimize=medium)

*Status indicator grouping*

<a id="usage-thresholds"></a>

### Thresholds

You can set one or more thresholds for each status indicator and assign a color to each threshold. The color changes when a threshold has been exceeded. Only use thresholds and semantic colors if they are meaningful to the user. Do not use them for decoration.

![Status indicator tresholds](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/status-indicator/media_1679bb1c0b7787cbdea4716babd8f764f328fce90.png?width=750&format=png&optimize=medium)

*Status indicator tresholds*

<a id="usage-behavior-and-interaction"></a>

## Behavior and Interaction

You can define a click event for the status indicator. If the status indicators are grouped, you can define a click event for each status indicator or for the entire group.

information

When setting a click event for a non-filled shape, we recommend using a darker background color to emphasize that the shape is clickable and not disabled.

<a id="usage-guidelines"></a>

## Guidelines

<a id="usage-shape-definition"></a>

### Shape Definition

You can [download the predefined shapes](https://www.sap.com/wp-content/uploads/sites/56/2018/07/status_indicator_shapes.zip) or create your own custom shapes. For more information on how to create custom shapes correctly, see the [API documentation](https://sapui5.hana.ondemand.com/#/api/sap.suite.ui.commons.statusindicator.CustomShape/controlProperties).

hint

Only circle, rectangle, and path tags are supported inside the SVG file.

<a id="usage-animation-duration"></a>

### Animation Duration

Shape animation follows the [motion design](../foundations/visual/motion-design.md#page-top) principles, with a maximum duration of 250 ms (small moves).

<a id="usage-examples"></a>

## Examples

![Status indicator in micro process flow](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/status-indicator/media_14fcd3e8a2f13c92e4e3672e8b23514e0c7367aef.png?width=750&format=png&optimize=medium)

*Status indicator in micro process flow*

![Status indicator in custom overview page card](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/status-indicator/media_170e3e200c1384539fe3add9daaea055e3d94afde.png?width=750&format=png&optimize=medium)

*Status indicator in custom overview page card*

![Status indicator in object page header](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/status-indicator/media_1a82b5156b7c47ebc290fb66cc91d821ae15db19f.png?width=750&format=png&optimize=medium)

*Status indicator in object page header*

![Status indicator in tiles](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/status-indicator/media_1ea5a0eb23073b32e2c7772f6237c2aaf304f4e24.png?width=750&format=png&optimize=medium)

*Status indicator in tiles*

<a id="usage-resources"></a>

## Resources

<a id="usage-elements-and-controls-1"></a>

#### Elements and Controls

- [Radial Micro Chart](radial-micro-chart.md#page-top) (guidelines)
- [Progress Indicator](progress-indicator.md#page-top) (guidelines)
- [Micro Process Flow](micro-process-flow.md#page-top) (guidelines)
- [Motion Design](../foundations/visual/motion-design.md#page-top) (guidelines)

<a id="usage-implementation-1"></a>

#### Implementation

- [Status Indicator](https://ui5.sap.com/#/entity/sap.suite.ui.commons.statusindicator.StatusIndicator) (SAPUI5 sample)
- [Status Indicator](https://ui5.sap.com/#/api/sap.suite.ui.commons.statusindicator.StatusIndicator) (SAPUI5 API reference)
- [Download Predefined Shapes](https://experience.sap.com/wp-content/uploads/sites/56/2018/07/status_indicator_shapes.zip)

<!-- SAP Fiori tabs: /design-system/fiori-design-web/v1-154/ui-elements/status-indicator/usage -->

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/ui-elements/status-indicator": {"": "page-top", "status-indicator": "page-top", "sapsuiteuicommonsstatusindicator": "page-sapsuiteuicommonsstatusindicator", "usage": "tab-usage", "intro": "usage-intro", "use-the-status-indicator-if": "usage-use-the-status-indicator-if", "do-not-use-the-status-indicator-if": "usage-do-not-use-the-status-indicator-if", "responsiveness": "usage-responsiveness", "predefined-sizes-of-the-status-indicator-s-m-l-xl": "usage-predefined-sizes-of-the-status-indicator-s-m-l-xl", "layout": "usage-layout", "shape-only": "usage-shape-only", "shape-with-a-fixed-label": "usage-shape-with-a-fixed-label", "types": "usage-types", "linear-fill": "usage-linear-fill", "status-indicator-with-linear-fill": "usage-status-indicator-with-linear-fill", "circular-fill": "usage-circular-fill", "status-indicator-with-circular-fill": "usage-status-indicator-with-circular-fill", "filling-sequence": "usage-filling-sequence", "status-indicator-with-filling-sequence": "usage-status-indicator-with-filling-sequence", "grouping": "usage-grouping", "thresholds": "usage-thresholds", "behavior-and-interaction": "usage-behavior-and-interaction", "guidelines": "usage-guidelines", "shape-definition": "usage-shape-definition", "animation-duration": "usage-animation-duration", "examples": "usage-examples", "resources": "usage-resources", "elements-and-controls-1": "usage-elements-and-controls-1", "implementation-1": "usage-implementation-1"}, "/design-system/fiori-design-web/v1-154/ui-elements/status-indicator/usage": {"": "tab-usage", "intro": "usage-intro", "usage": "usage-usage", "use-the-status-indicator-if": "usage-use-the-status-indicator-if", "do-not-use-the-status-indicator-if": "usage-do-not-use-the-status-indicator-if", "responsiveness": "usage-responsiveness", "predefined-sizes-of-the-status-indicator-s-m-l-xl": "usage-predefined-sizes-of-the-status-indicator-s-m-l-xl", "layout": "usage-layout", "shape-only": "usage-shape-only", "shape-with-a-fixed-label": "usage-shape-with-a-fixed-label", "types": "usage-types", "linear-fill": "usage-linear-fill", "status-indicator-with-linear-fill": "usage-status-indicator-with-linear-fill", "circular-fill": "usage-circular-fill", "status-indicator-with-circular-fill": "usage-status-indicator-with-circular-fill", "filling-sequence": "usage-filling-sequence", "status-indicator-with-filling-sequence": "usage-status-indicator-with-filling-sequence", "grouping": "usage-grouping", "thresholds": "usage-thresholds", "behavior-and-interaction": "usage-behavior-and-interaction", "guidelines": "usage-guidelines", "shape-definition": "usage-shape-definition", "animation-duration": "usage-animation-duration", "examples": "usage-examples", "resources": "usage-resources", "elements-and-controls-1": "usage-elements-and-controls-1", "implementation-1": "usage-implementation-1"}} -->
