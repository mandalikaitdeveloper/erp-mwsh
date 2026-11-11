# Dynamic Date Range

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/dynamic-date-range-2)

The dynamic date range is a standalone control that offers a choice of absolute and relative dates, using different offsets from the current date.

<a id="page-sapmdynamicdaterange"></a>

#### sap.m.DynamicDateRange

<a id="tab-usage"></a>

[Sumber Usage](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/dynamic-date-range-2/usage)

<a id="usage-intro"></a>

## Intro

The dynamic date range is a standalone control that offers a choice of absolute and relative dates, using different offsets from the current date.

<a id="usage-when-to-use"></a>

## When to Use

<a id="usage-use-the-dynamic-date-range-if"></a>

#### Use the dynamic date range if:

- You want to let users choose from a flexible set of absolute and relative dates and date ranges.
- Your use case requires relative dates.

<a id="usage-do-not-use-the-dynamic-date-range-if"></a>

#### Do not use the dynamic date range if:

- Users need to select a date range manually and can do this with a simple [date range selection](date-range-selection.md#page-top).

<a id="usage-components"></a>

## Components

The dynamic date range has two main components:

1. Input with a button
2. Dropdown list with options

![Dynamic date range components](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/dynamic-date-range-2/media_129e4349aa26ec0008952dcdf3d21650e74e780f5.png?width=750&format=png&optimize=medium)

Dynamic date range components

<a id="usage-available-values"></a>

### Available Values

The control offers 42 default options for selecting dates, which cover different use cases. Also, application development teams can implement custom options and plug them into the control.

guideline

If you offer the option ***Last X Days*** and/or ***Next X Days***, also include the options ***Yesterday*** and ***Tomorrow*** respectively.

This ensures that the display field automatically shows *Yesterday* or *Tomorrow* when the value for X is “1” (Last 1 Day, Next 1 Day).

<a id="usage-single-dates"></a>

#### Single Dates

- Date
- Today
- Yesterday
- Tomorrow
- First Day in This Week
- Last Day in This Week
- First Day in This Month
- Last Day in This Month
- First Day in This Quarter
- Last Day in This Quarter
- First Day in This Year
- Last Day in This Year
- Date and Time

<a id="usage-date-ranges"></a>

#### Date Ranges

- From/To
- From/To (Date and Time)
- From
- To
- From (Date and Time)
- To (Date and Time)
- Year to Date
- Date to Year

- Last x Minutes / Hours / Days / Weeks / Months / Quarters / Years
- Next x Minutes / Hours / Days / Weeks / Months / Quarters / Years
- Today -X / \+Y

<a id="usage-weeks"></a>

#### Weeks

- This Week
- Last Week
- Next Week

<a id="usage-months"></a>

#### Months

- Month
- Month in Year
- This Month
- Last Month
- Next Month

<a id="usage-quarters"></a>

#### Quarters

- This Quarter
- Last Quarter
- Next Quarter
- First Quarter
- Second Quarter
- Third Quarter
- Fourth Quarter

<a id="usage-years"></a>

#### Years

- This Year
- Last Year
- Next Year

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/dynamic-date-range-2/media_165a8c96fce3814edd758646415364121201caf33.png?width=750&format=png&optimize=medium)

Dynamic date range components

<a id="usage-behavior-and-interaction"></a>

## Behavior and Interaction

If the user selects an option that requires specific user input, a subscreen opens for entering the values.

