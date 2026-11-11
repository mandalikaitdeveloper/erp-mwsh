# Select

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/select-web-component)

The select component lets users choose an item from a                     small, predefined list.

<a id="page-ui5-select"></a>

#### ui5-select

## Usage

<a id="tab-usage"></a>

[Sumber Usage](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/select-web-component/usage)

<a id="usage-intro"></a>

### Intro

The select component lets users choose an item from a small, predefined list.

![Select component with input field showing the selected item, and a dropdown list with four items.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/select-web-component/media_1ac20082010df9e1f9d76c049ba02623e684a5c28.png?width=750&format=png&optimize=medium)

Select component

<a id="usage-when-to-use"></a>

### When to Use

**Do**

Use the select component if:

- Users need to choose one item exclusively from a short list.
- Users don't need to see all options at once, and it's fine for the list to stay hidden until they open it.

**Don't**

Don’t use the select component if:

- Users need to choose between only two options. Use a [switch](switch-web-component.md#page-top) instead.
- Users need to pick one item from a very large set. Use a [combobox](combo-box-web-component.md#page-top) instead.
- You need to display more than one attribute or allow searching on multiple attributes. In this case, use an [input](input-web-component.md#page-top) component with a select dialog or value help.
- You need to display all available options right away, without any user interaction. Use [radio buttons](radio-button-web-component.md#page-top) instead.

<a id="usage-anatomy"></a>

### Anatomy

<a id="usage-select"></a>

#### Select

1. **Input field:** Displays the selected value.
2. **Dropdown button:** Expands and collapses the dropdown list.
3. **Selection list:** Contains the values users can choose from.

![Labeled anatomy of a select component with numbers marking the input field, dropdown button, and dropdown list.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/select-web-component/media_162198a025f22d35959a6a7f20ada104b2dd7570d.png?width=750&format=png&optimize=medium)

Anatomy of the select component

<a id="usage-dropdown-list-item"></a>

#### Dropdown List Item

1. **Value/Text:** Shows the value of the item or the name of the group.

![Dropdown list item with a number indicating the location of the value.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/select-web-component/media_1434b6bd2f6d831261e8471334f2d3fc1fed44f62.png?width=750&format=png&optimize=medium)

Anatomy of the dropdown list item

guideline

Although it's technically possible to include icons, we don't recommend it. If your use case requires icons, make sure you choose icons that match their intended meaning and follow established metaphors.

<a id="usage-types"></a>

### Types

The select component doesn't offer multiple types. Only the items in the dropdown list can have different types. You can also combine different dropdown list item variants.

<a id="usage-simple-layout"></a>

#### Simple Layout

In the simple layout, the dropdown list shows only the value for each item.

![Select component displaying a simple dropdown with one column and four items, one of which is selected.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/select-web-component/media_1ac20082010df9e1f9d76c049ba02623e684a5c28.png?width=750&format=png&optimize=medium)

Selection list with simple layout

guideline

If the texts for the select options are very long and contain more than one piece of information, consider using a [two-column layout](select-web-component.md#usage-two-column-layout).

<a id="usage-group-header"></a>

#### Group Header

You can include group headers in dropdown lists to help users scan and understand the options more easily. Group headers are non-interactive; users can't select them as values.

Keep in mind that the select component is designed for small lists of items.

![Dropdown list with one column, showing two groups of items, each with a group header and multiple entries.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/select-web-component/media_12daf3787acd44ceaf7e1091307a9a6a809ae9185.png?width=750&format=png&optimize=medium)

Item as group header

<a id="usage-two-column-layout"></a>

#### Two-Column Layout

A two-column layout lets you show two values for every selectable item. Each dropdown list item has two columns, and you can adjust their width ratio.

The text in the input field depends on the state of the select component:

**A. Enabled state**: Only the content of the first column appears in the input field. Users see the second value when they open the dropdown.

**B. Read-only state**: Both values are displayed in the input field, separated by an en dash. If text is truncated, desktop users can access the full text using a tooltip.

**C. Disabled state**: Only the content of the first column is shown.

![Select component with two-column layout in three states: edit state (dropdown open, one item selected), read-only, and disabled.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/select-web-component/media_15bc5183aaaa5159c379c0c5b5641c94c1b57b1ae.png?width=750&format=png&optimize=medium)

Item with two-column layout

guideline

- Keep texts concise and avoid complex content, so you don't overload the component.
- Place the more common or more relevant value in the first column.

<a id="usage-alternative-separator"></a>

##### Alternative Separator

If the default en dash separator used in the input field in read-only mode is ambiguous or unclear, you can use a vertical line or bullet separator instead.

**A. Bullet separator**

**B. Vertical line separator**

For example, if column values include characters that could be mistaken for separators, choosing a different separator can help distinguish between columns.

![Two read-only input fields showing column values separated by a bullet in one example and a vertical line in the other.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/select-web-component/media_12c90d27508a008889ad1a09ae8761ae45383f3d5.png?width=750&format=png&optimize=medium)

Read-only input field with alternative separators

<a id="usage-behavior-and-interaction"></a>

### Behavior and Interaction

If the select component is editable, users can select an item by clicking the dropdown button and choosing an item from the list.

The component can start with no item selected or with a default value already set, which means one item in the dropdown list appears selected.

![Three-step interaction: 1\) Option list with four values and empty input field, mouse hovers over a value; 2\) Press state for item selection; 3\) Selected value appears in the input field.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/select-web-component/media_18f52fde22ff4babd1ec342050cae34b1395d73a6.png?width=750&format=png&optimize=medium)

Interaction flow when no item is initially selected

![Three-step interaction: 1\) Option list with four values and input field showing a selected value, which is highlighted in the list; mouse hovers over a different value; 2\) Press state for selecting the new item; 3\) Input field updates to show the newly selected value.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/select-web-component/media_12fba7f85b84f352cd9cbf4619d248546924d20fc.png?width=750&format=png&optimize=medium)

