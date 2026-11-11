# Formatting Data – Overview

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/formatting/formatting-data-overview)

<a id="page-sapuicoreformat"></a>

#### sap.ui.core.format

<a id="page-intro"></a>

## Intro

SAP Fiori applications are often used in an international context, and therefore need to be designed to adapt to different locales. Consistent rules for data formatting and characteristic data styles make the apps easy to work with, while enabling users to solve seamless workflows with cross-border processes and communication.

<a id="page-types"></a>

## Types

Formatters can be applied to different types of data. SAPUI5 provides formatting capabilities to format dates, time, numbers, and comma-separated lists. It is also important to consider general formatting rules when displaying units of measurement.

<a id="page-dates"></a>

### Dates

The SAPUI5 date formatter supports 5 different date formats based on international rules: short, medium, long, full, and relative.

For more information, see [Formatting Dates](formatting-dates.md#page-top).

![Examples of date formatting](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/formatting/media_143c3d59a3af0277e02474689b8ee6392d37edd80.png?width=750&format=png&optimize=medium)

*Examples of date formatting*

<a id="page-times"></a>

### Times

The time formatter supports 3 formats: short, medium, and long. The formatting depends on the locale defined in the browser settings.

For more information, see [Formatting Time](formatting-time.md#page-top).

![Examples of time formatting](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/formatting/media_1e2063b362acc250d44c580d5d835b4ba86988944.png?width=750&format=png&optimize=medium)

*Examples of time formatting*

<a id="page-numbers"></a>

### Numbers

The number format depends on the data type (integer, float, currency, or percentage) and the relevant length (short, standard, or long).

For more information, see [Formatting Numbers](formatting-numbers.md#page-top).

![Examples of number formatting](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/formatting/media_1968b6ef28cda4a825a659544f0f0d60c039c9d3c.png?width=750&format=png&optimize=medium)

*Examples of number formatting*

<a id="page-comma-separated-lists"></a>

### Comma-Separated Lists

Comma-separated lists are typically used to show a series of values in a single line. The rendering of comma-separated lists depends on the locale.

hint

SAPUI5 provides a [formatter for comma-separated lists](https://sapui5nightly.int.sap.eu2.hana.ondemand.com/#/api/sap.ui.core.format.ListFormat).

**Do not** create comma-separated lists using hard-coded commas. The resulting format will be incorrect in some languages.

![Comma-separated lists in different languages](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/formatting/media_1c712a0725059947621b2f9bdd9898c3d28695ec1.png?width=750&format=png&optimize=medium)

*Comma-separated lists in different languages*

<a id="page-units-of-measurement"></a>

### Units of Measurement

The formatting for units of measurement depends on the type of unit, the language, and the respective control.

For more information, see [Units of Measurement](units-of-measurement.md#page-top).

![Examples of units of measurement](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/formatting/media_190e70a55615b89f5c1a13a71510532d94f8fdfdb.png?width=750&format=png&optimize=medium)

*Examples of units of measurement*

<a id="page-related-links"></a>

## Related Links

<a id="page-elements-and-controls"></a>

#### Elements and Controls

- [Formatting Dates](formatting-dates.md#page-top) (guidelines)
- [Formatting Time](formatting-time.md#page-top) (guidelines)
- [Formatting Numbers](formatting-numbers.md#page-top) (guidelines)
- [Units of Measurement](units-of-measurement.md#page-top) (guidelines)

<a id="page-implementation"></a>

#### Implementation

- [Date Format](https://ui5.sap.com/#/api/sap.ui.core.format.DateFormat) (SAPUI5 API reference)
- [List Format](https://ui5.sap.com/#/api/sap.ui.core.format.ListFormat) (SAPUI5 API reference)
- [Number Format](https://ui5.sap.com/#/api/sap.ui.core.format.NumberFormat) (SAPUI5 API reference)

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/formatting/formatting-data-overview": {"": "page-top", "formatting-data--overview": "page-top", "sapuicoreformat": "page-sapuicoreformat", "intro": "page-intro", "types": "page-types", "dates": "page-dates", "times": "page-times", "numbers": "page-numbers", "comma-separated-lists": "page-comma-separated-lists", "units-of-measurement": "page-units-of-measurement", "related-links": "page-related-links", "elements-and-controls": "page-elements-and-controls", "implementation": "page-implementation"}} -->
