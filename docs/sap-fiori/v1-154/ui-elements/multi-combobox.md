# Multi-Combo Box

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/multi-combobox)

The multi-combo box control is commonly used to enable users to select one or more options from a predefined list.

<a id="page-sapmmulticombobox"></a>

#### sap.m.MultiComboBox

<a id="tab-usage"></a>

[Sumber Usage](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/multi-combobox/usage)

<a id="usage-intro"></a>

## Intro

The multi-combo box lets users select one or more options from a predefined list. It includes an editable input for filtering and a dropdown with checkboxes for multi-selection.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/multi-combobox/media_13b0df4bef0d13335da8031790ed77147d534f643.png?width=750&format=png&optimize=medium)

*Multi-combo box*

<a id="usage-when-to-use"></a>

## When To Use

Do

Use the multi-combo box if:

- Users need to pick one or more items from a long list (up to \~200).
- The list items contain secondary details that don’t need to be shown immediately.
- You want to let users quickly filter a large list by typing in an input field.
- Multiple selections should be clearly represented as tokens within the input.

Don't

Don’t use the multi-combo box if:

- Users need to choose between two options, such as ON or OFF and YES or NO. Consider using a [switch](switch.md#page-top) control instead.
- You need to show multiple attributes. Use a [select dialog](select-dialog.md#page-top) or [value help dialog](value-help-dialog.md#page-top) instead.
- The user needs to search on multiple attributes. Use a [select dialog](select-dialog.md#page-top) or [value help dialog](value-help-dialog.md#page-top) instead.
- All options should be visible at once. Use [checkboxes](checkbox.md#page-top) instead.
- You want to enable users to add custom values. Use a [multi-input field](multiinput.md#page-top) instead.
- You want to display large data sets. In this case, use a [multi-input field](multiinput.md#page-top) with a [select dialog](select-dialog.md#page-top) or [value help dialog](value-help-dialog.md#page-top) (for more than 1000 items).

information

For more information on which selection component to choose, see the [selection component overview](../foundations/best-practices/ui-elements/which-selection-control-to-use.md).

<a id="usage-anatomy"></a>

## Anatomy

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/multi-combobox/media_1b9a5bd904fdd43dba2a79a09291d70cacc383459.png?width=750&format=png&optimize=medium)

*Multi-combo box anatomy*

1. **Text:** Placeholder or user-entered text.
2. **Input field:** Displays tokens and allows typing text.
3. **Arrow button:** Opens a dropdown list of available options.
4. **Tokens:** Represent individual selected values.

1. **n More:** Appears after the last visible token. Indicates how many additional tokens are not currently visible.
2. **Popover:** Container for the dropdown list of options.
3. **Value/Option:** Describes each dropdown option.
4. **Checkbox:** Allows item selection.

<a id="usage-components"></a>

## Components

<a id="usage-input-field"></a>

### Input Field

The [input field](input-field.md#page-top) can display a placeholder text when it’s empty, or a [token](token.md#page-top) if a value is selected.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/multi-combobox/media_1f224ad6ffadbc98e56260732dadac847b0ddf297.png?width=750&format=png&optimize=medium)

*Multi-combo box showing placeholder text (top) and selected tokens (bottom).*

<a id="usage-dropdown-trigger"></a>

### Dropdown Trigger

The dropdown button collapses and expands the dropdown list.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/multi-combobox/media_13bc8e58a0e965e73c106348acc3d41b9cdf88739.png?width=750&format=png&optimize=medium)

*Multi-combo box expanded dropdown list with multiple selectable options (checkboxes)*

<a id="usage-option-list"></a>

### Option List

The option list contains a list of selectable options. Clicking the label of an entry closes the option list and creates a token for the selected option. To enable multi-selection, every entry also has a [checkbox](checkbox.md#page-top). Clicking a checkbox creates a token. The option list remains open.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/multi-combobox/media_1a450b55463d00cb2d253edef367fef28ccfdecb2.png?width=750&format=png&optimize=medium)

*Multi-combo box expanded dropdown options list with selected items displayed as tokens.*

<a id="usage-two-column-layout"></a>

### Two-Column Layout

Use the multi-combo box with a two-column layout if you need to display additional information for the selection options, such as currencies, country abbreviations, or system abbreviations.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/multi-combobox/media_1158dd9f19b190a171101d68833235111a4b8ee7e.png?width=750&format=png&optimize=medium)

*Multi-combo box with a two-column layout*

<a id="usage-behavior-and-interaction"></a>

## Behavior and Interaction

<a id="usage-select-a-value"></a>

### Select a Value

There are three ways to select an item from the list:

- Tick the checkbox (option list remains open).
- Click the label of a select option (option list is closed).
- Use the keyboard (space bar or **Enter**).

The user clicks the input field to place the cursor in the field.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/multi-combobox/media_16fd87be66341ec6df0eae638f0f4b33a33a27124.png?width=750&format=png&optimize=medium)

*Multi-combo box input field with focus indicator*

Clicking the down arrow displays the list.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/multi-combobox/media_1172cdb5b39a65b95f22074b77854212033f3e64e.png?width=750&format=png&optimize=medium)

*Multi-combo box dropdown expanded to show options after clicking the down arrow.*

As the user types into the input field, the list is filtered accordingly.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/multi-combobox/media_1ae6387b5536b534c2122cbc81be5e1f0c24a1abb.png?width=750&format=png&optimize=medium)

*Multi-combo box with dropdown list filtered by user-typed keywords*

The **arrow up** and **arrow down** keys move the focus within the list, while the typed text remains in the input field.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/multi-combobox/media_1710cb70f24b82c51c7f4b518969fae45cb1bacb9.png?width=750&format=png&optimize=medium)

*Multi-combo box showing options filtered based on initial character input, with focus indicator highlighting the first input field.*

Selected options are automatically entered into the input field as tokens.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/multi-combobox/media_10678ad9993912ecc7fc3cd505c680b7de520d682.png?width=750&format=png&optimize=medium)

