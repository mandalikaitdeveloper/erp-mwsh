# Formatting Dates

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/formatting/formatting-dates)

<a id="page-sapuicoreformatdateformat"></a>

#### sap.ui.core.format.DateFormat

<a id="page-intro"></a>

## Intro

This article describes the international rules for date formats. The SAPUI5 date formatters will help you to comply with these rules.

<a id="page-usage"></a>

## Usage

<a id="page-use-date-formatting-if"></a>

### Use date formatting if:

- You need to display dates based on the user’s locale settings.
- The application is used in an international context.

<a id="page-types"></a>

## Types

You can use five different types of date formats: **short**, **medium**, **long**, **full**, and **relative**. The formatting and order of the values differ based on the locale settings that have been configured in the browser.

information

The absolute date formats shown below are based on the Unicode Common Locale Data Repository ([CLDR](http://cldr.unicode.org/)). Note that when the SAP Fiori app is running on an ABAP web application server, the “short” and “medium” CLDR patterns are replaced by the patterns defined for the user in the ABAP system.

<a id="page-short-format"></a>

### Short Format

Dates in the short format are displayed as digits for the day, month, and year. Use the correct formatting to **avoid errors.**

**English (US):** 8/17/23

**Spanish (ES):** 17/8/23

**Chinese (CN):** 23/8/17

**German (DE):** 17.08.23

<a id="page-medium-format"></a>

### Medium Format

In general, you should opt to use the medium date format, which usually shows an abbreviation of the month as text.

**English (US):** Aug 17, 2023

**Spanish (ES):** 17 de ago. de 2023

**Chinese (CN):** 2023年8月17日

**German (DE):** 17.08.2023

<a id="page-long-format"></a>

### Long Format

Use the long format if you need to display the full names of months. For some languages there may be no difference between the medium and long formats.

**English (US):** August 17, 2023

**Spanish (ES):** 17 de agosto de 2023

**Chinese (CN):** 2023年8月17日

**German (DE):** 17\. August 2023

<a id="page-full-format"></a>

### Full Format

If you need to display the day of the week, use the full date format.

**English (US):** Thursday, August 17, 2023

**Spanish (ES):** jueves, 17 de agosto de 2023

**Chinese (CN):** 2023年8月17日星期四

**German (DE):** Donnerstag, 17\. August 2023

<a id="page-relative-format"></a>

### Relative Format

If it suits your use case, such as ongoing events within a period of six days, use the relative format. Relative dates are displayed as text, for example, *today*, *6 days*, and so on.

The default range for relative dates is between -6 and 6 days relative to the current date.

**English (US):** 2 days ago, yesterday, today, tomorrow, in 2 days

**Spanish (ES):** hace dos días, ayer, hoy, mañana, dentro de 2 días

**Chinese (CN):** 2 天前，昨天，今天，明天，2 天后

**German (DE):** vor 2 Tagen, gestern, heute, morgen, in 2 Tagen

<a id="page-guidelines"></a>

## Guidelines

- In general, use the medium date format.
- Use the [date picker](../../../../ui-elements/date-picker.md#page-top) control if dates have to be entered in an input field.

<a id="page-date-intervals"></a>

### Date Intervals

If you need to display date intervals, use an en dash “–” (not a minus sign) as a delimiter between the dates.

For example, Feb 16, 2016 – Feb 18, 2016

<a id="page-object-list-item-and-object-header"></a>

### Object List Item and Object Header

[Object list item](../../../../ui-elements/object-list-item.md#page-top) and [object header](https://www.sap.com/internal/fiori-design-web/object-header/) attributes should be formatted with the long type. If space is at a premium, for example, if attributes consist of a label and a date, use the short date format.

<a id="page-related-links"></a>

## Related Links

<a id="page-elements-and-controls-1"></a>

#### Elements and Controls

- [Date Picker](../../../../ui-elements/date-picker.md#page-top) (guidelines)
- [Object List Item](../../../../ui-elements/object-list-item.md#page-top) (guidelines)
- [Object Header](https://www.sap.com/internal/fiori-design-web/object-header/) (guidelines)
- [Object Display Components](../../../../ui-elements/object-display-elements.md#page-top) (guidelines)
- [Responsive Table](../../../../ui-elements/responsive-table.md#page-top) (guidelines)

<a id="page-implementation-1"></a>

#### Implementation

- [DateFormat](https://ui5.sap.com/#/api/sap.ui.core.format.DateFormat) (SAPUI5 API reference)
- [DatePicker](https://ui5.sap.com/#/api/sap.m.DatePicker) (SAPUI5 API reference)

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/formatting/formatting-dates": {"": "page-top", "formatting-dates": "page-top", "sapuicoreformatdateformat": "page-sapuicoreformatdateformat", "intro": "page-intro", "usage": "page-usage", "use-date-formatting-if": "page-use-date-formatting-if", "types": "page-types", "short-format": "page-short-format", "medium-format": "page-medium-format", "long-format": "page-long-format", "full-format": "page-full-format", "relative-format": "page-relative-format", "guidelines": "page-guidelines", "date-intervals": "page-date-intervals", "object-list-item-and-object-header": "page-object-list-item-and-object-header", "related-links": "page-related-links", "elements-and-controls-1": "page-elements-and-controls-1", "implementation-1": "page-implementation-1"}} -->