Interaction flow starting with a selected item

<a id="usage-responsive-behavior"></a>

### Responsive Behavior

The input field uses truncation and doesn't wrap text. Users can see the full text by opening the dropdown list or, in read-only mode, by using the tooltip on desktop devices. Items in the dropdown list use either wrapping or truncation.

![Option list with three options in edit mode; the selected option has a very long text that is truncated in the input field.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/select-web-component/media_116aabdc1f1446c5013bc589bfb570a193b25a027.png?width=750&format=png&optimize=medium)

Truncation and wrapping in edit mode

guideline

Use simple and short text. This helps keep the select component clear and easy to use, and prevents a cluttered or overwhelming experience for users.

<a id="usage-width-of-the-dropdown-list"></a>

#### Width of the Dropdown List

The dropdown uses the same minimum width as the field. It expands to fit the text until it reaches the maximum width you have set. After that, text either truncates or wraps, depending on your settings.

![Select component with dropdown list wider than the input field; input field shows truncated text, but full text is visible for each item in the dropdown.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/select-web-component/media_165c7e4c0babeecc1b8f1a46ebd724128f6b6bc25.png?width=750&format=png&optimize=medium)

Example: Wider dropdown list with the full texts

<a id="usage-related-links"></a>

### Related Links

<a id="usage-components-1"></a>

##### Components

- [Combobox](combo-box-web-component.md#page-top)
- [Input](input-web-component.md#page-top)
- [Radio Button](radio-button-web-component.md#page-top)
- [Switch](switch-web-component.md#page-top)

<a id="usage-implementation-1"></a>

##### Implementation

- [Select](https://sap.github.io/ui5-webcomponents/components/Select/)\
  (UI5 Web Components documentation)

## Style

<a id="tab-style"></a>

[Sumber Style](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/select-web-component/style)

Tab ini tercantum di indeks SAP, tetapi tidak memuat isi pada sumber.

<!-- SAP Fiori tabs: /design-system/fiori-design-web/v1-154/ui-elements/select-web-component/usage /design-system/fiori-design-web/v1-154/ui-elements/select-web-component/style -->

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/ui-elements/select-web-component": {"": "page-top", "select": "page-top", "ui5-select": "page-ui5-select", "usage": "tab-usage", "intro": "usage-intro", "when-to-use": "usage-when-to-use", "anatomy": "usage-anatomy", "dropdown-list-item": "usage-dropdown-list-item", "types": "usage-types", "simple-layout": "usage-simple-layout", "group-header": "usage-group-header", "two-column-layout": "usage-two-column-layout", "alternative-separator": "usage-alternative-separator", "behavior-and-interaction": "usage-behavior-and-interaction", "responsive-behavior": "usage-responsive-behavior", "width-of-the-dropdown-list": "usage-width-of-the-dropdown-list", "related-links": "usage-related-links", "components-1": "usage-components-1", "implementation-1": "usage-implementation-1", "style": "tab-style"}, "/design-system/fiori-design-web/v1-154/ui-elements/select-web-component/usage": {"": "tab-usage", "intro": "usage-intro", "when-to-use": "usage-when-to-use", "anatomy": "usage-anatomy", "select": "usage-select", "dropdown-list-item": "usage-dropdown-list-item", "types": "usage-types", "simple-layout": "usage-simple-layout", "group-header": "usage-group-header", "two-column-layout": "usage-two-column-layout", "alternative-separator": "usage-alternative-separator", "behavior-and-interaction": "usage-behavior-and-interaction", "responsive-behavior": "usage-responsive-behavior", "width-of-the-dropdown-list": "usage-width-of-the-dropdown-list", "related-links": "usage-related-links", "components-1": "usage-components-1", "implementation-1": "usage-implementation-1"}, "/design-system/fiori-design-web/v1-154/ui-elements/select-web-component/style": {"": "tab-style"}} -->