*Multi-combo box with dropdown filtered by initial character input (‘C’) and selected options added as tokens, with focus indicator highlighting the input field.*

If the user selects items from the filtered option list by clicking the checkbox or by pressing the **space bar** on the keyboard, the text entered in the input field remains. The option list stays open. If the user selects items by clicking the label or by pressing **Enter**, the entered text is cleared, and the option list is closed.

The **shift** key can be used to select a range of items (**shift\+click** marks the end of the range, **shift\+arrow up** / **shift\+arrow down** extends or narrows the selection range in the corresponding direction. **Ctrl\+A** selects or deselects all items.

If selecting all items is a common use case, you can also show a *Select All* [checkbox](checkbox.md#page-top) at the top of the list (property: showSelectAll).

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/multi-combobox/media_15f31123fa0097b61a05ed121a2e42461c6923bf6.png?width=750&format=png&optimize=medium)

*'Select All' check box (optional)*

hint

With the showitems API, you can open the option list without having the dropdown arrow in a pressed state. Clicking the arrow again opens the full option list and sets it to pressed state. This way, you can show some items on focus and all items on click.

<a id="usage-input-field-1"></a>

#### Input Field

Any character in the input field acts as a filter for the option list. The input field only allows users to type text that matches the items in the list. If the user tries to enter character combinations that are not in the option list, visual feedback is provided to indicate that the combination of characters is invalid, while the input field suppresses the characters entered.

<a id="usage-choose-from-option-list"></a>

#### Choose from Option List

The option list displays all the available items that the user can choose from. Clicking the arrow opens the option list below the field. If there is not enough space to display the dropdown list below the field, it is displayed above the field instead.

<a id="usage-reviewing-tokens"></a>

### Reviewing Tokens

If tokens have been selected, and the multi-combo box is not in focus, the input field displays as many tokens as possible in the available space. If more tokens have been selected, an *\[n\] More* label indicates the number of hidden tokens. The tokens in the input field appear in the order in which they were selected.

Clicking the *\[n\] More* label opens a popover below the input field, in which all selected items are shown. The user can deselect an item by clicking its checkbox or label.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/multi-combobox/media_162eee38870e13a928f11d88c0860c527cc55e8bd.png?width=750&format=png&optimize=medium)

