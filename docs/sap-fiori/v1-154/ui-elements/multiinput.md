# Multi-Input Field

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/multiinput)

A multi-input field allows the user to enter multiple values, which are displayed as tokens.

<a id="page-sapmmultiinput"></a>

#### sap.m.MultiInput

<a id="tab-usage"></a>

[Sumber Usage](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/multiinput/usage)

<a id="usage-intro"></a>

## Intro

A multi-input field allows users to enter and manage multiple values displayed as [tokens](token.md#page-top) within a single input area.

Each value is represented as a token for easy review and removal. To help users select valid entries, you can enable features such as suggestions (for autocomplete) and the value help option (for opening a selection dialog).

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/multiinput/media_173f3d16993db12dabd14d2eec5a7b5aaf9d6e154.png?width=750&format=png&optimize=medium)

Multi input

<a id="usage-when-to-use"></a>

## When to Use

**Do**

Use the multi-input field if:

- You want the user to select multiple ranges (with the value help option and the [value help dialog](value-help-dialog.md#page-top)).
- You expect the dataset to grow significantly over time (for example, beyond 200 values).
- You need to provide the value help option to help users select or search multiple business objects.
- You want to enable users to add custom values.

**Don't**

Don’t use the multi-input field if:

- You want the user to select one entry only. In this case, use the [input field](input-field.md#page-top) or [combo box](combo-box.md#page-top) instead.
- You want the user to select from a pre-defined set of options only. Use the [multi-combo box](multi-combobox.md#page-top) instead.

information

For more information on which selection control to choose, see the [selection control overview](../foundations/best-practices/ui-elements/which-selection-control-to-use.md).

<a id="usage-anatomy"></a>

## Anatomy

1. **Tokens:** Display the individual values selected by the user.
2. **n More:** Shows if more tokens are available.
3. **Input field:** The container where tokens are displayed and where users can type to add new values.
4. **Value help icon:** Opens a value help dialog (a selection popup) where users can search for and select valid entries.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/multiinput/media_19440b2d0cc07d1b47a5fed8d1600a93c1cbc8fce.png?width=750&format=png&optimize=medium)

Anatomy of the multi input

<a id="usage-types"></a>

## Types

<a id="usage-with-tokens"></a>

### With Tokens

<a id="usage-predefined-tokens-only"></a>

#### Predefined Tokens Only

If the text entered doesn’t match a predefined value, no token is created. The text remains as plain input until the user selects a valid value from the list or types text that matches one.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/multiinput/media_1fd9a5e7fde889794abf385cb6784432477545a01.png?width=750&format=png&optimize=medium)

Multi input with predefined tokens

<a id="usage-token-creation-from-custom-input"></a>

#### Token Creation from Custom Input

Users can type text that isn’t in the predefined list and create a token from this custom input.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/multiinput/media_1b367c0207b101542b80b84a54c31f5a4b988f484.png?width=750&format=png&optimize=medium)

Creating a token from custom input

<a id="usage-using-the-value-help-icon"></a>

### Using the Value Help Icon

You can add a value help icon to the multi-input field to open a selection dialog, allowing users to choose from a predefined list of options. The dialog must be implemented separately.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/multiinput/media_14de793905f113feb2a19498f73be2fa8386b64a4.png?width=750&format=png&optimize=medium)

Multi-input field with a value help icon for selecting predefined values.

<a id="usage-states"></a>

## States

<a id="usage-interaction-state"></a>

### Interaction State

The multi-input field has the following interaction states:

**A. Regular:** Default appearance when inactive.

**B. Hover:** Appearance when the cursor is over the field.

**C. Active:** Appearance when the field is selected or in focus.

**D. Read only:** Appearance when values cannot be edited.

**E. Disabled:** Appearance when the field is inactive and cannot be used.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/multiinput/media_17c0d47f40a9b34782bf64365773471bc9bdc4eb6.png?width=750&format=png&optimize=medium)

Multi-input field displayed and styled in all interaction states.

<a id="usage-value-state"></a>

### Value State

