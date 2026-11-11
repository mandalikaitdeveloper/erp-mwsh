# Rating Indicator

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/rating-indicator-web-component)

The rating indicator can be used to rate content or to indicate a rating.

<a id="page-ui5-rating-indicator"></a>

#### ui5-rating-indicator

## Usage

<a id="tab-usage"></a>

[Sumber Usage](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/rating-indicator-web-component/usage)

<a id="usage-intro"></a>

### Intro

The rating indicator can be used to rate content or to indicate a rating. It enables users to rate an item on a numeric scale. The most popular scale is 1 (lowest) to 5 (highest).

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/rating-indicator-web-component/media_140e678084c6e75ea2a1697020d05df22d86a805c.png?width=750&format=png&optimize=medium)

*Rating Indicator*

<a id="usage-when-to-use"></a>

### When to Use

Do

Use the rating indicator:

- If you want to collect user feedback in the form of star ratings (for example, for user satisfaction surveys or product reviews).
- If you need a visually appealing way to showcase the popularity or quality of items, products, or content.

Don't

Don’t use the rating indicator:

- If the content you’re presenting doesn’t lend itself to user ratings (for example, legal documents, terms of service, or non-interactive content). In such cases, using a rating indicator doesn’t add value.
- If adding a rating indicator introduces unnecessary complexity to your UI, especially when you don’t anticipate much user interaction.

<a id="usage-anatomy"></a>

### Anatomy

1. **Selected icon**: Indicates the rating. At least one element must be selected.
2. **Icon not selected**: Indicates non-active rating states.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/rating-indicator-web-component/media_16e423e6a9b2f994396765e0f79127ff28bbcda76.png?width=750&format=png&optimize=medium)

*Anatomy of a rating indicator*

<a id="usage-types"></a>

### Types

<a id="usage-required"></a>

#### Required

You can require users to enter a rating. If you use this option, we recommend using a [label](label-web-component.md#page-top) together with the rating indicator to indicate that the rating is mandatory.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/rating-indicator-web-component/media_184dd38e4ddba5829614fc8d664e31b437eec8116.png?width=750&format=png&optimize=medium)

*Rating indicator with “required” label*

<a id="usage-number-of-symbols"></a>

#### Number of Symbols

You can specify the number of rating symbols (property: max). We recommend using a maximum of 7 symbols, though 5 symbols are preferred.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/rating-indicator-web-component/media_1d78028c90871a49f1404aff4749b7e17991f0c9b.png?width=750&format=png&optimize=medium)

*Examples: Rating indicators with 4, 5, and 7 symbols*

<a id="usage-behavior-and-interaction"></a>

### Behavior and Interaction

The behavior and interaction depends on the control state:

- In the **enabled** state, users can enter a rating.
- In the **disabled** state, the component is non-interactive.
- The **read-only** state provides visual feedback upon user interaction. In this state, you can use a half star to show average ratings.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/rating-indicator-web-component/media_11ced51adacf7ab2bf72e5a56b7b7212581b05bc8.png?width=750&format=png&optimize=medium)

*Rating indicator states (from top to bottom: enabled, read-only, disabled, read-only with half-star)*

<a id="usage-responsive-behavior"></a>

### Responsive Behavior

The rating indicator runs on all form factors and therefore works on all devices.

<a id="usage-related-links"></a>

### Related Links

<a id="usage-components-1"></a>

##### Components

- [Label](label-web-component.md#page-top)

<a id="usage-implementation-1"></a>

##### Implementation

- [Rating Indicator](https://sap.github.io/ui5-webcomponents/components/RatingIndicator/)\
  (UI5 Web Components documentation)

## Style

<a id="tab-style"></a>

[Sumber Style](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/rating-indicator-web-component/style)

<a id="style-accessing-the-component-in-the-sap-web-ui-kit"></a>

### Accessing the component in the SAP Web UI Kit

The SAP Web UI Kit represents the visual appearance of the component. Design characteristics such as color, metrics and general states can be directly inspected. All the variants of the component can be turned on and off when used in a design file via the property list on the right side of the canvas.

[https://www.figma.com/proto/sJJYBiIu2FVY2MFYmvM1Gx/%CD%8F?page-id\=457%3A20985\&node-id\=457-22669\&viewport\=25%2C124%2C0.85\&t\=Utt2gnFPAbBLCu8L-1\&scaling\=scale-down-width\&content-scaling\=fixed](https://www.figma.com/proto/sJJYBiIu2FVY2MFYmvM1Gx/%CD%8F?page-id=457%3A20985&node-id=457-22669&viewport=25%2C124%2C0.85&t=Utt2gnFPAbBLCu8L-1&scaling=scale-down-width&content-scaling=fixed)

<a id="style-related-links"></a>

### Related Links

[Design Language Basics](../foundations/visual/look-feel-and-wording.md#page-top)

Check the Visual Foundations section for design language essentials.

<!-- SAP Fiori tabs: /design-system/fiori-design-web/v1-154/ui-elements/rating-indicator-web-component/usage /design-system/fiori-design-web/v1-154/ui-elements/rating-indicator-web-component/style -->

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/ui-elements/rating-indicator-web-component": {"": "page-top", "rating-indicator": "page-top", "ui5-rating-indicator": "page-ui5-rating-indicator", "usage": "tab-usage", "intro": "usage-intro", "when-to-use": "usage-when-to-use", "anatomy": "usage-anatomy", "types": "usage-types", "required": "usage-required", "number-of-symbols": "usage-number-of-symbols", "behavior-and-interaction": "usage-behavior-and-interaction", "responsive-behavior": "usage-responsive-behavior", "related-links": "usage-related-links", "components-1": "usage-components-1", "implementation-1": "usage-implementation-1", "style": "tab-style", "accessing-the-component-in-the-sap-web-ui-kit": "style-accessing-the-component-in-the-sap-web-ui-kit"}, "/design-system/fiori-design-web/v1-154/ui-elements/rating-indicator-web-component/usage": {"": "tab-usage", "intro": "usage-intro", "when-to-use": "usage-when-to-use", "anatomy": "usage-anatomy", "types": "usage-types", "required": "usage-required", "number-of-symbols": "usage-number-of-symbols", "behavior-and-interaction": "usage-behavior-and-interaction", "responsive-behavior": "usage-responsive-behavior", "related-links": "usage-related-links", "components-1": "usage-components-1", "implementation-1": "usage-implementation-1"}, "/design-system/fiori-design-web/v1-154/ui-elements/rating-indicator-web-component/style": {"": "tab-style", "accessing-the-component-in-the-sap-web-ui-kit": "style-accessing-the-component-in-the-sap-web-ui-kit", "related-links": "style-related-links"}} -->
