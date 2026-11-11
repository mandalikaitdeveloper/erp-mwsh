# Generic Tag

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/generic-tag)

The generic tag control displays complementary information that relates to the current page, such as key performance indicators (KPI) and situations.

<a id="page-sapmgenerictag"></a>

#### sap.m.GenericTag

<a id="tab-usage"></a>

[Sumber Usage](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/generic-tag/usage)

<a id="usage-intro"></a>

## Intro

The generic tag control displays complementary information, such as key performance indicators (KPIs) or status details, offering additional context without requiring users to leave the current page.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/generic-tag/media_1440a090182e73adf56f02fa48ed627a89993fa9c.png?width=750&format=png&optimize=medium)

*Generic tag*

<a id="usage-when-to-use"></a>

## When to Use

**Do**

Use the generic tag:

- To display complementary information for an object, such as a KPI.
- In the [dynamic page header](../page-types/page-layouts/dynamic-page-layout.md#usage-header-title) or in the [header area of an object page](../page-types/floorplans/object-page.md), following the title.

**Don't**

Do not use the generic tag:

- For decorative purposes.
- For navigation.

<a id="usage-anatomy"></a>

## Anatomy

The generic tag consists of:

1. **Container:** The layout container of the control. Carries all interaction states.
2. **Status indicator / Criticality indicator (mandatory):** The indicator displays the status/criticality of the tag. Only use it with the available [semantic colors](../foundations/visual/colors/colors.md#page-semantic-colors).
3. **Title (mandatory):** Always use a meaningful title. Keep it simple and try to use no more than 3 words.
4. **Value and unit of measure (optional):** The value represents the numeric (key) attribute and its unit. The value has a semantic color, and the unit inherits the color from the value. The color of the value must be the same as the color of the status indicator. For more information, see [Object Number](object-display-elements.md#usage-object-number).
5. **Message icon (optional):** The message icon can help visualize the status/criticality of the tag. The color of the icon is always the same as the color of the status indicator. Always [use the correct message icon](message-box.md) for the respective status/criticality.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/generic-tag/media_1fd1543d68a7e868c457d801258fc2e2737baa7ad.png?width=750&format=png&optimize=medium)

*Anatomy of the generic tag*

<a id="usage-types"></a>

## Types

Generic tag introduces 5 color types (regular state), as follows:\
\
A. **Information:** Signals neutral status or context, such as general details or KPIs, without implying errors or warnings.\
B. **Positive:** Indicates a favorable or successful status, such as meeting a target or achieving a goal.\
C. **Critical:** Highlights a warning that requires attention but is not necessarily an error.\
D. **Negative:** Indicates an error, failure, or undesirable status that needs correction.\
E. **None**: Uses the default style with no semantic color applied.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/generic-tag/media_17108d62bcb5831fbb835f67fcf466f0b509437b7.png?width=750&format=png&optimize=medium)

*Generic tag types (regular state)*

<a id="usage-behavior-and-interaction"></a>

## Behavior and Interaction

The generic tag has a press event. Use this event only to open a [popover](popover.md#page-top) or [analytical card](analytical-card.md#page-top) containing relevant information, using the progressive disclosure technique.

The generic tag introduces 3 states in all its types, as follows:

A. **Regular:** Default appearance of the tag with no user interaction.\
B. **Hover:** The background slightly highlights when the user hovers over the tag.\
C. **Active:** The tag is pressed or clicked, showing a stronger border.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/generic-tag/media_115e285422196c866a0a14c6fe570d4070ba5d3c5.png?width=750&format=png&optimize=medium)

*Generic tag in value states*

<a id="usage-responsiveness"></a>

## Responsiveness

The generic tag itself is not responsive. To enable responsiveness, use the [overflow toolbar](toolbar-overview.md#usage-overflow-generic).

<a id="usage-localization"></a>

## Localization

The generic tag control supports both left-to-right (LTR) and right-to-left (RTL) languages, automatically adjusting its layout to match the reading direction.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/generic-tag/media_19b6dbab40b5b84db5e7e639a41f4a0d50650441b.png?width=750&format=png&optimize=medium)

Generic tag in a left-to-right (LTR) mode

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/generic-tag/media_1e1e32e392ab7332aa20a75b30b65bf58fbd219b7.png?width=750&format=png&optimize=medium)

Generic tag in a right-to-left (RTL) mode

<a id="usage-related-links"></a>

## Related Links

<a id="usage-elements-and-controls-1"></a>

#### Elements and Controls

- [Semantic Colors](../foundations/visual/colors/colors.md#page-semantic-colors) (guidelines)
- [Object Number](object-display-elements.md) (guidelines)
- [Analytical Card](analytical-card.md#page-top) (guidelines)
- [Overflow Toolbar](toolbar-overview.md#usage-overflow-generic) (guidelines)

<a id="usage-implementation-1"></a>

#### Implementation

- [Generic Tag](https://ui5.sap.com/#/entity/sap.m.GenericTag) (SAPUI5 samples)

<!-- SAP Fiori tabs: /design-system/fiori-design-web/v1-154/ui-elements/generic-tag/usage -->

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/ui-elements/generic-tag": {"": "page-top", "generic-tag": "page-top", "sapmgenerictag": "page-sapmgenerictag", "usage": "tab-usage", "intro": "usage-intro", "when-to-use": "usage-when-to-use", "anatomy": "usage-anatomy", "types": "usage-types", "behavior-and-interaction": "usage-behavior-and-interaction", "responsiveness": "usage-responsiveness", "localization": "usage-localization", "related-links": "usage-related-links", "elements-and-controls-1": "usage-elements-and-controls-1", "implementation-1": "usage-implementation-1"}, "/design-system/fiori-design-web/v1-154/ui-elements/generic-tag/usage": {"": "tab-usage", "intro": "usage-intro", "when-to-use": "usage-when-to-use", "anatomy": "usage-anatomy", "types": "usage-types", "behavior-and-interaction": "usage-behavior-and-interaction", "responsiveness": "usage-responsiveness", "localization": "usage-localization", "related-links": "usage-related-links", "elements-and-controls-1": "usage-elements-and-controls-1", "implementation-1": "usage-implementation-1"}} -->
