# Formatting Time

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/formatting/formatting-time)

<a id="page-sapuicoreformatdateformat"></a>

#### sap.ui.core.format.DateFormat

<a id="page-intro"></a>

## Intro

This article describes the international rules for time formats. The SAPUI5 time formatters will help you to comply with these rules.

<a id="page-usage"></a>

## Usage

<a id="page-use-time-formatting-if"></a>

### Use time formatting if:

- You need to display time based on the user’s locale settings.

<a id="page-types"></a>

## Types

You can use three different types of time formats: **short**, **medium**, and **long**. The formatting and order of the values differ based on the locale settings that have been configured in the browser.

<a id="page-short-format"></a>

### Short Format

In the short format, time is displayed to the user in hours and minutes only.

**United States (US):** 11:15 AM

**Germany (DE):** 11:15

**China (CN):** 上午11:15

**Denmark (DK):** 11.15

<a id="page-medium-format"></a>

### Medium Format

If you need to display the seconds, use the medium time format.

**United States (US):** 11:17:57 AM

**Germany (DE):** 11:17:57

**China (CN):** 上午11:17:57

**Denmark (DK):** 11.17.57

<a id="page-long-format"></a>

### Long Format

If you need to display a time zone, use the long time format.

**United States (US):** 11:19:27 AM GMT\+01:00

**Germany (DE):** 11:19:27 GMT\+01:00

**China (CN):** GMT\+01:00 上午11:19:27

**Denmark (DK):** 11.19.27 GMT\+01:00

<a id="page-guidelines"></a>

## Guidelines

- In general, use the short format.
- In general, display information in the user’s timezone.
- Show the timezone only if required by the use case (for example, to indicate the local arrival time of a cross-continental flight).
- Use the correct time format according to your language or locale settings.\
  If you have to display a time format as an object attribute, follow the formatting rules for the [object header](https://www.sap.com/internal/fiori-design-web/object-header/) and [object list item](../../../../ui-elements/object-list-item.md#page-top) attribute.

<a id="page-durations"></a>

### Durations

If you need to display durations, show every number and unit of measurement according to the rules for [units of measurement](units-of-measurement.md#page-top). (For example, use long text instead of ISO codes or abbreviations.)

Do

![Use long text to display durations](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/formatting/media_108541462ce9e30919b7314c39a25f4645d7be76f.png?width=750&format=png&optimize=medium)

*Use long text to display durations*

Don't

![Do not use abbreviations when durations have to be displayed](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/formatting/media_10a23d1e902520483159c25a984a200f5165da9c1.png?width=750&format=png&optimize=medium)

*Do not use abbreviations when durations have to be displayed*

<a id="page-time-intervals"></a>

### Time Intervals

If you need to display time intervals, use an en dash “–” (not a minus sign) as a delimiter between the times.

**United States (US):** 11:29 AM – 2:29 PM

**Germany (DE):** 11:29 – 14:29

**China (CN):** 上午11:29 – 下午2:29

**Denmark (DK):** 11.29 – 14.29

<a id="page-related-links"></a>

## Related Links

<a id="page-elements-and-controls"></a>

#### Elements and Controls

- [Date Picker](../../../../ui-elements/date-picker.md#page-top) (guidelines)
- [Object List Item](../../../../ui-elements/object-list-item.md#page-top) (guidelines)
- [Object Number](https://www.sap.com/internal/fiori-design-web/object-number/) (guidelines)

<a id="page-implementation"></a>

#### Implementation

- [Time Format](https://ui5.sap.com/#/api/sap.ui.core.format.DateFormat) (SAPUI5 API reference)
- [Time Picker](https://ui5.sap.com/#/entity/sap.m.TimePicker) (SAPUI5 API reference)

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/formatting/formatting-time": {"": "page-top", "formatting-time": "page-top", "sapuicoreformatdateformat": "page-sapuicoreformatdateformat", "intro": "page-intro", "usage": "page-usage", "use-time-formatting-if": "page-use-time-formatting-if", "types": "page-types", "short-format": "page-short-format", "medium-format": "page-medium-format", "long-format": "page-long-format", "guidelines": "page-guidelines", "durations": "page-durations", "time-intervals": "page-time-intervals", "related-links": "page-related-links", "elements-and-controls": "page-elements-and-controls", "implementation": "page-implementation"}} -->