The existing [date picker](date-picker.md#page-top) control is used for selecting dates.

![Selecting a single date with the calendar](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/dynamic-date-range-2/media_116d018d2d4cfa2f0cd237d308ef97a7d9764f803.png?width=750&format=png&optimize=medium)

*Selecting a single date with the calendar*

The dynamic date control also comes with more complex options for selecting relative dates. For example, “**Today -X / \+Y**” days allows users to enter a timeframe that includes the current day by entering the number of days before “today” and the number of days after “today”.

!['Today -x / \+y' option to select a date range that includes the current day](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/dynamic-date-range-2/media_158b630633199fb7439099505c590a2c05adf72af.png?width=750&format=png&optimize=medium)

*'Today -X / \+Y' option to select a date range that includes the current day*

<a id="usage-responsiveness"></a>

## Responsiveness

On desktop devices, clicking the input icon for the dynamic date range opens a dropdown list with the predefined options.

![Dynamic date range in compact mode](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/dynamic-date-range-2/media_105d9517a2107f9feccc271424c7d67903474d504.jpg?width=750&format=jpg&optimize=medium)

*Dynamic date range in compact mode*

On mobile devices, tapping the input icon for the dynamic date range opens a full screen dialog. The dialog closes when the user selects a date or date range, or when the user taps *Cancel*.

![Dynamic date range on mobile devices](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/dynamic-date-range-2/media_18f3dd10fb1b9711f20e53f1ec9a7f9e94459872a.png?width=750&format=png&optimize=medium)

*Dynamic date range on mobile devices*

<a id="usage-top-tips"></a>

## Top Tips

- Only offer options that are relevant for your use case.
- You can also add your own values, if necessary.
- If you use your own values, provide human readable text.

<a id="usage-related-links"></a>

## Related Links

<a id="usage-elements-and-controls-1"></a>

#### Elements and Controls

- [Dynamic Date](https://www.sap.com/internal/fiori-design-web/wp-admin/post.php?vc_action=vc_inline&post_id=244699&post_type=subpost) (guidelines)
- [Date Picker](date-picker.md#page-top) (guidelines)

<a id="usage-implementation-1"></a>

#### Implementation

- [Dynamic Date Range](https://ui5.sap.com/#/entity/sap.m.DynamicDateRange/sample/sap.m.sample.DynamicDateRange) (SAPUI5 samples)

<!-- SAP Fiori tabs: /design-system/fiori-design-web/v1-154/ui-elements/dynamic-date-range-2/usage -->

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/ui-elements/dynamic-date-range-2": {"": "page-top", "dynamic-date-range": "page-top", "sapmdynamicdaterange": "page-sapmdynamicdaterange", "usage": "tab-usage", "intro": "usage-intro", "when-to-use": "usage-when-to-use", "use-the-dynamic-date-range-if": "usage-use-the-dynamic-date-range-if", "do-not-use-the-dynamic-date-range-if": "usage-do-not-use-the-dynamic-date-range-if", "components": "usage-components", "available-values": "usage-available-values", "single-dates": "usage-single-dates", "date-ranges": "usage-date-ranges", "weeks": "usage-weeks", "months": "usage-months", "quarters": "usage-quarters", "years": "usage-years", "behavior-and-interaction": "usage-behavior-and-interaction", "responsiveness": "usage-responsiveness", "top-tips": "usage-top-tips", "related-links": "usage-related-links", "elements-and-controls-1": "usage-elements-and-controls-1", "implementation-1": "usage-implementation-1"}, "/design-system/fiori-design-web/v1-154/ui-elements/dynamic-date-range-2/usage": {"": "tab-usage", "intro": "usage-intro", "when-to-use": "usage-when-to-use", "use-the-dynamic-date-range-if": "usage-use-the-dynamic-date-range-if", "do-not-use-the-dynamic-date-range-if": "usage-do-not-use-the-dynamic-date-range-if", "components": "usage-components", "available-values": "usage-available-values", "single-dates": "usage-single-dates", "date-ranges": "usage-date-ranges", "weeks": "usage-weeks", "months": "usage-months", "quarters": "usage-quarters", "years": "usage-years", "behavior-and-interaction": "usage-behavior-and-interaction", "responsiveness": "usage-responsiveness", "top-tips": "usage-top-tips", "related-links": "usage-related-links", "elements-and-controls-1": "usage-elements-and-controls-1", "implementation-1": "usage-implementation-1"}} -->
