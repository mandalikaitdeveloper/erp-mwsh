# Date Range Picker

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/date-range-picker-web-component)

The date range picker allows users to enter a date range by either typing two dates in the input field or selecting a date range in the calendar.

<a id="page-ui5-daterange-picker"></a>

#### ui5-daterange-picker

## Usage

<a id="tab-usage"></a>

[Sumber Usage](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/date-range-picker-web-component/usage)

<a id="usage-intro"></a>

### Intro

The date range picker allows users to enter a date range by either typing two dates in the **input field** or selecting a date range in the **calendar**.

The date range picker can also be used to enter a single date.

![Picture](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/date-range-picker-web-component/media_1f201b688c51f6104860ff9895b26d73cf2da5465.png?width=750&format=png&optimize=medium)

*Basic date range picker*

<a id="usage-when-to-use"></a>

### When to Use

Do

Use the date range picker if:

- Users need to enter a date range and you know that the keyboard is not the primary device used for navigating the app.

Don't

Don’t use the date range picker if:

- Users need to enter a date and a time. In this case, use the [date picker](date-picker-web-component.md#page-top) or [time picker](https://sap.github.io/ui5-webcomponents/playground/?path=/docs/main-timepicker--docs) instead.
- Selecting ranges is not the user’s primary goal. In this case, use the simple [date picker](date-picker-web-component.md#page-top).
- If the keyboard is the primary device used for navigating the app, use two [input fields](input-web-component.md#page-top). This allows the user to jump quickly from field to field.

<a id="usage-anatomy"></a>

### Anatomy

1. **Date input field**: Field for typing in dates directly. It contains a mask.
2. **Text**: A placeholder or the selected/typed text.
3. **Date range picker button**: Button that opens the calendar.
4. **Calendar**: See the [calendar](calendar-web-component.md#page-top) guideline for more details.
5. **Current date**
6. **Selected date range**

![Picture](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/date-range-picker-web-component/media_14e3985c178ec40c1630cfb09911bb8687e483711.png?width=750&format=png&optimize=medium)

*Anatomy of the date range picker*

<a id="usage-types"></a>

### Types

The date picker supports Gregorian, Japanese, Buddhist, Islamic and Persian calendars. You can use a **single calendar type** only, or show **two calendar types –** one primary and one secondary.

<a id="usage-restricted-date-range"></a>

#### Restricted Date Range

You can set **minimum and maximum dates**. In this case, the user can only select dates within the approved range.

![Picture](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/date-range-picker-web-component/media_1d2b1e8e600fce41d7a79fbbf8bf8852b9b9160f7.png?width=750&format=png&optimize=medium)

*Minimum/maximum dates, specific date format*

<a id="usage-predefined-date-range"></a>

#### Predefined Date Range

You can set a predefined date range that is selected by default when the user opens the calendar. The user can still change the dates.

![Picture](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/date-range-picker-web-component/media_10ef7271da76c13bbdddc6cd753197af813e27e86.png?width=750&format=png&optimize=medium)

*Predefined date range, custom delimiter*

<a id="usage-behavior-and-interaction"></a>

### Behavior and Interaction

<a id="usage-selection"></a>

#### Selection

**Date range:** After selecting a start date, hovering over another date turns the dates in between to light blue, indicating that they are in the selected range. When the user selects an end date, the calendar closes and the range appears in the date input field.

**Single date:** To enter a single date, the user can type one date into the input field, or select the same day as the start and end date in the calendar.

<a id="usage-shortcuts"></a>

#### Shortcuts

The following shortcuts are available for entering specific dates:

- “today”
- “yesterday”
- “in x days”
- “x days ago”
- “yesterday – today”
- “x days ago – in x days”

<a id="usage-restricted-date-range-1"></a>

#### Restricted Date Range

If minimum and maximum dates have been set, selection and navigation to dates outside this range is disabled.

<a id="usage-formatting"></a>

#### Formatting

When users enter a date in the input field, it must comply with the required date format. For instance, if the format pattern is yyyy-MM-dd, the user should input a date like 2015-07-30.

Supported format options are based on patterns using Unicode Locale Data Markup Language (LDML) date format notation.

guideline

Whenever possible, we recommend using the **user's default date format** for clarity and familiarity.

If technical constraints prevent supporting the default format, opt for a **medium format** instead. In most locales, the medium format displays four-digit years, like DD/MM/YYYY or MM-DD-YYYY, which helps users quickly identify the year.

<a id="usage-related-links"></a>

### Related Links

<a id="usage-components-1"></a>

##### Components

- [Calendar](calendar-web-component.md#page-top)
- [Date Picker](date-picker-web-component.md#page-top)
- [Input](input-web-component.md#page-top)

<a id="usage-implementation-1"></a>

##### Implementation

- [Date Range Picker](https://sap.github.io/ui5-webcomponents/components/DateRangePicker/)\
  (UI5 Web Components documentation)
- [Date Picker](https://sap.github.io/ui5-webcomponents/components/DatePicker/)\
  (UI5 Web Components documentation)

## Style

<a id="tab-style"></a>

[Sumber Style](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/date-range-picker-web-component/style)

<a id="style-accessing-the-component-in-the-sap-web-ui-kit"></a>

### Accessing the component in the SAP Web UI Kit

The SAP Web UI Kit represents the visual appearance of the component. Design characteristics such as color, metrics and general states can be directly inspected. All the variants of the component can be turned on and off when used in a design file via the property list on the right side of the canvas.

[https://www.figma.com/proto/sJJYBiIu2FVY2MFYmvM1Gx/%CD%8F?page-id\=239%3A3633\&node-id\=239-3634\&viewport\=864%2C520%2C0.45\&t\=xFj5GTPFfoJXTMMA-1\&scaling\=scale-down-width\&content-scaling\=fixed](https://www.figma.com/proto/sJJYBiIu2FVY2MFYmvM1Gx/%CD%8F?page-id=239%3A3633&node-id=239-3634&viewport=864%2C520%2C0.45&t=xFj5GTPFfoJXTMMA-1&scaling=scale-down-width&content-scaling=fixed)

<a id="style-related-links"></a>

### Related Links

[Design Language Basics](../foundations/visual/look-feel-and-wording.md#page-top)

Check the Visual Foundations section for design language essentials.

<!-- SAP Fiori tabs: /design-system/fiori-design-web/v1-154/ui-elements/date-range-picker-web-component/usage /design-system/fiori-design-web/v1-154/ui-elements/date-range-picker-web-component/style -->

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/ui-elements/date-range-picker-web-component": {"": "page-top", "date-range-picker": "page-top", "ui5-daterange-picker": "page-ui5-daterange-picker", "usage": "tab-usage", "intro": "usage-intro", "when-to-use": "usage-when-to-use", "anatomy": "usage-anatomy", "types": "usage-types", "restricted-date-range": "usage-restricted-date-range", "predefined-date-range": "usage-predefined-date-range", "behavior-and-interaction": "usage-behavior-and-interaction", "selection": "usage-selection", "shortcuts": "usage-shortcuts", "restricted-date-range-1": "usage-restricted-date-range-1", "formatting": "usage-formatting", "related-links": "usage-related-links", "components-1": "usage-components-1", "implementation-1": "usage-implementation-1", "style": "tab-style", "accessing-the-component-in-the-sap-web-ui-kit": "style-accessing-the-component-in-the-sap-web-ui-kit"}, "/design-system/fiori-design-web/v1-154/ui-elements/date-range-picker-web-component/usage": {"": "tab-usage", "intro": "usage-intro", "when-to-use": "usage-when-to-use", "anatomy": "usage-anatomy", "types": "usage-types", "restricted-date-range": "usage-restricted-date-range", "predefined-date-range": "usage-predefined-date-range", "behavior-and-interaction": "usage-behavior-and-interaction", "selection": "usage-selection", "shortcuts": "usage-shortcuts", "restricted-date-range-1": "usage-restricted-date-range-1", "formatting": "usage-formatting", "related-links": "usage-related-links", "components-1": "usage-components-1", "implementation-1": "usage-implementation-1"}, "/design-system/fiori-design-web/v1-154/ui-elements/date-range-picker-web-component/style": {"": "tab-style", "accessing-the-component-in-the-sap-web-ui-kit": "style-accessing-the-component-in-the-sap-web-ui-kit", "related-links": "style-related-links"}} -->
