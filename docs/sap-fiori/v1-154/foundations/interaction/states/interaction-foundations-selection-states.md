# Selection States

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/interaction/states/interaction-foundations-selection-states)

<a id="page-intro"></a>

## Intro

The selection state is applied after the user has selected the element. The selected element should be clearly distinguishable from the other elements. The following selection states variants are available: selected, unselected, and indeterminate.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/interaction/states/media_1606cb341590fa042ec735a5ede2b8918f86ecf3a.png?width=750&format=png&optimize=medium)

<a id="page-selected"></a>

## Selected

The selected state shows that the UI element is currently selected.\
It is only available for selectable components, such as checkboxes, radio buttons, items, switch, segmented buttons, toggle button, or tokenizer.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/interaction/states/media_19202e75f4192f9e2cfb83a9929ce5ee79f2fef1c.png?width=750&format=png&optimize=medium)

Toggle button, radio button, checkbox, switch – selected

<a id="page-unselected"></a>

## Unselected

The unselected state is applied when the element is not selected – the element is in its regular state.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/interaction/states/media_1d1d97d7b6f59b0e633dd4675b96d78622a0b9c31.png?width=750&format=png&optimize=medium)

Toggle button, radio button, checkbox, switch – unselected

<a id="page-indeterminate"></a>

## Indeterminate

The indeterminate state is specific to multi-selection cases. It shows a state where no selection has been made, or the accumulated state for a list of checkboxes when only some of them are checked.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/interaction/states/media_18d14d655a9df7ad87dd14798fb5a983137b1fd4a.png?width=750&format=png&optimize=medium)

Checkbox – indeterminate

**Do**

- If the parent in a tree has a mix of selected and unselected children, show the parent in an indeterminate state.

**Don't**

- Don’t use the intermediate state if the use case requires the element to be either selected or not.

<a id="page-related-links"></a>

## Related Links

<a id="page-guidelines-1"></a>

#### Guidelines

- [States](../interaction-design-foundations-states.md#page-top)

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/foundations/interaction/states/interaction-foundations-selection-states": {"": "page-top", "selection-states": "page-top", "intro": "page-intro", "selected": "page-selected", "unselected": "page-unselected", "indeterminate": "page-indeterminate", "related-links": "page-related-links", "guidelines-1": "page-guidelines-1"}} -->
