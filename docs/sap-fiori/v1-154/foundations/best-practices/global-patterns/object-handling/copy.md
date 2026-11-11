# Object Handling – Copy

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/global-patterns/object-handling/copy)

<a id="page-intro"></a>

## Intro

The copy pattern allows you to copy an object and then edit the newly created object.

<a id="page-usage"></a>

## Usage

Use the copy pattern if you want to copy an object and then edit the newly created object. If you want to reference to an existing object, use the [create with reference](create-with-reference.md#page-top) pattern instead.

<a id="page-layout"></a>

## Layout

There are 4 use cases for copying an object:

1. The object to be copied is part of the current table.
2. The object to be copied is not part of the current table (for example, because it has been approved).
3. The object to be copied is a template.
4. The whole object is to be copied, for example, from an object page within a list-detail-detail view (flexible column layout).

For **use cases 1–3**, place the *Copy* function (a transparent button) in the relevant toolbar (for example, above the form or table control).

For **use case 4**, place the *Copy* function in the header toolbar of the object page (global actions). For more information about the interaction, read about the [flexible column layout](../../../../page-types/page-layouts/flexible-column-layout.md#page-top).

<a id="page-behavior-and-interaction"></a>

## Behavior and Interaction

This section describes the interaction flow of the copy pattern for different use cases.

<a id="page-the-copied-object-is-part-of-the-current-table"></a>

#### 1\) The copied object is part of the current table.

The user selects an item to be copied. Multiselection is not possible. Clicking the *Copy* button takes the user to the details page.

![Copied object is part of a table](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/global-patterns/object-handling/media_19c2b382122892c2af0945dd02aeb09a4cc5f41a8.png?width=750&format=png&optimize=medium)

*Copied object is part of a table*

The form is prefilled with the data from the selected item on the previous page. The form remains in edit mode until the user clicks the *Create* button. If the user selects *Cancel*, a data loss message appears.

![Details page after copying](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/global-patterns/object-handling/media_1f51a42fb32f9a809a93aa8c5b394454640b1661b.png?width=750&format=png&optimize=medium)

*Details page after copying*

<a id="page-3-the-copied-object-is-not-part-of-the-current-table-or-is-to-be-copied-from-a-template"></a>

#### 2 \+ 3\) The copied object is not part of the current table or is to be copied from a template.

When the user clicks the *Copy* button, an action sheet appears. The user can choose one of three actions: *Copy*, *Copy from Object*, or *Copy from Template*. You can also choose to show only one or two of these actions to the user.

![Action sheet after clicking the 'Copy' button](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/global-patterns/object-handling/media_185747b0c5f849b76e604725ac6aed732c7f9d069.png?width=750&format=png&optimize=medium)

*Action sheet after clicking the 'Copy' button*

When the user selects *Copy from Object* or *Copy from Template,* a dialog appears prompting the user to choose an object or a template. When the user chooses one of these and clicks the *Create* button, the details page appears.

![Dialog appears after the user chooses a copy action](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/global-patterns/object-handling/media_12805f2f75873565f42bb88dca59ac8e9402fa890.png?width=750&format=png&optimize=medium)

*Dialog appears after the user chooses a copy action*

The details page contains a prefilled form and remains in edit mode until the user clicks the *Create* button. If the user clicks *Cancel*, a data loss message appears.

![Details page after copying](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/global-patterns/object-handling/media_1181c33e86d5ced4b612ac92031d307b25310686e.png?width=750&format=png&optimize=medium)

*Details page after copying*

<a id="page-the-copied-object-is-located-in-the-details-view-flexible-column-layout"></a>

#### 4\) The copied object is located in the details view (flexible column layout)

The user selects the item to be copied from the list view, for instance list report or worklist. The *Copy* button appears in the header toolbar of the object page within the first detail view. Clicking the *Copy* button takes the user to edit mode of the new item within the second detail view of the flexible column layout, also known as list-detail-detail mode.

![List-detail view, with the 'Copy' button in the header toolbar of the object page](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/global-patterns/object-handling/media_1eb4c8a6c0e04a76f04f5f10f848feed91c340bdc.png?width=750&format=png&optimize=medium)

*List-detail view, with the 'Copy' button in the header toolbar of the object page*

In edit mode, the form is prefilled with the data from the item selected on the previous page. The form remains in edit mode until the user clicks the *Create* button. If the user clicks *Cancel*, a data loss message appears.

![List-detail-detail view in edit mode after copying](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/global-patterns/object-handling/media_14c8d968a2ddee9b82962c1785288c9ae2bcfc663.png?width=750&format=png&optimize=medium)

*List-detail-detail view in edit mode after copying*

<a id="page-responsiveness"></a>

## Responsiveness

The responsiveness of this page depends on the responsive behavior of the controls being used.

![Copy pattern adapted to smartphone](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/global-patterns/object-handling/media_1d40ab1e5c33d1fe5fa2e769d89088597bea891ab.png?width=750&format=png&optimize=medium)

*Copy pattern adapted to smartphone*

![Copy pattern adapted to tablet](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/global-patterns/object-handling/media_15470a4195e3dc1d615d56716ccb49997fd305681.png?width=750&format=png&optimize=medium)

*Copy pattern adapted to tablet*

![Copy pattern adapted to desktop](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/global-patterns/object-handling/media_199de824a8c36e669b3302460767472df1debc4aa.png?width=750&format=png&optimize=medium)

*Copy pattern adapted to desktop*

<a id="page-resources"></a>

## Resources

Want to dive deeper? Follow the links below to find out more about related controls, the SAPUI5 implementation, and the visual design.

<a id="page-elements-and-controls-1"></a>

#### Elements and Controls

- [Dialog](../../../../ui-elements/dialog.md#page-top) (guidelines)
- [Flexible Column Layout](../../../../page-types/page-layouts/flexible-column-layout.md#page-top) (guidelines)

<a id="page-implementation-1"></a>

#### Implementation

- [Dialog](https://ui5.sap.com/#/sample/sap.m.sample.Dialog) (SAPUI5 samples)

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/foundations/best-practices/global-patterns/object-handling/copy": {"": "page-top", "object-handling--copy": "page-top", "intro": "page-intro", "usage": "page-usage", "layout": "page-layout", "behavior-and-interaction": "page-behavior-and-interaction", "the-copied-object-is-part-of-the-current-table": "page-the-copied-object-is-part-of-the-current-table", "3-the-copied-object-is-not-part-of-the-current-table-or-is-to-be-copied-from-a-template": "page-3-the-copied-object-is-not-part-of-the-current-table-or-is-to-be-copied-from-a-template", "the-copied-object-is-located-in-the-details-view-flexible-column-layout": "page-the-copied-object-is-located-in-the-details-view-flexible-column-layout", "responsiveness": "page-responsiveness", "resources": "page-resources", "elements-and-controls-1": "page-elements-and-controls-1", "implementation-1": "page-implementation-1"}} -->
