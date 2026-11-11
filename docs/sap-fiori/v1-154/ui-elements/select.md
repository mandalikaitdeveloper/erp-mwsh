# Select

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/select)

The select control (also known as a dropdown) is commonly used to enable users to select an item from a predefined list.

<a id="page-sapmselect"></a>

#### sap.m.Select

<a id="tab-usage"></a>

[Sumber Usage](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/select/usage)

<a id="usage-intro"></a>

## Intro

The select component, sometimes called a dropdown, lets users pick an item from a small, predefined list.

The select control can be placed in toolbars, such as [chart toolbars](chart-toolbar.md#page-top), [footer toolbars](footer-toolbar.md#page-top), or [header toolbars](toolbar-overview.md#page-top), as well as in [forms](form.md#page-top) or [tables](responsive-table.md#page-top).

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/select/media_18fcac61b4ef2a3c48520e0b25e73402663d43539.png?width=750&format=png&optimize=medium)

Select component

<a id="usage-when-to-use"></a>

## When to Use

**Do**

Use the select component if:

- Users need to choose only one item from a short list, typically [between 2 and 12 items](../foundations/best-practices/ui-elements/which-selection-control-to-use.md#page-best-practices).
- Users don't need to see all options at once, and it's fine for the list to stay hidden until they open it.
- It's helpful for users to start with a default selection, especially if one option is used most often.
- Users would benefit from a logically grouped list, with the most common items shown first and the others sorted alphabetically, numerically, or by topic.
- Users need to select from a predefined list of options instead of entering free-form text.

**Don't**

Don’t use the select component if:

- Users need to choose between only two options. Use a [switch](switch.md#page-top) instead.
- Users need to pick one item from a very large set. Use a [combo box](combo-box.md#page-top) instead.
- You need to display more than one attribute or allow searching on multiple attributes. In this case, use an [input field](input-field.md#page-top) with a [select dialog](select-dialog.md#page-top) or [value help dialog](value-help-dialog.md#page-top).
- You need to display all available options right away, without any user interaction. Use [radio buttons or a radio button group](radio-button.md#page-top) instead.

For more information on which selection control to choose, see the [selection control overview](../foundations/best-practices/ui-elements/which-selection-control-to-use.md#page-top).

toptip

- Don’t overload the select component. Keep texts concise and avoid complex content.
- Whenever possible, define a default selection.
- [Sort](select.md#usage-sorting) the values in the selection list in a meaningful order.
- If you need a “[not selected](select.md#usage-no-selection)” option, use an appropriate text and not a blank value.
- Avoid using [icons](select.md) in the selection list. If you do, make sure they match the text.
- Avoid using a fixed [width](select.md#usage-width) and don’t allow the width to auto-adjust based on the selection.
- If using a [two-column layout](select.md#usage-two-column-layout), place the most relevant value in the first column.
- Avoid disabling selection options.

<a id="usage-anatomy"></a>

## Anatomy

1. **Value/Text:** The selected value.
2. **Input field:** Displays the selected option.
3. **Dropdown button:** Expands and collapses the dropdown list.
4. **Selection list:** Contains the values users can choose from.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/select/media_1fe9dfa13782769157ba7798628716ebf23da3fca.png?width=750&format=png&optimize=medium)

Anatomy of the select component

<a id="usage-types"></a>

## Types

<a id="usage-layout-options"></a>

### Layout Options

<a id="usage-simple-layout"></a>

#### Simple Layout

In the simple layout, the dropdown list shows only the value for each item.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/select/media_17a1994abff044ef5b4c699b0b02db5f7d56cee21.png?width=750&format=png&optimize=medium)

Selection list with simple layout

<a id="usage-two-column-layout"></a>

#### Two-Column Layout

Use the two-column layout if you need to display additional information for each option, such as currencies or abbreviations. You can adjust the width ratio of the columns.

**Enabled**

Only the content of the first column appears in the input field. Users see the second value when they open the dropdown.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/select/media_163df9aa4d61c2a98c7bd28fb9e91deb895f15200.png?width=750&format=png&optimize=medium)

Two-column layout in edit mode

**Read-Only**

Both values are displayed in the input field, separated by an en dash.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/select/media_117efda65c7c50e586e15012b72b65d8996ebc839.png?width=750&format=png&optimize=medium)

Two-column layout in read-only mode

If the standard en dash separator isn’t suitable for your use case, you can use a vertical line or bullet separator instead.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/select/media_1362645beacc0d7fccd03a0aa32a96d3471b3a726.png?width=750&format=png&optimize=medium)

Read-only input field with alternative separators

**Disabled**

Only the content of the first column is shown.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/select/media_1a384998e49dd9c4c155cb35fa135a87597dbc001.png?width=750&format=png&optimize=medium)

Disabled select component with a two-column layout

guideline

When using a two-column layout, place the more common or more relevant value in the first column.

<a id="usage-select-with-icons"></a>

### Select with Icons

The selection list can include text-only values or text with an icon. For more information about adding icons to list items, see [Standard List Item](standard-list-item.md#page-top).

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/select/media_18391ee36faa324a9273216372b41cc9866a2f773.png?width=750&format=png&optimize=medium)

Select with an icon

guideline

While it's technically possible to include icons, we advise against it unless they enhance recognition or understanding.

If your use case requires icons:

- Ensure that the icons match their intended meaning and follow established metaphors.
- Set icons via the icon property.
- Keep the accompanying text concise.

<a id="usage-states"></a>

## States

<a id="usage-component-and-interaction-states"></a>

### Component and Interaction States

[Component states](../foundations/interaction/states/interaction-foundations-component-states.md#page-top) and [interaction states](../foundations/interaction/states/interaction-foundations-interaction-states.md#page-top) define how the select control appears and behaves in response to user actions or its current condition.

**A. Hover:** Highlights the control when the cursor is placed over it.

**B. Active:** Indicates the control is focused or interacted with (clicked).

**C. Read only:** Shows that the control is visible but cannot be modified.

**D. Disabled:** Grays out the control, making it unavailable for any user interaction.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/select/media_121f04d71907085648ea10495d614f421d1f7aa2d.png?width=750&format=png&optimize=medium)

Select states

<a id="usage-value-states"></a>

### Value States

You can use [semantic colors](../foundations/best-practices/ui-elements/how-to-use-semantic-colors.md#page-semantic-colors-1) to visualize [value states](../foundations/interaction/states/interaction-foundations-value-states.md#page-top) for the selected item. This helps users quickly spot error, warning, confirmation, or information messages.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/select/media_11671394b80f727c3102db75d7579957b9c04461e.png?width=750&format=png&optimize=medium)

Select components using semantic colors for information, success, critical, and error value states

**A. Information:** Offers neutral or helpful context, without implying success or error.

**B. Positive:** Confirms a valid or successful selection.

**C. Critical:** Highlights a warning or a value that may need review.

**D. Negative:** Marks an error or invalid value that users need to correct.

Note that the positive or success value state doesn't show a message when focused.

For more information, see [Using Semantic and Industry-Specific Colors](../foundations/best-practices/ui-elements/how-to-use-semantic-colors.md#page-top).

<a id="usage-behavior-and-interaction"></a>

## Behavior and Interaction

<a id="usage-initial-display"></a>

### Initial Display

The input field displays the current selection. If no previous selection has been made and no default option is specified, the first option is automatically selected.

guideline

Whenever possible, define a default selection.

<a id="usage-selection"></a>

### Selection

When the user clicks the input field, the dropdown opens. Once an option is chosen, the list closes, and the selected option appears in the field. If there’s only an icon instead of a select input field, clicking the icon opens the dropdown. The currently selected item is always highlighted in the list to help the user see what's selected.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/select/media_11922eede664966b161b5e0ade6ad433f96b87b2b.png?width=750&format=png&optimize=medium)

Select component – choosing a different item from the dropdown list

<a id="usage-guidelines"></a>

## Guidelines

<a id="usage-selection-list"></a>

### Selection List

<a id="usage-disabling-selection-options"></a>

#### Disabling Selection Options

Avoid [disabling](../foundations/interaction/states/interaction-foundations-component-states.md#page-disabled) options, since users may not know how to re-enable them. Instead, [hide](../foundations/interaction/states/interaction-foundations-component-states.md#page-hidden) options that aren’t available.

<a id="usage-no-selection"></a>

#### No Selection

Offer a “not selected” option when there’s no initial selection or when users can clear a selection. Show this option in parentheses and place it at the start of the list.

Recommended texts:

- **(Not Selected)**
- **(No Values Selected)**

For more examples, see the [UI text guidelines](../foundations/writing-and-wording/ux-writing/ui-text-guidelines-for-sap-fiori.md#page-selection-list-options).

Don’t use a blank value to show that nothing is selected. If your use case needs a blank input field, use a [combo box](combo-box.md#page-top).

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/select/media_105dfa527feea47be7bf8183fb650090029dede7e.png?width=750&format=png&optimize=medium)

Selection list with “(Not Selected)” option

<a id="usage-no-selection--sortfiltergroup"></a>

#### No Selection – Sort/Filter/Group

When you use an icon to open options for sorting, grouping, or filtering a set of items, use the texts below for the “not selected” option. Place this option in parentheses at the start of the list.

- **(Not Sorted)**\
  Note: In most cases, this option isn’t necessary. Show the default sort settings instead.
- **(Not Filtered)**
- **(Not Grouped)**

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/select/media_13496392258e01ba187beb489898f32b47a34a9d0.png?width=750&format=png&optimize=medium)

Selection list with “(Not Filtered)” option

<a id="usage-sorting"></a>

### Sorting

The sorted selection list contains all items available to the user. Choose one of the following styles to order the content:

- **Logical**: Sort items in a meaningful order. Group related options together and show the most common options first, followed by less common options. If you have more than eight select options, sort them alphabetically.
- **Alphabetical**: Sort currencies, names, and similar content alphabetically.
- **Numeric:** Sort numeric values in ascending order, starting with the lowest number.
- **Chronological**: Sort time related information with the most recent item first.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/select/media_1616cb9dbb7fd033cb0a0622369e0e79909526b5a.png?width=750&format=png&optimize=medium)

Example of logical sorting

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/select/media_136666b737fb7fcbab5c6eb6f2d41b575581dee3c.png?width=750&format=png&optimize=medium)

Example of alphabetical sorting

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/select/media_18dac2faaaaeddb315e38ae09837004a766d1ce77.png?width=750&format=png&optimize=medium)

Example of numeric sorting

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/select/media_16f62151c82754f2a8f553ae7b72d2bb3c13e5387.png?width=750&format=png&optimize=medium)

Example of chronological sorting

<a id="usage-label"></a>

### Label

You can display the select component with or without a label. If the field is attached to another field, you don’t need to define a second label.

<a id="usage-unit-of-measurement"></a>

### Unit of Measurement

You can use the [form](form.md#page-top) layout options to add the unit of measurement (UoM) after the select component. Use the [label-field ratio](form.md#usage-label-field-ratio) to display the UoM after the field. Make sure the UoM is clearly visible and doesn’t wrap to the next row.

hint

For accessibility, you can use "ariaDescribedBy" from the input component.

<a id="usage-responsiveness"></a>

## Responsiveness

<a id="usage-appearance"></a>

### Appearance

The display of the select component depends on the device:

- Opening the select on a smartphone brings up the option list in full screen mode. The full screen mode can be closed using the icon on the top right corner.
- On desktop and tablet devices, the select appears as a popover. If there isn’t enough space to show the selection list below the field, it opens above the field.

<a id="usage-title-for-size-s"></a>

### Title for Size S

You need to set a title for the full screen mode. We recommend the following format:

<a id="usage-single-selection"></a>

#### Single Selection

**Select \[Entity\]**

*Example: Select Product*

<a id="usage-multi-selection"></a>

#### Multi Selection

**Select \[Entities\]**

*Example: Select Products*

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/select/media_1136dd5bc0d0c068e912dd60bf910b364ee822dcf.png?width=750&format=png&optimize=medium)

Select option list in full screen \- Size S

<a id="usage-width"></a>

### Width

The select control is usually used in [forms](form.md#page-top), where the width is determined by the form element or container in which the select control is embedded.

If you need to limit the width to a specific value, you can set the width accordingly.

guideline

We do not recommend defining a fixed width. Where possible, use layout containers (such as a form, simple form, or responsive grid layout), and define the width via the layout data property.

Don't allow the control to auto-adjust based on the selection.

If the text length is fixed and doesn’t require localization (for example, currency codes), consider reducing the width.

<a id="usage-width-of-the-selection-list"></a>

#### Width of the Selection List

The width of the selection list automatically adjusts to fit the longest item, with a maximum width of 600px.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/select/media_18e3729ed14d40d14280d9a7c4ca5c5a2f3f2a9d6.png?width=750&format=png&optimize=medium)

Maximum width of the selection list

<a id="usage-text-wrap-in-the-selection-list"></a>

#### Text Wrap in the Selection List

The selection list doesn’t support horizontal scrolling. By default, entries that exceed the maximum width of 600px for the dropdown are truncated.

If you expect the dropdown to contain longer entries, we recommend wrapping items in the selection list to enable users to read the full text (property: wrapItemsText). If wrapping is enabled, the text can wrap to multiple lines.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/select/media_1c45b6ed6c4720e7a44bd97dafb7d782aeee7c868.png?width=750&format=png&optimize=medium)

Selection list with wrapped text

<a id="usage-localization"></a>

## Localization

Select is also available for right-to-left (RTL) usage. All its functionality and features are fully available in the RTL version.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/select/media_198c1798dc79c6fb54231c24506158340db217c8a.png?width=750&format=png&optimize=medium)

Select in a left-to-right mode

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/select/media_1d1c6afbff4f4aa4525fdbb64081af164131f9c73.png?width=750&format=png&optimize=medium)

