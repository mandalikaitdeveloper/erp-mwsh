# Calendar Card

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/calendar-card)

The calendar card is an interactive calendar for a single entity, such as a person. It shows a chronological list of appointments for the selected date.

<a id="tab-usage"></a>

[Sumber Usage](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/calendar-card/usage)

information

The calendar card is already available in SAPUI5, but cannot currently be consumed in the SAP S/4HANA environments (on premise and cloud).

<a id="usage-intro"></a>

## Intro

The calendar card is an interactive calendar for a single entity, such as a person. It shows a chronological list of appointments for the selected date.

The calendar card is an [integration card](cards.md#page-top) that uses the generic structure of the [sap.f.card](https://sapui5nightly.int.sap.eu2.hana.ondemand.com/#/entity/sap.f.Card) control.

<a id="usage-when-to-use"></a>

## When to Use

You can use the calendar card to show a calendar for one person, based on the [single planning calendar](single-planning-calendar.md#page-top).

Do not use it to show multiple appointments/calendars. Use the [planning calendar](planning-calendar.md#page-top) instead.

<a id="usage-components"></a>

## Components

1. **Header**: Basic information about the calendar card, including the title, subtitle, and appointment counter.
2. **Calendar title**: Title set by the application team. Use a title that reflects the use of the calendar in your application context.
3. **Calendar subtitle**: Subtitle set by the application team to further qualify the focus of the calendar.
4. **Counter**: Indicates how many appointments are displayed on the card and how many exist for the selected day overall.
5. **Calendar navigation**: Users can navigate to the previous/next period (for example previous/next month) or use the picker to select the month and year directly.
6. **Calendar with interactive days**: Interactive calendar, showing the selected day, current day, and special days.
7. **Legend**: In-place legend. You can specify the number of items that are shown. The *More (x)* text indicates how many legend items are hidden.

- The different types of legend items are indicated by different shapes: Squares refer to highlighted days, circles refer to types of appointment.
- Group titles from the [planning calendar legend](planning-calendar.md) are not shown in the calendar card.

1. **Appointment list**: Shows appointments for the selected day. You can define the number of visible appointments.
2. **Appointment duration:** Indicates the duration using a dynamic combination of start date, duration, and end date. The format is determined automatically based on the user’s locale.
3. **Appointment**: The appointment can have an icon, a title, and a subtitle.

- The appointment title and subtitle do not wrap. If there is insufficient space on the card, the text is truncated.

1. **Indicator for more appointments**: The *More* button indicates that additional appointments exist for the selected day.

- You can define a navigation target for the button (recommended). This is typically the detail app containing all the appointments.

![Components of a calendar card](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/calendar-card/media_1cf998dde09d9c7b19ba8439e201941eb05d3aae2.jpg?width=750&format=jpg&optimize=medium)

*Components of a calendar card*

guideline

- Define a suitable navigation target for the header area.
- To give users easy access to the full list of appointments, define a suitable navigation target for the *More* button at the end of the appointment list.
- To keep the calendar card simple, display only the most important legend items.

<a id="usage-behavior-and-interaction"></a>

## Behavior and Interaction

<a id="usage-calendar-card-header"></a>

### Calendar Card Header

When a day is selected, the counter adapts to show the number of appointments for that day (visible appointments/total appointments).

If a navigation target has been defined, clicking the navigation header opens the corresponding application.

<a id="usage-selecting-a-date"></a>

### Selecting a Date

Instead of offering a date picker in a popover, the calendar card changes views in place and allows the user to drill in.

At each level, the user can select the relevant period, navigate back and forth using the *Previous* and *Next* arrows, or drill down to the next level using the date picker.

\<div\> \<div\>Drill-\<br\>down\<br\>Level\</div\> \<div\>View\</div\> \<div\>Selection\</div\> \<div\>Previous/Next Arrows\</div\> \<div\>Date Picker Display\</div\> \<div\>View Opened by Date Picker Link\</div\> \</div\> \<div\> \<div\>1\</div\> \<div\>Days in the month\</div\> \<div\>Day\</div\> \<div\>Previous month, next month\</div\> \<div\>Selected month and year\</div\> \<div\>Months in the selected year\</div\> \</div\> \<div\> \<div\>2\</div\> \<div\>Months in the year\</div\> \<div\>Month\</div\> \<div\>Previous year, next year\</div\> \<div\>Selected year\</div\> \<div\>Years in a year interval\</div\> \</div\> \<div\> \<div\>3\</div\> \<div\>Years in a year interval\</div\> \<div\>Year\</div\> \<div\>Previous year interval, next year interval\</div\> \<div\>Selected year interval\</div\> \<div\>Set of year intervals\</div\> \</div\> \<div\> \<div\>4\</div\> \<div\>Set of year intervals\</div\> \<div\>Year interval\</div\> \<div\>Previous set of year intervals, next set of year intervals\</div\> \<div\>n/a\</div\> \<div\>n/a\</div\> \</div\>

![Calendar card \- Picker views](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/calendar-card/media_1370a689a2e1e2c1db8386139e20b4c6499d66713.jpg?width=750&format=jpg&optimize=medium)

*Calendar card \- Picker views*

<a id="usage-appointment-list"></a>

### Appointment List

When a day is selected, the appointment list adapts to show the appointments for that day.

If a navigation target has been set for the appointment, clicking the appointment navigates to the corresponding application (one click area).

If additional appointments exist, and a navigation target has been defined, clicking *More* opens the corresponding application.

<a id="usage-responsiveness"></a>

## Responsiveness

The responsive behavior of the calendar card depends on the container control of the host environment (for example, SAP Fiori launchpad). The size of the card adapts dynamically to the size of the container.

<a id="usage-width"></a>

### Width

Calendar cards adapt to the available width. If the width exceeds 589 px, the card switches automatically from a 1-column layout to a 2-column layout.

\<div\> \<div\>Width\</div\> \<div\>Layout\</div\> \</div\> \<div\> \<div\>295 px (minimum width)\</div\> \<div\>1 column\</div\> \</div\> \<div\> \<div\>295 – 589 px\</div\> \<div\>1 column\</div\> \</div\> \<div\> \<div\>\> 589 px\</div\> \<div\>2 columns\</div\> \</div\>

You configure the width of the calendar card by specifying the number of grid columns. The width of the card (and thus the breakpoint for the 2-column layout) is then determined by the grid.

![1-column layout \- wider card shows more legend items](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/calendar-card/media_11df5b36cfbdb40e5a6bc8503a6a24d3ef220ead4.png?width=750&format=png&optimize=medium)

*1-column layout \- wider card shows more legend items*

![1-column layout and corresponding 2-column layout showing more appointments](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/calendar-card/media_1d7821c240d426c99e226b37c951acb2864f30571.jpg?width=750&format=jpg&optimize=medium)

*1-column layout and corresponding 2-column layout showing more appointments*

guideline

When defining the number of grid columns for your calendar card:

- Ensure a minimum width of 295 px (minimum size for the calendar).
- To enable the two column layout on larger screens (recommended), allow more than 589 px.

<a id="usage-height"></a>

### Height

The height of the calendar card is determined by the content (no scrolling possible). It depends on the number of appointments that exist for the selected day and the maximum **number of visible appointments** you have defined.

When the width exceeds 589px and the card rearranges into two columns, and the height of the card shrinks. The minimum number of rows is determined by the number of visible appointments.

**Note**: If the calendar card snaps to the grid row (depending on overall card snapping behavior), this will sometimes result in blank space in the card.

guideline

To prevent the card from becoming too tall, show only a reasonable number of appointments.

<a id="usage-top-tips"></a>

## Top Tips

- Keep the legend as simple as possible.
- Consider the height of the card when you define the number of visible appointments.

<a id="usage-related-links"></a>

## Related Links

<a id="usage-guidelines-1"></a>

#### Guidelines

**Components**

- [Card](cards.md#page-top)
- [Planning Calendar](planning-calendar.md#page-top)

<a id="usage-implementation-1"></a>

#### Implementation

**SAPUI5**

- [Calendar Card](https://ui5.sap.com/test-resources/sap/ui/integration/demokit/cardExplorer/webapp/topics/overview/cardTypes.html#calendar) (Card Explorer)

<!-- SAP Fiori tabs: /design-system/fiori-design-web/v1-154/ui-elements/calendar-card/usage -->

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/ui-elements/calendar-card": {"": "page-top", "calendar-card": "page-top", "usage": "tab-usage", "intro": "usage-intro", "when-to-use": "usage-when-to-use", "components": "usage-components", "behavior-and-interaction": "usage-behavior-and-interaction", "calendar-card-header": "usage-calendar-card-header", "selecting-a-date": "usage-selecting-a-date", "appointment-list": "usage-appointment-list", "responsiveness": "usage-responsiveness", "width": "usage-width", "height": "usage-height", "top-tips": "usage-top-tips", "related-links": "usage-related-links", "guidelines-1": "usage-guidelines-1", "implementation-1": "usage-implementation-1"}, "/design-system/fiori-design-web/v1-154/ui-elements/calendar-card/usage": {"": "tab-usage", "intro": "usage-intro", "when-to-use": "usage-when-to-use", "components": "usage-components", "behavior-and-interaction": "usage-behavior-and-interaction", "calendar-card-header": "usage-calendar-card-header", "selecting-a-date": "usage-selecting-a-date", "appointment-list": "usage-appointment-list", "responsiveness": "usage-responsiveness", "width": "usage-width", "height": "usage-height", "top-tips": "usage-top-tips", "related-links": "usage-related-links", "guidelines-1": "usage-guidelines-1", "implementation-1": "usage-implementation-1"}} -->
