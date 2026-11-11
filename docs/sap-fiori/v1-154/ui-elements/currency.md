# Currency

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/currency)

Use this control to display different currencies in a vertical layout, such as in a table, list, or form. The control ensures that the amount is always aligned to the decimal point.

<a id="page-sapuiunifiedcurrency"></a>

#### sap.ui.unified.Currency

<a id="tab-usage"></a>

[Sumber Usage](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/currency/usage)

<a id="usage-intro"></a>

## Intro

Use this control to display different currencies in a vertical layout, such as in a [table](../foundations/best-practices/ui-elements/tables/table-overview.md#page-top), [list](list-overview.md#page-top), or [form](form.md#page-top). The control ensures that the amount is always aligned to the decimal point.

<a id="usage-usage"></a>

## Usage

<a id="usage-use-the-currency-control-if"></a>

### Use the currency control if:

- You need to display amounts with different currencies in a vertical layout, such as in a table, list, or form, and it is important that the user is able to compare the amounts.

<a id="usage-do-not-use-the-currency-control-if"></a>

### Do not use the currency control if:

- You need to display amounts with the same currency in a table. Use an [object number](https://www.sap.com/internal/fiori-design-web/object-number/) instead.
- You need to display a number with a unit of measurement that is not a currency. Use an object number instead.
- You need to display an amount in a structure other than a list, table, or form.

<a id="usage-responsiveness"></a>

## Responsiveness

The currency control supports amounts smaller than 100 trillion, which still fit on a smartphone screen in portrait mode. For larger amounts, the unit of measurement wraps to the next line, which makes it difficult to compare the amounts.

<a id="usage-components"></a>

## Components

The currency control consists of:

- An amount, which is formatted automatically according to the user’s locale (using delimiter symbols for the decimal point and thousand separators) and to the currency set for this specific number (number of decimal places). *Property: value.*
- A currency expressed as a three-letter code. *Property: currency.*

![Examples of the currency control](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/currency/media_1ece18af9c509f14a837e4d29611141968ce5e46a.png?width=750&format=png&optimize=medium)

*Examples of the currency control*

<a id="usage-guidelines"></a>

## Guidelines

- When you display a unit of measurement, always show the corresponding three-letter code. (*property: useSymbol*)
- Display amounts with a maximum of three decimal places. More than three simply increases the white space between other numbers and their units of measurement with no further benefit. Less than three does not work for all currencies. (*property: maxPrecision*)

<a id="usage-resources"></a>

## Resources

<a id="usage-elements-and-controls"></a>

#### Elements and Controls

- [Form](form.md#page-top) (guidelines)
- [Table](../foundations/best-practices/ui-elements/tables/table-overview.md#page-top) (guidelines)
- [Object Display Components](object-display-elements.md#page-top) (guidelines)

<a id="usage-implementation"></a>

#### Implementation

- [Currency](https://ui5.sap.com/#/entity/sap.ui.unified.Currency) (SAPUI5 samples)
- [Currency](https://ui5.sap.com/#/api/sap.ui.unified.Currency) (SAPUI5 API reference)

<!-- SAP Fiori tabs: /design-system/fiori-design-web/v1-154/ui-elements/currency/usage -->

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/ui-elements/currency": {"": "page-top", "currency": "page-top", "sapuiunifiedcurrency": "page-sapuiunifiedcurrency", "usage": "tab-usage", "intro": "usage-intro", "use-the-currency-control-if": "usage-use-the-currency-control-if", "do-not-use-the-currency-control-if": "usage-do-not-use-the-currency-control-if", "responsiveness": "usage-responsiveness", "components": "usage-components", "guidelines": "usage-guidelines", "resources": "usage-resources", "elements-and-controls": "usage-elements-and-controls", "implementation": "usage-implementation"}, "/design-system/fiori-design-web/v1-154/ui-elements/currency/usage": {"": "tab-usage", "intro": "usage-intro", "usage": "usage-usage", "use-the-currency-control-if": "usage-use-the-currency-control-if", "do-not-use-the-currency-control-if": "usage-do-not-use-the-currency-control-if", "responsiveness": "usage-responsiveness", "components": "usage-components", "guidelines": "usage-guidelines", "resources": "usage-resources", "elements-and-controls": "usage-elements-and-controls", "implementation": "usage-implementation"}} -->
