# Units of Measurement

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/formatting/units-of-measurement)

<a id="page-intro"></a>

## Intro

This article describes the rules for units of measurement.

<a id="page-guidelines"></a>

## Guidelines

In general, use long text to display units of measurements, and do not use abbreviations, such as (ISO) codes.

Translate all units into the right language:

hint

Use the resource model provided by SAPUI5 to change properties based on the locale settings. (For example, to display “Stück” instead of “Pieces” when the application is used in Germany.)

Use short text for common units like currency, weight, and length.

Format the numbers according to the rules of the corresponding control:

Do

![Use long text to display units](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/formatting/media_1fe324e275df364181851d438a6e8b79bb00683a0.png?width=750&format=png&optimize=medium)

*Use long text to display units*

Don't

![Do not use abbreviations for uncommon units](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/formatting/media_1f8504266e31efc24cfca2293fb1cc3a8225b57bd.png?width=750&format=png&optimize=medium)

*Do not use abbreviations for uncommon units*

<a id="page-object-number"></a>

### Object Number

Use the [object number](https://www.sap.com/internal/fiori-design-web/object-number/) control where technically possible as it offers a small font for displaying the unit. It also allows the numbers to be displayed in bold, for example, to highlight values on a table row.

<a id="page-price-per-quantity"></a>

### Price per Quantity

If you want to show a price alongside the corresponding quantity in one string, use “/” instead of text. This makes translation easier.

Do

![Use a slash (/) for hyphenations](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/formatting/media_1cb38cba673126a1ffac77fa7a2d95d24f0cd3515.png?width=750&format=png&optimize=medium)

*Use a slash (/) for hyphenations*

Don't

![Do not use long text](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/formatting/media_15f823df4ffe81438dc082518b47573ce6fef20cb.png?width=750&format=png&optimize=medium)

*Do not use long text*

<a id="page-related-links"></a>

## Related Links

<a id="page-elements-and-controls"></a>

#### Elements and Controls

- [Object Number](https://www.sap.com/internal/fiori-design-web/object-number/) (guidelines)

<a id="page-implementation"></a>

#### Implementation

- [Resource Model](https://ui5.sap.com/#/api/sap.ui.model.resource.ResourceModel) (SAPUI5 API reference)

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/formatting/units-of-measurement": {"": "page-top", "units-of-measurement": "page-top", "intro": "page-intro", "guidelines": "page-guidelines", "object-number": "page-object-number", "price-per-quantity": "page-price-per-quantity", "related-links": "page-related-links", "elements-and-controls": "page-elements-and-controls", "implementation": "page-implementation"}} -->