The multi-input field can display different value states to indicate validation or status messages. These states provide visual feedback to the user.

**A. None:** Default state with no validation or status indication.

**B. Negative:** Indicates an error or invalid input (e.g., missing or incorrect data).

**C. Critical:** Highlights a warning or something that may require attention but isn’t an error.

**D. Positive:** Confirms a successful action or valid input.

**E. Information:** Provides additional information or guidance without a warning.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/multiinput/media_1320a9b5dbb15068469c54a1f6937c3b65ba1f060.png?width=750&format=png&optimize=medium)

Multi-input field displayed and styled in all value states.

When an error, warning, or information value state is displayed, the details can be provided as text or [formatted text](formatted-text.md#page-top). The text is shown when the corresponding control has the focus. If using a [formatted text](formatted-text.md#page-top), you can include one or several links.

For details on the different states, see [UI Element States](../foundations/best-practices/ui-elements/ui-element-states.md#page-top).

For more information on semantic colors for value states, see [How to Use Semantic Colors](https://www.sap.com/design-system/fiori-design-web/foundations/visual/how-to-use-semantic-colors).

<a id="usage-behavior-and-interaction"></a>

## Behavior and Interaction

<a id="usage-adding-tokens"></a>

### Adding Tokens

A token can be added using suggestions or value help. As the user types, the first suggestion item that matches the characters entered is autocompleted in the input field.

<a id="usage-select-or-enter-values"></a>

#### Select or Enter Values

To add values to the multi input, users can:

- Start typing and select a value from the dropdown list. The selected values appear as tokens.
- Type a text and press Enter to add a new value. This creates a new token with the typed text.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/multiinput/media_144baf6ecee56d3eef0b5dd8182d3a372fbd92ee3.png?width=750&format=png&optimize=medium)

Select and enter values

The typed characters are matched against the beginning of the suggestion items, based on the “starts with” filter.

The autocomplete property is set by default if suggestions are available, but can also be switched off.

If there isn’t enough space to display all the tokens, an overflow button appears (*n More*, or *n Items*).

The user can only enter the same value once. The multi input displays an error if the same token is selected twice.

hint

- The suggestions dropdown can be wider than the input field itself, but not wider than the current browser window (property: maxSuggestionWidth).
- Values that are entered can also be tokenized when the user presses ENTER. The app development team can perform a custom validation of the entered data and decide whether a token should be created.

warning

The typeahead input feature is not available for Android devices.

information

For information on how to manage leading and treading whitespace (blanks) when copying and pasting text into input controls, please see [removing leading and trailing whitespace](../foundations/best-practices/ui-elements/formatting/leading-trailing-blank-removal.md#page-top).

<a id="usage-using-value-help"></a>

#### Using Value Help

You can enable the value help option to provide a more advanced dialog for finding the relevant business object. Two dialogs can be used at present:

- [Select dialog](select-dialog.md#page-top) (simple)
- [Value help dialog](value-help-dialog.md#page-top) (complex)

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/multiinput/media_1e698ec4e11216db8c226a8f907c591d5bd3b26ef.png?width=750&format=png&optimize=medium)

Multi input using value help

<a id="usage-viewing-or-adjusting-selection"></a>

### Viewing or Adjusting Selection

If some tokens are hidden in the overflow, clicking *n More* or *n Items* **displays all selected values**.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/multiinput/media_17a5f9777339ec2c1399e4ef5240f90756a0663c5.png?width=750&format=png&optimize=medium)

Expanded multi-input field showing all selected tokens from the overflow.

If there is only one token in the input field and its length exceeds the width of the input field, the text is truncated. Clicking the token opens a popover below the input field, in which the full text of the token is shown.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/multiinput/media_105f73351d4eef5c95c8335c9ae1ea6ca412d5ff0.png?width=750&format=png&optimize=medium)

Token with truncated text and popover showing the full value.

If the last selected token is too long to fit in the input field, only part of the label is shown. When users click the input, a popover appears showing the full list of selected and available items, including the longer one.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/multiinput/media_12e2119bea8b10458b450e13073c71140f3506a07.png?width=750&format=png&optimize=medium)

Popover showing all selected items, including a token with a long label that does not fully fit in the input field.

In the input field, users can navigate between tokens using the left or right arrow keys on a desktop, or by swiping left or right on mobile devices. A token can be selected by clicking/tapping it or by pressing *Space* when it is focused.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/multiinput/media_1f56b2cc64606bc3692a8c732115817d6461b5cd8.png?width=750&format=png&optimize=medium)

