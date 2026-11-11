# Rating Indicator

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/rating-indicator)

The rating indicator can be used to rate content or to indicate a rating. It enables users to rate an item on a numeric scale.

<a id="page-sapmratingindicator"></a>

#### sap.m.RatingIndicator

<a id="tab-usage"></a>

[Sumber Usage](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/rating-indicator/usage)

<a id="usage-intro"></a>

## Intro

The rating indicator can be used to rate content or to indicate a rating. It enables users to rate an item on a numeric scale. The most popular scale is 1 (lowest) to 5 (highest).

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/rating-indicator/media_1724e262e70ee94a5a5df04e2596525fabbd01139.png?width=750&format=png&optimize=medium)

*Rating indicator*

<a id="usage-when-to-use"></a>

## When to Use

Do

Use the rating indicator:

- If you want to collect quantitative user feedback in the form of star ratings (for example, for user satisfaction surveys or product reviews).
- If you need a visually appealing way to showcase the popularity or quality of items, products, or content.

Don't

Don’t use the rating indicator:

- If the content you’re presenting doesn’t lend itself to user ratings (for example, legal documents, terms of service, or non-interactive content).
- If adding a rating indicator introduces unnecessary complexity to your UI, especially when you don’t anticipate much user interaction.

<a id="usage-anatomy"></a>

## Anatomy

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/rating-indicator/media_15be606b941906b65f4ffdbd808840b1ba93b4e06.png?width=750&format=png&optimize=medium)

Anatomy of a rating indicator

1. **Selected icon:** Indicates the rating. At least one element must be selected.
2. **Icon not selected:** Indicates non-active rating states.
3. **Dynamic text:** Dynamic text that shows the rating.
4. **Icon read-only:** Indicates non-active rating states.

<a id="usage-behavior-and-interaction"></a>

## Behavior and Interaction

The rating indicator works on all devices. When placed inside another UI element, the rating indicator adapts to that element’s layout and behavior.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/rating-indicator/media_11b84167db05315b1a6ebdb95badac5e38b56570d.png?width=750&format=png&optimize=medium)

Rating indicator on hover – highlights the star under the pointer before the user selects a rating.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/rating-indicator/media_1dc59750109533a1f78067ab8cffe313d33145bb5.png?width=750&format=png&optimize=medium)

Rating indicator on focus – shows the selected rating with a visible focus outline.

<a id="usage-states"></a>

### States

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/rating-indicator/media_1dd06f77b0c6ddf8180369adc9b5d70fb151aaf04.png?width=750&format=png&optimize=medium)

States rating indicator showing regular, disabled, and read-only states.

**A. Regular state:** The active, editable state where users can select or change the rating.\
**B. Disabled state:** The inactive state, in a faded style showing the rating cannot be interacted with.\
**C. Read-only state:** The fixed state where the rating is visible to users but cannot be altered.

information

You can use the rating indicator in [forms](form.md#page-top), [tables](../foundations/best-practices/ui-elements/tables/table-overview.md#page-top), in a [dialog](dialog.md#page-top) box, or in the [filter bar](filter-bar.md#page-top).

<a id="usage-popover-with-details"></a>

### Popover with Details

In collaborative rating scenarios, the rating indicator shows an average of all ratings. You may show the sum of ratings in brackets behind the rating indicator as a [text](text.md#page-top) or [link](link.md#page-top). You may also add a [popover](popover.md#page-top) that shows the detailed ratings for the average of all ratings.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/rating-indicator/media_15e228eda2a79d2d6be5531b5d0bb358631ca33db.png?width=750&format=png&optimize=medium)

Rating details in a popover

<a id="usage-number-of-rating-symbols"></a>

### Number of Rating Symbols

You can specify the total number of rating symbols (stars), with 5 recommended but up to 7 possible.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/rating-indicator/media_1dc9b4f5964e59495e1d8a116cb2c832cea968b27.png?width=750&format=png&optimize=medium)

Recommended 5 symbols and maximum 7 symbols

<a id="usage-visual-mode-of-rating-symbols"></a>

### Visual Mode of Rating Symbols

The visual mode defines how float values are visualized: as a half or a full star (property: visualMode).

A half star cannot be selected by a user. It can only be displayed in read-only mode. It’s mostly used to show average ratings.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/rating-indicator/media_16c11f3f15f712f6ef49f79477d2d5b062636265e.png?width=750&format=png&optimize=medium)

Average ratings

<a id="usage-size-of-rating-symbols"></a>

### Size of Rating Symbols

