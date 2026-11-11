# Calendar

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/calendar)

The calendar component lets users select a single date, multiple days, entire week, or a date range. The calendar shows all time-related data (year, month, week, day, date) at a glance. It also allows users to navigate directly from one month or year to another, or to display multiple months.

<a id="tab-usage"></a>

[Sumber Usage](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/calendar/usage)

This guideline now covers both SAPUI5 and SAP Web Components. [Learn more](../discover/get-started/ui-elements-sap-design-system.md#page-transition-to-unified-component-guidelines).

Information

Icon

false

<a id="usage-intro"></a>

## Intro

The calendar is a UI component used to select a single date, multiple days, or a date range. It displays time-related data such as year, month, and date, and supports navigation between months and years, including multi-month views.

![Calendar showing November 2025 with day 4 as the current date.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/calendar/media_1b9ae3bfdb8341664578f229634ebdf5ffabd6642.png?width=750&format=png&optimize=medium)

Calendar

<a id="usage-component-availability"></a>

### Component availability

This component is available in the following libraries:

\<div\> \<div data-valign\="middle"\>Library\</div\> \<div data-valign\="middle"\>Technical Name\</div\> \<div data-valign\="middle"\>Identifier\</div\> \</div\> \<div\> \<div data-valign\="middle"\>SAPUI5 Demo Kit\</div\> \<div\>\<a href\="https%3A%2F%2Fui5.sap.com%2F%23%2Fentity%2Fsap.ui.unified.Calendar"\>sap.ui.unified.Calendar\</a\>\</div\> \<div data-valign\="middle"\>:badge, info, large, \_, SAPUI5:\</div\> \</div\> \<div\> \<div data-valign\="middle"\>SAP Web Components\</div\> \<div data-valign\="middle"\>\<a href\="https%3A%2F%2Fui5.github.io%2Fwebcomponents%2Fcomponents%2FCalendar%2F"\>ui5-calendar\</a\>\</div\> \<div data-valign\="middle"\>:badge, info, large, \_, SAP Web Components:\</div\> \</div\> \<div\> \<div data-valign\="middle"\>SAP Fiori for Web UI Kit (Figma)\</div\> \<div data-valign\="middle"\>\<a href\="https%3A%2F%2Fwww.figma.com%2Fcommunity%2Ffile%2F1494295794601744471"\>Calendar\</a\>\</div\> \<div data-valign\="middle"\>:badge, info, large, \_, Figma:\</div\> \</div\>

<a id="usage-when-to-use"></a>

## When to Use

**Do**

Use the calendar to:

- Let users select a single date, multiple days, entire week, or a date range.
- Display multiple months at once.
- Provide a date selection control that is always visible and prominent.
- Help users view the year, month, week, and date together when making a selection, for example when choosing a date based on the day of the week.
- Allow users to select dates visually and avoid ambiguity caused by locale-specific date formats, such as day-month-year or month-day-year.
- Highlight special days or hide and disable specific dates.

**Don't**

Don’t use the calendar to:

- Allow entering large amounts of data. Use the [date picker](date-picker.md#page-top) instead.
- Handle scenarios where the keyboard is the primary input method. Use the [date picker](date-picker.md#page-top) instead.
- Display a permanently visible calendar when screen space is limited.
- Support scenarios where selecting a date range is the user’s primary task. Use [date range selection](date-range-selection.md#page-top) instead.
- Display a range of weekdays in a single row. Use the [calendar date interval](calendar-date-interval.md#page-top) instead.
- Compare calendars from multiple people. Use the [planning calendar](planning-calendar.md#page-top) instead.
- Select combined date and time values. Use the [date/time picker](datetime-picker.md#page-top) instead.

toptip

- Use mixed calendar views only when users need to work across different calendar systems.
- Set minimum and maximum dates to restrict selection and prevent invalid or irrelevant choices.
- Support the selection of weeks by calendar week numbers for week-based planning.
- Show calendar week numbers only when users benefit from weekly planning.
- Mark non-working days as consistent blocks and position them adjacent to weekends.
- Highlight irregular holidays or events as special days and explain them using a legend.
- Support multiple-month view when selection across two months is likely (for example, planning a vacation).
- Provide a “Today” icon button to let users quickly navigate back to the current date.

<a id="usage-anatomy"></a>

## Anatomy

The calendar supports date, month, and year view and consists of the following elements:

1. **Previous month button:** Moves calendar view back to previous month.
2. **Month view button:** Opens the view for selecting a specific month.
3. **Year view button:** Opens the view for selecting a specific year.
4. **Next month button:** Moves calendar view to next month.
5. **Days of the week:** Displays the names of the weekdays (for example, Mon, Tue, Wed, Thu, Fri, Sat, Sun).
6. **Today:** Indicates the current day on the calendar.
7. **Non-working day:** Marks weekends or other non-working days.
8. **Days from next month:** Displays days from adjacent months for easier navigation.
9. **Selected day:** Highlights the day currently chosen by the user.
10. **Working day:** Regular weekday displayed in the calendar grid.
11. **Calendar weeks (optional):** Displays week numbers.

![Calendar anatomy with numbered pointers 1–11 identifying navigation buttons (months, years), days of the week, today, non-working days, selected day, and calendar weeks.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/calendar/media_1d01c54f591c5d8a86e823d9ae1e8509e1dd5902f.png?width=750&format=png&optimize=medium)

Calendar anatomy

<a id="usage-month-view"></a>

### Month view

1. **Previous year button**
2. **Year view button**
3. **Next year button**
4. **Selected month button**

![Year view calendar showing 12 months, with navigation controls for the previous and next year and the selected year.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/calendar/media_1f1df2e8d497e2bf5edeb5d44e86ec50cbc8379a8.png?width=750&format=png&optimize=medium)

Month view calendar anatomy

<a id="usage-year-view"></a>

### Year view

1. **Previous year range button**
2. **Year range button**
3. **Next year range button**
4. **Selected year button**

![Year view calendar showing 20 years (2015–2034), with navigation controls for the previous and next 20-year range and the selected year.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/calendar/media_1d95a09a79ab1c8af775de6acb8e007c5d0fa3bd5.png?width=750&format=png&optimize=medium)

Year view calendar anatomy

<a id="usage-types"></a>

## Types

There are three calendar types based on the selection behavior:

**A. Single-day selection**\
**B. Multiple-day selection**\
**C. Range selection**

![Three calendars showing single-day selection, multiple-day selection, and date range selection.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/calendar/media_1a63a0af9eea2a836759c887ed13340227403aac1.png?width=750&format=png&optimize=medium)

Single day, multiple day, and range selection calendar types

There are also types based on the level of granularity users can select:

**A. Month view**\
**B. Year view**\
**C. Year range view**

![Three calendars showing month view (12 months, Jan–Dec), year view (20 years, 2015–2034), and year range view (8 ranges of 20 years each).](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/calendar/media_128683aa2170c34ae7374dd7ec1850596b59c1657.png?width=750&format=png&optimize=medium)

Month view, year view, and year range view

<a id="usage-mixed-calendar"></a>

### Mixed calendar

Displays two calendar systems together, allowing users to view and select dates across both systems on one calendar. Each day cell shows the corresponding dates from both calendars.

![Mixed calendar showing two combined calendar systems in a day view.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/calendar/media_187ce20862c3a6a6cc7aeacbac9035da7f82facbb.png?width=750&format=png&optimize=medium)

Mixed calendar

<a id="usage-multiple-months-view-badge-info-large-_-sapui5-only"></a>

### Multiple months view :badge, info, large, \_, SAPUI5 Only:

Displays two months vertically one under another, allowing users to select dates across month boundaries. It supports single day, multiple day, week, or date range selection.

**Note**: This view supports displaying multiple months. However, we recommend showing two.

![Two-month calendar view in vertical orientation showing November and December 2025\.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/calendar/media_161accd6891c68ab81bccdc2ce0c8b9b7a725613f.png?width=750&format=png&optimize=medium)

Multiple months view \- vertical orientation

<a id="usage-states"></a>

## States

The calendar component supports states that indicate interaction and status. Each state communicates the current status and supports navigation.

<a id="usage-component-states"></a>

### Component states

The dates in the calendar support two states: enabled and disabled.

**A. Enabled state:** Displays an interactive date.

**B. Disabled state:** Displays a non-interactive date.

![Calendar component showing an enabled date (A) and a disabled date (B).](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/calendar/media_1e8406960f0b3e2edb40d03e58d81d358b1d52e90.png?width=750&format=png&optimize=medium)

Calendar component states

For more information, see [Component States](../foundations/interaction/states/interaction-foundations-component-states.md#page-top).

<a id="usage-interaction-states"></a>

### Interaction states

The enabled date cells support two interaction states: regular and hover.

**A. Regular:** Displays the default state.

**B. Hover:** Displays the hover state when the cursor is over an enabled date cell.

![Calendar showing regular state (A) and hover state (B), with the hover state highlighted.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/calendar/media_1c995d3ae3634ea03e45f7e8d888c2b1cd0bd37b0.png?width=750&format=png&optimize=medium)

Calendar interaction states

For more information, see [Interaction States](../foundations/interaction/states/interaction-foundations-interaction-states.md#page-top).

<a id="usage-focus-state"></a>

### Focus state

The focus state indicates which element is focused.

**A. Unfocused:** Displays the default, unfocused state.

**B. Focused:** Displays a visible focus border around the date (for example: 25th), month, or year.

![Calendar showing unfocused (A) and focused (B) date cells.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/calendar/media_14b2b8327fbb43b61695fa45d5ce9eb81b8230593.png?width=750&format=png&optimize=medium)

Calendar focus state

For more information, see [Focus States](../foundations/interaction/states/interaction-foundations-focus-states.md#page-top).

<a id="usage-selection-state"></a>

### Selection state

Selection state is applied after the user selects an element. The selected element is visually distinct from other elements.

**A. Unselected:** Displays the default, unselected state.

**B. Selected:** Displays the selected state, visually distinct from unselected elements.

![Calendar showing unselected (A) and selected (B) date cells.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/calendar/media_17c2acb2ffa7795523be628301d945d9c2b56fc9f.png?width=750&format=png&optimize=medium)

Calendar selection state

For more information, see [Selection States](../foundations/interaction/states/interaction-foundations-selection-states.md#page-top).

<a id="usage-behavior-and-interaction"></a>

## Behavior and Interaction

The behavior and interaction of the calendar depends on the calendar type. Some interactions are only available for specific calendar types.

<a id="usage-selection"></a>

### Selection

The calendar supports different types of selection:

- **Single day:** The user can select a single day at a time.
- **Multiple days:** The user can select multiple random non-consecutive days.
- **Range:** The user can select multiple days from a start date to an end date.

<a id="usage-single-day-selection"></a>

### Single-day selection

The user can select a single day. The selected day remains selected when navigating across months. Clicking the same day twice deselects it.

On touch devices, interaction is similar but without hover. Use a single-finger tap gesture. For more information, see [Gestures](../foundations/interaction/gestures.md#page-top).

![Two-calendar sequence showing selection of a single day using a mouse.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/calendar/media_155a16c5befb0fe7a3a961aa904d73ee09e5f651c.png?width=750&format=png&optimize=medium)

Using mouse device to select a day in the calendar

<a id="usage-multiple-day-selection"></a>

### Multiple-day selection

The user can select multiple non-consecutive days by clicking each day individually. Clicking the selected days again deselects them.

![Two-calendar sequence showing selection of non-consecutive days using a mouse.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/calendar/media_164396049b5e2dfe6a9d58df06b09cbb2da2f6fd0.png?width=750&format=png&optimize=medium)

Using mouse device to select multiple days from the calendar

<a id="usage-selecting-a-date-range"></a>

### Selecting a date range

The user can select a date range by clicking on the first day and then the last day. All days in between are selected. The selected range is preserved while switching between months.

![Two-calendar sequence showing selection of a date range using a mouse.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/calendar/media_123c1bb09aed9512ae133e74f9d211c448e62a539.png?width=750&format=png&optimize=medium)

Using mouse device to select date range from the calendar

<a id="usage-selecting-an-entire-week-badge-info-large-_-sapui5-only"></a>

### Selecting an entire week :badge, info, large, \_, SAPUI5 Only:

If the calendar week number is displayed, users can select an entire week by clicking its week number. The selected week is preserved when switching between months, even if the week spans across two months.

![Two-calendar sequence showing selection of an entire week by clicking the week number.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/calendar/media_12af4d84f62c7d6786a714b982cfb75c9ef6d5394.png?width=750&format=png&optimize=medium)

Selecting an entire week using mouse device

<a id="usage-month-and-year-navigation-flow"></a>

### Month and year navigation flow

The user can navigate through months, years, and year range by clicking the previous/next calendar buttons and selecting the month, year, or year range controls.

<a id="usage-changing-months-with-previousnext-buttons"></a>

#### Changing months with previous/next buttons

Clicking the navigation buttons moves to the previous or next month within the same year.

![Two-calendar sequence (November and December 2025\) showing navigation between months using previous and next buttons.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/calendar/media_1f79e1488f5cdfa4a82869686886643c9844ceae9.png?width=750&format=png&optimize=medium)

Navigating through different months using the previous/next buttons

<a id="usage-changing-months-in-month-view"></a>

#### Changing months in month view

When selecting the month at the top, the calendar switches to a month view, showing all months of the year. After selection, the calendar returns to the day view and displays the chosen month.

![Two-calendar sequence showing selection of a month from the header in the first calendar, switching to month view with all 12 months, and highlighting November 2025 in the second calendar.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/calendar/media_16085c65f06eb2c8a0a17a52122754e9ea3ffcdae.png?width=750&format=png&optimize=medium)

Changing months in month view

<a id="usage-changing-years-in-year-view"></a>

#### Changing years in year view

Clicking the year button at the top opens the year view of the calendar. After a year is chosen, the calendar returns to the day view and displays the selected year.

![Two-calendar sequence showing selection of a month from the header in the first calendar, switching to month view with all 12 months, and highlighting November 2025 in the second calendar.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/calendar/media_1e0e3812131805b85d84905515b391ed01bdf949b.png?width=750&format=png&optimize=medium)

Changing years in year view

<a id="usage-changing-year-range"></a>

#### Changing year range

Selecting the year range button at the top opens the year range view of the calendar. After a range is chosen, the calendar returns to the year view and displays the selected year.

![Two-calendar sequence showing selection of a year range (2015 \- 2034\) from the header in the first calendar, switching to year range view with multiple 20-year ranges, and highlighting 2015–2034 in the second calendar.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/calendar/media_1350f33912c7802cb9f2ea8fa46669510ac2c1696.png?width=750&format=png&optimize=medium)

Changing year range in the year range view

<a id="usage-two-month-calendar-navigation--vertical"></a>

### Two-month calendar navigation – vertical

In the two-month view, the user can navigate through months via previous/next buttons. The months change with a step of one month. Example: October – November changes to November – December.

![Two-calendar sequence showing vertical two-month view, navigating from October–November 2025 to November–December 2025 using the next button.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/calendar/media_1df79bfa9b0cc6cc52b2d11e0852f402d8b5334b7.png?width=750&format=png&optimize=medium)

Navigating through different pair of months using the previous/next buttons – vertical orientation

<a id="usage-tooltip"></a>

### Tooltip

The calendar supports tooltips for:

- Previous/Next buttons
- Month view and year buttons
- Today
- Special days
- Non-working days
- Current day button if enabled

For detailed guidance on interaction patterns and tooltip behavior, refer to the [Tooltip](../foundations/best-practices/ui-elements/using-tooltips.md#page-top).

![Two-calendar sequence showing tooltips on navigation buttons, month and year controls, today, special days, and non-working days.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/calendar/media_1638402541068a436d9a19989aa414bdb8504304d.png?width=750&format=png&optimize=medium)

Calendar tooltips

<a id="usage-responsiveness"></a>

## Responsiveness

Use the calendar within a responsive layout container. The calendar itself is not responsive.

The calendar is optimized for both cozy and compact content densities.

- **Compact** reduces the dimensions to display more information within the interface, making it suitable for devices operated with a mouse and keyboard.
- **Cozy** uses larger dimensions optimized for fingertip interaction, supporting touch devices.

For more information, see [Content Density (Cozy and Compact)](../foundations/visual/cozy-compact.md#page-top).

![Two calendars showing compact mode (A) and cozy mode (B), with reduced spacing in compact mode and larger spacing in cozy mode.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/calendar/media_1c5a3365b5ac505559551004f4a7c3b6ad92ee813.png?width=750&format=png&optimize=medium)

Calendar in compact and cozy mode

<a id="usage-multiple-month-view-switches-to-one-month-view-in-cozy-mode"></a>

### Multiple-month view switches to one-month view in cozy mode

When using the multi-month view, the calendar adjusts based on screen size. On small screens, only a one-month calendar is displayed.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/calendar/media_116072724e04d5ef966ecd55030ef4cd3df1b52b6.png?width=750&format=png&optimize=medium)

Responsiveness from two-month view to a single-month view on mobile device

<a id="usage-accessibility"></a>

## Accessibility

SAP follows international standards, such as WCAG and WAI-ARIA, and strives to make our business solutions accessible and inclusive.

For more information, see [Accessibility in SAP Fiori](https://www.sap.com/design-system/fiori-design-web/discover/sap-design-system/product-standards/accessibility-in-sap-fiori) and the [Accessibility Design Tools Handbook](https://www.sap.com/documents/2023/11/bc210d8b-977e-0010-bca6-c68f7e60039b.html).

<a id="usage-keyboard-navigation"></a>

### Keyboard navigation

The following keyboard combinations are supported by the SAPUI5 calendar component.

\<div\> \<div\>Key Combination\</div\> \<div\>What it Does\</div\> \</div\> \<div\> \<div\>\<strong\>Space or Enter\</strong\>\</div\> \<div\> \<p\>If the focus is on a day/month/year, selects it. On second press of SPACE/Enter deselects the day.\</p\> \<p\>If the focus is on the month/year button, opens the corresponding view.\</p\> \<p\>If focus is on a month, selects this month. If focus is on a year, selects this year.\</p\> \</div\> \</div\> \<div\> \<div\> \<p\>\<strong\>Shift \+ Page Up\</strong\>\</p\> \<p\>\<strong\>Alt \+ Page Up\</strong\>\</p\> \</div\> \<div\>Moves the focus to the same day in the previous year.\</div\> \</div\> \<div\> \<div\> \<p\>\<strong\>Shift \+ Page Down\</strong\>\</p\> \<p\>\<strong\>Alt \+ Page Down\</strong\>\</p\> \</div\> \<div\>Moves the focus to the same day in the next year.\</div\> \</div\> \<div\> \<div\>\<strong\>Ctrl \+ Shift \+ Page Up\</strong\>\</div\> \<div\>Navigates ten years backward.\</div\> \</div\> \<div\> \<div\>\<strong\>Ctrl \+ Shift \+ Page Down\</strong\>\</div\> \<div\>Navigates ten years forward.\</div\> \</div\> \<div\> \<div\> \<p\>\<strong\>Home\</strong\>\</p\> \<p\>\<strong\>End\</strong\>\</p\> \</div\> \<div\>Navigates to the first or last day of the week. If the month view is open, navigates to the first or last month of the current row. If the year view is open, navigates to the first or last year of the current row.\</div\> \</div\> \<div\> \<div\> \<p\>\<strong\>Ctrl \+ Home\</strong\>\</p\> \<p\>\<strong\>Ctrl \+ End\</strong\>\</p\> \</div\> \<div\>Navigates to the first or last day of the month. If the month view is open, navigates to the first or last month of the current year. If the year view is open, navigates to the first or last year of the current year range.\</div\> \</div\> \<div\> \<div\>Interval Selection\</div\> \<div\>\</div\> \</div\> \<div\> \<div\>\<strong\>Ctrl \+ Space\</strong\>\</div\> \<div\>Selects and deselects the currently focused date.\</div\> \</div\> \<div\> \<div\>Month View Navigation\</div\> \<div\>\</div\> \</div\> \<div\> \<div\> \<p\>\<strong\>Page Up\</strong\>\</p\> \<p\>\<strong\>Page Down\</strong\>\</p\> \</div\> \<div\> \<p\>If the month view is open, navigates to the same month of the previous or next year.\</p\> \<p\>If the year view is open, navigates to the previous or next year range.\</p\> \</div\> \</div\> \<div\> \<div\>Year View Navigation\</div\> \<div\>\</div\> \</div\> \<div\> \<div\>\<strong\>F6\</strong\>\</div\> \<div\>Moves the focus to the first element in the tab chain of the next F6-group.\</div\> \</div\> \<div\> \<div\>\<strong\>Shift \+ F6\</strong\>\</div\> \<div\>Backwards navigation.\</div\> \</div\> \<div\> \<div\> \<p\>\<strong\>Alt \+ Down Arrow\</strong\>\</p\> \<p\>\<strong\>Alt \+ Up Arrow\</strong\>\</p\> \</div\> \<div\>Moves it to the first element in the tab chain of the next or previous F6-group.\</div\> \</div\>

<a id="usage-screen-reader-support"></a>

### Screen reader support

For details on screen reader support and Accessible Rich Internet Applications (ARIA), see the [UI5 Screen Reader Support](https://ui5.sap.com/#/topic/33fae3482358438e93daea5232527093) and [WAI-ARIA Authoring](https://www.w3.org/TR/wai-aria-1.2/).

<a id="usage-content"></a>

## Content

<a id="usage-mixed-calendar-1"></a>

### Mixed calendar

The mixed calendar view supports a combination of two different calendars into one calendar view. The number of weeks is not available for this type of calendar.

![Three calendars showing a mixed calendar in day view (A), month view (B), and year view (C).](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/calendar/media_12649bca4a1d6e55541e40fa37c9205f6d6859b4a.png?width=750&format=png&optimize=medium)

Mixed calendar in day view (A), month view (B) and year view (C).

<a id="usage-legend"></a>

### Legend

The legend explains days with special markings and colors used in the calendar. It includes 20 placeholders for custom colors and a set of standard colors:

**A. Standard:** Legend items such as today, selected, working day, and non-working day.

**B. Special:** Legend items such as appointments or other irregular events. The appointment section includes color values for different appointment types, which must be configured in the app.

The legend can appear next to the calendar or be accessed via a *Special Days* button.

![Calendar legend showing standard items and 10 custom-colored special days.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/calendar/media_1cd4ecf93108b9277d141665d7e810fa68b9aca8e.png?width=750&format=png&optimize=medium)

Calendar legend showing 4 standard and 10 custom-colored items

<a id="usage-localization"></a>

### Localization

The calendar supports left-to-right (LTR) and right-to-left (RTL) reading directions. All features are supported in both directions.

![Calendar showing left-to-right (LTR) layout with days ordered Monday to Sunday.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/calendar/media_1497df202c231600c26e749a2e142619b65dd2f66.png?width=750&format=png&optimize=medium)

Left-to-right calendar

![Calendar showing right-to-left (RTL) layout with days ordered Sunday to Monday and mirrored navigation.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/calendar/media_1f39b5ed9fe245797c5037abe146f59c8e112d64b.png?width=750&format=png&optimize=medium)

Right-to-left calendar

<a id="usage-features"></a>

## Features

<a id="usage-supported-calendars"></a>

### Supported calendars

The calendar supports five calendar types – Gregorian (default), Islamic, Japanese (A), Persian (B), and Buddhist (C).

![Three calendars showing Japanese calendar (A), Persian calendar (B), and Buddhist calendar (C).](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/calendar/media_16e91fb0530de09486e7da8eb56d53b6db5af5c87.png?width=750&format=png&optimize=medium)

Examples of Japanese, Persian, and Buddhist calendars

<a id="usage-setting-calendar-weeks"></a>

### Setting calendar weeks

The calendar lets you configure the first day of the week and the first week of the year by selecting a calendar convention. Available conventions include Default, which is based on the active format locale, ISO 8601 (A), Middle Eastern (B), and Western Traditional (C).

![Three calendars showing default (A), Middle Eastern (B), and Western traditional (C) week configurations.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/calendar/media_1871f91feef44e8bb40974d66f568fa68b6d7ec1b.png?width=750&format=png&optimize=medium)

Calendars using the ISO 8601, Middle Eastern, or Western Traditional convention

<a id="usage-showinghiding-calendar-week-numbers"></a>

### Showing/Hiding calendar week numbers

The calendar can display or hide the week numbers based on the configuration settings. This feature is typically used in views where planning by week is relevant.

![Two calendars showing week numbers enabled and hidden.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/calendar/media_1d743a699826fdb91034c46159abf8f1b3ec66def.png?width=750&format=png&optimize=medium)

Calendar examples with and without week numbers

<a id="usage-pre-selected-date-or-range"></a>

### Pre-selected date or range

It is possible to define a pre-selected date or a specific date range that appears automatically when the user first opens the calendar. New selections will clear the pre-selected dates.

![Two calendars showing a pre-selected date and a pre-selected date range.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/calendar/media_165c0c8a0898ca6cdffde07b24584116bc4d079db.png?width=750&format=png&optimize=medium)

Calendar with a pre-selected date or date range

<a id="usage-adjusting-calendar-width-badge-info-large-_-sapui5-only"></a>

### Adjusting calendar width :badge, info, large, \_, SAPUI5 Only:

The calendar is not responsive, but you can adjust its width depending on the use case. This helps maintain visual balance, readability, and alignment with surrounding UI elements.

![Two calendars showing different widths: wider and reduced.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/calendar/media_14a37f0e957f6b962d9ca4309de429899aabd4dc4.png?width=750&format=png&optimize=medium)

Calendar with modified width

<a id="usage-startend-of-the-week-badge-info-large-_-sapui5-only"></a>

### Start/End of the week :badge, info, large, \_, SAPUI5 Only:

Each weekday can be set as the first day of the week in the calendar (for example, Tuesday, Wednesday, or any other day). Changing the start of the week affects the visual order of weekdays, week boundaries, and related calculations such as week numbers, helping users interpret dates more intuitively within their local or business context.

![Calendar showing weekday order starting with Tuesday.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/calendar/media_1dcc5e7c7d83eefa82510427adc2679a3a83fb707.png?width=750&format=png&optimize=medium)

Calendar showing Tuesday as a first day of the week

<a id="usage-restricted-date-range"></a>

### Restricted date range

The calendar can be configured with a minimum and a maximum date that restrict the range of selectable days. Dates outside the defined range are visually disabled and cannot be chosen.

**Note**: The today’s date can be focusable even if it is not in the defined range.

![Calendar showing disabled dates outside a defined selectable range.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/calendar/media_1368fcb1ed8300b4985edc3bab5fb1a4686fd473c.png?width=750&format=png&optimize=medium)

Calendar with restricted date range

<a id="usage-disabled-dates"></a>

### Disabled dates

The calendar dates can be disabled (for example, 11th, 12th, 13th, and 25th). Unlike the restricted date range, those dates can be random and non-consecutive. The disabled dates can’t be selected and are not focusable.

![Calendar showing specific dates disabled and unavailable for selection.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/calendar/media_19bf3f7e63ca1c07a162c08f88302f1ae5d4e632f.png?width=750&format=png&optimize=medium)

Calendar with disabled dates

<a id="usage-non-working-days"></a>

### Non-working days

The calendar allows the definition of non-working days. They should follow a consistent pattern and be adjacent to the weekend days.

**Note:** If you need to mark random days, highlight them as special days with legend.

![Calendar showing non-working days highlighted and unavailable for selection.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/calendar/media_101fdbc8256268689f9713bac0c8b25162f8e94ce.png?width=750&format=png&optimize=medium)

Calendar with marked non-working days

<a id="usage-custom-initial-focus-date-badge-info-large-_-sapui5-only"></a>

### Custom initial focus date :badge, info, large, \_, SAPUI5 Only:

By default, the calendar displays the current day without a focus. You can configure it to apply focus to a predefined date, guiding the user’s attention. For example, in a booking flow, focus can be set to the first available date, helping users immediately see and select a valid option.

![Calendar showing a pre-focused date highlighted.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/calendar/media_1a23d85a2a962faf75061e6170f7856d0917b03f0.png?width=750&format=png&optimize=medium)

Calendar with pre-focused date

<a id="usage-current-date-badge-info-large-_-sapui5-only"></a>

### Current date :badge, info, large, \_, SAPUI5 Only:

The current date can be enabled as a quick navigation through the “Today” button, which jumps the calendar to the current date. When used in month, year or year-range picker view, the calendar navigates to the default date picker view and highlights today.

![Calendar showing a Today button for quick navigation to the current date.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/calendar/media_1a945598a4c09aaf2f34271d1da520b561b0a638e.png?width=750&format=png&optimize=medium)

Calendar with “Today” button

<a id="usage-framework-comparison"></a>

## Framework Comparison

Some behaviors differ between frameworks due to implementation specifics. The table below summarizes the differences between SAPUI5 and SAP Web Components and lists the framework-specific patterns.

\<div\> \<div\>Feature\</div\> \<div\>SAPUI5\</div\> \<div\>SAP Web Components\</div\> \</div\> \<div\> \<div\>The calendar can display two months in vertical alignment. For more information, see the \<a href\="https://www.sap.com/design-system/fiori-design-web/ui-elements/calendar#multiple-months-view"\>Multiple months view\</a\> section.\</div\> \<div\>Available\</div\> \<div\>Not available\</div\> \</div\> \<div\> \<div\>The user can select the whole week by clicking on the week number. For more information, see the \<a href\="https://www.sap.com/design-system/fiori-design-web/ui-elements/calendar#selecting-an-entire-week"\>Selecting an entire week\</a\> section.\</div\> \<div\>Available\</div\> \<div\>Not available\</div\> \</div\> \<div\> \<div\>The calendar width can be adjusted depending on the use case. For more information, see the \<a href\="https://www.sap.com/design-system/fiori-design-web/ui-elements/calendar#adjusting-calendar-width"\>Adjusting calendar width\</a\> section.\</div\> \<div\>Available\</div\> \<div\>Not available\</div\> \</div\> \<div\> \<div\>Each weekday can be set as the first day of the week in the calendar. For more information, see the \<a href\="https://www.sap.com/design-system/fiori-design-web/ui-elements/calendar#startend-of-the-week"\>Start/End of the week\</a\> section.\</div\> \<div\>Available\</div\> \<div\>Not available\</div\> \</div\> \<div\> \<div\>The initial focus date can be customized to any target date. For more information, see the \<a href\="https://www.sap.com/design-system/fiori-design-web/ui-elements/calendar#custom-initial-focus-date"\>Custom initial focus date\</a\> section.\</div\> \<div\>Available\</div\> \<div\>Not available\</div\> \</div\> \<div\> \<div\>The “Today” button can be enabled as a quick navigation component. For more information, see the \<a href\="https://www.sap.com/design-system/fiori-design-web/ui-elements/calendar#current-date"\>Current date\</a\> section.\</div\> \<div\>Available\</div\> \<div\>Not available\</div\> \</div\>

<a id="usage-related-links"></a>

## Related Links

<a id="usage-guidelines-1"></a>

#### Guidelines

**Components**

[Date/Time Picker](datetime-picker.md#page-top)\
[Date Range Selection](date-range-selection.md#page-top)\
[Calendar Date Interval](calendar-date-interval.md#page-top)\
[Planning Calendar](planning-calendar.md#page-top)\
[Gestures](../foundations/interaction/gestures.md#page-top)

<a id="usage-implementation-1"></a>

#### Implementation

**SAPUI5**

[Calendar](https://ui5.sap.com/#/entity/sap.ui.unified.Calendar) (samples)\
[Calendar](https://ui5.sap.com/#/api/sap.ui.unified.Calendar) (API reference)

**SAP Web Components**\
[Calendar](https://ui5.github.io/webcomponents/components/Calendar/)\
[Calendar Legend](https://ui5.github.io/webcomponents/components/CalendarLegend/)

<a id="usage-ui-kit-figma"></a>

#### UI Kit (Figma)

[SAP Fiori for Web UI Kit](https://www.figma.com/community/file/1494295794601744471) / Calendar

<!-- SAP Fiori tabs: /design-system/fiori-design-web/v1-154/ui-elements/calendar/usage -->

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/ui-elements/calendar": {"": "page-top", "calendar": "page-top", "usage": "tab-usage", "intro": "usage-intro", "component-availability": "usage-component-availability", "when-to-use": "usage-when-to-use", "anatomy": "usage-anatomy", "month-view": "usage-month-view", "year-view": "usage-year-view", "types": "usage-types", "mixed-calendar": "usage-mixed-calendar", "multiple-months-view-badge-info-large-_-sapui5-only": "usage-multiple-months-view-badge-info-large-_-sapui5-only", "states": "usage-states", "component-states": "usage-component-states", "interaction-states": "usage-interaction-states", "focus-state": "usage-focus-state", "selection-state": "usage-selection-state", "behavior-and-interaction": "usage-behavior-and-interaction", "selection": "usage-selection", "single-day-selection": "usage-single-day-selection", "multiple-day-selection": "usage-multiple-day-selection", "selecting-a-date-range": "usage-selecting-a-date-range", "selecting-an-entire-week-badge-info-large-_-sapui5-only": "usage-selecting-an-entire-week-badge-info-large-_-sapui5-only", "month-and-year-navigation-flow": "usage-month-and-year-navigation-flow", "changing-months-with-previousnext-buttons": "usage-changing-months-with-previousnext-buttons", "changing-months-in-month-view": "usage-changing-months-in-month-view", "changing-years-in-year-view": "usage-changing-years-in-year-view", "changing-year-range": "usage-changing-year-range", "two-month-calendar-navigation--vertical": "usage-two-month-calendar-navigation--vertical", "tooltip": "usage-tooltip", "responsiveness": "usage-responsiveness", "multiple-month-view-switches-to-one-month-view-in-cozy-mode": "usage-multiple-month-view-switches-to-one-month-view-in-cozy-mode", "accessibility": "usage-accessibility", "keyboard-navigation": "usage-keyboard-navigation", "screen-reader-support": "usage-screen-reader-support", "content": "usage-content", "mixed-calendar-1": "usage-mixed-calendar-1", "legend": "usage-legend", "localization": "usage-localization", "features": "usage-features", "supported-calendars": "usage-supported-calendars", "setting-calendar-weeks": "usage-setting-calendar-weeks", "showinghiding-calendar-week-numbers": "usage-showinghiding-calendar-week-numbers", "pre-selected-date-or-range": "usage-pre-selected-date-or-range", "adjusting-calendar-width-badge-info-large-_-sapui5-only": "usage-adjusting-calendar-width-badge-info-large-_-sapui5-only", "startend-of-the-week-badge-info-large-_-sapui5-only": "usage-startend-of-the-week-badge-info-large-_-sapui5-only", "restricted-date-range": "usage-restricted-date-range", "disabled-dates": "usage-disabled-dates", "non-working-days": "usage-non-working-days", "custom-initial-focus-date-badge-info-large-_-sapui5-only": "usage-custom-initial-focus-date-badge-info-large-_-sapui5-only", "current-date-badge-info-large-_-sapui5-only": "usage-current-date-badge-info-large-_-sapui5-only", "framework-comparison": "usage-framework-comparison", "related-links": "usage-related-links", "guidelines-1": "usage-guidelines-1", "implementation-1": "usage-implementation-1", "ui-kit-figma": "usage-ui-kit-figma"}, "/design-system/fiori-design-web/v1-154/ui-elements/calendar/usage": {"": "tab-usage", "intro": "usage-intro", "component-availability": "usage-component-availability", "when-to-use": "usage-when-to-use", "anatomy": "usage-anatomy", "month-view": "usage-month-view", "year-view": "usage-year-view", "types": "usage-types", "mixed-calendar": "usage-mixed-calendar", "multiple-months-view-badge-info-large-_-sapui5-only": "usage-multiple-months-view-badge-info-large-_-sapui5-only", "states": "usage-states", "component-states": "usage-component-states", "interaction-states": "usage-interaction-states", "focus-state": "usage-focus-state", "selection-state": "usage-selection-state", "behavior-and-interaction": "usage-behavior-and-interaction", "selection": "usage-selection", "single-day-selection": "usage-single-day-selection", "multiple-day-selection": "usage-multiple-day-selection", "selecting-a-date-range": "usage-selecting-a-date-range", "selecting-an-entire-week-badge-info-large-_-sapui5-only": "usage-selecting-an-entire-week-badge-info-large-_-sapui5-only", "month-and-year-navigation-flow": "usage-month-and-year-navigation-flow", "changing-months-with-previousnext-buttons": "usage-changing-months-with-previousnext-buttons", "changing-months-in-month-view": "usage-changing-months-in-month-view", "changing-years-in-year-view": "usage-changing-years-in-year-view", "changing-year-range": "usage-changing-year-range", "two-month-calendar-navigation--vertical": "usage-two-month-calendar-navigation--vertical", "tooltip": "usage-tooltip", "responsiveness": "usage-responsiveness", "multiple-month-view-switches-to-one-month-view-in-cozy-mode": "usage-multiple-month-view-switches-to-one-month-view-in-cozy-mode", "accessibility": "usage-accessibility", "keyboard-navigation": "usage-keyboard-navigation", "screen-reader-support": "usage-screen-reader-support", "content": "usage-content", "mixed-calendar-1": "usage-mixed-calendar-1", "legend": "usage-legend", "localization": "usage-localization", "features": "usage-features", "supported-calendars": "usage-supported-calendars", "setting-calendar-weeks": "usage-setting-calendar-weeks", "showinghiding-calendar-week-numbers": "usage-showinghiding-calendar-week-numbers", "pre-selected-date-or-range": "usage-pre-selected-date-or-range", "adjusting-calendar-width-badge-info-large-_-sapui5-only": "usage-adjusting-calendar-width-badge-info-large-_-sapui5-only", "startend-of-the-week-badge-info-large-_-sapui5-only": "usage-startend-of-the-week-badge-info-large-_-sapui5-only", "restricted-date-range": "usage-restricted-date-range", "disabled-dates": "usage-disabled-dates", "non-working-days": "usage-non-working-days", "custom-initial-focus-date-badge-info-large-_-sapui5-only": "usage-custom-initial-focus-date-badge-info-large-_-sapui5-only", "current-date-badge-info-large-_-sapui5-only": "usage-current-date-badge-info-large-_-sapui5-only", "framework-comparison": "usage-framework-comparison", "related-links": "usage-related-links", "guidelines-1": "usage-guidelines-1", "implementation-1": "usage-implementation-1", "ui-kit-figma": "usage-ui-kit-figma"}} -->