*Multi-combo box \- 'n More' label*

If the length of the last selected token exceeds the width of the input field, a label *\[n\] Item/s* is shown when the field is not in focus.

Clicking the *\[n\] Item/s* label opens a popover below the input field, in which all selected items are shown. The user can deselect an item by clicking its checkbox or label.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/multi-combobox/media_12b4ca235e3388b44653079ab7b7c5016f705c503.png?width=750&format=png&optimize=medium)

*Multi-combo box \- 'n Items' label (Desktop)*

If there is only one token in the input field and its length exceeds the width of the input field, the text is truncated. Clicking the token opens a popover below the input field, in which the full text of the token is shown.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/multi-combobox/media_1775a0d245cd756c919df8d1841666db87abd9227.png?width=750&format=png&optimize=medium)

*Multi-combo box \- '1 Item' case (Desktop)*

<a id="usage-filtering-the-option-list"></a>

### Filtering the Option List

When the user starts typing in the input field, the option list is filtered. Only items that match the characters entered are shown in the dropdown list.

- The default filtering method is “starts with per term”, which matches the beginning of each word in an item’s text.
- In addition, application developers can set a custom filtering method “starts with” or “contains” (method: [setFilterFunction](https://ui5.sap.com/#/api/sap.m.ComboBoxBase/methods/setFilterFunction)).
- The “starts with” approach filters only for items where the beginning of the label matches the query entered. The “Contains” approach searches the full label for a match.

As a visual hint for the user, the matched characters are highlighted in the option list items. The highlighting works on the basis of “starts with per term”, regardless of the filtering method.

If the filtered option list contains items that start with the characters entered by the user, the first matching, unselected item is auto-completed in the input field.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/multi-combobox/media_1279dd30baefd7e0df0d27ffcdbb2b3eff08e264f.png?width=750&format=png&optimize=medium)

*Default filtering and auto-complete*

warning

The typeahead input feature is not available for Android devices.

<a id="usage-grouping"></a>

### Grouping

Option list items can be grouped. Visually, the group header is a separate line above the items it groups. It does not currently provide an interaction of its own.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/multi-combobox/media_19b95904efa4757e9daaf3779b1d9258257216020.png?width=750&format=png&optimize=medium)

*Grouping*

<a id="usage-clear"></a>

### Clear

You can add а :icon-decline*Clear* icon to the combo box (property: showClearIcon). The icon appears as soon as the combo box has non-tokenized text. Clicking the *Clear* icon removes the non-tokenized text from the field.

If you offer the *Clear* icon, make sure that the multi-combo box is wide enough to show the icon in addition to the value.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/multi-combobox/media_17d37c33e68924e3d034e41b19f623c79b11e18f5.png?width=750&format=png&optimize=medium)

*'Clear' icon*

<a id="usage-behavior-for-mobile-devices"></a>

### Behavior for Mobile Devices

The following sections describe how the multi-combo box interacts on mobile devices.

<a id="usage-clicking-the-arrow"></a>

#### Clicking the Arrow

Clicking the arrow opens the option list in a full screen dialog (A) with a title displayed in the header (B). The *Close* button (C) closes the dialog and cancels any selection changes in the option list. Clicking the label of an entry (D) closes the option list and creates a token of the selected option. By selecting a checkbox (E), the option list remains open and allows multi-selection. The *OK* button (F) takes over the selection and closes the dialog.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/multi-combobox/media_1165a126f7ede545321c385cbe1e1dffc12f30fb5.png?width=750&format=png&optimize=medium)

*Left: filter bar with multi-combo box; right: full screen multi-combo box selection*

hint