The recommended sizes of the image or icon to be displayed are:\
\
**A: Large:** 2 rem (32 px)\
**B: Normal:** 1.375 rem (22 px) – default\
**C: Small:** 1 rem (16 px)\
**D: XS:** 0.75rem (12px)

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/rating-indicator/media_1f9453d5826ace355c402f635061415152cadc509.png?width=750&format=png&optimize=medium)

Possible sizes of a rating indicator: L, M, S, and XS

<a id="usage-responsiveness"></a>

## Responsiveness

The rating indicator adjusts its alignment based on the form size. In smaller forms (Size S), the text is left-aligned, while in medium forms (Size M), it is centered.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/rating-indicator/media_12d2ad2d14ef9aa8387cb8a32d9cc1cb6d420c203.png?width=750&format=png&optimize=medium)

Rating indicator as part of a form – Size S

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/rating-indicator/media_1a588d7c59cddee0324cb0214bd15b9d3467bcb8a.png?width=750&format=png&optimize=medium)

Rating indicator as part of a form – Size M

<a id="usage-extra-small-viewport-experience"></a>

### Extra small viewport experience

The XS viewport experience applies for any zoom scenario that results in minimum viewport constraints.

On extra small viewports at 200% zoom, applications should ensure that rating indicator remains usable in limited space. In compact layouts, size M (1.5rem / 24px) is recommended over size L (2rem / 32px). When space is insufficient, accompanying text wraps below the icons. Using more than 5 stars is not recommended. Responsive behavior is handled at application level according to the application requirements.

<a id="usage-localization"></a>

## Localization

In left-to-right (LTR) languages, the rating indicator displays stars and text from left to right. In right-to-left (RTL) languages, it flips direction, displaying stars and text from right to left.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/rating-indicator/media_1f653b63024473ffa73df18985dc8516f9a1e5390.png?width=750&format=png&optimize=medium)

Rating Indicator in left-to-right (LTR) mode

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/rating-indicator/media_14c9485d93c4bc87ef96e130109aa7dfdd79dff38.png?width=750&format=png&optimize=medium)

Rating Indicator in right-to-left (RTL) mode

<a id="usage-related-links"></a>

## Related Links

<a id="usage-elements-and-controls-1"></a>

#### Elements and Controls

- [Form](form.md#page-top) (guidelines)
- [Table](../foundations/best-practices/ui-elements/tables/table-overview.md#page-top) (guidelines)
- [Dialog](dialog.md#page-top) (guidelines)

<a id="usage-implementation-1"></a>

#### Implementation

- [Rating Indicator](https://ui5.sap.com/#/entity/sap.m.RatingIndicator) (SAPUI5 samples)
- [Rating Indicator](https://ui5.sap.com/#/api/sap.m.RatingIndicator) (SAPUI5 API reference)

<!-- SAP Fiori tabs: /design-system/fiori-design-web/v1-154/ui-elements/rating-indicator/usage -->

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/ui-elements/rating-indicator": {"": "page-top", "rating-indicator": "page-top", "sapmratingindicator": "page-sapmratingindicator", "usage": "tab-usage", "intro": "usage-intro", "when-to-use": "usage-when-to-use", "anatomy": "usage-anatomy", "behavior-and-interaction": "usage-behavior-and-interaction", "states": "usage-states", "popover-with-details": "usage-popover-with-details", "number-of-rating-symbols": "usage-number-of-rating-symbols", "visual-mode-of-rating-symbols": "usage-visual-mode-of-rating-symbols", "size-of-rating-symbols": "usage-size-of-rating-symbols", "responsiveness": "usage-responsiveness", "extra-small-viewport-experience": "usage-extra-small-viewport-experience", "localization": "usage-localization", "related-links": "usage-related-links", "elements-and-controls-1": "usage-elements-and-controls-1", "implementation-1": "usage-implementation-1"}, "/design-system/fiori-design-web/v1-154/ui-elements/rating-indicator/usage": {"": "tab-usage", "intro": "usage-intro", "when-to-use": "usage-when-to-use", "anatomy": "usage-anatomy", "behavior-and-interaction": "usage-behavior-and-interaction", "states": "usage-states", "popover-with-details": "usage-popover-with-details", "number-of-rating-symbols": "usage-number-of-rating-symbols", "visual-mode-of-rating-symbols": "usage-visual-mode-of-rating-symbols", "size-of-rating-symbols": "usage-size-of-rating-symbols", "responsiveness": "usage-responsiveness", "extra-small-viewport-experience": "usage-extra-small-viewport-experience", "localization": "usage-localization", "related-links": "usage-related-links", "elements-and-controls-1": "usage-elements-and-controls-1", "implementation-1": "usage-implementation-1"}} -->