Multi-input field with a focused token (England) selected for interaction.

<a id="usage-removing-tokens"></a>

### Removing Tokens

The user can remove tokens by pressing the *Backspace* or *Delete* button (when selected) on a desktop’s keyboard, or by clicking the :icon-decline*Clear* icon next to each respective value.

<a id="usage-filtering"></a>

### Filtering

When the user starts typing in the input field, the list is filtered. Only items that match the character or characters entered are shown in the dropdown list. The default filtering method is “starts with per term”, which matches the beginning of each word in an item’s text.

In addition, application developers can also set a custom filtering method “starts with” or “contains” (method: [setFilterFunction](https://ui5.sap.com/#/api/sap.m.Input/methods/setFilterFunction)). The “starts with” approach filters only for items where the beginning of the label matches the query entered. The “contains” approach searches the full label for a match.

As a visual hint for the user, the matched characters are highlighted (bold) in the option list items. The highlighting works on the basis of “starts with per term”, regardless of the filtering method.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/multiinput/media_1e7c4a93a9800d316e0fd839513919de2369f0a37.png?width=750&format=png&optimize=medium)

Multi-input field \- default filtering, autocomplete in the input field is switched off

<a id="usage-copying-and-pasting-data-from-a-spreadsheet-or-text-file"></a>

### Copying and Pasting Data from a Spreadsheet or Text File

The multi-input field can handle paste actions containing multiple items, such as items that have been selected in a column of a spreadsheet or text file. The user simply selects a whole column in the spreadsheet, copies it, and then pastes it from the clipboard into the multi-input field. Each item is represented as a token. If a single value is copied and pasted into the field, it is shown as a text value, as further editing might be required before it is converted into a token.

<a id="usage-grouping"></a>

### Grouping

You can group the items in a suggestion list by a specific attribute and separate each group visually with a group header. This feature is also available for tabular suggestion lists.

The group headers are not interactive.

The column headers within the tabular suggestion list remain in place when the list is scrolled (“sticky” behavior). The suggestion list should have no more than 4 columns. If the columns don’t all fit on the screen or get too narrow on small screens, enable the responsive behavior to move columns into the pop-in area (property: enableTableAutoPopinMode).

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/multiinput/media_19f9fc00d5a435282505bd7d0559899fb2380722b.png?width=750&format=png&optimize=medium)

Multi input with grouped suggestions

information

Due to a technical limitation, the group headers are not visible when clicking on the *n More* text.

<a id="usage-clear"></a>

### Clear

You can add a :icon-decline(*Clear)* icon to the input field (property: showClearIcon). The icon appears as soon as the multi-input field has non-tokenized text. Clicking the *Clear* icon removes the non-tokenized text from the field.

If you offer the *Clear* icon, make sure that the multi-input field is wide enough to show the icon in addition to the value.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/multiinput/media_1897790251cff055564833b1d5aafb4f8e16d24e6.png?width=750&format=png&optimize=medium)

Multi-input field with token, text, and 'Clear' icon

<a id="usage-guidelines"></a>

## Guidelines

- Give the control a width that is appropriate for the range of values that are going to be entered. Try to avoid setting a fixed width on this control. Instead, embed it in a proper layout (such as a form, simple form, or grid layout) and work with the layout data property.
- Provide meaningful labels for all input fields. Do not use the placeholder as a replacement for the label. The placeholder should only provide an additional hint.
- The multi-input field can currently contain tokens and one free text value. If you allow only validated values, display an error or warning when the user tries to leave the field to indicate that the value entered is invalid, or remove the value.
- If users try to select an item that has been selected before, we recommend setting an error state and providing a meaningful message.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/multiinput/media_19585bdd3d108c1c2f31be8ccd8d4c371d6b0b7f1.png?width=750&format=png&optimize=medium)

