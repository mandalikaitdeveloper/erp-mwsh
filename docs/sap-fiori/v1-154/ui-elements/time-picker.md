# Time Picker

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/time-picker)

The time picker allows the user to select a localized time.

<a id="tab-usage"></a>

[Sumber Usage](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/time-picker/usage)

This guideline now covers both SAPUI5 and SAP Web Components. [Learn more](../discover/get-started/ui-elements-sap-design-system.md#page-transition-to-unified-component-guidelines).

Information

Icon

false

<a id="usage-intro"></a>

## Intro

The time picker component lets users select a localized time using touch, mouse, or keyboard input in 12-hour or 24-hour format. Users can either type a time directly or use the visual clock face to choose hours, minutes, and seconds.

![A standard time picker input field displaying 4:30 PM on the left and a clock icon button on the right.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/time-picker/media_1edffa002e02eff88016f8cd649ac9307267123dd.png?width=750&format=png&optimize=medium)

Time picker

<a id="usage-component-availability"></a>

### Component availability

The component is available in the following libraries:

\<div\> \<div data-valign\="middle"\>Library\</div\> \<div data-valign\="middle"\>Technical Name\</div\> \<div data-valign\="middle"\>Identifier\</div\> \</div\> \<div\> \<div data-valign\="middle"\>SAPUI5 Demo Kit\</div\> \<div\>\<a href\="https%3A%2F%2Fui5.sap.com%2F%23%2Fentity%2Fsap.m.TimePicker"\>sap.m.TimePicker\</a\>\</div\> \<div data-valign\="middle"\>:badge, info, large, \_, SAPUI5:\</div\> \</div\> \<div\> \<div data-valign\="middle"\>SAP Web Components\</div\> \<div data-valign\="middle"\>\<a href\="https%3A%2F%2Fui5.github.io%2Fwebcomponents%2Fcomponents%2FTimePicker%2F"\>ui5-time-picker\</a\>\</div\> \<div data-valign\="middle"\>:badge, info, large, \_, SAP Web Components:\</div\> \</div\> \<div\> \<div data-valign\="middle"\>SAP Fiori for Web UI Kit (Figma)\</div\> \<div data-valign\="middle"\>\<a href\="https%3A%2F%2Fwww.figma.com%2Fcommunity%2Ffile%2F1494295794601744471"\>Time Picker\</a\>\</div\> \<div data-valign\="middle"\>:badge, info, large, \_, Figma:\</div\> \</div\>

<a id="usage-when-to-use"></a>

## When to Use

**Do**

Use the time picker to:

- Enable users to select a time.
- Enable users to select a time range. In this case, one time picker can be used to set the starting time and a second one to set the end time.

**Don't**

Don’t use the time picker to:

- Let users select a standard duration, such as 15 minutes, 30 minutes, 1 hour, or 2 hours. In this case, use the [select](select.md#page-top) component instead.

toptip

- Use the time picker input field to let users enter a time value by typing it.
- Use the basic time picker for users who work with or prefer the 24-hour format.
- Use the time picker with an AM/PM switch for users who are accustomed to the 12-hour format.
- Hide the seconds field by default and add it only when it is relevant for the use case.
- Use an icon button, text button, or link to trigger open the time picker popover when space is limited or when required by the application logic.
- Provide tooltips for the time picker button and the clock selection interface to improve clarity and discoverability.
- Set a default time to display an initial value in both the input field and the popover.
- Enable the input mask to guide users and help prevent invalid entries.
- Keep interaction consistent across devices, including desktop, tablet, and smartphone.
- Use compact mode on desktop and cozy mode on mobile and tablet to match the device context.

<a id="usage-anatomy"></a>

## Anatomy

<a id="usage-time-picker-input-filed"></a>

### Time picker input filed

1. **Time picker input field:** The container in which a user enters data. It could contain a mask.
2. **Time picker button:** The button that opens the time picker popover.

![Time picker input field anatomy with number pointers for its elements – input field (1) and time picker button (2).](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/time-picker/media_11288786e1fd3d186ac0afd6fb57419ada2993822.png?width=750&format=png&optimize=medium)

Time picker input field anatomy

<a id="usage-time-picker-popover"></a>

### Time picker popover

1. **Time picker container**
2. **Hours field:** Displays the hour entered or selected.
3. **Minutes field:** Displays the minutes entered or selected.
4. **Seconds field (optional):** Displays the seconds entered or selected.
5. **AM/PM switch:** The switch is displayed if the user has opted for the 12-hour format.
6. **Clock face for selecting the time:** The appearance of the clock face depends on the focus (hours, minutes, or seconds) and the time format (12-hour or 24-hour clock).
7. **Footer:** Displays *OK* and *Cancel* buttons.

![Time picker popover anatomy with numbered pointers for its elements – container, hours field, minutes field, seconds field, AM/ PM switch, clock face and footer with OK and Cancel buttons.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/time-picker/media_1e0a7189705ad22f2e43fe2a88e086325b5d01800.png?width=750&format=png&optimize=medium)

Time picker popover anatomy

<a id="usage-clock-face"></a>

### Clock face

1. **Clock face circle:** The circular container that defines the clock’s shape and holds all interactive elements.
2. **Tick marks:** Visual indicators that help users read and select precise time values.
3. **Number selector:** Numeric values shown sequentially around the clock face that users select a specific hour, minute, or second value.
4. **Selected hours/minutes/seconds:** Highlights the currently chosen value on the clock face.
5. **Hours/minutes/seconds label:** Displays the unit currently being edited (hours, minutes, or seconds).

![Time picker popover anatomy with numbered pointers for clock face circle, tick marks, number selector, selected hour, hours label.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/time-picker/media_183b7811ce8e82f8bfae8d5f7ab3bd2c97a0b8410.png?width=750&format=png&optimize=medium)

Time picker clock face

guideline

The default display format doesn’t include seconds. You can add the seconds field if it’s relevant for your use case.

<a id="usage-types"></a>

## Types

The time picker supports two formats: the 12-hour format with AM/PM, and the 24-hour format.\
**A. Time picker with AM/PM switch** is best suited for users who are accustomed to AM/PM time.\
**B. Basic time picker** works best for users who are used to and prefer the 24-hour format.

![A time picker with tick marks for 12 hours and an AM/ PM switch next to another time picker with tick marks for hours in 24 hour format.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/time-picker/media_157fd5c069fa0045729b95aad69eabf93af4850c6.png?width=750&format=png&optimize=medium)

Time picker types

<a id="usage-states"></a>

## States

The time picker incorporates various states to ensure a clear and intuitive user experience, enhancing both interaction and status validation. Each state visually communicates the component's current status and supports user navigation.

<a id="usage-component-states"></a>

### Component states

**A. Enabled:** The component is interactive.

**B. Disabled:** The component is visible but not interactive.

**C. Read-only:** The component is visible and its value can be read, but not edited.

![Three time picker input fields in Enabled, Disabled, and Read-only component states.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/time-picker/media_18a9bee088117f88531b31df39aee7810ff8799dd.png?width=750&format=png&optimize=medium)

Time picker component states

For more information, see [Component States](../foundations/interaction/states/interaction-foundations-component-states.md#page-top).

<a id="usage-interaction-states"></a>

### Interaction states

The time picker has five interaction states: regular, hover on input, hover on button, active input, and active button, that represent different parts of the component.

**A. Regular:** The default state of the input field and the button.

**B. Hover on input:** When the cursor hovers over the input field.

**C. Hover on button:** When the cursor hovers over the time picker button.

**D. Active:** The input field is focused, allowing the user to enter or edit the time.

**E. Active button:** The time picker button is active, displaying the calendar.

![Time picker showing five interaction states: regular, hover on input, hover on button, active input field, and active button with an open clock face picker.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/time-picker/media_1584dfd4ba1ba93aa88d916042de773c734d30140.png?width=750&format=png&optimize=medium)

Time picker interaction states

For more information, see [Interaction States](../foundations/interaction/states/interaction-foundations-interaction-states.md#page-top).

<a id="usage-value-states"></a>

### Value states

The time picker input supports four value states that describe the status of the entered value:

**A. Negative:** Indicates an invalid time value.

**B. Critical:** Indicates a time value that requires attention.

**C. Positive:** Indicates a valid time value.

**D. Information:** Signals neutral status or context without implying errors or warnings.

![Four time picker input fields in Negative, Critical, Positive, and Information value states, shown with red, yellow, green, and blue highlights.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/time-picker/media_1b110388e95e3208351553158c9bb2ac3b33920f4.png?width=750&format=png&optimize=medium)

Time picker value states

<a id="usage-value-states-with-value-state-messages"></a>

### Value states with value state messages

When users enter a time in the input field, the time picker displays value state messages that indicate whether the entered time is valid or requires attention. When they trigger the popover, the value state message also appears there.

**Note:** The positive state does not display a value state message.

![Three time picker dialogs in Negative, Critical, and Information value states, shown with red, yellow, and blue highlights and matching value state message popovers above open clock face pickers.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/time-picker/media_14fa0a8c95dd66745bb55362aeebcc998845def58.png?width=750&format=png&optimize=medium)

Time picker value state messages

For more information, see [Value States](../foundations/interaction/states/interaction-foundations-value-states.md#page-top).

<a id="usage-focus-state"></a>

### Focus state

The focus state indicates which element is focused. When the popover with the clock interface is opened, the focus goes to hours and minutes field and then to the footer buttons. The clock face circle reflects the time entered in the fields, but it doesn’t receive the focus state.\
**A. Unfocused** state applies to all units that are not focused.\
**B. Focused** state is visualized by an additional border around the input field, the time outputs inside the time picker popover, or the footer actions.

![Time picker showing unfocused and focused states on the input field, time values inside the open clock face picker, and footer action buttons with additional focus outlines.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/time-picker/media_1e763f2b98bfd1df8ea0e94043d97acd0e866b388.png?width=750&format=png&optimize=medium)

Unfocused and focused states for the time picker

For more information, see [Focus States](../foundations/interaction/states/interaction-foundations-focus-states.md#page-top).

<a id="usage-selection-state"></a>

### Selection state

The selection state is applied after the user selects an element. The selected element is clearly distinguished from the other elements.

**A. Unselected:** The state occurs when an element is not selected, displaying the element in its regular (default) state.

**B. Selected:** The state shows that an element is selected and visually differs from the unselected state.

![Time picker showing unselected and selected states for minute values, with the selected value highlighted in the input field and on the clock face picker.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/time-picker/media_16790ae509ef40d224bbfceab2ccf34ab9a9b7911.png?width=750&format=png&optimize=medium)

Time picker selection states

For more information, see [Selection States](../foundations/interaction/states/interaction-foundations-selection-states.md#page-top).

<a id="usage-behavior-and-interaction"></a>

## Behavior and Interaction

Users can set the time in two ways:

- Enter a time directly in the input field.
- Select a time using the time picker popover.

<a id="usage-entering-a-time-in-the-input-field"></a>

### Entering a time in the input field

Users can manually enter the time directly into the input field. On desktop devices, the user selects the time input field and enters the time using the keyboard.

**A.** Shows placeholder text when no value has been entered.

**B.** Displays an active input field ready to take user input.

**C.** Shows the selected or typed time after entry is complete.

![Three-step sequence showing a time picker input field with placeholder text “e.g. 23:59” (A), an active input mask ready for typing (B), and a completed time value showing “20:15” after entry is complete (C).](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/time-picker/media_18f96dc51970626ca93af54f0f73df9f52c5469c3.png?width=750&format=png&optimize=medium)

Time picker input field with mask

<a id="usage-time-selection-with-the-time-picker-popover"></a>

### Time selection with the time picker popover

When the user chooses the time picker button (A), the component opens a popover with the clock selection interface (B). Time can be entered by typing directly into the hours and minutes fields or by selecting values from the clock interface. The popover fields display the current time by default.\
\
To adjust the time, users can click the clock face circle or a tick mark to pick a value, or drag along the clock face for more precise adjustment. Once a value is chosen (B), the view automatically moves to the next time unit in the sequence (C). Focus shifts to the corresponding field, which enters its toggled state. If the last unit has been selected, the view does not change further.\
\
The interaction pattern is consistent across desktop, tablet, and mobile. After a time value is chosen, the view automatically advances to the next segment in the sequence, or remains on the final segment if it is the last one. To adjust a previously selected value, users can simply select the corresponding time field. Clicking or tapping *OK* button in the footer confirms the selection, while choosing *Cancel* or clicking or tapping outside the popover discards all changes.

![Three-step sequence of a time picker opening from the input field, displaying hour selection on the clock face picker, followed by minute selection on the next clock face view.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/time-picker/media_15af62bf71f866f78226a9b9a582a6c96bc21bf63.png?width=750&format=png&optimize=medium)

Time picker button and popover interaction

<a id="usage-opening-the-time-picker-from-another-component-badge-info-large-_-sapui5-only"></a>

### Opening the time picker from another component :badge, info, large, \_, SAPUI5 Only:

The time picker can be triggered by another component such as text button, icon button, or link. In this case, the time picker popover opens without the input field.

![Icon button, text button, and text link shown alongside an open time picker popover.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/time-picker/media_16c5d61f8b0f9ddcf0511c96a45c864683ebb8b5b.png?width=750&format=png&optimize=medium)

Opening time picker popover from another component

<a id="usage-tooltip"></a>

### Tooltip

The time picker component supports tooltips for the button, the time fields, and the input field.

![Time picker input field and open clock face picker showing an "Open Picker" tooltip for the time picker button and a "Minutes" tooltiop for the minutes field.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/time-picker/media_1d9f702eee12ebbe187f4c408be3fa89ae7fd830f.png?width=750&format=png&optimize=medium)

Tooltips on the time picker button and minutes field

<a id="usage-responsiveness"></a>

## Responsiveness

<a id="usage-time-picker-sizes"></a>

### Time picker sizes

The time picker is responsive and adapts to different devices. The examples below show how the component adjusts its size and layout based on screen resolution and interaction type. Use cozy mode for sizes S and M, and compact mode for size L and above.

<a id="usage-touch-devices-size-s-and-m"></a>

### Touch devices size S and M

<a id="usage-time-picker-input-field"></a>

#### Time picker input field

Tapping the input field on mobile devices opens an additional popover. To set the value, the user enters the desired value into each input field using the native mobile keyboard and switches between AM/PM within the popover. Footer actions confirm or abort the chosen time value.

![Two-step sequence showing a time picker input field in cozy mode followed by an open input popover with hour, minute, and AM or PM selection fields.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/time-picker/media_1203351107cfd3491525fe1fba3791b7ea046f265.png?width=750&format=png&optimize=medium)

Time picker input popover in cozy mode

<a id="usage-time-picker-popover-on-smartphones"></a>

#### Time picker popover on smartphones

Tapping the time picker button opens the time picker popover. On smartphones, the popover expands into a full screen dialog. Users can select a time by dragging the handle around the dial or by tapping the tick marks on the clock face circle. The chosen value is displayed in the time field at the top.\
\
The interaction pattern is the same as on desktop. After a time value is chosen, the view automatically advances to the next segment in the sequence, or remains on the final segment if it is the last one. To adjust a previously selected value, users can tap the corresponding time field.\
\
The time picker then waits for the user’s confirmation in the footer to close the dialog and apply the selected time. Tapping OK finalizes the chosen value and writes it back to the input field. Tapping *Cancel*, or tapping outside the popover, closes the dialog without applying any changes.

![Two smartphone-sized time picker dialogs in cozy mode showing hour selection followed by minute selection on the clock face picker.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/time-picker/media_1217d5e0391fe78d2dae26ac251bab5400fe4d579.png?width=750&format=png&optimize=medium)

Time picker in size S in cozy mode

<a id="usage-time-picker-popover-on-tablets"></a>

#### Time picker popover on tablets

On tablets, the time picker opens as a standard overlay popover, following the same interaction pattern as described above.

![Two tablet-sized time picker popovers in cozy mode showing hour selection followed by minute selection on the clock face picker.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/time-picker/media_1731a685ccbc6589cd60c2de93cac25f69a1b5993.png?width=750&format=png&optimize=medium)

Time picker in size M in cozy mode

<a id="usage-desktop-devices-size-l"></a>

### Desktop devices size L

The time picker appears as a popover when the time picker button is triggered. Use compact mode on desktop to support mouse and keyboard interaction.

For more information, see [Content Density (Cozy and Compact)](../foundations/visual/cozy-compact.md#page-top).

<a id="usage-accessibility"></a>

## Accessibility

SAP follows international standards, such as WCAG and WAI-ARIA, and strives to make our business solutions accessible and inclusive.

For more information, see [Accessibility in SAP Fiori](https://www.sap.com/design-system/fiori-design-web/discover/sap-design-system/product-standards/accessibility-in-sap-fiori) and the [Accessibility Design Tools Handbook](https://www.sap.com/documents/2023/11/bc210d8b-977e-0010-bca6-c68f7e60039b.html).

<a id="usage-keyboard-navigation"></a>

### Keyboard navigation

The following keyboard combinations are supported by the SAPUI5 time picker component.

\<div\> \<div\>Key Combination\</div\> \<div\>What It does\</div\> \</div\> \<div\> \<div\>\<strong\>Tab\</strong\>\</div\> \<div\>Moves the focus to the time input field. The time picker dropdown remains closed. If the input field has an entered value, it gets selected.\</div\> \</div\> \<div\> \<div\>\<strong\>Shift \+ Tab\</strong\>\</div\> \<div\>Backward navigation.\</div\> \</div\> \<div\> \<div\> \<p\>\<strong\>Alt \+ Up Arrow or\</strong\>\</p\> \<p\>\<strong\>Alt \+ Down Arrow or F4\</strong\>\</p\> \</div\> \<div\>If the time picker dropdown is closed, it opens.\<br\>If the time picker dropdown is opened, it closes.\</div\> \</div\> \<div\> \<div\>\<strong\>Escape\</strong\>\</div\> \<div\>Cancels any changes and reverts to the value which the time picker had when it got the focus.\</div\> \</div\> \<div\> \<div\> \<p\>\<strong\>Home\</strong\>\</p\> \<p\>\<strong\>End\</strong\>\</p\> \</div\> \<div\>Moves the cursor to the first or last position.\</div\> \</div\> \<div\> \<div\> \<p\>\<strong\>Right Arrow\</strong\>\</p\> \<p\>\<strong\>Left Arrow\</strong\>\</p\> \</div\> \<div\>Moves the cursor by one position in the corresponding direction.\</div\> \</div\> \<div\> \<div\>\<strong\>Ctrl \+ A\</strong\>\</div\> \<div\>Selects the entire content.\</div\> \</div\> \<div\> \<div\> \<p\>\<strong\>Delete\</strong\>\</p\> \<p\>\<strong\>Backspace\</strong\>\</p\> \</div\> \<div\>Deletes the character on the right or left of the cursor position. If the value is selected, it gets deleted.\</div\> \</div\> \<div\> \<div\> \<p\>\<strong\>Shift \+ Right Arrow\</strong\>\</p\> \<p\>\<strong\>Shift \+ Left Arrow\</strong\>\</p\> \</div\> \<div\>Selects the character to the right or left, one by one, starting from the cursor position.\</div\> \</div\> \<div\> \<div\>\<strong\>Ctrl \+ C or Ctrl \+ Insert\</strong\>\</div\> \<div\>Copies the selected text to the clipboard.\</div\> \</div\> \<div\> \<div\>\<strong\>Ctrl \+ X or Shift \+ Delete\</strong\>\</div\> \<div\>Cuts the selected text and copies it to the clipboard.\</div\> \</div\> \<div\> \<div\>\<strong\>Ctrl \+ V or Shift \+ Insert\</strong\>\</div\> \<div\>Pastes the text from the clipboard to the cursor position.\</div\> \</div\> \<div\> \<div\> \<p\>\<strong\>Page Up\</strong\>\</p\> \<p\>\<strong\>Page Down\</strong\>\</p\> \</div\> \<div\>Increments or decrements the hours by one.\</div\> \</div\> \<div\> \<div\> \<p\>\<strong\>Shift \+ Page Up\</strong\>\</p\> \<p\>\<strong\>Shift \+ Page Down\</strong\>\</p\> \</div\> \<div\>Increments or decrements the minutes by one.\</div\> \</div\> \<div\> \<div\> \<p\>\<strong\>Shift \+ Ctrl \+ Page Up\</strong\>\</p\> \<p\>\<strong\>Shift \+ Ctrl \+ Page Down\</strong\>\</p\> \</div\> \<div\>Increments or decrements the seconds by one.\</div\> \</div\> \<div\> \<div\>Characters\</div\> \<div\>Only letters/numbers that correspond to the expected format are allowed.\</div\> \</div\>

<a id="usage-screen-reader-support"></a>

### Screen reader support

For details on screen reader support and Accessible Rich Internet Applications (ARIA), see [UI5 Screen Reader Support](https://ui5.sap.com/#/topic/33fae3482358438e93daea5232527093) and [WAI-ARIA Authoring](https://www.w3.org/TR/wai-aria-1.2/).

<a id="usage-content"></a>

## Content

<a id="usage-placeholder"></a>

### Placeholder

The time picker displays a placeholder that shows the expected time format.

**A:** Time picker in h∶mm format

**B:** Time picker in HH∶mm∶ss format.

**C:** Time picker with a custom placeholder.

![Three time picker input fields with different placeholder formats – 1:20 AM, 01:23:23, Enter time.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/time-picker/media_1fb61a25dc39747645520486b00d2d6dd1d3e6b37.png?width=750&format=png&optimize=medium)

Time picker with different format patterns

<a id="usage-time-picker-clock-faces"></a>

### Time picker clock faces

The time picker supports different clock faces that adapt based on the active time unit.\
**A. Hours face:** Displays when the user first opens the time picker, allowing hour selection.\
**B. Minutes face:** Appears after the user selects an hour, enabling precise minute input.\
**C. Seconds face (optional):** Can be included for use cases requiring second-level precision.

![Three time picker clock faces side-by-side in Hours, Minutes, and Seconds views.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/time-picker/media_1c74aaba75f2bff1b6e2f32116a5b25a043b392ee.png?width=750&format=png&optimize=medium)

Time picker hours, minutes, and seconds clock faces

guideline

Only enable selection of seconds if they are necessary in the user’s context.

<a id="usage-default-time"></a>

### Default Time

You can set a default time, which appears as the initial value in the time input field and the time picker popover. If you don’t set it at the application level, the control defaults to the current time. Users can modify the initial value.

<a id="usage-time-input-shortcuts"></a>

### Time input shortcuts

When there is no mask in the input field, a specific time can be entered via the shortcuts:

- "now"
- “in x hour”
- “x hour ago”

After typing in the shortcut and pressing *Enter*, the time is automatically calculated and entered.

![Three-step sequence showing a time picker input field, the shortcut value “now” entered into the field, and the calculated time displayed after the shortcut is applied.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/time-picker/media_1ac2042cf01338e6f6012c3fa638cde89a7faa683.png?width=750&format=png&optimize=medium)

Using shortcuts in the time picker input

<a id="usage-display-format"></a>

### Display format

You can customize the time format displayed in the input field using Unicode LDML time formats. Supported formats include **full**, **long**, **medium**, and **short** patterns, as well as specific custom patterns. These formats automatically adapt to different locales – for example, switching between 12-hour and 24-hour notation or using locale-specific separators and symbols.

![Three time picker input fields showing different display formats with the same time value displayed as 2:30 PM, 02:30 PM, and 14h30.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/time-picker/media_140e86b716534ae12625efa297d754a7ff8aa7e0b.png?width=750&format=png&optimize=medium)

Examples of different display formats

For more information, see [UTS #35: Unicode Locale Data Markup Language](https://unicode.org/reports/tr35/#Date_Field_Symbol_Table).

<a id="usage-time-zone"></a>

### Time zone

If the user has to set a time that is time zone-sensitive, offer a select control next to the time picker control to choose the appropriate time zone. For more information, see [Formatting Time](../foundations/best-practices/ui-elements/formatting/formatting-time.md#page-top).

<a id="usage-localization"></a>

### Localization

The time picker supports left-to-right (LTR) and right-to-left (RTL) reading directions.

![Left-to-right time picker with the hours, minutes, and AM and PM fields arranged left to right above the clock face picker.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/time-picker/media_1b20a7ffa4bd8745bb7a2170a2a60ca8939120653.png?width=750&format=png&optimize=medium)

Left-to-right time picker

![Right-to-left time picker with the hours, minutes, and AM and PM fields arranged right to left above the clock face picker.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/time-picker/media_1df7e89f83eb17fbf780bb370513bb71e63ba3ef4.png?width=750&format=png&optimize=medium)

Right-to-left time picker

<a id="usage-features"></a>

## Features

<a id="usage-hour-support-badge-info-large-_-sapui5-only"></a>

### 24-hour support :badge, info, large, \_, SAPUI5 Only:

The time picker supports setting a value of 24:00 to represent the end of the day instead of 00:00. This is only available when using the 24-hour format and could not be used in combination with AM/PM (12-hour format). Use this option when you need to distinguish the end of the day.

![Time picker input field displaying the 24-hour time value 24:00.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/time-picker/media_1a5745188aba42f9fda65409ece5de91f16cb2ed4.png?width=750&format=png&optimize=medium)

Time picker 24 hours

guideline

If the user has to set a time that is time zone-sensitive, offer a select control next to the time picker control to choose the appropriate time zone. For more information, see [Formatting Time](../foundations/best-practices/ui-elements/formatting/formatting-time.md#page-top).

<a id="usage-minutes-and-seconds-step-badge-info-large-_-sapui5-only"></a>

### Minutes and seconds step :badge, info, large, \_, SAPUI5 Only:

The time picker allows configuration of step values for both minutes and seconds. By default, time values increase or decrease by 1 unit (1 → 2 → 3). However, apps can define a custom step increment, such as 5 or 15, to skip intermediate values. For example, if the minute step is set to 5, the sequence will follow 0 → 5 → 10 → 15, and so on.

![Two time picker popovers showing minute values increasing in steps of 5, with the selected values displayed as 30 and 35 on the clock face picker and input field.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/time-picker/media_11627e66079ec6776a284cc57fbf5b48992d0831e.png?width=750&format=png&optimize=medium)

Time picker with minutes step set to 5

guideline

Step values must be defined separately for minutes and seconds. Both are optional, and the default behavior, step of 1, will apply if no custom value is provided.

<a id="usage-current-time-badge-info-large-_-sapui5-only"></a>

### Current time :badge, info, large, \_, SAPUI5 Only:

The time picker can include a shortcut button for setting the current time. When selected, this button automatically updates the input to reflect the exact current time, depending on the context.\
\
The button appears inside the time selection view and offers a quick way for users to return to "now" without needing to scroll or manually adjust the fields.\
\
**Note:** The current time button is optional and must be enabled by the app team based on the use case.

![Time picker popover with "Current time" shortcut button displayed on the right of the AM/PM toggle in the top right hand side of the clock face popover.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/time-picker/media_11c4bfcf47155f383cbcef54d2d4f16ee1a9131aa.png?width=750&format=png&optimize=medium)

Time picker with current time button

<a id="usage-мask-in-the-input-field-badge-info-large-_-sapui5-only"></a>

### Мask in the input field :badge, info, large, \_, SAPUI5 Only:

The time picker supports input masks to help users enter time in a consistent and guided format. The placeholder symbol used within the mask can be customized – for example, it can be a dash, asterisk, or other character to indicate input positions.

![Time picker input field displaying a customizable input mask with dash placeholders for hours, minutes, and seconds.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/time-picker/media_1d91c392d607560da0348c058754cd9c50bcfa6ef.png?width=750&format=png&optimize=medium)

Time picker with input mask

guideline

Use the [mask input](generic-mask-input.md#page-top) to restrict entries to valid characters. If the user enters a time with a valid format but an invalid value (for example, 12:60:85), the time picker displays a validation error.\
You can disable the integrated mask input feature, but we strongly recommend using it. Only disable mask input if you need to make an exception for your use case (for example, if a variable-length format is required for a specific locale).

<a id="usage-framework-comparison"></a>

## Framework Comparison

The table below summarizes the differences between SAPUI5 and SAP Web Components and lists the framework-specific patterns.

\<div\> \<div\>Feature\</div\> \<div\>SAPUI5\</div\> \<div\>SAP Web Components\</div\> \</div\> \<div\> \<div\>The time picker can be opened from another component . For more information, see the \<a href\="https://www.sap.com/design-system/fiori-design-web/ui-elements/time-picker#opening-the-time-picker-from-another-component"\>Open time picker popover from another component\</a\> section.\</div\> \<div\>Available\</div\> \<div\>Not available\</div\> \</div\> \<div\> \<div\>The time picker supports setting a value of 24:00 to represent the end of the day instead of 00:00. For more information, see the \<a href\="https://www.sap.com/design-system/fiori-design-web/ui-elements/time-picker#hour-support"\>24-hour support\</a\> section.\</div\> \<div\>Available\</div\> \<div\>Not available\</div\> \</div\> \<div\> \<div\>The time picker allows configuration of step values for both minutes and seconds. For more information, see the \<a href\="https://www.sap.com/design-system/fiori-design-web/ui-elements/time-picker#minutes-and-seconds-step"\>Minutes and seconds step\</a\> section.\</div\> \<div\>Available\</div\> \<div\>Not available\</div\> \</div\> \<div\> \<div\>The time picker can include a shortcut button for setting the current time. For more information, see the \<a href\="https://www.sap.com/design-system/fiori-design-web/ui-elements/time-picker#current-time"\>Current time\</a\> section.\</div\> \<div\>Available\</div\> \<div\>Not available\</div\> \</div\> \<div\> \<div\>The time picker supports input masks to help users enter time in a consistent and guided format. For more information, see the \<a href\="https://www.sap.com/design-system/fiori-design-web/ui-elements/time-picker#мask-in-the-input-field"\>Мask in the input field\</a\> section.\</div\> \<div\>Available\</div\> \<div\>Not available\</div\> \</div\>

<a id="usage-related-links"></a>

## Related Links

<a id="usage-guidelines-1"></a>

#### Guidelines

**Components**

[Input Field](input-field.md#page-top)\
[Select](select.md#page-top)\
[Formatting Time](../foundations/best-practices/ui-elements/formatting/formatting-time.md#page-top)

<a id="usage-implementation-1"></a>

#### Implementation

**SAPUI5**

[Time Picker](https://ui5.sap.com/#/entity/sap.m.TimePicker) (Samples)

[Time Picker](https://ui5.sap.com/#/api/sap.m.TimePicker) (API reference)

**SAP Web Components**\
[Time Picker](https://ui5.github.io/webcomponents/components/TimePicker/)

<a id="usage-ui-kit-figma"></a>

#### UI Kit (Figma)

[SAP Fiori for Web UI Kit](https://www.figma.com/community/file/1494295794601744471) / Time Picker

<!-- SAP Fiori tabs: /design-system/fiori-design-web/v1-154/ui-elements/time-picker/usage -->

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/ui-elements/time-picker": {"": "page-top", "time-picker": "page-top", "usage": "tab-usage", "intro": "usage-intro", "component-availability": "usage-component-availability", "when-to-use": "usage-when-to-use", "anatomy": "usage-anatomy", "time-picker-input-filed": "usage-time-picker-input-filed", "time-picker-popover": "usage-time-picker-popover", "clock-face": "usage-clock-face", "types": "usage-types", "states": "usage-states", "component-states": "usage-component-states", "interaction-states": "usage-interaction-states", "value-states": "usage-value-states", "value-states-with-value-state-messages": "usage-value-states-with-value-state-messages", "focus-state": "usage-focus-state", "selection-state": "usage-selection-state", "behavior-and-interaction": "usage-behavior-and-interaction", "entering-a-time-in-the-input-field": "usage-entering-a-time-in-the-input-field", "time-selection-with-the-time-picker-popover": "usage-time-selection-with-the-time-picker-popover", "opening-the-time-picker-from-another-component-badge-info-large-_-sapui5-only": "usage-opening-the-time-picker-from-another-component-badge-info-large-_-sapui5-only", "tooltip": "usage-tooltip", "responsiveness": "usage-responsiveness", "time-picker-sizes": "usage-time-picker-sizes", "touch-devices-size-s-and-m": "usage-touch-devices-size-s-and-m", "time-picker-input-field": "usage-time-picker-input-field", "time-picker-popover-on-smartphones": "usage-time-picker-popover-on-smartphones", "time-picker-popover-on-tablets": "usage-time-picker-popover-on-tablets", "desktop-devices-size-l": "usage-desktop-devices-size-l", "accessibility": "usage-accessibility", "keyboard-navigation": "usage-keyboard-navigation", "screen-reader-support": "usage-screen-reader-support", "content": "usage-content", "placeholder": "usage-placeholder", "time-picker-clock-faces": "usage-time-picker-clock-faces", "default-time": "usage-default-time", "time-input-shortcuts": "usage-time-input-shortcuts", "display-format": "usage-display-format", "time-zone": "usage-time-zone", "localization": "usage-localization", "features": "usage-features", "hour-support-badge-info-large-_-sapui5-only": "usage-hour-support-badge-info-large-_-sapui5-only", "minutes-and-seconds-step-badge-info-large-_-sapui5-only": "usage-minutes-and-seconds-step-badge-info-large-_-sapui5-only", "current-time-badge-info-large-_-sapui5-only": "usage-current-time-badge-info-large-_-sapui5-only", "\u043cask-in-the-input-field-badge-info-large-_-sapui5-only": "usage-\u043cask-in-the-input-field-badge-info-large-_-sapui5-only", "framework-comparison": "usage-framework-comparison", "related-links": "usage-related-links", "guidelines-1": "usage-guidelines-1", "implementation-1": "usage-implementation-1", "ui-kit-figma": "usage-ui-kit-figma"}, "/design-system/fiori-design-web/v1-154/ui-elements/time-picker/usage": {"": "tab-usage", "intro": "usage-intro", "component-availability": "usage-component-availability", "when-to-use": "usage-when-to-use", "anatomy": "usage-anatomy", "time-picker-input-filed": "usage-time-picker-input-filed", "time-picker-popover": "usage-time-picker-popover", "clock-face": "usage-clock-face", "types": "usage-types", "states": "usage-states", "component-states": "usage-component-states", "interaction-states": "usage-interaction-states", "value-states": "usage-value-states", "value-states-with-value-state-messages": "usage-value-states-with-value-state-messages", "focus-state": "usage-focus-state", "selection-state": "usage-selection-state", "behavior-and-interaction": "usage-behavior-and-interaction", "entering-a-time-in-the-input-field": "usage-entering-a-time-in-the-input-field", "time-selection-with-the-time-picker-popover": "usage-time-selection-with-the-time-picker-popover", "opening-the-time-picker-from-another-component-badge-info-large-_-sapui5-only": "usage-opening-the-time-picker-from-another-component-badge-info-large-_-sapui5-only", "tooltip": "usage-tooltip", "responsiveness": "usage-responsiveness", "time-picker-sizes": "usage-time-picker-sizes", "touch-devices-size-s-and-m": "usage-touch-devices-size-s-and-m", "time-picker-input-field": "usage-time-picker-input-field", "time-picker-popover-on-smartphones": "usage-time-picker-popover-on-smartphones", "time-picker-popover-on-tablets": "usage-time-picker-popover-on-tablets", "desktop-devices-size-l": "usage-desktop-devices-size-l", "accessibility": "usage-accessibility", "keyboard-navigation": "usage-keyboard-navigation", "screen-reader-support": "usage-screen-reader-support", "content": "usage-content", "placeholder": "usage-placeholder", "time-picker-clock-faces": "usage-time-picker-clock-faces", "default-time": "usage-default-time", "time-input-shortcuts": "usage-time-input-shortcuts", "display-format": "usage-display-format", "time-zone": "usage-time-zone", "localization": "usage-localization", "features": "usage-features", "hour-support-badge-info-large-_-sapui5-only": "usage-hour-support-badge-info-large-_-sapui5-only", "minutes-and-seconds-step-badge-info-large-_-sapui5-only": "usage-minutes-and-seconds-step-badge-info-large-_-sapui5-only", "current-time-badge-info-large-_-sapui5-only": "usage-current-time-badge-info-large-_-sapui5-only", "\u043cask-in-the-input-field-badge-info-large-_-sapui5-only": "usage-\u043cask-in-the-input-field-badge-info-large-_-sapui5-only", "framework-comparison": "usage-framework-comparison", "related-links": "usage-related-links", "guidelines-1": "usage-guidelines-1", "implementation-1": "usage-implementation-1", "ui-kit-figma": "usage-ui-kit-figma"}} -->
