# Date Picker

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/date-picker)

The date picker lets users select a localized date using touch, mouse, or keyboard input. It consists of two parts: the date input field and the date picker.

<a id="tab-usage"></a>

[Sumber Usage](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/date-picker/usage)

This guideline now covers both SAPUI5 and SAP Web Components. [Learn more](../discover/get-started/ui-elements-sap-design-system.md#page-transition-to-unified-component-guidelines).

Information

Icon

false

<a id="usage-intro"></a>

## Intro

The date picker is a UI component used to select a single date using touch, mouse, or keyboard input. It supports manual entry in the input field and calendar-based selection via the date picker button.

![Date picker showing Nov 4, 2025 in the input field and a calendar icon on the right.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/date-picker/media_1265ebd5114adc1fca492c73ba8582437228be98b.png?width=750&format=png&optimize=medium)

Date picker

<a id="usage-component-availability"></a>

### Component availability

This component is available in the following libraries:

\<div\> \<div data-valign\="middle"\>Library\</div\> \<div data-valign\="middle"\>Technical Name\</div\> \<div data-valign\="middle"\>Identifier\</div\> \</div\> \<div\> \<div data-valign\="middle"\>SAPUI5 Demo Kit\</div\> \<div\>\<a href\="https%3A%2F%2Fui5.sap.com%2F%23%2Fentity%2Fsap.m.DatePicker"\>sap.m.DatePicker\</a\>\</div\> \<div data-valign\="middle"\>:badge, info, large, \_, SAPUI5:\</div\> \</div\> \<div\> \<div data-valign\="middle"\>SAP Web Components\</div\> \<div data-valign\="middle"\>\<a href\="https%3A%2F%2Fui5.github.io%2Fwebcomponents%2Fcomponents%2FDatePicker%2F"\>ui5-date-picker\</a\>\</div\> \<div data-valign\="middle"\>:badge, info, large, \_, SAP Web Components:\</div\> \</div\> \<div\> \<div data-valign\="middle"\>SAP Fiori for Web UI Kit (Figma)\</div\> \<div data-valign\="middle"\>\<a href\="https%3A%2F%2Fwww.figma.com%2Fcommunity%2Ffile%2F1494295794601744471"\>Date Picker\</a\>\</div\> \<div data-valign\="middle"\>:badge, info, large, \_, Figma:\</div\> \</div\>

<a id="usage-when-to-use"></a>

## When to Use

**Do**

Use the date picker to:

- Let users select a single date.
- Let users navigate directly from one month or year to another.

**Don't**

Don’t use the date picker to:

- Provide a combined date and time input component. In this case, use the [date/time picker](datetime-picker.md#page-top).
- Keep the calendar visible and prominent or offer multiple days selection. Use the [calendar](calendar.md#page-top) instead.
- Enter a date range. Use the [date range selection](date-range-selection.md#page-top) instead.

toptip

- Support direct date entry by typing the value in the input field.
- Choose the appropriate date picker type (date, month, or year) depending on the required level of granularity.
- Use value-state messages to provide meaningful and actionable feedback.
- Define minimum and maximum dates when business rules apply to prevent invalid input at the source.
- Use placeholders to clearly indicate the expected date format.
- Use an icon button, text button, or a link to trigger the opening of the popover when you need to hide the input field.
- Provide tooltips on the date picker button and the calendar to improve clarity and usability.
- Offer a “current date” shortcut to help users return quickly to the present moment.
- Enable special dates with a legend to highlight important days, such as holidays or events.
- Add a footer with *OK* and *Cancel* buttons when you need users to explicitly confirm the date selection.
- Use mixed calendar views only when users need to compare or work across different calendar systems.
- Apply the appropriate content density (compact or cozy) based on device size and interaction mode.

<a id="usage-anatomy"></a>

## Anatomy

A date picker consists of the following elements:

1. **Date picker input field:** The container in which a user enters data.
2. **Date picker button:** The button that opens the date picker popover.
3. **Date picker popover:** The popover that contains the calendar.

Note: For more detailed explanation of what the calendar container contains, refer to the [calendar](calendar.md#page-top).

![Date picker anatomy with an input field with calendar icon and an open calendar popover with month navigation arrows, weekday headers, and selectable dates.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/date-picker/media_1e4b694b8c59e31f5ff6dce81c6e7e7f36955d46d.png?width=750&format=png&optimize=medium)

Date picker anatomy

<a id="usage-types"></a>

## Types

The date picker supports several configuration modes that control the level of selection. Each mode defines whether the component functions as a date, month, or year picker.

<a id="usage-basic-date-picker"></a>

### Basic date picker

The basic date picker allows users to enter a date by either typing it in the input field or selecting it from the calendar.

![Basic date picker with an input field and open calendar popover below it for November 2025 with November 4 as the current and selected date.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/date-picker/media_11033f7f41d88fc4f0e9d47eec3d91140dc525d2f.png?width=750&format=png&optimize=medium)

Basic date picker

<a id="usage-month-picker"></a>

### Month picker

This type supports selecting a specific month. The calendar opens in month view, where only months can be selected. Users can also type a month directly in the input field.

Note: Day selection is not supported in this mode.

![Date picker in month picker view showing all months of 2025 with November selected.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/date-picker/media_15db4bc962e470c3b97779a9f23ac618a5ef960e7.png?width=750&format=png&optimize=medium)

Date picker in month picker view

<a id="usage-year-picker"></a>

### Year picker

This type allows users to pick a specific year. The calendar opens in year view, where only years can be selected. Users can also type in the input field to enter the desired year.

Note: Day and month selections are not available in this mode. Year ranges are part of the year view and cannot be selected independently.

![Date picker in year picker view showing years 2013 through 2032 with 2025 selected.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/date-picker/media_1dfe17983c325e7719580d9e251c985fe21b0ccc3.png?width=750&format=png&optimize=medium)

Date picker in year picker view

<a id="usage-mixed-calendar"></a>

### Mixed calendar

The mixed calendar displays a combination of two different calendars into one calendar view. One of the calendars is defined as primary and the other one as secondary.

Note: Do not display week numbers for this type of calendar.

![Date picker showing a mixed calendar view with primary and secondary calendar systems displayed together.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/date-picker/media_13f5ae272dc0a2a3dabe7babea4b7291a82660807.png?width=750&format=png&optimize=medium)

Date picker with mixed calendar

<a id="usage-states"></a>

## States

The date picker component supports different states to reflect its current interaction and validation status. Each state indicates whether the component is available for interaction and whether the entered value is valid or requires attention.

<a id="usage-component-states"></a>

### Component states

**A. Enabled:** Supports manual date entry in the input field and calendar-based selection via the date picker button.

**B. Disabled:** The component is visible but not interactive.

**C. Read-only:** Displays a value that cannot be edited. Supports focus for copying only.

![Three date pickers in enabled, disabled, and read-only states showing Nov 4, 2025\.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/date-picker/media_1e7f39d7231f0175010c8f5a96957fb0706139ce3.png?width=750&format=png&optimize=medium)

Date picker component states

For more information, see [Component States](../foundations/interaction/states/interaction-foundations-component-states.md#page-top).

<a id="usage-interaction-states"></a>

### Interaction states

The date picker supports the following interaction states, which indicate the current interaction status of the input field and the date picker button:

**A. Regular:** Displays the default interaction state of the input field and the date picker button.

**B. Hover on input:** Displays the hover state when the cursor is over the input field.

**C. Hover on button:** Displays the hover state when the cursor is over the date picker button.

**D. Active:** Displays the focused state of the input field ready for user input.

**E. Active button state:** Displays the pressed state of the date picker button while the calendar is open.

![Five date pickers showing regular, hover on input, hover on button, active, and active button states showing e.g. Dec 31, 2025\.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/date-picker/media_1bc6748ba82eb4101a42b15263f8f5025f010ed5e.png?width=750&format=png&optimize=medium)

Date picker interaction states

For more information, see [Interaction States](../foundations/interaction/states/interaction-foundations-interaction-states.md#page-top).

<a id="usage-value-states"></a>

### Value states

The date picker input supports four value states to indicate different validation or informational statuses:

**A. Negative:** Indicates an invalid date value.

**B. Critical:** Indicates a date value that requires attention.

**C. Positive:** Confirms a valid date value.

**D. Information:** Signals neutral status or context without implying errors or warnings.

![Four date pickers showing negative, critical, positive, and information value states.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/date-picker/media_1f08a912593654ac3c8700283b86f4a251c2725db.png?width=750&format=png&optimize=medium)

Date picker value states

For more information, see [How to Use Semantic Colors](../foundations/best-practices/ui-elements/how-to-use-semantic-colors.md#page-top).

<a id="usage-value-states-with-value-state-messages"></a>

### Value states with value state messages

When users select a date, the component displays a value state message in the input field indicating whether the entered date is valid or requires attention. This message also appears in the popover when it is open.

Note: The positive state does not display a value state message.

![Date pickers showing value state messages in negative, critical, and information states, both in the input field and calendar popover.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/date-picker/media_1e0587cf4203febf82feab31767c07d6b6d07582b.png?width=750&format=png&optimize=medium)

Date picker with value state messages

For more information, see [Value States](../foundations/interaction/states/interaction-foundations-value-states.md#page-top).

<a id="usage-focus-state"></a>

### Focus state

The focus state indicates which element is currently focused.

**A. Unfocused:** Applies to elements that are not focused.

**B. Focused:** Displays a visible focus highlight around the input field or the selected calendar element (date, month, year, and the previous/next buttons).

![Date pickers showing unfocused and focused states in the input field and calendar.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/date-picker/media_121c6c34c06dc4c4cef356e6bd351c41d08df2a83.png?width=750&format=png&optimize=medium)

Date picker focus state

For more information, see [Focus States](../foundations/interaction/states/interaction-foundations-focus-states.md#page-top).

<a id="usage-selection-state"></a>

### Selection state

The selection state indicates whether an element is selected.

**A. Unselected:** Displays the default, unselected state.

**B. Selected:** Displays the selected state with visual distinction.

![Date picker showing unselected and selected date states within the calendar.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/date-picker/media_1d3534f4254818759b7a74677005155ca2bcdf4db.png?width=750&format=png&optimize=medium)

Date picker selection state

For more information, see [Selection States](../foundations/interaction/states/interaction-foundations-selection-states.md#page-top).

<a id="usage-behavior-and-interaction"></a>

## Behavior and Interaction

Users can set the date in two ways:

- By typing in the input field.
- By choosing a date from the calendar. After selection, the calendar closes and the date appears in the date input field.

<a id="usage-input-field-entry"></a>

### Input field entry

When the user types a valid date in the input field, the calendar updates to reflect the entered date.

**A. Regular:** Displays the input field with placeholder text.

**B. Input active:** Displays the focused input field.

**C. Date entered:** Displays the entered date.

To confirm the entry, the user presses **Enter** or clicks outside the input field. If the value is valid, the date is applied; otherwise, a value state message appears.

![Three date pickers showing placeholder text 'Enter date', an active input field with the caret at the beginning of the field, and an entered date of Nov 23, 2025\.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/date-picker/media_1b2c0bba8ae5e4a0eb313cb95d2ff46aea47f88e6.png?width=750&format=png&optimize=medium)

Date picker input entry

<a id="usage-date-selection"></a>

### Date selection

Clicking the date picker button (A) opens the calendar (B), allowing users to select a date. Once a date is selected, the value is updated in the input field, and the calendar closes automatically (C).

The calendar previous/next buttons navigate between month and year views. Selecting the current month switches the calendar to the month view, where users can choose a different month. After a month is selected, the calendar returns to the day view.

The same interaction pattern applies when selecting a year: choosing a year switches back to the day view.

Note: The user can decide not to select a date after opening the calendar. Clicking outside of the component closes the calendar and no selection is made.

![Three date pickers showing the date picker button in focus (A), an open calendar popover with Nov 11 selected (B), and the selected date of Nov 11, 2025 displayed in the input field (C).](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/date-picker/media_1ec59d000912dd213222e05d85cc51d7c59f91268.png?width=750&format=png&optimize=medium)

Date picker date selection

<a id="usage-opening-the-date-picker-by-another-component-badge-info-large-_-sapui5-only"></a>

### Opening the date picker by another component :badge, info, large, \_, SAPUI5 Only:

The date picker can be opened by a separate component, such as a button, an icon button, or a link, which acts as the trigger for the calendar popup. The opening component should include clear visible text or a tooltip describing the action (for example, “Open Date Picker”).

![Text link labeled 'Open Date Picker', followed by a text button labeled 'Open Date Picker' below it, and an icon button above an open date picker calendar with Nov 11, 2025 selected.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/date-picker/media_12c34a4e4d95d5953419229ba0f26e8fc019c8bd6.png?width=750&format=png&optimize=medium)

Date picker opened by another component

<a id="usage-tooltip"></a>

### Tooltip

The date picker supports tooltips at two levels:

- Input field (optional)
- Date picker button.

Note: For detailed guidance on interaction patterns and tooltip behavior, please refer to the [tooltip](../foundations/best-practices/ui-elements/using-tooltips.md#page-top).

The calendar also supports tooltips for the following elements:

- Today
- Non-working days
- Previous/next
- Month and year.

![Date picker with calendar popover showing tooltips for calendar elements Open Picker, Today, Previous Month, Year, and Non-Working Day.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/date-picker/media_1aebbbf5a333c0c1c03cdb6a344e534d875c94d2b.png?width=750&format=png&optimize=medium)

Date picker tooltips

<a id="usage-responsiveness"></a>

## Responsiveness

<a id="usage-date-picker-sizes"></a>

### Date picker sizes

The date picker adapts to different screen sizes and interaction modes to remain usable and efficient across all devices. Its responsive behavior ensures consistent date selection regardless of form factor.

- **Compact** reduces component dimensions to display more information within the interface, making it suitable for devices operated with a mouse and keyboard.
- **Cozy** provides larger component dimensions optimized for comfortable fingertip interaction, making it ideal for touch-operated devices.

For more information, see [Content Density (Cozy and Compact)](../foundations/visual/cozy-compact.md#page-top).

<a id="usage-size-s-smartphones"></a>

### Size S (Smartphones)

On mobile phones, the calendar opens in cozy mode and a full-screen dialog to optimize the experience for small screens. The dialog title uses the input field’s label. If no label is provided, it defaults to “Select”. Selecting a date updates the input field and closes the dialog. A *Cancel* button in the footer allows users to close the dialog without making a selection.

![Two smartphone screens showing a date picker field labeled 'Select Departure Date' with a calendar icon button, and a full-screen calendar dialog titled 'Select Departure Date' with Nov 4 selected and a Cancel button in the footer.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/date-picker/media_1fee8df19a1a8854f58f051b5f11a19cc79935fe5.png?width=750&format=png&optimize=medium)

Date picker on smartphone in cozy mode

<a id="usage-size-m-and-l"></a>

### Size M and L

On size M (tablets) and L (desktops), the date picker opens as a popover containing a calendar. Selecting a date updates the value in the input field and closes the popover. Clicking anywhere outside the popover cancels the interaction and dismisses it without changing the value. Only one date can be selected. For multiple date selection, refer to the [calendar](calendar.md#page-top).

![Two date pickers with open calendar popovers showing a compact layout on the left and a cozy layout on the right, which appears larger and more touch-friendly, with Nov 11 selected in both calendars.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/date-picker/media_1f040180e7b344a94b993699f029591d57ea2f13d.png?width=750&format=png&optimize=medium)

Date picker in compact and cozy mode

<a id="usage-accessibility"></a>

## Accessibility

SAP follows international standards, such as WCAG and WAI-ARIA, and strives to make our business solutions accessible and inclusive.

For more information, see [Accessibility in SAP Fiori](https://www.sap.com/design-system/fiori-design-web/discover/sap-design-system/product-standards/accessibility-in-sap-fiori) and the [Accessibility Design Tools Handbook](https://www.sap.com/documents/2023/11/bc210d8b-977e-0010-bca6-c68f7e60039b.html).

<a id="usage-keyboard-navigation"></a>

### Keyboard navigation

The following keyboard combinations are supported by the SAPUI5 date picker component.

\<div\> \<div\>Key Combination\</div\> \<div\>What it Does\</div\> \</div\> \<div\> \<div\>\<strong\>Tab\</strong\>\</div\> \<div\>Moves the focus to the Input field and the date picker popover remains closed. If the focus is already on the input field, the focus is moved to the next UI element.\<br\>If the date picker popover is open and focus is there, the Tab key navigates between the elements inside the popover.\</div\> \</div\> \<div\> \<div\>\<strong\>Shift \+ Tab\</strong\>\</div\> \<div\>Backward navigation.\</div\> \</div\> \<div\> \<div\> \<p\>\<strong\>Alt \+ Up Arrow or\</strong\>\</p\> \<p\>\<strong\>Alt \+ Down Arrow\</strong\>\</p\> \</div\> \<div\>If the picker popover is closed, it opens and the focus moves to the calendar.\<br\>If the picker popover is opened, it closes and the focus moves back to the input field.\</div\> \</div\> \<div\> \<div\>\<strong\>F4\</strong\>\</div\> \<div\>If the picker popover is closed, it opens and the focus moves to the calendar.\<br\>If the picker popover is opened, the view is changed to month selection.\</div\> \</div\> \<div\> \<div\>\<strong\>Shift \+ F4\</strong\>\</div\> \<div\>If the picker popover is opened, the view is changed to year selection.\</div\> \</div\> \<div\> \<div\>\<strong\>Enter\</strong\>\</div\> \<div\>If the picker popover is open, selects the focused date and closes the popover.\</div\> \</div\> \<div\> \<div\>\<strong\>Esc\</strong\>\</div\> \<div\>If the picker popover is open, it closes without making a selection.\</div\> \</div\> \<div\> \<div\>\<strong\>Home\</strong\>\<br\>\<strong\>End\</strong\>\</div\> \<div\>If the focus is on the input field, the cursor moves to the first/last position.\</div\> \</div\> \<div\> \<div\> \<p\>\<strong\>Right Arrow\</strong\>\</p\> \<p\>\<strong\>Left Arrow\</strong\>\</p\> \</div\> \<div\>If the focus is on the input field, the cursor is moved one position to the right or left.\</div\> \</div\> \<div\> \<div\>\<strong\>Ctrl \+ A\</strong\>\</div\> \<div\>Selects the whole content of the input field.\</div\> \</div\> \<div\> \<div\> \<p\>\<strong\>Delete\</strong\>\</p\> \<p\>\<strong\>Backspace\</strong\>\</p\> \</div\> \<div\>Deletes the character to the right or left of the cursor.\<br\>If text is selected, it gets deleted.\</div\> \</div\> \<div\> \<div\> \<p\>\<strong\>Shift \+ Right Arrow\</strong\>\</p\> \<p\>\<strong\>Shift \+ Left Arrow\</strong\>\</p\> \</div\> \<div\>Selects the text to the right or left, letter by letter, starting at the cursor position.\</div\> \</div\> \<div\> \<div\> \<p\>\<strong\>Shift \+ Ctrl \+ Right Arrow\</strong\>\</p\> \<p\>\<strong\>Shift \+ Ctrl \+ Left Arrow\</strong\>\</p\> \</div\> \<div\>Selects the text to the right or left, word by word, starting at the cursor position.\</div\> \</div\> \<div\> \<div\> \<p\>\<strong\>Ctrl \+ Right Arrow\</strong\>\</p\> \<p\>\<strong\>Ctrl \+ Left Arrow\</strong\>\</p\> \</div\> \<div\>Moves the cursor to the right or left, word by word.\</div\> \</div\> \<div\> \<div\>\<strong\>Ctrl \+ C оr Ctrl \+ Insert\</strong\>\</div\> \<div\>Copies the selected text to the clipboard.\</div\> \</div\> \<div\> \<div\>\<strong\>Ctrl \+ X оr Shift \+ Delete\</strong\>\</div\> \<div\>Cuts the selected text and copies it to the clipboard.\</div\> \</div\> \<div\> \<div\>\<strong\>Ctrl \+ V оr Shift \+ Insert\</strong\>\</div\> \<div\>Pastes the text from the clipboard to the cursor position.\</div\> \</div\> \<div\> \<div\> \<p\>\<strong\>Page Up\</strong\>\</p\> \<p\>\<strong\>Page Down\</strong\>\</p\> \</div\> \<div\>If the focus is on the input field, the date is incremented or decremented by one day.\<br\>If the picker popover is opened, the focus is moved to the next or previous month. The focus stays on the same day, if possible. If the month has fewer days, the focus moves to the next possible day before (for example, January 31 will lead to February 28).\</div\> \</div\> \<div\> \<div\> \<p\>\<strong\>Shift \+ Page Up\</strong\>\</p\> \<p\>\<strong\>Shift \+ Page Down\</strong\>\</p\> \</div\> \<div\>If the focus is on the input field, the date is incremented or decremented by one month.\<br\>If the picker popover is opened, the focus is moved to the next or previous year.\</div\> \</div\> \<div\> \<div\> \<p\>\<strong\>Shift \+ Ctrl \+ Page Up\</strong\>\</p\> \<p\>\<strong\>Shift \+ Ctrl \+ Page Down\</strong\>\</p\> \</div\> \<div\>If the focus is on the input field, it increments or decrements the date by one year.\<br\>If the picker popover is opened, the date is incremented or decremented by 10 years.\</div\> \</div\>

<a id="usage-screen-reader-support"></a>

### Screen reader support

For details on screen reader support and Accessible Rich Internet Applications (ARIA), see the [UI5 Screen Reader Support](https://ui5.sap.com/#/topic/33fae3482358438e93daea5232527093) and [WAI-ARIA Authoring](https://www.w3.org/TR/wai-aria-1.2/).

<a id="usage-content"></a>

## Content

<a id="usage-placeholder"></a>

### Placeholder

A custom placeholder text can be provided in the input field to indicate the expected date format. If no placeholder is provided, the date picker displays a sample date on December 31 of the current year, formatted according to the configured format pattern.

![Two date pickers showing the default sample-date placeholder 'e.g. Dec 31, 2025' and a custom placeholder 'Enter date'.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/date-picker/media_170930d89795111b48d139fb7fd2966654c9e01d5.png?width=750&format=png&optimize=medium)

Date picker with default and custom placeholder

<a id="usage-display-format"></a>

### Display format

It is possible to customize the formatting of dates in the input. Supported formats include short, medium, and long, as well as specific custom formats. These formats adjust to different local settings that have been configured in the browser.

![Three date pickers showing short, medium, and long date display formats with the values 10/24/25, Oct 24, 2025, and October 24, 2025\.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/date-picker/media_10e04c3f5bc8d376f9b36998661f55b23aeea1610.png?width=750&format=png&optimize=medium)

Date picker with different display formats

<a id="usage-value-format"></a>

### Value format

The value format defines how the date is parsed and stored internally, and depending on the level of detail specified, also determines which calendar view (days, months, or years) is presented to the user.\
\
**A.** When set to YYYY-MM-DD, the picker displays days for selecting a date.\
**B.** When set to YYYY-MM, the picker displays months for selecting a month.\
**C.** When set to YYYY, the picker displays years for selecting a year.

![Three date pickers showing date, month, and year selection views with Nov 11, 2025 selected, November 2025 selected, and 2025 selected.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/date-picker/media_156579119cf79d0922248d570942446fca823e038.png?width=750&format=png&optimize=medium)

Date picker value format examples

guideline

Whenever possible, we recommend using the user's default date format for clarity and familiarity.

<a id="usage-special-dates-with-legend-badge-info-large-_-sapui5-only"></a>

### Special dates with legend :badge, info, large, \_, SAPUI5 Only:

Special dates can be marked in the calendar to visually distinguish and communicate their meaning (for example, holidays, booked/unavailable days, events, or reminders). The dates are mapped to a legend that explains their meaning. The legend comes with 20 predefined color placeholders plus the standard colors for today, selected, working, and non-working day. It can appear as a static element that stays visible next to the calendar, or as a dynamic option opened through a *Special Days* button. Choose the static or dynamic presentation based on available screen space and legend complexity.

![Date picker with a calendar popover showing special dates underlined in different colors and explained in a legend as Today, Selected, Working Day, Non-Working Day, and Days 1 through 4\.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/date-picker/media_1deb119f8493d1d5841cef4cfc207dd72f281b172.png?width=750&format=png&optimize=medium)

Date picker with special dates and legend

<a id="usage-localization"></a>

### Localization

The date picker supports left-to-right (LTR) and right-to-left (RTL) reading directions.

![Date picker with an open calendar popover in a left-to-right layout, with weekday headers running from Monday to Sunday and calendar dates arranged from left to right.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/date-picker/media_18aba5a96bf495c86bb0a46239a9f9f4df1a79ec2.png?width=750&format=png&optimize=medium)

Left-to-right date picker

![Date picker with an open calendar popover in a right-to-left layout, with weekday headers running from Sunday to Monday and calendar dates arranged from right to left.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/date-picker/media_175f5d71c3daaddefe3feba214c4c87b241b75d84.png?width=750&format=png&optimize=medium)

Right-to-left date picker

<a id="usage-features"></a>

## Features

<a id="usage-restricted-date-range"></a>

### Restricted date range

Define a minimum and maximum date to restrict the selectable date range. Only dates within this range can be selected.

![Date picker with a calendar popover showing a restricted date range, with only dates in weeks 28 and 29 of July 2025 available for selection.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/date-picker/media_13e37b8186be117af7ad5b786d21d73358b472d54.png?width=750&format=png&optimize=medium)

Date picker with a minimum and a maximum date

<a id="usage-custom-initial-focus-date-badge-info-large-_-sapui5-only"></a>

### Custom initial focus date :badge, info, large, \_, SAPUI5 Only:

By default, the calendar opens with focus on the current day, but the initial focus date can be customized to any target date. For example, when a user is choosing an event end date, the focus can propose a date after the event’s start date, so the user lands in the relevant range.

![Date picker labeled 'Enter end date' with an open calendar popover showing Jul 4, 2025 as the current date and Jul 5, 2025 as the initial focus date.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/date-picker/media_17aaf0fed24945f22f2b734b74f911e0824198d47.png?width=750&format=png&optimize=medium)

Date picker with custom initial focus date

<a id="usage-current-date-badge-info-large-_-sapui5-only"></a>

### Current date :badge, info, large, \_, SAPUI5 Only:

The current date can be enabled as a quick navigation through the “Today” button, which jumps the calendar to the current date. When used in month, year or year-range picker view, the calendar navigates to the default date picker view and highlights today.

![Date picker with an open calendar popover showing Oct 1, 2025 selected and a Today button displayed beside the month navigation controls.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/date-picker/media_1d50ade5d902edc97bb7fab21d7c7aece4083072a.png?width=750&format=png&optimize=medium)

Date picker with “Today” button

<a id="usage-footer-badge-info-large-_-sapui5-only"></a>

### Footer :badge, info, large, \_, SAPUI5 Only:

An optional footer with *OK* and *Cancel* buttons can be added to the date picker popover. When used, the popover remains open until the selection is either confirmed or canceled via these buttons.

Add a footer only when users need to review, confirm, or adjust multiple values before applying the selection (for example, selecting a date and then changing the month or year).

![Date picker with an open calendar popover showing Jul 11 selected and a footer with an OK button and Cancel link in the bottom-right corner.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/date-picker/media_18d971e7a36512d65e4d1a07491de58275d501722.png?width=750&format=png&optimize=medium)

Date picker with footer

<a id="usage-date-input-shortcuts"></a>

### Date input shortcuts

A specific date can be entered directly into the input field by typing a shortcut and pressing *Enter* to confirm the selection:

- "today"
- "yesterday"
- “tomorrow”
- “in X days”
- “X days ago”
- “next month”
- “last month”
- “next year”
- “last year”

Note: “Days” can be replaced with “months” or “years” in the relevant shortcuts.

![Three date pickers showing placeholder text 'Enter date', the text 'in 10 days' entered in the input field, and the date 'Nov 14, 2025' displayed in the input field.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/date-picker/media_142638abb2772ff2bb7b3be2a5495de9fd3e2fb78.png?width=750&format=png&optimize=medium)

Using shortcuts in the date picker input

<a id="usage-supported-calendars"></a>

### Supported calendars

The date picker supports five calendar types – Gregorian (default), Islamic, Japanese (A), Persian (B), and Buddhist (C).

![Date pickers with calendar popovers showing Japanese, Persian, and Buddhist calendar types.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/date-picker/media_1ca3b3a0ea62078de8e8f8ee278c63002a7efe2a1.png?width=750&format=png&optimize=medium)

Examples of date picker with different calendar types

<a id="usage-calculating-calendar-weeks"></a>

### Calculating calendar weeks

The calendar allows defining the first day of the week, and the first week of the year. This allows you to select different calendar conventions, such as Default (A), which is based on the active format locale, ISO 8601, Middle Eastern (B), or Western Traditional (C).\
\
Note: For more information, see the [calendar](calendar.md#page-top).

![Three date pickers with open calendar popovers showing different week-start conventions, with weeks beginning on Monday, Saturday, and Sunday.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/date-picker/media_1171c03333596b036d238f324a48b1f0572be8ebc.png?width=750&format=png&optimize=medium)

Examples of date picker with different calendar options

<a id="usage-showhide-week-numbers-badge-info-large-_-web-components-only"></a>

### Show/Hide week numbers :badge, info, large, \_, Web Components Only:

The date picker allows to hiding the week numbers from the dedicated column to the left of the calendar grid. This is typically used in views where planning by week is not relevant. Whether week numbers are shown depends on the app use case and should be configured accordingly.

![Two date pickers with open calendar popovers showing Nov 4, 2025 selected, with calendar week numbers 44 through 49 displayed in a highlighted column on the left calendar and omitted from the right calendar.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/date-picker/media_1ae383d4ea8adc8ebbc535eb8931226dd8d5fb346.png?width=750&format=png&optimize=medium)

Date picker with and without week numbers

<a id="usage-framework-comparison"></a>

## Framework Comparison

Some behaviors differ between frameworks due to implementation specifics. The table below summarizes the differences between SAPUI5 and SAP Web Components and lists the framework-specific patterns.

\<div\> \<div\>Feature\</div\> \<div\>SAPUI5\</div\> \<div\>SAP Web Components\</div\> \</div\> \<div\> \<div\>The date picker can be opened by another component. For more information, see the \<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fui-elements%2Fdate-picker%2F%23opening-the-date-picker-by-another-component"\>Open time picker popover by another component\</a\> section.\</div\> \<div\>Available\</div\> \<div\>Not available\</div\> \</div\> \<div\> \<div\>Special dates can be marked in the calendar. For more information, see the \<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fui-elements%2Fdate-picker%2F%23special-dates-with-legend"\>Special dates with legend\</a\> section.\</div\> \<div\>Available\</div\> \<div\>Not available\</div\> \</div\> \<div\> \<div\>The initial focus date can be customized to any target date. For more information, see the \<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fui-elements%2Fdate-picker%2F%23custom-initial-focus-date"\>Custom initial focus date\</a\> section.\</div\> \<div\>Available\</div\> \<div\>Not available\</div\> \</div\> \<div\> \<div\>The “Today” button can be enabled as a quick navigation component. For more information, see the \<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fui-elements%2Fdate-picker%2F%23current-date"\>Current date\</a\> section.\</div\> \<div\>Available\</div\> \<div\>Not available\</div\> \</div\> \<div\> \<div\>A footer with \<em\>OK\</em\> and \<em\>Cancel\</em\> buttons can be added to the date picker popover. For more information, see the \<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fui-elements%2Fdate-picker%2F%23footer"\>Footer\</a\> section.\</div\> \<div\>Available\</div\> \<div\>Not available\</div\> \</div\> \<div\> \<div\>The week numbers to the left of the calendar grid can be hidden. For more information, see the \<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fui-elements%2Fdate-picker%2F%23showhide-week-numbers"\>Show/Hide week numbers\</a\> section.\</div\> \<div\>Not available\</div\> \<div\>Available\</div\> \</div\>

<a id="usage-related-links"></a>

## Related Links

<a id="usage-guidelines-1"></a>

#### Guidelines

**Components**\
[Date/Time Picker](datetime-picker.md#page-top)\
[Calendar](calendar.md#page-top)\
[Date Range Selection](date-range-selection.md#page-top)

<a id="usage-implementation-1"></a>

#### Implementation

**SAPUI5**

[Date Picker](https://ui5.sap.com/#/entity/sap.m.DatePicker)\
(sample)\
[Date Picker](https://ui5.sap.com/#/api/sap.m.DatePicker)\
(API reference)

**SAP Web Components**\
[Date Picker](https://ui5.github.io/webcomponents/components/DatePicker/)

<a id="usage-ui-kit-figma"></a>

#### UI Kit (Figma)

[SAP Fiori for Web UI Kit](https://www.figma.com/community/file/1494295794601744471) / Date Picker

<!-- SAP Fiori tabs: /design-system/fiori-design-web/v1-154/ui-elements/date-picker/usage -->

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/ui-elements/date-picker": {"": "page-top", "date-picker": "page-top", "usage": "tab-usage", "intro": "usage-intro", "component-availability": "usage-component-availability", "when-to-use": "usage-when-to-use", "anatomy": "usage-anatomy", "types": "usage-types", "basic-date-picker": "usage-basic-date-picker", "month-picker": "usage-month-picker", "year-picker": "usage-year-picker", "mixed-calendar": "usage-mixed-calendar", "states": "usage-states", "component-states": "usage-component-states", "interaction-states": "usage-interaction-states", "value-states": "usage-value-states", "value-states-with-value-state-messages": "usage-value-states-with-value-state-messages", "focus-state": "usage-focus-state", "selection-state": "usage-selection-state", "behavior-and-interaction": "usage-behavior-and-interaction", "input-field-entry": "usage-input-field-entry", "date-selection": "usage-date-selection", "opening-the-date-picker-by-another-component-badge-info-large-_-sapui5-only": "usage-opening-the-date-picker-by-another-component-badge-info-large-_-sapui5-only", "tooltip": "usage-tooltip", "responsiveness": "usage-responsiveness", "date-picker-sizes": "usage-date-picker-sizes", "size-s-smartphones": "usage-size-s-smartphones", "size-m-and-l": "usage-size-m-and-l", "accessibility": "usage-accessibility", "keyboard-navigation": "usage-keyboard-navigation", "screen-reader-support": "usage-screen-reader-support", "content": "usage-content", "placeholder": "usage-placeholder", "display-format": "usage-display-format", "value-format": "usage-value-format", "special-dates-with-legend-badge-info-large-_-sapui5-only": "usage-special-dates-with-legend-badge-info-large-_-sapui5-only", "localization": "usage-localization", "features": "usage-features", "restricted-date-range": "usage-restricted-date-range", "custom-initial-focus-date-badge-info-large-_-sapui5-only": "usage-custom-initial-focus-date-badge-info-large-_-sapui5-only", "current-date-badge-info-large-_-sapui5-only": "usage-current-date-badge-info-large-_-sapui5-only", "footer-badge-info-large-_-sapui5-only": "usage-footer-badge-info-large-_-sapui5-only", "date-input-shortcuts": "usage-date-input-shortcuts", "supported-calendars": "usage-supported-calendars", "calculating-calendar-weeks": "usage-calculating-calendar-weeks", "showhide-week-numbers-badge-info-large-_-web-components-only": "usage-showhide-week-numbers-badge-info-large-_-web-components-only", "framework-comparison": "usage-framework-comparison", "related-links": "usage-related-links", "guidelines-1": "usage-guidelines-1", "implementation-1": "usage-implementation-1", "ui-kit-figma": "usage-ui-kit-figma"}, "/design-system/fiori-design-web/v1-154/ui-elements/date-picker/usage": {"": "tab-usage", "intro": "usage-intro", "component-availability": "usage-component-availability", "when-to-use": "usage-when-to-use", "anatomy": "usage-anatomy", "types": "usage-types", "basic-date-picker": "usage-basic-date-picker", "month-picker": "usage-month-picker", "year-picker": "usage-year-picker", "mixed-calendar": "usage-mixed-calendar", "states": "usage-states", "component-states": "usage-component-states", "interaction-states": "usage-interaction-states", "value-states": "usage-value-states", "value-states-with-value-state-messages": "usage-value-states-with-value-state-messages", "focus-state": "usage-focus-state", "selection-state": "usage-selection-state", "behavior-and-interaction": "usage-behavior-and-interaction", "input-field-entry": "usage-input-field-entry", "date-selection": "usage-date-selection", "opening-the-date-picker-by-another-component-badge-info-large-_-sapui5-only": "usage-opening-the-date-picker-by-another-component-badge-info-large-_-sapui5-only", "tooltip": "usage-tooltip", "responsiveness": "usage-responsiveness", "date-picker-sizes": "usage-date-picker-sizes", "size-s-smartphones": "usage-size-s-smartphones", "size-m-and-l": "usage-size-m-and-l", "accessibility": "usage-accessibility", "keyboard-navigation": "usage-keyboard-navigation", "screen-reader-support": "usage-screen-reader-support", "content": "usage-content", "placeholder": "usage-placeholder", "display-format": "usage-display-format", "value-format": "usage-value-format", "special-dates-with-legend-badge-info-large-_-sapui5-only": "usage-special-dates-with-legend-badge-info-large-_-sapui5-only", "localization": "usage-localization", "features": "usage-features", "restricted-date-range": "usage-restricted-date-range", "custom-initial-focus-date-badge-info-large-_-sapui5-only": "usage-custom-initial-focus-date-badge-info-large-_-sapui5-only", "current-date-badge-info-large-_-sapui5-only": "usage-current-date-badge-info-large-_-sapui5-only", "footer-badge-info-large-_-sapui5-only": "usage-footer-badge-info-large-_-sapui5-only", "date-input-shortcuts": "usage-date-input-shortcuts", "supported-calendars": "usage-supported-calendars", "calculating-calendar-weeks": "usage-calculating-calendar-weeks", "showhide-week-numbers-badge-info-large-_-web-components-only": "usage-showhide-week-numbers-badge-info-large-_-web-components-only", "framework-comparison": "usage-framework-comparison", "related-links": "usage-related-links", "guidelines-1": "usage-guidelines-1", "implementation-1": "usage-implementation-1", "ui-kit-figma": "usage-ui-kit-figma"}} -->