The title of the full-screen dialog could be customized by adding a label as *ariaLabelledBy* to the multi-combo box. If no label is associated with the multi-combo box, the default title “Select” is set.

<a id="usage-typing"></a>

#### Typing

As the user types into the input field (A), the list is filtered using the default “starts with per term” approach. Pressing the button next to the input field (B) toggles the view between all options and the selected options only.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/multi-combobox/media_13782135ace9337fafa5332e71f58cca23f90c05c.png?width=750&format=png&optimize=medium)

*Left: option list, filtered by user input; right: selected options from the list*

<a id="usage-input-field-on-collapsed-list"></a>

#### Input Field on Collapsed List

If items have already been selected, the input field remains functional and the tokens remain visible (A). Clicking the *Remove* icon ( :icon-sys-cancel) in a token removes it (B). When the user clicks the input field, the list opens in full screen (C). Clicking the input field sets the focus on it (D) and the mobile device keyboard opens (F). When the user starts typing, the list is filtered (E) using the “starts with per term” approach. The input field only lets the user type characters that match the items in the list.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/multi-combobox/media_1c4e64ca477519da429f67aed944e789057d4059b.png?width=750&format=png&optimize=medium)

*Left: multi-combo box with token in the input field; right: list for selection filtered by a character*

<a id="usage-multiple-selected-items"></a>

#### Multiple Selected Items

Not all the selected tokens can be displayed at the same time because the space is limited to the size of the input field. Swiping to the side scrolls horizontally to reveal a cropped token.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/multi-combobox/media_147ce59d4a153a7fbb0d59af61274ed375ccb44b5.png?width=750&format=png&optimize=medium)

*Swiping to display tokens*

<a id="usage-copying-and-pasting-from-a-spreadsheet-or-text-file"></a>

### Copying and Pasting from a Spreadsheet or Text File

The multi-combo box supports pasting multiple items at once, for example from a spreadsheet column or text file. Users can copy an entire column and paste it directly into the field. Each valid entry from the list is then added as a token, while only recognized items are displayed.

information

For information on how to manage leading and trailing whitespace (blanks) when copying and pasting text into input components, please see [removing leading and trailing whitespace](../foundations/best-practices/ui-elements/formatting/leading-trailing-blank-removal.md#page-top).

<a id="usage-responsiveness"></a>

## Responsiveness

The multi-combo box is optimized for keyboard and mouse interaction.

<a id="usage-size-s"></a>

### Size S

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/multi-combobox/media_161eb2d54970a6c38a3f2a039050c584a8a443cf0.png?width=750&format=png&optimize=medium)

*Filter bar with multi-combo box and option list in full screen (size S)*

<a id="usage-size-m"></a>

### Size M

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/multi-combobox/media_1113146c4c6ab2fa740ea27d33247ed4a735babc4.png?width=750&format=png&optimize=medium)

*Filter bar with multi-combo box (size M)*

information

Also see the section on [behavior for mobile devices](multi-combobox.md#usage-behavior-for-mobile-devices).

<a id="usage-styles"></a>

## Styles

The following images show how the states of the multi-combo box are styled.

<a id="usage-input-level-styles"></a>

### Input Level Styles

**A. Unselected with predefined placeholder**

**B. Unselected on hover**

**C. Focused**

**D. Selected items shown as tokens**

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/multi-combobox/media_1e1bafb690085699ee24ea841343b3db3bdccd08d.png?width=750&format=png&optimize=medium)

*Multi-combo box input field states: unselected with placeholder, unselected on hover, focused, and with selected tokens*

<a id="usage-drop-down-level-styles"></a>

### Drop-down Level Styles

**A. Expanded**

**B. Hover highlighting in list**

**C. Expanded selection**

**D. Expanded multi-selection**

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/multi-combobox/media_14ccfe8fc2a0ae04682ddf7e2959f97f7fffbefe3.png?width=750&format=png&optimize=medium)

*Multi-combo box dropdown states: expanded, hover, single selection, and multi-selection*

<a id="usage-value-states"></a>

### Value States

