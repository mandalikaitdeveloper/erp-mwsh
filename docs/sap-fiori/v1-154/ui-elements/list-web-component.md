# List

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/list-web-component)

You can use the list component to display different types of list item.

<a id="page-ui5-list"></a>

#### ui5-list

## Usage

<a id="tab-usage"></a>

[Sumber Usage](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/list-web-component/usage)

<a id="usage-intro"></a>

### Intro

You can use the list component to display different types of list item. Each list item can include an image, text, icon, or other HTML content. List items can also be grouped.

The list component comes with built-in selection and deletion modes, as well as configurable separators.

[https://www.sap.com/design-system/live-examples/List/List\_LE\_Intro.html](https://www.sap.com/design-system/live-examples/List/List_LE_Intro.html)

*List – live example*

<a id="usage-when-to-use"></a>

### When to Use

Do

Use the list:

- To display a homogeneous set of basic data.
- To display a single-level hierarchy.
- If a table would be too complex.

Don't

Don’t use the list:

- To manage complex datasets. In this case, use a [table](table-web-component.md#page-top).
- If you work with complex hierarchies. In this case, use a [tree](https://sap.github.io/ui5-webcomponents/playground/?path=/docs/main-tree--docs).

<a id="usage-anatomy"></a>

### Anatomy

<a id="usage-list"></a>

#### List

1. **Header**: The first item of the list serves as a header. The header contains the title of the list.
2. **Footer**: If the footer element is used, the footer is the last item in the list.
3. **Separator**: The list item separators are customizable.

![Anatomy of a list](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/list-web-component/media_1a204d9a8fca716d3fbc7d183780d2e75872b4fcf.png?width=750&format=png&optimize=medium)

*Anatomy of a list*

<a id="usage-standard-list-item"></a>

#### Standard List Item

The *standard list item* is the simplest type of list item. It provides elements for the most common use cases, such as image, text, and icon.

1. **Image**
2. **Text**
3. **Icon / additional text**:\
   a. **Icon**: You can use the iconEnd property to place an icon at the end of an item.\
   b. **Additional text**: You can use the additionalText property to display an additional text at the end of a row. The additionalTextState property applies a semantic state to this text.

![Anatomy of a standard list item](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/list-web-component/media_1596e43f0fb965530de470b90f2841b4ff75260c5.png?width=750&format=png&optimize=medium)

*Anatomy of a standard list item*

<a id="usage-custom-list-item"></a>

#### Custom List Item

You can use the *custom list item* component within the list in the same way as a standard list item. The custom list item component accepts arbitrary HTML content to allow full customization.

![Anatomy of a custom list item](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/list-web-component/media_1970fbd072b9a9a6df7ece6b8058cf20320e87dcb.png?width=750&format=png&optimize=medium)

*Anatomy of a custom list item*

<a id="usage-group-header-list-item"></a>

#### Group Header List Item

The *group header list* item is a special list item, used only to separate other list items into logical groups.

![Anatomy of a group header list item](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/list-web-component/media_172af577855650a5398e74767d9d97a76c443433d.png?width=750&format=png&optimize=medium)

*Anatomy of a group header list item*

<a id="usage-types"></a>

### Types

The following list variants are available to support different use cases:

<a id="usage-list-structure"></a>

###### List Structure

[Standard list](list-web-component.md#usage-standard-list)

[Growing list](list-web-component.md#usage-growing-list-scroll)

[List with image content](list-web-component.md#usage-list-with-image-content)

[List item separators](list-web-component.md#usage-list-item-separators)

[List with group headers](list-web-component.md#usage-list-with-group-headers)

<a id="usage-processing-modes"></a>

###### Processing Modes

[Single selection mode](list-web-component.md#usage-single-selection-mode)

[Multiple selection mode](list-web-component.md#usage-multiple-selection-mode)

[Delete mode](list-web-component.md#usage-delete-mode)

<a id="usage-list-status"></a>

###### List Status

[Busy](list-web-component.md#usage-busy-list)

[No data](list-web-component.md#usage-list-with-no-data)

<a id="usage-standard-list"></a>

#### Standard List

Use this variant as a starting point.

[https://www.sap.com/design-system/live-examples/List/List\_LE\_Behavior\_Standard\_List.html](https://www.sap.com/design-system/live-examples/List/List_LE_Behavior_Standard_List.html)

*Standard list – live example*

<a id="usage-growing-list-scroll"></a>

#### Growing List (Scroll)

Use this variant if there are too many list items to show in the visible space. You can display a *More* button or let the user scroll within the list to show more items. By default, growing is switched off.

[https://www.sap.com/design-system/live-examples/List/List\_LE\_Variant\_Growing.html](https://www.sap.com/design-system/live-examples/List/List_LE_Variant_Growing.html)

*Growing list with scrollbar – live example*

<a id="usage-list-with-image-content"></a>

#### List with Image Content

You can use the imageContent slot to add an image or avatar to the item.

[https://www.sap.com/design-system/live-examples/List/List\_SE\_Variant\_Image\_Content.html](https://www.sap.com/design-system/live-examples/List/List_SE_Variant_Image_Content.html)

*List items using the image content slot to display avatars*

<a id="usage-list-item-separators"></a>

#### List Item Separators

By default, horizontal separators are displayed between all list items. Alternatively, you can remove all separators, only show separators between items (inner separators).

[https://www.sap.com/design-system/live-examples/List/List\_SE\_Variant\_Separation\_Types.html](https://www.sap.com/design-system/live-examples/List/List_SE_Variant_Separation_Types.html)

*List item separation types*

<a id="usage-list-with-group-headers"></a>

#### List with Group Headers

Use this variant if you want to group items in the list.

[https://www.sap.com/design-system/live-examples/List/List\_SE\_Variant\_Group\_Headers.html](https://www.sap.com/design-system/live-examples/List/List_SE_Variant_Group_Headers.html)

*List with group headers*

<a id="usage-single-selection-mode"></a>

#### Single Selection Mode

Allows users to select only one item at a time.

[https://www.sap.com/design-system/live-examples/List/List\_LE\_Behavior\_Single\_Selection.html](https://www.sap.com/design-system/live-examples/List/List_LE_Behavior_Single_Selection.html)

*Single selection mode – live example*

<a id="usage-multiple-selection-mode"></a>

#### Multiple Selection Mode

Allows users select more than one item at once using the checkboxes on the left.

[https://www.sap.com/design-system/live-examples/List/List\_LE\_Behavior\_Multi\_Selection.html](https://www.sap.com/design-system/live-examples/List/List_LE_Behavior_Multi_Selection.html)

*Multiple selection mode – live example*

<a id="usage-delete-mode"></a>

#### Delete Mode

Use this variant to show an icon for deleting or removing an item.

[https://www.sap.com/design-system/live-examples/List/List\_LE\_Behavior\_Delete\_Mode.html](https://www.sap.com/design-system/live-examples/List/List_LE_Behavior_Delete_Mode.html)

*Delete mode with ‘X’ icon – live example*

<a id="usage-busy-list"></a>

#### Busy List

Use this variant to indicate that the list is fetching data.

[https://www.sap.com/design-system/live-examples/List/List\_LE\_Variant\_Busy.html](https://www.sap.com/design-system/live-examples/List/List_LE_Variant_Busy.html)

*Busy list – live example*

<a id="usage-list-with-no-data"></a>

#### List with No Data

Use this variant to show a text when the list is empty.

[https://www.sap.com/design-system/live-examples/List/List\_SE\_Variant\_No\_Data.html](https://www.sap.com/design-system/live-examples/List/List_SE_Variant_No_Data.html)

*List with no data*

<a id="usage-behavior-and-interaction"></a>

### Behavior and Interaction

See the examples for the following variants:

- [Standard list](list-web-component.md#usage-standard-list)
- [Single selection mode](list-web-component.md#usage-single-selection-mode)
- [Multiple selection mode](list-web-component.md#usage-multiple-selection-mode)

<a id="usage-responsive-behavior"></a>

### Responsive Behavior

<a id="usage-wrapping-and-truncation"></a>

#### Wrapping and Truncation

By default, texts in a list item are truncated if there isn’t enough space.

[https://www.sap.com/design-system/live-examples/List/List\_SE\_Long%20Texts\_Truncation.html](https://www.sap.com/design-system/live-examples/List/List_SE_Long%20Texts_Truncation.html)

*List item with long title, description, and additional text*

[https://www.sap.com/design-system/live-examples/List/List\_SE\_Long%20Texts\_Truncation.html](https://www.sap.com/design-system/live-examples/List/List_SE_Long%20Texts_Truncation.html)

*List item with truncated text*

<a id="usage-related-links"></a>

### Related Links

<a id="usage-components-1"></a>

##### Components

- [Avatar](avatar-web-component.md#page-top)
- [Busy Indicator](busy-indicator-web-component.md#page-top)
- [Table](table-web-component.md#page-top)

<a id="usage-implementation-1"></a>

##### Implementation

- [List](https://sap.github.io/ui5-webcomponents/components/List/)\
  (UI5 Web Components documentation)

## Style

<a id="tab-style"></a>

[Sumber Style](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/list-web-component/style)

<a id="style-accessing-the-component-in-the-sap-web-ui-kit"></a>

### Accessing the component in the SAP Web UI Kit

The SAP Web UI Kit represents the visual appearance of the component. Design characteristics such as color, metrics and general states can be directly inspected. All the variants of the component can be turned on and off when used in a design file via the property list on the right side of the canvas.

[https://www.figma.com/proto/sJJYBiIu2FVY2MFYmvM1Gx/%CD%8F?page-id\=104%3A433\&node-id\=104-434\&viewport\=145%2C242%2C0.48\&t\=kAhMdK13bT2oEl4k-1\&scaling\=scale-down-width](https://www.figma.com/proto/sJJYBiIu2FVY2MFYmvM1Gx/%CD%8F?page-id=104%3A433&node-id=104-434&viewport=145%2C242%2C0.48&t=kAhMdK13bT2oEl4k-1&scaling=scale-down-width)

<a id="style-related-links"></a>

### Related Links

[Design Language Basics](../foundations/visual/look-feel-and-wording.md#page-top)

Check the Visual Foundations section for design language essentials.

<!-- SAP Fiori tabs: /design-system/fiori-design-web/v1-154/ui-elements/list-web-component/usage /design-system/fiori-design-web/v1-154/ui-elements/list-web-component/style -->

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/ui-elements/list-web-component": {"": "page-top", "list": "page-top", "ui5-list": "page-ui5-list", "usage": "tab-usage", "intro": "usage-intro", "when-to-use": "usage-when-to-use", "anatomy": "usage-anatomy", "standard-list-item": "usage-standard-list-item", "custom-list-item": "usage-custom-list-item", "group-header-list-item": "usage-group-header-list-item", "types": "usage-types", "list-structure": "usage-list-structure", "processing-modes": "usage-processing-modes", "list-status": "usage-list-status", "standard-list": "usage-standard-list", "growing-list-scroll": "usage-growing-list-scroll", "list-with-image-content": "usage-list-with-image-content", "list-item-separators": "usage-list-item-separators", "list-with-group-headers": "usage-list-with-group-headers", "single-selection-mode": "usage-single-selection-mode", "multiple-selection-mode": "usage-multiple-selection-mode", "delete-mode": "usage-delete-mode", "busy-list": "usage-busy-list", "list-with-no-data": "usage-list-with-no-data", "behavior-and-interaction": "usage-behavior-and-interaction", "responsive-behavior": "usage-responsive-behavior", "wrapping-and-truncation": "usage-wrapping-and-truncation", "related-links": "usage-related-links", "components-1": "usage-components-1", "implementation-1": "usage-implementation-1", "style": "tab-style", "accessing-the-component-in-the-sap-web-ui-kit": "style-accessing-the-component-in-the-sap-web-ui-kit"}, "/design-system/fiori-design-web/v1-154/ui-elements/list-web-component/usage": {"": "tab-usage", "intro": "usage-intro", "when-to-use": "usage-when-to-use", "anatomy": "usage-anatomy", "list": "usage-list", "standard-list-item": "usage-standard-list-item", "custom-list-item": "usage-custom-list-item", "group-header-list-item": "usage-group-header-list-item", "types": "usage-types", "list-structure": "usage-list-structure", "processing-modes": "usage-processing-modes", "list-status": "usage-list-status", "standard-list": "usage-standard-list", "growing-list-scroll": "usage-growing-list-scroll", "list-with-image-content": "usage-list-with-image-content", "list-item-separators": "usage-list-item-separators", "list-with-group-headers": "usage-list-with-group-headers", "single-selection-mode": "usage-single-selection-mode", "multiple-selection-mode": "usage-multiple-selection-mode", "delete-mode": "usage-delete-mode", "busy-list": "usage-busy-list", "list-with-no-data": "usage-list-with-no-data", "behavior-and-interaction": "usage-behavior-and-interaction", "responsive-behavior": "usage-responsive-behavior", "wrapping-and-truncation": "usage-wrapping-and-truncation", "related-links": "usage-related-links", "components-1": "usage-components-1", "implementation-1": "usage-implementation-1"}, "/design-system/fiori-design-web/v1-154/ui-elements/list-web-component/style": {"": "tab-style", "accessing-the-component-in-the-sap-web-ui-kit": "style-accessing-the-component-in-the-sap-web-ui-kit", "related-links": "style-related-links"}} -->