Select in a right-to-left mode

<a id="usage-related-links"></a>

## Related Links

<a id="usage-implementation-1"></a>

#### Implementation

- [Select](https://ui5.sap.com/#/entity/sap.m.Select) (SAPUI5 samples)
- [Select](https://ui5.sap.com/#/api/sap.m.Select) (SAPUI5 API reference)

<!-- SAP Fiori tabs: /design-system/fiori-design-web/v1-154/ui-elements/select/usage -->

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/ui-elements/select": {"": "page-top", "select": "page-top", "sapmselect": "page-sapmselect", "usage": "tab-usage", "intro": "usage-intro", "when-to-use": "usage-when-to-use", "anatomy": "usage-anatomy", "types": "usage-types", "layout-options": "usage-layout-options", "simple-layout": "usage-simple-layout", "two-column-layout": "usage-two-column-layout", "select-with-icons": "usage-select-with-icons", "states": "usage-states", "component-and-interaction-states": "usage-component-and-interaction-states", "value-states": "usage-value-states", "behavior-and-interaction": "usage-behavior-and-interaction", "initial-display": "usage-initial-display", "selection": "usage-selection", "guidelines": "usage-guidelines", "selection-list": "usage-selection-list", "disabling-selection-options": "usage-disabling-selection-options", "no-selection": "usage-no-selection", "no-selection--sortfiltergroup": "usage-no-selection--sortfiltergroup", "sorting": "usage-sorting", "label": "usage-label", "unit-of-measurement": "usage-unit-of-measurement", "responsiveness": "usage-responsiveness", "appearance": "usage-appearance", "title-for-size-s": "usage-title-for-size-s", "single-selection": "usage-single-selection", "multi-selection": "usage-multi-selection", "width": "usage-width", "width-of-the-selection-list": "usage-width-of-the-selection-list", "text-wrap-in-the-selection-list": "usage-text-wrap-in-the-selection-list", "localization": "usage-localization", "related-links": "usage-related-links", "implementation-1": "usage-implementation-1"}, "/design-system/fiori-design-web/v1-154/ui-elements/select/usage": {"": "tab-usage", "intro": "usage-intro", "when-to-use": "usage-when-to-use", "anatomy": "usage-anatomy", "types": "usage-types", "layout-options": "usage-layout-options", "simple-layout": "usage-simple-layout", "two-column-layout": "usage-two-column-layout", "select-with-icons": "usage-select-with-icons", "states": "usage-states", "component-and-interaction-states": "usage-component-and-interaction-states", "value-states": "usage-value-states", "behavior-and-interaction": "usage-behavior-and-interaction", "initial-display": "usage-initial-display", "selection": "usage-selection", "guidelines": "usage-guidelines", "selection-list": "usage-selection-list", "disabling-selection-options": "usage-disabling-selection-options", "no-selection": "usage-no-selection", "no-selection--sortfiltergroup": "usage-no-selection--sortfiltergroup", "sorting": "usage-sorting", "label": "usage-label", "unit-of-measurement": "usage-unit-of-measurement", "responsiveness": "usage-responsiveness", "appearance": "usage-appearance", "title-for-size-s": "usage-title-for-size-s", "single-selection": "usage-single-selection", "multi-selection": "usage-multi-selection", "width": "usage-width", "width-of-the-selection-list": "usage-width-of-the-selection-list", "text-wrap-in-the-selection-list": "usage-text-wrap-in-the-selection-list", "localization": "usage-localization", "related-links": "usage-related-links", "implementation-1": "usage-implementation-1"}} -->