The multi-combo box offers four value states:

**A. Information**

**B. Positive**

**C. Critical**

**D. Negative**

For error, warning, and information states, you can show an additional value state text message when the focus is on the combo box. The message can either be a plain text or a [formatted text](formatted-text.md#page-top).

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/multi-combobox/media_128cdb38c7456b552541ad4e5a225ff41437a9c56.png?width=750&format=png&optimize=medium)

*Value states of the multi-combo box*

information

For more guidance on when to use which state, see [How to Use Semantic Colors](https://www.sap.com/design-system/fiori-design-web/foundations/visual/how-to-use-semantic-colors).

<a id="usage-guidelines"></a>

## Guidelines

<a id="usage-label"></a>

### Label

The multi-combo box component can be displayed with or without a label. If the field is attached to another field, you don’t need to define a second label. For more information about labels in SAP Fiori, see the [label guidelines](label.md#page-top).

<a id="usage-placeholder"></a>

### Placeholder

Don’t use the placeholder attribute as an alternative to a label. This is important because the placeholder text will be overwritten as soon as the form is filled out. Labels are necessary because they indicate the meaning of the form fields if the placeholders are no longer visible. Show a placeholder only if the user needs a hint about what data to enter. Don’t repeat the content of the label. A hint could be a sample value or a brief description of the expected format. For more information about how to use the placeholder, see [input field](input-field.md#page-top).

<a id="usage-option-list-1"></a>

### Option List

Keep the label of an entry in the select option list as short as possible because the list uses single lines only. Values that are too long may be truncated. If you need to indicate that none of the selection options are selected, show a blank input field. Define a default selection whenever possible. The multi-combo box cannot display columns. If you want to show two values in the option list, show the leading information first, followed by the secondary information in parentheses, such as *Walldorf (Germany)*.

Don’t [disable](../foundations/best-practices/ui-elements/ui-element-states.md#page-disabled) items in the option list. If an item can’t be selected, hide it.

<a id="usage-sorting"></a>

### Sorting

The option list contains all available items that the user can choose from. Choose one of the following styles depending on how you want the content to be arranged:

<a id="usage-logical"></a>

#### Logical

Sort items into a meaningful order. Group related options together and show the most common options first followed by less common options.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/multi-combobox/media_1567830b3f4f772746ebbb01c5e7a5d2fe3aae412.png?width=750&format=png&optimize=medium)

*Logical multi-combo box*

<a id="usage-alphabetical"></a>

#### Alphabetical

Sort currencies, names, and so on into alphabetical order. We recommend this for lists with more than eight items.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/multi-combobox/media_156660204c7e2a747d831d0308dcba947ca44b6db.png?width=750&format=png&optimize=medium)

*Alphabetical multi-combo box*

<a id="usage-numeric"></a>

#### Numeric

Sort numeric values into a sequential order with the lowest number first.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/multi-combobox/media_1a4f4745e237e8c10504af19ad58b3660aac869dc.png?width=750&format=png&optimize=medium)

*Numeric multi-combo box*

<a id="usage-chronological"></a>

#### Chronological

Sort time-related information into chronological order with the most recent first (if applicable).

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/multi-combobox/media_1a8a133486873993b03d09722e955eacab454f6b4.png?width=750&format=png&optimize=medium)

*Chronological multi-combo box*

<a id="usage-width"></a>

### Width

