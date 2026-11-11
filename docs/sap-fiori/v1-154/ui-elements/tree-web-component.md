# Tree

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/tree-web-component)

Trees provide a way to display and work with basic hierarchical data.

<a id="page-ui5-tree"></a>

#### ui5-tree

## Usage

<a id="tab-usage"></a>

[Sumber Usage](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/tree-web-component/usage)

<a id="usage-intro"></a>

### Intro

Trees provide a way to display and work with basic hierarchical data. They offer a clear representation of structured information and are typically used in the main list for list-detail scenarios, popovers, or dialogs.

[https://www.sap.com/design-system/live-examples/Tree/Tree\_LE\_Intro.html](https://www.sap.com/design-system/live-examples/Tree/Tree_LE_Intro.html)

*Tree – live example*

<a id="usage-when-to-use"></a>

### When to Use

Do

Use the tree component:

- To display hierarchically structured items.
- To enable selection of one or more items from a set of hierarchically structured items.

Don't

Don’t use the tree component:

- To display items that are not structured hierarchically. In this case, use the [list](list-web-component.md#page-top) component.
- To select one item from a very small number of non-hierarchical items. A [select](select-web-component.md#page-top) or [combo box](combo-box-web-component.md#page-top) might be more appropriate.
- The hierarchy turns out to have only two levels. In this case, use a [list](list-web-component.md#page-top) with group items.

<a id="usage-anatomy"></a>

### Anatomy

<a id="usage-tree"></a>

#### Tree

1. **Header (optional)**: The first item of the tree serves as a header, and contains the title of the tree.
2. **Node**: Item that contains additional items.
3. **Root**: Single topmost node (level 1).
4. **Leaf**: Item that doesn’t contain any other items.
5. **Expand/collapse icon**: An icon for expanding and collapsing the node is provided automatically for each node that has child nodes.
6. **Footer (optional**): The last item of the tree can serve as a footer.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/tree-web-component/media_1e84246a9cefa11c380bf84b2449fe823993f4684.png?width=750&format=png&optimize=medium)

Anatomy of a tree

<a id="usage-standard-tree-item"></a>

#### Standard Tree Item

The standard tree item (ui5-tree-item) is the simplest type of tree item. It provides the most common features, such as text, icon, and a checkbox or radio button.

1. **Checkbox / radio button**:

   - In multiple selection mode, a checkbox is displayed.
   - In single selection mode, a radio button is displayed.
2. **Icon (optional)**: You can place an icon at the beginning of an item (before the text).
3. **Text**
4. **Additional text (optional)**: The tree item can have an additional text located on the far right of the row (property: additionalText). You can also apply a semantic value to this text (property: additionalTextState property).
5. **Delete button**

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/tree-web-component/media_1e46667cde7ab32aa85219433681ebde9d06333be.png?width=750&format=png&optimize=medium)

Anatomy of a standard tree item

<a id="usage-custom-tree-item"></a>

#### Custom Tree Item

If additional components are needed, use a **custom tree item**. The custom tree item allows you to use any combination of components inside the tree.

We recommend sticking with the intended tree design and only inserting additional components within the given tree structure.

<a id="usage-types"></a>

### Types

<a id="usage-standard-tree"></a>

#### Standard Tree

Use this variant as a starting point.

[https://www.sap.com/design-system/live-examples/Tree/Tree\_LE\_Intro.html](https://www.sap.com/design-system/live-examples/Tree/Tree_LE_Intro.html)

*Standard tree – live example*

<a id="usage-single-selection"></a>

#### Single Selection

One item in the tree can be selected. To select an item, you can click anywhere on the item. For single selection, this is the preferred mode.

Always keep one item selected. The basic single selection mode doesn’t add any visual indication to the tree. If no item is selected, it can’t be differentiated from trees without selection.

[https://www.sap.com/design-system/live-examples/Tree/Tree\_LE\_SingleSelect.html](https://www.sap.com/design-system/live-examples/Tree/Tree_LE_SingleSelect.html)

*Single selection – live example*

<a id="usage-single-selection-with-radio-button"></a>

#### Single Selection with Radio Button

One item in the tree can be selected. For this, the tree provides radio buttons on the left or right side of each line item. Use this selection mode only if clicking on the item triggers something else, such as navigation.

Ideally, always keep one item selected, even in the initial state.

[https://www.sap.com/design-system/live-examples/Tree/Tree\_LE\_SingleSelect\_RadioButton.html](https://www.sap.com/design-system/live-examples/Tree/Tree_LE_SingleSelect_RadioButton.html)

*Single selection with radio button – live example*

<a id="usage-multiple-selection"></a>

#### Multiple Selection

Allows selection of one or more items. For this, the tree provides checkboxes on the left side of each line item. Each item is selected independently of the others.

[https://www.sap.com/design-system/live-examples/Tree/Tree\_LE\_MultipleSelection.html](https://www.sap.com/design-system/live-examples/Tree/Tree_LE_MultipleSelection.html)

*Multiple selection – live example*

<a id="usage-delete"></a>

#### Delete

To allow deletion of single items, use the tree in “Delete” mode. This adds a *Delete* button :icon-decline to each item.

Do not use this mode if deleting multiple items at once is the main use case. Delete cannot be used together with single selection or multiple selection.

[https://www.sap.com/design-system/live-examples/Tree/Tree\_LE\_Delete.html](https://www.sap.com/design-system/live-examples/Tree/Tree_LE_Delete.html)

*Delete – live example*

<a id="usage-behavior-and-interaction"></a>

### Behavior and Interaction

The tree is like a list containing hierarchical data. It acts as a container for items, with the possibility to expand and collapse nodes. In addition, the tree changes the indentation per level dynamically when the user expands a node, based on number of levels currently showing.

See the examples for the following variants:

- [Standard Tree](tree-web-component.md#usage-standard-tree)
- [Single Selection](tree-web-component.md#usage-single-selection)
- [Single Selection with Radio Button](tree-web-component.md#usage-single-selection-with-radio-button)
- [Multiple Selection](tree-web-component.md#usage-multiple-selection)
- [Delete](tree-web-component.md#usage-delete)

<a id="usage-responsive-behavior"></a>

### Responsive Behavior

When the width is reduced, item texts can truncate or wrap to ensure that the tree adapts to the new size. For more information, see [Wrapping and Truncation](../foundations/interaction/wrapping-and-truncation.md#page-top).

<a id="usage-related-links"></a>

### Related Links

<a id="usage-components-1"></a>

##### Components

- [List](list-web-component.md#page-top)
- [Button](button-web-component.md#page-top)
- [Wrapping and Truncation](../foundations/interaction/wrapping-and-truncation.md#page-top)

<a id="usage-implementation-1"></a>

##### Implementation

- [Tree](https://sap.github.io/ui5-webcomponents/components/Tree/)\
  (UI5 Web Components documentation)

## Style

<a id="tab-style"></a>

[Sumber Style](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/tree-web-component/style)

<a id="style-accessing-the-component-in-the-sap-web-ui-kit"></a>

### Accessing the component in the SAP Web UI Kit

The SAP Web UI Kit represents the visual appearance of the component. Design characteristics such as color, metrics and general states can be directly inspected. All the variants of the component can be turned on and off when used in a design file via the property list on the right side of the canvas.

[https://www.figma.com/proto/sJJYBiIu2FVY2MFYmvM1Gx/%CD%8F?page-id\=505%3A27861\&node-id\=505-27862\&viewport\=680%2C531%2C0.79\&t\=3PCH9aRyIibqoofZ-1\&scaling\=scale-down-width\&content-scaling\=fixed](https://www.figma.com/proto/sJJYBiIu2FVY2MFYmvM1Gx/%CD%8F?page-id=505%3A27861&node-id=505-27862&viewport=680%2C531%2C0.79&t=3PCH9aRyIibqoofZ-1&scaling=scale-down-width&content-scaling=fixed)

<a id="style-related-links"></a>

### Related Links

[Design Language Basics](../foundations/visual/look-feel-and-wording.md#page-top)

Check the Visual Foundations section for design language essentials.

<!-- SAP Fiori tabs: /design-system/fiori-design-web/v1-154/ui-elements/tree-web-component/usage /design-system/fiori-design-web/v1-154/ui-elements/tree-web-component/style -->

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/ui-elements/tree-web-component": {"": "page-top", "tree": "page-top", "ui5-tree": "page-ui5-tree", "usage": "tab-usage", "intro": "usage-intro", "when-to-use": "usage-when-to-use", "anatomy": "usage-anatomy", "standard-tree-item": "usage-standard-tree-item", "custom-tree-item": "usage-custom-tree-item", "types": "usage-types", "standard-tree": "usage-standard-tree", "single-selection": "usage-single-selection", "single-selection-with-radio-button": "usage-single-selection-with-radio-button", "multiple-selection": "usage-multiple-selection", "delete": "usage-delete", "behavior-and-interaction": "usage-behavior-and-interaction", "responsive-behavior": "usage-responsive-behavior", "related-links": "usage-related-links", "components-1": "usage-components-1", "implementation-1": "usage-implementation-1", "style": "tab-style", "accessing-the-component-in-the-sap-web-ui-kit": "style-accessing-the-component-in-the-sap-web-ui-kit"}, "/design-system/fiori-design-web/v1-154/ui-elements/tree-web-component/usage": {"": "tab-usage", "intro": "usage-intro", "when-to-use": "usage-when-to-use", "anatomy": "usage-anatomy", "tree": "usage-tree", "standard-tree-item": "usage-standard-tree-item", "custom-tree-item": "usage-custom-tree-item", "types": "usage-types", "standard-tree": "usage-standard-tree", "single-selection": "usage-single-selection", "single-selection-with-radio-button": "usage-single-selection-with-radio-button", "multiple-selection": "usage-multiple-selection", "delete": "usage-delete", "behavior-and-interaction": "usage-behavior-and-interaction", "responsive-behavior": "usage-responsive-behavior", "related-links": "usage-related-links", "components-1": "usage-components-1", "implementation-1": "usage-implementation-1"}, "/design-system/fiori-design-web/v1-154/ui-elements/tree-web-component/style": {"": "tab-style", "accessing-the-component-in-the-sap-web-ui-kit": "style-accessing-the-component-in-the-sap-web-ui-kit", "related-links": "style-related-links"}} -->