Multi input \- error state for an item that has already been selected

- You can use the layout options of the [form](form.md#page-top) to add the unit of measurement (UoM) after the multi-input control. Apps can use the [label-field ratio](form.md) to show the UoM after the field. However, you must make sure that the UoM is properly visualized and doesn’t wrap to the next row.

hint

For accessibility purposes, you can use ariaDescribedBy from the input control.

- The multi-input field can be used in the [grid table](grid-table.md#page-top), [analytical table](analytical-table-alv.md#page-top) and [tree table](tree-table.md#page-top) as well, as condensed mode is already supported, both for desktop and mobile (tablets).

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/multiinput/media_1eac919beda58f77352c705beb4433c0abf4a14ac.png?width=750&format=png&optimize=medium)

Multi-input field in the grid table in condensed mode

- In display mode, use a [text](text.md#page-top) to show tokens, separated by bullet points. Provide an overflow for all texts that do not fit in one line.
- In display mode, consider the following alternatives:

  - A bulleted list with a bullet per token text (for example, using [formatted text](formatted-text.md#page-top)).
  - A horizontal list with bullet separators between the individual token texts (for example, using [text](text.md#page-top) or [formatted text](formatted-text.md#page-top)).
  - If the display mode equivalent needs to be a single-line text (as required for the grid table, tree table, analytical table), provide an overflow for all texts that do not fit onto the line (for example, by adding a [link](link.md#page-top), opening a [popover](popover.md#page-top), or using an [expandable text](expandable-text.md#page-top)).

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/multiinput/media_14c71b3ba66c7eaaa5ff423d0e5ab08d88d2c1062.png?width=750&format=png&optimize=medium)

Recommended display-mode equivalent with overflow

<a id="usage-responsiveness"></a>

## Responsiveness

<a id="usage-size-s"></a>

### Size S

- [Cozy mode](../foundations/visual/cozy-compact.md#page-top).
- When the user clicks the multi-input field, a new full screen dialog opens. After clicking the input field and typing, the suggestions can be selected. When the user makes a selection, the dialog closes and the token is displayed.
- The user can review the tokens by swiping them to the left or right.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/multiinput/media_1f2975d50ec0ff079096f38b46aef24a791f448db.png?width=750&format=png&optimize=medium)

Multi-input field (size S) on a smart phone

<a id="usage-size-m"></a>

### Size M

- [Cozy mode](../foundations/visual/cozy-compact.md#page-top).
- The suggestions appear below or above the multi-input field.
- The user can review tokens by swiping them to the left or right.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/multiinput/media_18ce81b4cf80e7e9d0a51dff210eec773852cedac.png?width=750&format=png&optimize=medium)

Suggestions on a tablet (size M)

<a id="usage-size-l"></a>

### Size L

- [Compact mode](../foundations/visual/cozy-compact.md#page-top).
- The suggestions appear below or above the multi-input field.
- The user can review tokens by pressing the right or left arrows on the keyboard.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/multiinput/media_1f4e3aae82ab34325c26fc2df71792001d69ae8f9.png?width=750&format=png&optimize=medium)

Suggestions on a desktop device (size L)

<a id="usage-localization"></a>

## Localization

The multi-input field supports left-to-right (LTR) and right-to-left (RTL) text directions to accommodate different language reading patterns.

In LTR mode, text and tokens are left-aligned with the value help icon on the right, while in RTL mode, they are right-aligned with the icon on the left.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/multiinput/media_1d0f0935806206cc397be4e024b625a7a4484570d.png?width=750&format=png&optimize=medium)

Multi input in left-to-right mode (LTR)

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/multiinput/media_171e12b65729443194412e478c98f564843667cd4.png?width=750&format=png&optimize=medium)

Multi input in right-to-left mode (RTL)

<a id="usage-related-links"></a>

## Related Links

<a id="usage-elements-and-controls-1"></a>

#### Elements and Controls

- [Multi-Combo Box](multi-combobox.md#page-top) (guidelines)
- [Input](input-field.md#page-top) (guidelines)
- [Combo Box](combo-box.md#page-top) (guidelines)
- [Select](select.md#page-top) (guidelines)
- [Select Dialog](select-dialog.md#page-top) (guidelines)
- [Value Help Dialog](value-help-dialog.md#page-top) (guidelines)
- [Tokenizer](token.md#page-top) (guidelines)

<a id="usage-implementation-1"></a>

#### Implementation

- [Multi Input](https://ui5.sap.com/#/entity/sap.m.MultiInput) (SAPUI5 samples)
- [Multi Input](https://ui5.sap.com/#/api/sap.m.MultiInput) (SAPUI5 API reference)

<!-- SAP Fiori tabs: /design-system/fiori-design-web/v1-154/ui-elements/multiinput/usage -->

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/ui-elements/multiinput": {"": "page-top", "multi-input-field": "page-top", "sapmmultiinput": "page-sapmmultiinput", "usage": "tab-usage", "intro": "usage-intro", "when-to-use": "usage-when-to-use", "anatomy": "usage-anatomy", "types": "usage-types", "with-tokens": "usage-with-tokens", "predefined-tokens-only": "usage-predefined-tokens-only", "token-creation-from-custom-input": "usage-token-creation-from-custom-input", "using-the-value-help-icon": "usage-using-the-value-help-icon", "states": "usage-states", "interaction-state": "usage-interaction-state", "value-state": "usage-value-state", "behavior-and-interaction": "usage-behavior-and-interaction", "adding-tokens": "usage-adding-tokens", "select-or-enter-values": "usage-select-or-enter-values", "using-value-help": "usage-using-value-help", "viewing-or-adjusting-selection": "usage-viewing-or-adjusting-selection", "removing-tokens": "usage-removing-tokens", "filtering": "usage-filtering", "copying-and-pasting-data-from-a-spreadsheet-or-text-file": "usage-copying-and-pasting-data-from-a-spreadsheet-or-text-file", "grouping": "usage-grouping", "clear": "usage-clear", "guidelines": "usage-guidelines", "responsiveness": "usage-responsiveness", "size-s": "usage-size-s", "size-m": "usage-size-m", "size-l": "usage-size-l", "localization": "usage-localization", "related-links": "usage-related-links", "elements-and-controls-1": "usage-elements-and-controls-1", "implementation-1": "usage-implementation-1"}, "/design-system/fiori-design-web/v1-154/ui-elements/multiinput/usage": {"": "tab-usage", "intro": "usage-intro", "when-to-use": "usage-when-to-use", "anatomy": "usage-anatomy", "types": "usage-types", "with-tokens": "usage-with-tokens", "predefined-tokens-only": "usage-predefined-tokens-only", "token-creation-from-custom-input": "usage-token-creation-from-custom-input", "using-the-value-help-icon": "usage-using-the-value-help-icon", "states": "usage-states", "interaction-state": "usage-interaction-state", "value-state": "usage-value-state", "behavior-and-interaction": "usage-behavior-and-interaction", "adding-tokens": "usage-adding-tokens", "select-or-enter-values": "usage-select-or-enter-values", "using-value-help": "usage-using-value-help", "viewing-or-adjusting-selection": "usage-viewing-or-adjusting-selection", "removing-tokens": "usage-removing-tokens", "filtering": "usage-filtering", "copying-and-pasting-data-from-a-spreadsheet-or-text-file": "usage-copying-and-pasting-data-from-a-spreadsheet-or-text-file", "grouping": "usage-grouping", "clear": "usage-clear", "guidelines": "usage-guidelines", "responsiveness": "usage-responsiveness", "size-s": "usage-size-s", "size-m": "usage-size-m", "size-l": "usage-size-l", "localization": "usage-localization", "related-links": "usage-related-links", "elements-and-controls-1": "usage-elements-and-controls-1", "implementation-1": "usage-implementation-1"}} -->
