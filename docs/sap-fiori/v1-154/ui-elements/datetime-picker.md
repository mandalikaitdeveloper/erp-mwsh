# Date/Time Picker

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/datetime-picker)

The date/time picker allows users to select date and time values in a combined input.

<a id="tab-usage"></a>

[Sumber Usage](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/datetime-picker/usage)

This guideline now covers both SAPUI5 and SAP Web Components. [Learn more](../discover/get-started/ui-elements-sap-design-system.md#page-transition-to-unified-component-guidelines).

Information

Icon

false

<a id="usage-intro"></a>

## Intro

The date/time picker is a UI component that lets users select both date and time values within a unified input field. It combines a calendar view with time selection, supporting both compact and cozy display modes.

![Date/time picker showing date and time of "Nov 4, 2025, 10:30 AM" in the input field with a calendar icon on the far right.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/datetime-picker/media_1aad48cb12a73298b5dff10de1ca0b3436a14cb9e.png?width=750&format=png&optimize=medium)

Date/time picker

<a id="usage-component-availability"></a>

### Component availability

This component is available in the following libraries:

\<div\> \<div data-valign\="middle"\>Library\</div\> \<div data-valign\="middle"\>Technical Name\</div\> \<div data-valign\="middle"\>Identifier\</div\> \</div\> \<div\> \<div data-valign\="middle"\>SAPUI5 Demo Kit\</div\> \<div\>\<a href\="https%3A%2F%2Fui5.sap.com%2F%23%2Fentity%2Fsap.m.DateTimePicker"\>sap.m.DateTimePicker\</a\>\</div\> \<div data-valign\="middle"\>:badge, info, large, \_, SAPUI5:\</div\> \</div\> \<div\> \<div data-valign\="middle"\>SAP Web Components\</div\> \<div data-valign\="middle"\>\<a href\="https%3A%2F%2Fui5.github.io%2Fwebcomponents%2Fcomponents%2FDateTimePicker%2F"\>ui5-date-time-picker\</a\>\</div\> \<div data-valign\="middle"\>:badge, info, large, \_, SAP Web Components:\</div\> \</div\> \<div\> \<div data-valign\="middle"\>SAP Fiori for Web UI Kit (Figma)\</div\> \<div data-valign\="middle"\>\<a href\="https%3A%2F%2Fwww.figma.com%2Fcommunity%2Ffile%2F1494295794601744471"\>Date Time Picker\</a\>\</div\> \<div data-valign\="middle"\>:badge, info, large, \_, Figma:\</div\> \</div\>

<a id="usage-when-to-use"></a>

## When to Use

**Do**

Use the date/time picker to:

- Let the user select both date and time in a single input field.

**Don't**

Don’t use the date/time picker to:

- Let the user select only a date. Use the [date picker](date-picker.md#page-top) instead.
- Let the user select only a time. Use the [time picker](time-picker.md#page-top) instead.

toptip

- Define minimum and maximum limits to restrict date and time selection to an approved range.
- Configure minute and second step values to create predictable increments for time selection.
- Allow users to manually enter values and rely on the component to parse valid input automatically.
- Offer a “current date” or “current time” shortcut to help users return quickly to the present moment.
- Use interaction and value states to provide clear visual and semantic feedback during user input.
- Use Compact or Cozy modes to adapt the component to different screen sizes.
- Use an icon button, text button, or link to trigger the opening of the popover when space is limited or when required by application logic.
- Provide tooltips on the date/time picker button and calendar or clock selection interfaces to improve clarity and discoverability.
- Support week numbers when the business use case requires weekly planning.
- Show a timezone indicator when the input depends on regional time accuracy.
- Use mixed calendar mode when you need to support two calendar systems in a single view.

<a id="usage-anatomy"></a>

## Anatomy

A date/time picker consists of the following elements:

1. **Date/time picker input field:** Displays the selected value and enables manual entry.
2. **Date/time picker button:** Opens a popover for selecting date and time.
3. **Time picker container:** Displays the clock interface and lets users select a time in hours, minutes and seconds.
4. **Footer:** Provides the *OK* and *Cancel* actions.
5. **Date picker container:** Displays the calendar for selecting a date.

![Anatomy of date/time picker with numbered pointers for its different elements: input field, calendar icon button, time container, footer with OK button and cancel link, and date container.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/datetime-picker/media_1151cc4f49d7bbeb71e142d828ed66d506185e24d.png?width=750&format=png&optimize=medium)

Data/time picker anatomy

guideline

For more details on date and time containers, see the [date picker](date-picker.md#page-top) and the [time picker](time-picker.md#page-top).

<a id="usage-types"></a>

## Types

<a id="usage-basic-datetime-picker"></a>

### Basic date/time picker

The date/time picker lets users select both the date (day, month, and year) and time (hours, minutes, and seconds) in a combined input.

![Basic date/time picker popover with calendar and clock interface open below the input field.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/datetime-picker/media_12366cabf57210368f32c516b71c751ebaf5939a7.png?width=750&format=png&optimize=medium)

Basic date/time picker

<a id="usage-restricted-date-range"></a>

### Restricted date range

The date/time picker component can be configured with minimum and maximum limits so the user can select only within the valid range.

![Restricted date/time picker with minimum and maximum date limits highlighted respectively in the calendar popover.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/datetime-picker/media_14075ba6cce482695cfc3428eb5f64eaa770143d2.png?width=750&format=png&optimize=medium)

Restricted date/time picker

<a id="usage-states"></a>

## States

The date/time picker incorporates various states to ensure a clear and intuitive user experience, enhancing both interaction and status validation. Each state visually communicates the component's current status and supports user navigation.

<a id="usage-component-states"></a>

### Component states

**A. Enabled:** The component is interactive and can receive input.

**B. Disabled:** The component is not interactive and cannot receive input.

**C. Read-only:** The value is visible but cannot be edited.

![Date/time picker component states: enabled (interactive), disabled (not interactive), and read-only (visible but not editable).](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/datetime-picker/media_1cbfebe1ad60cc2386887298e35e1d465dd8c7e0f.png?width=750&format=png&optimize=medium)

Date/time picker component states

For more information, see [Component States](../foundations/interaction/states/interaction-foundations-component-states.md#page-top).

<a id="usage-interaction-states"></a>

### Interaction states

The date/time picker has five interaction states, which represent different parts of the component:

**A. Regular:** The default state of the input field and the button.\
**B. Hover on input:** When the cursor hovers over the input field.\
**C. Hover on button:** When the cursor hovers over the date/time picker button.\
**D. Active:** The input field is focused, allowing the user to enter or edit text.\
**E. Active button state:** The date/time picker button is active, displaying the calendar and the clock.

![Date/time picker interaction states: regular, hover on input, hover on button, active input, and down.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/datetime-picker/media_1933d980ecbb8e17ae6b2e87077f0e75f0e1fdafa.png?width=750&format=png&optimize=medium)

Date/time picker interaction states

For more information, see [Interaction States](../foundations/interaction/states/interaction-foundations-interaction-states.md#page-top).

<a id="usage-value-states"></a>

### Value states

The date/time picker input field supports four value states to indicate validation and guidance: negative, critical, positive, and information. Each state is represented by a distinct semantic color to help users quickly understand the meaning: red for negative (A), yellow for critical (B), green for positive (C), and blue for information (D).

![Date/time picker value states: negative (red), critical (yellow), positive (green), and information (blue).](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/datetime-picker/media_1de0de5bad80f6ad214a90cf83e73b24db2a75152.png?width=750&format=png&optimize=medium)

Date/time picker value states

For more information, see [How to Use Semantic Colors](../foundations/best-practices/ui-elements/how-to-use-semantic-colors.md#page-top).

<a id="usage-value-states-with-value-state-message"></a>

### Value states with value state message

**A. Negative:** Signals an error and instructs the user to correct the value.

**B. Critical:** Indicates a potential issue that requires attention but is not an error.

**C. Positive:** Confirms a valid input.

Note: The positive state does not display a message popover.

**D. Information:** Displays general information or guidance that is not critical but can help users complete their tasks.

![Date/time picker value state messages with popovers below the input field for negative (red), critical (yellow), positive (green), and information states (blue).](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/datetime-picker/media_1db6d7856ddf43985825f5f473b80e85e796aff3c.png?width=750&format=png&optimize=medium)

Date/time picker value states with value state message

For more information, see [Value States](../foundations/interaction/states/interaction-foundations-value-states.md#page-top).

<a id="usage-focus-state"></a>

### Focus state

The focus state determines which component receives the user input when using an input device, such as a keyboard. By default, the focus is on the current date, but another date can be set as the initial focus if needed, depending on the app’s context or user flow.\
**A. Unfocused** state applies to all date and time units that are not focused.\
**B. Focused** state is visualized by an additional border around the focused date time units.

![Date/time picker component displayed in unfocused and focused states on input field and popover elements with an additional border around the focused date and time units on the calendar and clock popover.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/datetime-picker/media_1f83d5b0e847f2a32a65efc749a3147cad6571263.png?width=750&format=png&optimize=medium)

Unfocused and focused states for the date/time picker

guideline

When focus is applied to the hours, minutes, and seconds output, it maintains a selection state. However, for the AM/PM toggle button, the focus is detached and does not follow the selection.

For more information, see [Focus States](../foundations/interaction/states/interaction-foundations-focus-states.md#page-top).

<a id="usage-selection-state"></a>

### Selection state

The selection state indicates which date or time option is currently chosen by the user. The state is applied after the user selects an element, clearly distinguishing the selected element from others.\
**A. Unselected:** The state occurs when an element is not selected, displaying the element in its regular (default) state.\
**B. Selected:** The state shows that an element is selected and visually differs from the unselected state.

![Date/time picker component displaying selected and unselected states for dates and time values, with the selected elements shown with a thin blue border.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/datetime-picker/media_17537b277db97ef8089da3ab51a31496c9f5377d3.png?width=750&format=png&optimize=medium)

Selected and unselected states for the date/time picker

For more information, see [Selection States](../foundations/interaction/states/interaction-foundations-selection-states.md#page-top).

<a id="usage-behavior-and-interaction"></a>

## Behavior and Interaction

<a id="usage-manual-entry"></a>

### Manual entry

The date/time picker component provides the option to manually enter date and time values directly into the input field. The manually typed values should follow the format shown in the placeholder text.

When the user clicks the input field (A), the component becomes active and focused (B). After the user enters a valid date and time according to the expected format, the component automatically parses this value (C). The newly entered date and time then display within the field, reflecting the successful input.

![Three-step sequence of manual date/time entry displaying the input field in default state, followed by active and focused and finally with valid date and time values.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/datetime-picker/media_18d0cfbe73a7d4114fe9368ce7d3307358e0498e7.png?width=750&format=png&optimize=medium)

Date/time picker input field interaction

<a id="usage-datetime-picker-button-and-popover-interaction"></a>

### Date/time picker button and popover interaction

The date/time picker component includes a dedicated button that opens a popover with calendar and clock selection controls. When the user clicks this button (A), the popover (B) appears, providing an intuitive interface for navigating through months and years, selecting a date, and adjusting time values. After choosing the desired date and time, the user confirms the selection by clicking the *OK* button in the footer, which closes the popover and populates the input field. If the user clicks *Cancel* or anywhere outside the popover, the selection is discarded, and the input field retains its placeholder text.

![Two-step sequence showing a click on a date/time picker icon button, followed by opening a popover, and finally clicking OK to confirm the selection.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/datetime-picker/media_1434f98050682a7cb63d576124ab7ccf8262be84b.png?width=750&format=png&optimize=medium)

Date/time picker button and popover interaction

<a id="usage-opening-the-datetime-picker-by-another-component-badge-info-large-_-sapui5-only"></a>

### Opening the date/time picker by another component :badge, info, large, \_, SAPUI5 Only:

The date/time picker can be opened by another component such as text button, icon button, or link. In this case, the component appears as a popover with date and time selection without the input field.

![Two-step sequence showing date/time picker opened as a popover by an icon button, a text button, in this example called “Open Date Time Picker”, or link without input field.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/datetime-picker/media_182e41fdfdcfe998360c014253c3e7987e623e898.png?width=750&format=png&optimize=medium)

Date/time picker opened by another component

<a id="usage-tooltip"></a>

### Tooltip

The date/time picker supports tooltips for the date section, the time section, and the input (optional). For more information and visuals, see the [calendar](calendar.md#page-top) and the [time picker](time-picker.md#page-top).

![Tooltip “Open Picker” appearing on hover above the date/time picker icon button in the far right of the input field.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/datetime-picker/media_1555ed388555fd95a7785f7fe5bd9b968dd8baf03.png?width=750&format=png&optimize=medium)

Tooltip on the date/time picker button

<a id="usage-responsiveness"></a>

## Responsiveness

<a id="usage-datetime-picker-sizes"></a>

### Date/time picker sizes

The date/time picker is responsive and works on all devices and form factors. The examples below illustrate how the component adapts its size and layout based on screen resolution and interaction type. For sizes S and M use Cozy mode, whereas for size L and XL, use Compact mode. For more information, see [Content Density (Cozy and Compact)](../foundations/visual/cozy-compact.md#page-top).

<a id="usage-size-s-smartphones"></a>

### Size S (Smartphones)

On smaller devices, the user can choose the date and time value in arbitrary order by tapping the segmented button on top of the screen. Be aware that the [popover](popover.md#page-top) is superimposed on the [input field](input-field.md#page-top) during the selection process for **mobile S sizes**.\
\
The user can select the desired date from the [calendar](planning-calendar.md#page-top), and the time from the clock. For the time, it’s possible to select hours, minutes, and even seconds. Clicking a date in the calendar automatically takes the user to the time selection screen.\
\
When the user selects *OK*, the popover closes, and the selected date and time appear in the input field. When the user selects *Cancel*, the action is canceled, and the input field remains unchanged.

![Date/time picker in size S (smartphone) cozy mode with segmented Date/Time tabs.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/datetime-picker/media_1e0c58fe72523014d56eafd825f7050d3d1a10ea3.png?width=750&format=png&optimize=medium)

Date/time picker in size S cozy mode

<a id="usage-size-m-tablets"></a>

### Size M (Tablets)

The popover opens as a standard overlay near the [input field](input-field.md#page-top), offering a balanced layout that supports both touch input and manual text entry. The interaction is the same as that on Size S.

![Date/time picker in size M (tablet) cozy mode with segmented Date/Time tabs.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/datetime-picker/media_1dde0e8face95edcdd1a2076c9554434b043d2c0c.png?width=750&format=png&optimize=medium)

Date/time picker in size M cozy mode

<a id="usage-size-l-desktops"></a>

### Size L (Desktops)

The date/time picker appears as a [popover](popover.md#page-top) when the user clicks the date/time button in the [input field](input-field.md#page-top). The user can then select the desired date from the calendar and the time from the clock. For the time, it’s possible to select hours, minutes, and seconds.\
\
When the user clicks the *OK* button, the popover closes, and the selected date and time appear in the input field. When the user selects *Cancel*, the action is canceled, and the input field remains unchanged.\
\
If there is no value in the input field, no date is selected. The user needs to explicitly pick a date from the calendar. If a date is already selected and the user changes the year or the month, the date selection is cleared, and the user needs to pick again.

![Date/time picker in size L (desktop) compact mode as popover.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/datetime-picker/media_14e11da29ec07a1691ee73b66c08e38f490ce2ac2.png?width=750&format=png&optimize=medium)

Date/time picker in size L compact mode

<a id="usage-accessibility"></a>

## Accessibility

SAP follows international standards, such as WCAG and WAI-ARIA, and strives to make our business solutions accessible and inclusive.

For more information, see [Accessibility in SAP Fiori](https://www.sap.com/design-system/fiori-design-web/discover/sap-design-system/product-standards/accessibility-in-sap-fiori) and the [Accessibility Design Tools Handbook](https://www.sap.com/documents/2023/11/bc210d8b-977e-0010-bca6-c68f7e60039b.html).

<a id="usage-keyboard-navigation"></a>

### Keyboard navigation

The following keyboard combinations are supported by the SAPUI5 Date/time picker component.

Note that, in addition to the standard behaviors, the date/time picker introduces specific focus management between the date picker container and the time picker container. For more information on date selection and time navigation, see the [date picker](date-picker.md#page-top) and the [time picker](time-picker.md#page-top).

\<div\> \<div\>Key Combination\</div\> \<div\>What it Does\</div\> \</div\> \<div\> \<div\>\<strong\>Tab\</strong\>\</div\> \<div\> \<p\>By default, focus starts on the \<strong\>current date\</strong\> in the date picker.\<br\>Pressing \<strong\>Tab\</strong\> moves the focus to the \<strong\>Hours output field\</strong\> in the time picker container.\</p\> \<p\>If a different date is defined as the initial focus, pressing \<strong\>Tab\</strong\> still moves focus to the \<strong\>Hours output field\</strong\>.\</p\> \<p\>Whenever focus is moved to a new date, pressing \<strong\>Tab\</strong\> transfers focus to the \<strong\>Hours output field\</strong\> in the time picker container.\</p\> \</div\> \</div\> \<div\> \<div\>\<strong\>Shift \+ Tab\</strong\>\</div\> \<div\>When focus is on the \<strong\>Hours output field\</strong\>, pressing \<strong\>Shift \+ Tab\</strong\> moves the focus back to the \<strong\>previously focused date\</strong\> in the date picker container.\</div\> \</div\>

<a id="usage-screen-reader-support"></a>

### Screen reader support

For details on screen reader support and Accessible Rich Internet Applications (ARIA), see [UI5 Screen Reader Support](https://ui5.sap.com/#/topic/33fae3482358438e93daea5232527093) and [WAI-ARIA Authoring](https://www.w3.org/TR/wai-aria-1.2/).

<a id="usage-content"></a>

## Content

<a id="usage-placeholder"></a>

### Placeholder

If no specific placeholder is defined, the date/time picker displays a placeholder with a sample date of December 31 of the current year and a sample time of 23:59:58, formatted according to the format pattern. If the sample date is invalid, the closest valid year-end, highest valid month-end, or highest valid date is used in descending order.

![Two date/time picker input fields showing different placeholders: one with a sample date of December 31 2025 and time of 11:59 PM; and another with a date of 12/31/2025 and sample time of 23:59:58.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/datetime-picker/media_1facc9906f75082d75389a93bd655d4b77b2e1dd3.png?width=750&format=png&optimize=medium)

Date/time picker with different format pattern

<a id="usage-formatting-dates-and-times"></a>

### Formatting dates and times

You can use three different types of date and time formats: **short**, **medium**, and **long**. The formatting and order of the values differ based on the local settings that have been configured in the browser.

![Three date/time picker input fields showing placeholders with different length and format: short, medium and long.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/datetime-picker/media_1a1e1bf6c8f8e2e6d325d1077be1108e1294a2996.png?width=750&format=png&optimize=medium)

Formatting dates and times examples

guideline

For guidelines and information on the SAPUI5 date and time formatters, see [formatting dates](../foundations/best-practices/ui-elements/formatting/formatting-dates.md#page-top) and [formatting times](../foundations/best-practices/ui-elements/formatting/formatting-time.md#page-top).

<a id="usage-special-dates-with-legend-badge-info-large-_-sapui5-only"></a>

### Special dates with legend :badge, info, large, \_, SAPUI5 Only:

For irregular or non-recurring events, the date/time picker supports special dates that can be highlighted in the calendar. Provide a legend whenever special dates are displayed to explain the meaning of the highlighted dates. Select from the predefined set of legend colors.\
\
The legend can appear as a static element that stays visible next to the calendar, or as a dynamic option opened through a “Special Days” button. Choose the static or dynamic presentation based on available screen space and legend complexity.

![Date and time picker with special dates highlighted to indicate different event types, explained by a color-coded legend.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/datetime-picker/media_12915927b83052ecffc563619b0d2714d4b1f38e5.png?width=750&format=png&optimize=medium)

Date/time picker with legend

<a id="usage-localization"></a>

### Localization

The date/time picker supports left-to-right (LTR) and right-to-left (RTL) reading directions.

![Date/time picker in a right-to-left (RTL) reading direction, showing localized calendar text, reversed navigation arrows, and right-aligned controls.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/datetime-picker/media_10197d54ef5159b6ca70eb61e7160221a01b3f5d9.png?width=750&format=png&optimize=medium)

Right-to-left text direction in the date/time picker

<a id="usage-features"></a>

## Features

<a id="usage-timezone"></a>

### Timezone

<a id="usage-global-configuration"></a>

#### Global configuration

The date/time picker can rely on both local and global configuration for timezone handling. The implementation determines which timezone is applied for the given use case.

<a id="usage-local-configuration-badge-info-large-_-sapui5-only"></a>

#### Local configuration :badge, info, large, \_, SAPUI5 Only:

The date/time picker can display a timezone next to the selected date and time. This helps users understand which timezone their input refers to, which is especially useful in applications where time accuracy across regions matters.\
\
The timezone is shown inside the input field. When users click on it, a popover appears showing the full name of the timezone.

![Date/time picker showing the selected date and time with the local time zone displayed inside the input field in country, city format “Australia, Sydney”.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/datetime-picker/media_1e5dd55ba0594264e41eb36422f3599ba73c58e0b.png?width=750&format=png&optimize=medium)

Date/time picker with timezone (local configuration)

guideline

If the user needs to set a time that is time zone-sensitive, offer a select control next to the date/time picker component to choose the appropriate time zone.

<a id="usage-minutes-and-seconds-step-badge-info-large-_-sapui5-only"></a>

### Minutes and seconds step :badge, info, large, \_, SAPUI5 Only:

The time picker allows configuration of step values for both minutes and seconds. By default, time values increase or decrease by 1 unit (for example 1 → 2 → 3). However, you can define a custom step increment, such as 5 or 15, to skip values accordingly. For example, if the minute step is set to 5, the sequence will follow 0 → 5 → 10 → 15, and so on.

![Date/time picker with minutes configured to advance in steps of 5, illustrated by selection changing from 30 to 35 in the left and right images.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/datetime-picker/media_18f06f5d089f46bce01a739e4e30ed4c37c6c935f.png?width=750&format=png&optimize=medium)

Date/time picker with minute step set to 5

guideline

Step values must be defined separately for minutes and seconds. Both are optional, and the default step value of 1 will apply if no custom value is provided.

<a id="usage-current-date-and-time-badge-info-large-_-sapui5-only"></a>

### Current date and time :badge, info, large, \_, SAPUI5 Only:

The date/time picker can include shortcut buttons for quickly setting the current date or current time. When clicked, these buttons automatically update the input to reflect either today’s date or the exact current time, depending on the context.

Each button appears within the calendar or time selection view, providing users an easy way to return to the present moment without needing to scroll or manually adjust the fields.

These shortcut buttons are optional and can be enabled depending on the specific requirements of the use case.

![Date/time picker with shortcut buttons (calendar icon for date and clock icon for time) that set the input to today’s date or the current time.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/datetime-picker/media_174eb3667aa7b5e1bbdce4c876f5747e4139c950a.png?width=750&format=png&optimize=medium)

Date/time picker with current date and time buttons

guideline

To minimize unnecessary scrolling for the user, consider also setting default values. For time selection, using full-hour or half-hour increments (00 or 30 minutes) is often the most efficient default setting, offering convenience alongside the shortcut buttons. In certain contexts, it may be appropriate to use the current date and time as the default setting, aligning with the shortcut button functionality for a seamless user experience.

<a id="usage-showhide-week-numbers"></a>

### Show/hide week numbers

The date/time picker can optionally display week numbers in a dedicated column to the left of the calendar grid. This feature is typically used in views where planning by week is relevant. Whether week numbers are shown depends on the app’s use case and should be configured accordingly.

![Date/time picker shown with week numbers displayed in a left column (left) and without week numbers (right).](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/datetime-picker/media_1c6f25693e20048b59c9767924b22a3700b703bd5.png?width=750&format=png&optimize=medium)

Date/time picker with and without week numbers

<a id="usage-mixed-calendar"></a>

### Mixed calendar

The mixed calendar view supports a combination of two different calendars into one calendar view. The week numbers are not available for this type of calendar.

![Date/time picker with a mixed calendar view combining a primary Islamic calendar and a secondary Gregorian calendar in a single interface.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/datetime-picker/media_1fcf6c09013a9ee622b95a261bdfec6eea5644fb2.png?width=750&format=png&optimize=medium)

Date/time picker with primary (Islamic) and secondary (Gregorian) calendar type

information

The date/time picker can be configured to specify how calendar weeks are calculated. This supports different calendar conventions, such as ISO 8601, Middle Eastern, or Western Traditional, among others. For more information and visuals, see the [calendar](calendar.md#page-top).

<a id="usage-framework-comparison"></a>

## Framework Comparison

Some behaviors differ between frameworks due to implementation specifics. The table below summarizes the differences between SAPUI5 and SAP Web Components and lists the framework-specific patterns.

\<div\> \<div\>Feature\</div\> \<div\>SAPUI5\</div\> \<div\>SAP Web Components\</div\> \</div\> \<div\> \<div\>The input field can be hidden. For more information, see the \<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fui-elements%2Fdatetime-picker%2F%23opening-the-datetime-picker-by-another-component"\>Open date/time picker by another component\</a\> section.\</div\> \<div\>Available\</div\> \<div\>Not available\</div\> \</div\> \<div\> \<div\>The date/time picker supports special dates that can be highlighted in the calendar. For more information, see the \<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fui-elements%2Fdatetime-picker%2F%23special-dates-with-legend"\>Special dates with legend\</a\> section.\</div\> \<div\>Available\</div\> \<div\>Not available\</div\> \</div\> \<div\> \<div\>The date/time picker can display a timezone next to the selected date and time. For more information, see the \<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fui-elements%2Fdatetime-picker%2F%23local-configuration"\>Local configuration\</a\> section.\</div\> \<div\>Available\</div\> \<div\>Not available\</div\> \</div\> \<div\> \<div\>The time/picker allows configuration of step values for both minutes and seconds. For more information, see the \<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fui-elements%2Fdatetime-picker%2F%23minutes-and-seconds-step"\>Minutes and seconds step\</a\> section.\</div\> \<div\>Available\</div\> \<div\>Not available\</div\> \</div\> \<div\> \<div\>The date/time picker can include a shortcut button for setting the current date or current time. For more information, see the \<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fui-elements%2Fdatetime-picker%2F%23current-date-and-time"\>Current date and time\</a\> section.\</div\> \<div\>Available\</div\> \<div\>Not available\</div\> \</div\>

<a id="usage-related-links"></a>

## Related Links

<a id="usage-guidelines-1"></a>

#### Guidelines

**Components**\
[Time Picker](time-picker.md#page-top)\
[Date Picker](date-picker.md#page-top)\
[Calendar](calendar.md#page-top)\
[Formatting Time](../foundations/best-practices/ui-elements/formatting/formatting-time.md#page-top)\
[Formatting Dates](../foundations/best-practices/ui-elements/formatting/formatting-dates.md#page-top)

<a id="usage-implementation-1"></a>

#### Implementation

**SAPUI5**

[Date/Time Picker](https://ui5.sap.com/#/entity/sap.m.DateTimePicker)\
(samples)\
[Date/Time Picker](https://ui5.sap.com/#/api/sap.m.DateTimePicker)\
(API reference)

**SAP Web Components**\
[Date/Time Picker](https://ui5.github.io/webcomponents/components/DateTimePicker/)

<a id="usage-ui-kit-figma"></a>

#### UI Kit (Figma)

[SAP Fiori for Web UI Kit](https://www.figma.com/community/file/1494295794601744471) / Date/Time Picker

<!-- SAP Fiori tabs: /design-system/fiori-design-web/v1-154/ui-elements/datetime-picker/usage -->

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/ui-elements/datetime-picker": {"": "page-top", "datetime-picker": "page-top", "usage": "tab-usage", "intro": "usage-intro", "component-availability": "usage-component-availability", "when-to-use": "usage-when-to-use", "anatomy": "usage-anatomy", "types": "usage-types", "basic-datetime-picker": "usage-basic-datetime-picker", "restricted-date-range": "usage-restricted-date-range", "states": "usage-states", "component-states": "usage-component-states", "interaction-states": "usage-interaction-states", "value-states": "usage-value-states", "value-states-with-value-state-message": "usage-value-states-with-value-state-message", "focus-state": "usage-focus-state", "selection-state": "usage-selection-state", "behavior-and-interaction": "usage-behavior-and-interaction", "manual-entry": "usage-manual-entry", "datetime-picker-button-and-popover-interaction": "usage-datetime-picker-button-and-popover-interaction", "opening-the-datetime-picker-by-another-component-badge-info-large-_-sapui5-only": "usage-opening-the-datetime-picker-by-another-component-badge-info-large-_-sapui5-only", "tooltip": "usage-tooltip", "responsiveness": "usage-responsiveness", "datetime-picker-sizes": "usage-datetime-picker-sizes", "size-s-smartphones": "usage-size-s-smartphones", "size-m-tablets": "usage-size-m-tablets", "size-l-desktops": "usage-size-l-desktops", "accessibility": "usage-accessibility", "keyboard-navigation": "usage-keyboard-navigation", "screen-reader-support": "usage-screen-reader-support", "content": "usage-content", "placeholder": "usage-placeholder", "formatting-dates-and-times": "usage-formatting-dates-and-times", "special-dates-with-legend-badge-info-large-_-sapui5-only": "usage-special-dates-with-legend-badge-info-large-_-sapui5-only", "localization": "usage-localization", "features": "usage-features", "timezone": "usage-timezone", "global-configuration": "usage-global-configuration", "local-configuration-badge-info-large-_-sapui5-only": "usage-local-configuration-badge-info-large-_-sapui5-only", "minutes-and-seconds-step-badge-info-large-_-sapui5-only": "usage-minutes-and-seconds-step-badge-info-large-_-sapui5-only", "current-date-and-time-badge-info-large-_-sapui5-only": "usage-current-date-and-time-badge-info-large-_-sapui5-only", "showhide-week-numbers": "usage-showhide-week-numbers", "mixed-calendar": "usage-mixed-calendar", "framework-comparison": "usage-framework-comparison", "related-links": "usage-related-links", "guidelines-1": "usage-guidelines-1", "implementation-1": "usage-implementation-1", "ui-kit-figma": "usage-ui-kit-figma"}, "/design-system/fiori-design-web/v1-154/ui-elements/datetime-picker/usage": {"": "tab-usage", "intro": "usage-intro", "component-availability": "usage-component-availability", "when-to-use": "usage-when-to-use", "anatomy": "usage-anatomy", "types": "usage-types", "basic-datetime-picker": "usage-basic-datetime-picker", "restricted-date-range": "usage-restricted-date-range", "states": "usage-states", "component-states": "usage-component-states", "interaction-states": "usage-interaction-states", "value-states": "usage-value-states", "value-states-with-value-state-message": "usage-value-states-with-value-state-message", "focus-state": "usage-focus-state", "selection-state": "usage-selection-state", "behavior-and-interaction": "usage-behavior-and-interaction", "manual-entry": "usage-manual-entry", "datetime-picker-button-and-popover-interaction": "usage-datetime-picker-button-and-popover-interaction", "opening-the-datetime-picker-by-another-component-badge-info-large-_-sapui5-only": "usage-opening-the-datetime-picker-by-another-component-badge-info-large-_-sapui5-only", "tooltip": "usage-tooltip", "responsiveness": "usage-responsiveness", "datetime-picker-sizes": "usage-datetime-picker-sizes", "size-s-smartphones": "usage-size-s-smartphones", "size-m-tablets": "usage-size-m-tablets", "size-l-desktops": "usage-size-l-desktops", "accessibility": "usage-accessibility", "keyboard-navigation": "usage-keyboard-navigation", "screen-reader-support": "usage-screen-reader-support", "content": "usage-content", "placeholder": "usage-placeholder", "formatting-dates-and-times": "usage-formatting-dates-and-times", "special-dates-with-legend-badge-info-large-_-sapui5-only": "usage-special-dates-with-legend-badge-info-large-_-sapui5-only", "localization": "usage-localization", "features": "usage-features", "timezone": "usage-timezone", "global-configuration": "usage-global-configuration", "local-configuration-badge-info-large-_-sapui5-only": "usage-local-configuration-badge-info-large-_-sapui5-only", "minutes-and-seconds-step-badge-info-large-_-sapui5-only": "usage-minutes-and-seconds-step-badge-info-large-_-sapui5-only", "current-date-and-time-badge-info-large-_-sapui5-only": "usage-current-date-and-time-badge-info-large-_-sapui5-only", "showhide-week-numbers": "usage-showhide-week-numbers", "mixed-calendar": "usage-mixed-calendar", "framework-comparison": "usage-framework-comparison", "related-links": "usage-related-links", "guidelines-1": "usage-guidelines-1", "implementation-1": "usage-implementation-1", "ui-kit-figma": "usage-ui-kit-figma"}} -->
