# Date and Time Pickers - Overview

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/date-and-time-pickers-overview)

This guideline now covers both SAPUI5 and SAP Web Components. [Learn more](../../../discover/get-started/ui-elements-sap-design-system.md#page-transition-to-unified-component-guidelines).

Information

Icon

false

<a id="page-intro"></a>

## Intro

Date and time pickers enable users to select, enter, and review dates and times. They support both structured input and interactive selection.

In the SAP Design System for Web, date and time selection is supported by a set of UI components:

- Calendar
- Time Picker
- Date Picker
- Date Range Selection
- Date/Time Picker

Each component supports a different level of detail and interaction. Use this overview to select the right component for the use case.

<a id="page-variants"></a>

## Variants

<a id="page-calendar"></a>

### Calendar

A UI component for browsing and selecting dates.

- **Use when:** Users need to explore dates, select a single date, multiple dates, a full week, or a date range.
- **Behavior:** Displays days, months, or years in a grid. Supports navigation and selection.
- **Example:** Calendar showing November 4, 2025 as the current date.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/media_1ae468179dd468a5bfccde93b3b67ff378043e23c.png?width=750&format=png&optimize=medium)

Calendar

For complete guidance, see the [Calendar](../../../ui-elements/calendar.md#page-top).

<a id="page-time-picker"></a>

### Time Picker

An input field combined with a clock popover for selecting time.

- **Use when:** Users need to select a time or a time range.
- **Behavior:** Supports typing a value in the input or selecting a time from the popover. Displays hours, minutes, and seconds.
- **Example:** Time picker with the popover open, showing 4:30 PM.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/media_12b6ff3e667a1b81ab6ff5af0eea621d9f3d065a6.png?width=750&format=png&optimize=medium)

Time picker

For complete guidance, see the [Time Picker](../../../ui-elements/time-picker.md#page-top).

<a id="page-date-picker"></a>

### Date Picker

An input field combined with a calendar popover for selecting a single date.

- **Use when:** Users need to enter or select one specific date.
- **Behavior:** Supports typing a date or selecting it from the calendar popover, which is collapsed by default.
- **Example:** Date picker showing November 4, 2025 as the current date.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/media_117d643cec4f2e55bbd2b2df6c29f67ceddd72ae8.png?width=750&format=png&optimize=medium)

Date picker

For complete guidance, see the [Date Picker](../../../ui-elements/date-picker.md#page-top).

<a id="page-date-range-selection"></a>

### Date Range Selection

An input field combined with a calendar popover for selecting a date range.

- **Use when:** Users need to select a date range.
- **Behavior:** Supports entering or selecting a start and end date from the calendar popover; validates the range and closes the popover.
- **Example:** Date range selection showing November 17 to 21, 2025\.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/media_11e2bcf52be53b8b805a2c211624467073a99fe14.png?width=750&format=png&optimize=medium)

Date range selection

For complete guidance, see the [Date Range Selection](../../../ui-elements/date-range-selection.md#page-top).

<a id="page-datetime-picker"></a>

### Date/Time Picker

A UI component used to select both date and time.

- **Use when:** Users need to select both date and time in a single input field.
- **Behavior:** Supports selecting date and time in a single interaction by typing values or selecting them from the popover. Includes a footer with action buttons.
- **Example:** Date/time picker showing November 4, 2025 at 10:30 AM.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/media_1c036b2f48b8743362f518d2e4a0d6160554e1986.png?width=750&format=png&optimize=medium)

Date/time picker

For complete guidance, see the [Date/Time Picker](../../../ui-elements/datetime-picker.md#page-top).

<a id="page-component-usage-guidance"></a>

## Component Usage Guidance

\<div\> \<div\>Component\</div\> \<div\>Use when...\</div\> \<div\>Behavior\</div\> \<div\>Example\</div\> \</div\> \<div\> \<div\>\<strong\>Calendar\</strong\>\</div\> \<div\>Exploring and selecting dates visually.\</div\> \<div\>Displays navigation and selection of days, months, and years.\</div\> \<div\>Selecting entire week.\</div\> \</div\> \<div\> \<div\>\<strong\>Time Picker\</strong\>\</div\> \<div\>Selecting or entering a specific time.\</div\> \<div\>Supports typing in the input or selecting time from a clock popover.\</div\> \<div\>Setting a meeting time.\</div\> \</div\> \<div\> \<div\>\<strong\>Date Picker\</strong\>\</div\> \<div\>Choosing a single date.\</div\> \<div\>Supports typing a date in the input or selecting a date.\</div\> \<div\>Entering a birth date.\</div\> \</div\> \<div\> \<div\>\<strong\>Date Range Selection\</strong\>\</div\> \<div\>Selecting a date range.\</div\> \<div\>Supports selecting start and end date from the calendar or typing in the input.\</div\> \<div\>Filtering data within a date range.\</div\> \</div\> \<div\> \<div\>\<strong\>Date/Time Picker\</strong\>\</div\> \<div\>Selecting both date and time in one interaction.\</div\> \<div\>Supports date and time selection in a combined component.\</div\> \<div\>Scheduling an appointment.\</div\> \</div\>

For detailed design guidelines, see the individual pages for each component variant.

<a id="page-related-links"></a>

## Related Links

<a id="page-guidelines"></a>

#### Guidelines

**Components**\
[Calendar](../../../ui-elements/calendar.md#page-top)\
[Date Picker](../../../ui-elements/date-picker.md#page-top)\
[Date/Time Picker](../../../ui-elements/datetime-picker.md#page-top)\
[Date Range Selection](../../../ui-elements/date-range-selection.md#page-top)\
[Time Picker](../../../ui-elements/time-picker.md#page-top)

<a id="page-implementation"></a>

#### Implementation

**SAPUI5**\
[Calendar](https://ui5.sap.com/#/entity/sap.ui.unified.Calendar) (samples)\
[Calendar](https://ui5.sap.com/#/api/sap.ui.unified.Calendar) (API reference)\
[Date Picker](https://ui5.sap.com/#/entity/sap.m.DatePicker) (samples)\
[Date Picker](https://ui5.sap.com/#/api/sap.m.DatePicker) (API reference)\
[Date/Time Picker](https://ui5.sap.com/#/entity/sap.m.DateTimePicker) (samples)\
[Date/Time Picker](https://ui5.sap.com/#/api/sap.m.DateTimePicker) (API reference)\
[Date Range Selection](https://ui5.sap.com/#/entity/sap.m.DateRangeSelection) (samples)\
[Date Range Selection](https://ui5.sap.com/#/api/sap.m.DateRangeSelection) (API reference)\
[Time Picker](https://ui5.sap.com/#/entity/sap.m.TimePicker) (samples)\
[Time Picker](https://ui5.sap.com/#/api/sap.m.TimePicker) (API reference)

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/date-and-time-pickers-overview": {"": "page-top", "date-and-time-pickers---overview": "page-top", "intro": "page-intro", "variants": "page-variants", "calendar": "page-calendar", "time-picker": "page-time-picker", "date-picker": "page-date-picker", "date-range-selection": "page-date-range-selection", "datetime-picker": "page-datetime-picker", "component-usage-guidance": "page-component-usage-guidance", "related-links": "page-related-links", "guidelines": "page-guidelines", "implementation": "page-implementation"}} -->
