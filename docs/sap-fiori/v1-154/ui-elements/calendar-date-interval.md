# Calendar Date Interval

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/calendar-date-interval)

The calendar date interval displays a range of days in a single row. The control allows the user to select a single day, multiple days, or a range of days.

<a id="page-sapuiunifiedcalendardateinterval"></a>

#### sap.ui.unified.CalendarDateInterval

<a id="tab-usage"></a>

[Sumber Usage](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/calendar-date-interval/usage)

<a id="usage-intro"></a>

## Intro

The calendar date interval displays a range of days in a single row. The control allows the user to select a single day, multiple days, or a range of days. Content corresponding to the date selection is usually displayed below the control. The user can navigate the date intervals by browsing through them (using the *Previous* and *Next* arrows), or by going directly to a specific month or year.

Compared to the regular [date range selection](https://sapui5nightly.int.sap.eu2.hana.ondemand.com/) control, this control offers a flexible date range and consumes very little vertical space. You can also adapt the width to fit the available horizontal space.

<a id="usage-when-to-use"></a>

## When to Use

<a id="usage-use-the-calendar-date-interval-if"></a>

### Use the calendar date interval if:

- You use the [planning calendar](calendar.md#page-top) or [single planning calendar](planning-calendar.md#page-top). Both use the calendar date interval internally.
- You want to display a range of days in a single row.

<a id="usage-do-not-use-the-calendar-date-interval-if"></a>

### Do not use the calendar date interval if:

- The user simply needs a calendar. Use the [calendar](https://wiki.wdf.sap.corp/wiki/display/visualcore/Calendar+(Fiori+3)+-+Date+Picker) instead.
- The user wants to pick a single date out of a calendar view. Use the [date picker](single-planning-calendar.md#page-top) instead.
- The user wants to pick a date and time. Use the [date/time picker](date-range-selection.md#page-top) instead.
- The user wants to pick a date range out of a calendar view. Use [date range selection](https://www.sap.com/internal/fiori-design-web/dynamic-date-range/) instead.
- The user wants to set a dynamic date, such as “last x months”. Use the [dynamic date](https://sapui5nightly.int.sap.eu2.hana.ondemand.com/) instead.

<a id="usage-layout"></a>

## Layout

The date interval control is divided into two main areas: date interval navigation, and date interval display and selection.

The navigation area contains two arrows (one to the left, one to the right), which allow the user to navigate easily to the previous and next date ranges. This area also contains month and year indicators, which display the currently selected month and year. These indicators trigger the month and year navigation mode of the control.

The display/selection area is primarily used to display the range of days in the current date interval. You can also display a second row to show the calendar week (property: showWeekNumbers). When the user triggers month or year navigation, a range of months or years is displayed in this section to enable easy interval navigation.

![Schematic visualization of calendar date interval](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/calendar-date-interval/media_1e7d0554823734fa58c69f38f3dada666ed438f7d.png?width=750&format=png&optimize=medium)

*Schematic visualization of calendar date interval*

<a id="usage-components"></a>

## Components

<a id="usage-current-day"></a>

### Current Day

The current day is highlighted by a colored frame. Weekends are shaded in a slightly darker gray.

![Calendar date interval](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/calendar-date-interval/media_1564ddddc4b31a347578e2f91488d61ff34498374.png?width=750&format=png&optimize=medium)

*Calendar date interval*

<a id="usage-special-days"></a>

### Special Days

You can mark special days, such as public holidays, with a colored line along the lower edge.

![Color markings for special days](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/calendar-date-interval/media_1a76ee46a4945ab44584a549cd20b34ea447ff6bf.png?width=750&format=png&optimize=medium)

*Color markings for special days*

<a id="usage-behavior-and-interaction"></a>

## Behavior and Interaction

The behavior and interaction of the calendar date interval control can be divided into two parts: navigation and selection.

<a id="usage-navigation"></a>

### Navigation

<a id="usage-previousnext"></a>

#### Previous/Next

The user clicks the *Previous* or *Next* arrow to replace the currently displayed date interval with the previous or next date or period. *Previous/Next* navigation can be used while the user is in selection mode, as well as in month, year, or year interval navigation mode.

<a id="usage-navigation-by-month"></a>

#### Navigation by Month

The user triggers month navigation mode by clicking the month link above the date range interval. The currently selected month is highlighted. Clicking a month switches the date range interval to the selected month. The user can browse the months by clicking the *Previous* and *Next* arrows.

![Navigation by month](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/calendar-date-interval/media_1927941ead6d73f47c5ba29b2d2b871ba71dfcaa5.png?width=750&format=png&optimize=medium)

*Navigation by month*

<a id="usage-navigation-by-year"></a>

#### Navigation by Year

The user triggers year navigation mode by clicking the year link above the date range interval. The currently selected year is highlighted. Clicking a year switches the date range interval to the selected year. The user can browse the years by clicking the *Previous* and *Next* arrows.

![Navigation by year](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/calendar-date-interval/media_17840a0db0c68f1dc7c69bd386e99da78d840f936.png?width=750&format=png&optimize=medium)

*Navigation by year*

<a id="usage-navigation-by-year-interval"></a>

#### Navigation by Year Interval

The user triggers the year interval navigation mode by clicking the year interval above the year selection area. The year interval containing the currently selected year is highlighted. Clicking a year interval switches the year range to the selected set of years. The user can browse the year intervals with the *Previous* and *Next* arrows.

![Navigation by year interval](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/calendar-date-interval/media_19f53b1f6685693287e8498092ef0d2d355212f6b.png?width=750&format=png&optimize=medium)

*Navigation by year interval*

<a id="usage-selection"></a>

### Selection

The calendar date interval control can be set up for single day selection, multiple day selection, or date range selection.

<a id="usage-single-day"></a>

#### Single day

The user clicks an unselected day to select that particular day and deselect all previously selected days. Clicking a selected day a second time removes the selection. Only one day can be selected at a time. The selected day is highlighted.

![Selection – Single day](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/calendar-date-interval/media_165e1e630a5b18b2223d6d83a782ce6f9a409cb32.png?width=750&format=png&optimize=medium)

*Selection – Single day*

<a id="usage-multiple-days"></a>

#### Multiple days

The user clicks an unselected day to select that particular day. Clicking a selected day a second time removes the selection. Multiple days can be selected. Selected days are highlighted.

![Selection – Multiple days](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/calendar-date-interval/media_1b1d4df68a1f145935404e6c81d3ca69d473fb0f7.png?width=750&format=png&optimize=medium)

*Selection – Multiple days*

<a id="usage-date-range"></a>

#### Date range

The user clicks an unselected day to select the start date. Clicking a second unselected day selects the end date. Both the start and end dates are highlighted. The days in between are highlighted in a lighter color. The minimum range is one day and only one range can be selected at a time.

![Selection – Date range](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/calendar-date-interval/media_1f7d3b9daf404ccae8cc9e32daa96ecb61ea718f0.png?width=750&format=png&optimize=medium)

*Selection – Date range*

<a id="usage-responsiveness"></a>

## Responsiveness

The horizontal space occupied by the control is already minimal, so the responsiveness is limited to the width of the control.

On small screens, the maximum number of days per range interval is automatically reduced to eight.

![Cozy](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/calendar-date-interval/media_1e3f8a380f04e7c119aca9a0b43fde75e0f9047c1.png?width=750&format=png&optimize=medium)

*Cozy*

![Compact](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/calendar-date-interval/media_1430661daecad5a6c90eb83dd3ea47493d9743cae.png?width=750&format=png&optimize=medium)

*Compact*

<a id="usage-examples"></a>

## Examples

![Calendar date interval displaying several weeks](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/calendar-date-interval/media_11bdb467d879ea164908875bb63c2ab7048492257.png?width=750&format=png&optimize=medium)

*Calendar date interval displaying several weeks*

![Calendar date interval with a selection](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/calendar-date-interval/media_1d9d476ea4e0d8c5c181510d408cf708ee7e93f99.png?width=750&format=png&optimize=medium)

*Calendar date interval with a selection*

<a id="usage-related-links"></a>

## Related Links

<a id="usage-elements-and-controls-1"></a>

#### Elements and Controls

- [Calendar](date-picker.md#page-top) (guidelines)
- [Date Picker](datetime-picker.md#page-top) (guidelines)
- [Date Range Selection](date-picker.md#page-top) (guidelines)
- [Date/Time Picker](date-range-selection.md#page-top) (guidelines)
- [Dynamic Date](calendar.md#page-top) (guidelines)

<a id="usage-implementation-1"></a>

#### Implementation

- [Calendar Date Interval](https://ui5.sap.com/#/api/sap.ui.unified.CalendarDateInterval) (SAPUI5 samples)
- [Calendar Date Interval](https://ui5.sap.com/#/entity/sap.ui.unified.CalendarDateInterval) (SAPUI5 API reference)

<!-- SAP Fiori tabs: /design-system/fiori-design-web/v1-154/ui-elements/calendar-date-interval/usage -->

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/ui-elements/calendar-date-interval": {"": "page-top", "calendar-date-interval": "page-top", "sapuiunifiedcalendardateinterval": "page-sapuiunifiedcalendardateinterval", "usage": "tab-usage", "intro": "usage-intro", "when-to-use": "usage-when-to-use", "use-the-calendar-date-interval-if": "usage-use-the-calendar-date-interval-if", "do-not-use-the-calendar-date-interval-if": "usage-do-not-use-the-calendar-date-interval-if", "layout": "usage-layout", "components": "usage-components", "current-day": "usage-current-day", "special-days": "usage-special-days", "behavior-and-interaction": "usage-behavior-and-interaction", "navigation": "usage-navigation", "previousnext": "usage-previousnext", "navigation-by-month": "usage-navigation-by-month", "navigation-by-year": "usage-navigation-by-year", "navigation-by-year-interval": "usage-navigation-by-year-interval", "selection": "usage-selection", "single-day": "usage-single-day", "multiple-days": "usage-multiple-days", "date-range": "usage-date-range", "responsiveness": "usage-responsiveness", "examples": "usage-examples", "related-links": "usage-related-links", "elements-and-controls-1": "usage-elements-and-controls-1", "implementation-1": "usage-implementation-1"}, "/design-system/fiori-design-web/v1-154/ui-elements/calendar-date-interval/usage": {"": "tab-usage", "intro": "usage-intro", "when-to-use": "usage-when-to-use", "use-the-calendar-date-interval-if": "usage-use-the-calendar-date-interval-if", "do-not-use-the-calendar-date-interval-if": "usage-do-not-use-the-calendar-date-interval-if", "layout": "usage-layout", "components": "usage-components", "current-day": "usage-current-day", "special-days": "usage-special-days", "behavior-and-interaction": "usage-behavior-and-interaction", "navigation": "usage-navigation", "previousnext": "usage-previousnext", "navigation-by-month": "usage-navigation-by-month", "navigation-by-year": "usage-navigation-by-year", "navigation-by-year-interval": "usage-navigation-by-year-interval", "selection": "usage-selection", "single-day": "usage-single-day", "multiple-days": "usage-multiple-days", "date-range": "usage-date-range", "responsiveness": "usage-responsiveness", "examples": "usage-examples", "related-links": "usage-related-links", "elements-and-controls-1": "usage-elements-and-controls-1", "implementation-1": "usage-implementation-1"}} -->
