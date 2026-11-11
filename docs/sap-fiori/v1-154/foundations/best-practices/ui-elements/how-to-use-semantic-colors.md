# Using Semantic and Industry-Specific Colors

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/how-to-use-semantic-colors)

<a id="page-intro"></a>

## Intro

You can use semantic colors and industry-specific colors to visualize the status or state of business data:

- [Semantic colors](../../visual/colors/morning-horizon.md#page-semantic-colors) denote standard value states (such as good, bad, or warning). Each color has the same basic meaning in all contexts.
- [Industry-specific colors](../../visual/colors/morning-horizon.md#page-indication-colors) reflect the color conventions in a line of business or industry. The meaning of each color depends on the business context.\
  In SAPUI5, industry-specific colors are called **indication colors.**

![Object status with industry-specific colors](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/media_1319c700fcb1f6fa576a4cce3d7477035e3ec7544.png?width=750&format=png&optimize=medium)

*Object status with industry-specific colors*

![Object status with semantic colors](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/media_1648fe52ce5aac158336a28e37e694d2591452b2f.png?width=750&format=png&optimize=medium)

*Object status with semantic colors*

Nearly all input controls support semantic colors, while industry-specific colors are only supported by a few UI elements.

For information about the color values for other themes, see [Belize Colors](../../visual/colors/colors.md#page-top) and [Quartz Light Colors](../../visual/colors/quartz-light-colors.md#page-top).

<a id="page-when-to-use"></a>

## When to Use

<a id="page-semantic-colors"></a>

### Semantic Colors

Use semantic colors if:

- You want to highlight an important status.
- You want to validate fields using [form field validation](../../../ui-elements/form-field-validation.md#page-top).
- Your app needs [message handling](../global-patterns/messaging/messaging.md#page-top).
- You want to use the [value states](../../interaction/states/interaction-foundations-value-states.md#page-top) for a control.

**Don’t** use semantic colors if:

- The color has no meaning and is used only for decoration.
- You want to use colors in an industry-specific context, where the meaning of the colors differs from the standard semantic meaning. Use the industry-specific colors instead.

<a id="page-industry-specific-colors"></a>

### Industry-Specific Colors

Use industry-specific colors if:

- You want to use a color based on industry conventions (for example, when the meaning of a color is defined in an industry standard).

**Don’t** use industry-specific colors if:

- The color has no meaning and is used only for decoration.
- No special industry color conventions apply. Use the standard semantic colors instead.

<a id="page-semantic-colors-1"></a>

## Semantic Colors

SAP Fiori has five semantic colors, which are associated with the following predefined value states:

- [Regular](how-to-use-semantic-colors.md#page-regular-neutral) (neutral)
- [Good](how-to-use-semantic-colors.md#page-good--positive) (positive)
- [Warning](how-to-use-semantic-colors.md#page-warning--critical) (critical)
- [Bad](how-to-use-semantic-colors.md#page-bad--error) (error)
- [Information](how-to-use-semantic-colors.md#page-information) (highlight)

![Semantic checkbox states](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/media_11e0911933826ce0a6766f4f13d6f9356acec17d4.png?width=750&format=png&optimize=medium)

*Semantic checkbox states*

<a id="page-using-semantic-colors"></a>

### Using Semantic Colors

Only use a semantic color if you need to convey the meaning (value state) defined for that color. For more information, see [Value States](../../interaction/states/interaction-foundations-value-states.md#page-top).

<a id="page-regular-neutral"></a>

#### Regular (neutral)

Use this color as the regular, neutral state of all UI elements.

![Radio button, step input, and input in regular state](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/media_1172bb32bc630d0b082dc1fa85aa06a88570a2097.png?width=750&format=png&optimize=medium)

*Radio button, step input, and input in regular state*

<a id="page-good--positive"></a>

#### Good / Positive

This color stands for a good, positive situation, or for the successful completion of a task.

![Radio button, step input, and input in positive state](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/media_151c688d2d5f990cdfed643f6eb44a8f9404a0ef6.png?width=750&format=png&optimize=medium)

*Radio button, step input, and input in positive state*

<a id="page-warning--critical"></a>

#### Warning / Critical

This color indicates a critical situation or warning.

![Radio button, step input and input in warning state](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/media_181d43a2dc1615f91c7188c31bb53a4697a3d54da.png?width=750&format=png&optimize=medium)

*Radio button, step input and input in warning state*

<a id="page-bad--error"></a>

#### Bad / Error

Use this color for errors, or to indicate a bad or negative status or consequence.

![Radio button, step input and input in error state](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/media_1e05e8a6878dc10959237db00843b328e456f8c59.png?width=750&format=png&optimize=medium)

*Radio button, step input and input in error state*

<a id="page-information"></a>

#### Information

Use this color for an information state.

![Radio button, step input and input in information state](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/media_1806906a814d558245f385d4de19d71a8e460507f.png?width=750&format=png&optimize=medium)

*Radio button, step input and input in information state*

<a id="page-semantic-usage"></a>

#### Semantic Usage

Sometimes components use semantic colors that are **not** linked to a specific value state. For example, some [button](../../../ui-elements/button.md#page-top) components use lighter semantic colors for semantic actions like “Approve” and “Reject”.

<a id="page-industry-specific-colors-1"></a>

## Industry-Specific Colors

SAP Fiori has two sets with ten generic indication colors each that are intended only for industry-specific use cases. You can associate these colors with a specific meaning in a given industry context (for example, to reflect industry standards).

**Each application must clearly communicate the meaning of each color**.

![Object status with five industry-specific colors](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/media_124b21de51807136c30282a5390464c2e3fc0fe35.png?width=750&format=png&optimize=medium)

*Object status with five industry-specific colors*

![Object status with three industry-specific colors](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/media_16c60a2087ab3ec26adbb9a4f5b1b330915169a51.png?width=750&format=png&optimize=medium)

*Object status with three industry-specific colors*

In addition to using a color, you must also **provide a text**, such as an [object status](../../../ui-elements/object-display-elements.md#usage-object-status). All colors require a corresponding descriptive text for accessibility purposes.

The indication color palette is supported exclusively by [tables](tables/table-overview.md#page-top) and the [object status](../../../ui-elements/object-display-elements.md#usage-object-status).

<a id="page-using-industry-specific-colors"></a>

### Using Industry-Specific Colors

There is no predefined meaning for the individual colors in the generic palette. If you want to use one or several colors from the industry-specific color palette in your application, proceed as follows:

- **Define the meaning for each color** you want to use.
- Whenever you use a color, provide an **additional text indicator** (such as an [object status](../../../ui-elements/object-display-elements.md#usage-object-status)) to ensure that the text is clear and accessible.
- Once you have defined the meaning for a color, **use the color/meaning consistently** within your application.

<a id="page-color-overlap"></a>

#### Color Overlap

By default, some colors are the same in the semantic palette and the industry-specific color palette (such as red, orange, green, and blue). This is intended. However, the two color palettes can be themed independently, which means that end users might not see the same colors in both.

<a id="page-no-palette-mix"></a>

#### No Palette Mix

Some UI elements support both the semantic color palette and the industry-specific color palette. However, you can only use one color palette at a time. It is not possible to mix different colors from both palettes.

<a id="page-color-hierarchy"></a>

#### Color Hierarchy

If a UI element would have multiple semantic or industry-specific color statuses at the same time, the control may need to determine an “overall color” at first.

In this case, the overall color is based on the color hierarchy: colors higher up in the hierarchy take precedence over those lower down. Note that there is only one hierarchy for both semantic colors and industry-specific colors.

![Color hierarchy](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/media_1988a9773a59d358ad0bf493821dc9ce2b6ed3f65.png?width=750&format=png&optimize=medium)

*Color hierarchy*

<a id="page-styles"></a>

## Styles

The semantic colors and industry-specific colors are [themeable](../../visual/theming.md#page-top).

<a id="page-related-links"></a>

## Related Links

<a id="page-elements-and-controls-1"></a>

#### Elements and Controls

- [Quartz Light Colors](../../visual/colors/quartz-light-colors.md#page-top) (guidelines)
- [Belize Colors](../../visual/colors/colors.md#page-top) (guidelines)
- [Value States](../../interaction/states/interaction-foundations-value-states.md#page-top) (guidelines)
- [Form Field Validation](../../../ui-elements/form-field-validation.md#page-top) (guidelines)
- [Message Handling](../global-patterns/messaging/messaging.md#page-top) (guidelines)
- [Object Display Components](../../../ui-elements/object-display-elements.md#page-top) (guidelines)

<a id="page-implementation-1"></a>

#### Implementation

- [Object Status](https://ui5.sap.com/#/entity/sap.m.ObjectStatus) (SAPUI5 samples)
- [Input with Different Value States](https://ui5.sap.com/#/entity/sap.m.Input/sample/sap.m.sample.InputValueState) (SAPUI5 samples)

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/how-to-use-semantic-colors": {"": "page-top", "using-semantic-and-industry-specific-colors": "page-top", "intro": "page-intro", "when-to-use": "page-when-to-use", "semantic-colors": "page-semantic-colors", "industry-specific-colors": "page-industry-specific-colors", "semantic-colors-1": "page-semantic-colors-1", "using-semantic-colors": "page-using-semantic-colors", "regular-neutral": "page-regular-neutral", "good--positive": "page-good--positive", "warning--critical": "page-warning--critical", "bad--error": "page-bad--error", "information": "page-information", "semantic-usage": "page-semantic-usage", "industry-specific-colors-1": "page-industry-specific-colors-1", "using-industry-specific-colors": "page-using-industry-specific-colors", "color-overlap": "page-color-overlap", "no-palette-mix": "page-no-palette-mix", "color-hierarchy": "page-color-hierarchy", "styles": "page-styles", "related-links": "page-related-links", "elements-and-controls-1": "page-elements-and-controls-1", "implementation-1": "page-implementation-1"}} -->