You can adjust the width of the option list to some extent. The multi-combo box component is usually used in [forms](form.md#page-top), where the width is determined by the form element or container in which it is embedded. Therefore, we don’t recommend defining a fixed width, but rather working with proper layout containers such as the form, simple form, or responsive grid layout, and with the layout data property, where the width is defined. If you need to restrict the width to a defined value, set the width accordingly. Keep in mind that there’s no horizontal scrolling in the option list. Entries that are too long are truncated and users won’t be able to read them. To avoid this, you can enable wrapping (property: wrapping).

information

If localized text isn’t an issue, such as with currency codes, use a smaller width.

<a id="usage-unit-of-measurement"></a>

### Unit of Measurement

You can use the layout options of the [form](form.md#page-top) to add the unit of measurement (UoM) after the multi-combo box. Apps can use the [label-field ratio](form.md) to show the UoM after the field. However, you must make sure that the UoM is properly visualized and doesn’t wrap to the next row.

hint

For accessibility purposes, you can use ariaDescribedBy from the input component.

<a id="usage-multi-combo-box-in-a-filter-scenario"></a>

### Multi-Combo Box in a Filter Scenario

The multi-combo box can serve as a filter. For example, if the multi-combo box is offered in a table toolbar, and is empty (no tokens selected), the table shows all items. If the user selects picks something in the multi-combo box, the table shows only the matching items.

<a id="usage-alternatives-for-display-mode"></a>

### Alternatives for Display Mode

If a form or table supports both display and edit mode, use the multi-combo box only in edit mode. In display mode, consider the following alternatives:

- A horizontal list with bullet separators between the individual token texts (for example, using [text](text.md#page-top) or [formatted text](formatted-text.md#page-top)).
- A bulleted list with a bullet per token text (for example, using [formatted text](formatted-text.md#page-top)).

If the display mode equivalent needs to be a single-line text (as required for the grid table, tree table, analytical table), provide an overflow for all texts that do not fit onto the line (for example, by adding a [link](link.md#page-top), opening a [popover](popover.md#page-top), or using an [expandable text](expandable-text.md#page-top)).

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/multi-combobox/media_11494ef6853fdec4c80dfafeade5b53072000bf58.png?width=750&format=png&optimize=medium)

*Recommended display mode equivalent with overflow opened*

<a id="usage-localization"></a>

## Localization

The multi-combo box adapts to both left-to-right (LTR) and right-to-left (RTL) languages. In RTL setups, the placeholder text, tokens and dropdown options are mirrored to match the natural reading direction.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/multi-combobox/media_195118c8fd0fc0a8a9ed060e6cc1b98106f28161b.png?width=750&format=png&optimize=medium)

*Left-to-right multi-combo box use*

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/multi-combobox/media_11fab2462db27449b5f8bd3b28b1a7400e75d5904.png?width=750&format=png&optimize=medium)

*Right-to-left multi-combo box use*

<a id="usage-related-links"></a>

## Related Links

<a id="usage-elements-and-controls-1"></a>

#### Elements and Controls

- [Combo Box](combo-box.md#page-top) (guidelines)
- [Select](select.md#page-top) (guidelines)
- [Input Field](input-field.md#page-top) (guidelines)
- [Form](form.md#page-top) (guidelines)
- [Radio Button](radio-button.md#page-top) (guidelines)
- [Checkbox](checkbox.md#page-top) (guidelines)
- [Toolbar](toolbar-overview.md#page-top) (guidelines)
- [Switch](switch.md#page-top) (guidelines)

<a id="usage-implementation-1"></a>

#### Implementation

- - [Multi-Combo Box](https://ui5.sap.com/#/entity/sap.m.MultiComboBox/samples) (SAPUI5 samples)
  - [Multi-Combo Box](https://ui5.sap.com/#/api/sap.m.MultiComboBox.html) (SAPUI5 API reference)

<!-- SAP Fiori tabs: /design-system/fiori-design-web/v1-154/ui-elements/multi-combobox/usage -->

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/ui-elements/multi-combobox": {"": "page-top", "multi-combo-box": "page-top", "sapmmulticombobox": "page-sapmmulticombobox", "usage": "tab-usage", "intro": "usage-intro", "when-to-use": "usage-when-to-use", "anatomy": "usage-anatomy", "components": "usage-components", "input-field": "usage-input-field", "dropdown-trigger": "usage-dropdown-trigger", "option-list": "usage-option-list", "two-column-layout": "usage-two-column-layout", "behavior-and-interaction": "usage-behavior-and-interaction", "select-a-value": "usage-select-a-value", "input-field-1": "usage-input-field-1", "choose-from-option-list": "usage-choose-from-option-list", "reviewing-tokens": "usage-reviewing-tokens", "filtering-the-option-list": "usage-filtering-the-option-list", "grouping": "usage-grouping", "clear": "usage-clear", "behavior-for-mobile-devices": "usage-behavior-for-mobile-devices", "clicking-the-arrow": "usage-clicking-the-arrow", "typing": "usage-typing", "input-field-on-collapsed-list": "usage-input-field-on-collapsed-list", "multiple-selected-items": "usage-multiple-selected-items", "copying-and-pasting-from-a-spreadsheet-or-text-file": "usage-copying-and-pasting-from-a-spreadsheet-or-text-file", "responsiveness": "usage-responsiveness", "size-s": "usage-size-s", "size-m": "usage-size-m", "styles": "usage-styles", "input-level-styles": "usage-input-level-styles", "drop-down-level-styles": "usage-drop-down-level-styles", "value-states": "usage-value-states", "guidelines": "usage-guidelines", "label": "usage-label", "placeholder": "usage-placeholder", "option-list-1": "usage-option-list-1", "sorting": "usage-sorting", "logical": "usage-logical", "alphabetical": "usage-alphabetical", "numeric": "usage-numeric", "chronological": "usage-chronological", "width": "usage-width", "unit-of-measurement": "usage-unit-of-measurement", "multi-combo-box-in-a-filter-scenario": "usage-multi-combo-box-in-a-filter-scenario", "alternatives-for-display-mode": "usage-alternatives-for-display-mode", "localization": "usage-localization", "related-links": "usage-related-links", "elements-and-controls-1": "usage-elements-and-controls-1", "implementation-1": "usage-implementation-1"}, "/design-system/fiori-design-web/v1-154/ui-elements/multi-combobox/usage": {"": "tab-usage", "intro": "usage-intro", "when-to-use": "usage-when-to-use", "anatomy": "usage-anatomy", "components": "usage-components", "input-field": "usage-input-field", "dropdown-trigger": "usage-dropdown-trigger", "option-list": "usage-option-list", "two-column-layout": "usage-two-column-layout", "behavior-and-interaction": "usage-behavior-and-interaction", "select-a-value": "usage-select-a-value", "input-field-1": "usage-input-field-1", "choose-from-option-list": "usage-choose-from-option-list", "reviewing-tokens": "usage-reviewing-tokens", "filtering-the-option-list": "usage-filtering-the-option-list", "grouping": "usage-grouping", "clear": "usage-clear", "behavior-for-mobile-devices": "usage-behavior-for-mobile-devices", "clicking-the-arrow": "usage-clicking-the-arrow", "typing": "usage-typing", "input-field-on-collapsed-list": "usage-input-field-on-collapsed-list", "multiple-selected-items": "usage-multiple-selected-items", "copying-and-pasting-from-a-spreadsheet-or-text-file": "usage-copying-and-pasting-from-a-spreadsheet-or-text-file", "responsiveness": "usage-responsiveness", "size-s": "usage-size-s", "size-m": "usage-size-m", "styles": "usage-styles", "input-level-styles": "usage-input-level-styles", "drop-down-level-styles": "usage-drop-down-level-styles", "value-states": "usage-value-states", "guidelines": "usage-guidelines", "label": "usage-label", "placeholder": "usage-placeholder", "option-list-1": "usage-option-list-1", "sorting": "usage-sorting", "logical": "usage-logical", "alphabetical": "usage-alphabetical", "numeric": "usage-numeric", "chronological": "usage-chronological", "width": "usage-width", "unit-of-measurement": "usage-unit-of-measurement", "multi-combo-box-in-a-filter-scenario": "usage-multi-combo-box-in-a-filter-scenario", "alternatives-for-display-mode": "usage-alternatives-for-display-mode", "localization": "usage-localization", "related-links": "usage-related-links", "elements-and-controls-1": "usage-elements-and-controls-1", "implementation-1": "usage-implementation-1"}} -->
