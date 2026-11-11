# Complex Objects – Global Flow (Create, Edit)

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/global-patterns/object-handling/manage-objects-with-the-global-flow)

<a id="page-intro"></a>

## Intro

This article describes the global flow for **creating** and **editing items** using standard [message handling](../messaging/messaging.md#page-top) and [draft handling](draft-handling.md#page-top).

If you need the flow for **deleting items**, see [Delete Objects](delete-objects.md#page-top).

information

- If you are **not using standard draft handling**, show a [data loss warning message](../../../../ui-elements/message-box.md#usage-warning-message) whenever the user leaves the entire create/edit flow or the main page without saving the data. This applies to both backward and forward navigation, for example:

  - Back navigation using a breadcrumb, the shell bar, or browser back
  - Forward navigation from the main page to another app

It does not apply to forward navigation from the main page to a subpage.

- If you implement your **own draft behavior**, use the [decision dialog](draft-handling.md#page-decision-dialog).
- If the **items contain only a few fields**, you can also use a [dialog](../../../../ui-elements/dialog.md#page-top) instead of a subpage. We recommend using the same pattern for creating and editing items.

**Restriction on Message Box**

For technical reasons, an SAP Fiori message box **cannot be displayed with a JavaScript UI5 implementation**. Instead, only a native browser popup can be displayed. Typically, this applies to:

- Navigation away from a page with unsaved data using browser controls, for example, when the user clicks the browser back button to leave an object page in an application without draft handling
- Closing a browser page or tab with unsaved data
- Refreshing a browser page with the browser controls

However, the message box **can be displayed** for the following actions, as described in the SAP Fiori guidelines:

- Navigation between applications
- Navigation away from pages in full or partial edit mode

<a id="page-global-vs-local-flow"></a>

## Global vs. Local Flow

Complex objects manage items (or subobjects) on subpages. In the global flow, only the main page needs to be saved. This differs from the local flow, where each subpage has to be saved separately. For more information on when to use each flow, see the [flow descriptions with examples](manage-objects.md#page-complex-objects-nested-pages).

The table below summarizes the main differences between the global and local flows on the UI.

\<div\> \<div\>\</div\> \<div\> \<h4 id\="global-flow"\>Global Flow\</h4\> \</div\> \<div\> \<h4 id\="local-flow"\>Local Flow\</h4\> \</div\> \</div\> \<div\> \<div\>\<strong\>Main object\</strong\>\</div\> \<div\>Main object must be in edit mode.\</div\> \<div\>Main object can be in display or in edit mode.\</div\> \</div\> \<div\> \<div\>\<strong\>Actions in the footer toolbar of the subpage\</strong\>\</div\> \<div\>\<ul\>\<li\>Create item: \<em\>Create\</em\> and \<em\>Discard Draft\</em\>\</li\>\<li\>Edit item: \<em\>Apply\</em\> and \<em\>Discard Draft\</em\>\</div\>\</li\>\</ul\> \<div\>\<ul\>\<li\>Create item: \<em\>Create\</em\> and \<em\>Discard Draft\</em\>\</li\>\<li\>Edit item: \<em\>Save\</em\> and \<em\>Discard Draft\</em\>\</li\>\</ul\>\</div\> \</div\> \<div\> \<div\>\<strong\>Message toasts\</strong\>\</div\> \<div\>No message toasts are displayed after choosing \<em\>Create\</em\> and \<em\>Apply.\</em\> Instead, an indicator appears in the items table.\</div\> \<div\>Message toasts are displayed after choosing \<em\>Create\</em\> and \<em\>Save.\</em\>\</div\> \</div\>

<a id="page-create-items"></a>

## Create Items

The steps below describe the global flow for creating items on a subpage. The main page must be in edit mode.

<a id="page-full-screen-layout"></a>

### Full Screen Layout

![Complex objects \- Create items using the global flow](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/global-patterns/object-handling/media_107badff44f210450a3174b27162b1185cbeb4ef7.png?width=750&format=png&optimize=medium)

*Complex objects \- Create items using the global flow*

1. On the main object page, the user chooses *Create* in the toolbar for the items table.\
   An empty subpage appears with the title *New Item Name* (for example, *New Sales Order Item*). The footer toolbar contains *Create* and *Discard Draft* actions*.*
2. After entering all the data, the user chooses *Create*. The standard flow navigates back to the main object page. The new item is highlighted in the items table.\
   Depending on your use case, you have the following alternatives:

   - You can keep the subpage in edit mode. In this case, the title changes to reflect the specific item. For example, *Sales Order Item (10)*.
   - If the user needs to create several items in succession, you can offer the action *Create and Next* in the footer toolbar of the subpage. This opens a new, empty subpage.
3. Choosing *Discard Draft* opens a [confirmation popover](https://www.sap.com/design-system/fiori-design-web/v1-145/foundations/best-practices/global-patterns/object-handling/draft-handling#cancel-editing) and the user can opt to discard the item. In this case, the system navigates back to the main object page.

The item is only saved to the database when the user chooses *Save* on the main object page.

guideline

If you offer *Create and Next* on the subpage, use the following order: *Create and Next*, *Create*, *Discard Draft*. Only emphasize *Create and Next*.

hint

If you offer a *Create and Next* option, add a comment for translators to indicate what “Next” refers to in your app, for example, "Next sales order item".

<a id="page-flexible-column-layout"></a>

### Flexible Column Layout

In the [flexible column layout](https://www.sap.com/design-system/fiori-design-web/v1-145/page-types/page-layouts/flexible-column-layout)**,** the standard flow is as follows:

- Choosing *Create* on the subpage closes the subpage column. The new item is highlighted in the items table.
- Confirming *Discard Draft* closes the subpage column.
- Choosing *Create and Next* on the subpage opens a new, empty subpage in the subpage column.

<a id="page-edit-items"></a>

## Edit Items

The steps below describe the global flow for editing items on a subpage. The main page must be in edit mode.

<a id="page-full-screen-layout-1"></a>

### Full Screen Layout

![Complex objects \- Edit Items using the global flow](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/global-patterns/object-handling/media_1dcc0c40b96cb9e7dbb8161b9da75f8cd8edbaea2.png?width=750&format=png&optimize=medium)

*Complex objects \- Edit items using the global flow*

1. From the main object page, the user navigates to the details of an item.\
   The subpage opens in edit mode. The title of the subpage reflects the current item, for example, *Sales Order Item (10)*. The subpage shows a footer toolbar containing the *Apply* action and *Cancel*.
2. After updating all the data, the user chooses *Apply*. The modified item is highlighted in the items table.\
   Depending on your use case, you have the following alternatives:

   - You can keep the subpage in edit mode.
   - If the user needs to edit several items in succession, you can offer the action *Apply and Next* in the footer toolbar of the subpage. This opens the subpage for the next item in edit mode.
   - You can show [up and down arrows](../../../../page-types/floorplans/object-page.md#usage-representation-of-child-pages) for navigating to the previous or next item in edit mode.
3. Choosing *Cancel* opens a [confirmation popover](draft-handling.md) and the user can opt to discard the changes to the item. In this case, the system navigates back to the main object page.

The item is only updated on the database when the user chooses *Save* on the main object page.

guideline

- If you offer *Apply and Next*, use the following order: *Apply and Next, Apply, Cancel*. Only emphasize *Apply and Next*.
- Use either *Apply and Next* or the up and down arrows, never both.
- Offer *Apply and Next* if users need to change one item after the other. Offer the up and down arrows if the user just needs to change a few items and needs to page through the items quickly to reach those that are relevant.

hint

If you offer an *Apply and Next* option, add a comment for translators to indicate what “Next” refers to in your app, for example, "Next sales order item".

<a id="page-flexible-column-layout-1"></a>

### Flexible Column Layout

In the [flexible column layout](../../../../page-types/page-layouts/flexible-column-layout.md#page-top)**,** the standard flow is as follows:

- Choosing *Apply* on the subpage closes the subpage column. The modified item is highlighted in the items table.
- Confirming *Cancel* closes the column subpage.
- Choosing *Apply and Next* on the subpage opens the next item in edit mode in the subpage column.

<a id="page-message-handling"></a>

## Message Handling

![Global flow \- Message handling](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/global-patterns/object-handling/media_1349be52c5c0a8082b045b330bb61b99838d790c5.png?width=750&format=png&optimize=medium)

*Global flow \- Message handling*

On the main page, validation is triggered on focus out and when the user selects *Save*. On a subpage, validation is triggered on focus out and when the user selects *Add* or *Apply*.

If errors occur, a [message popover](../../../../ui-elements/message-popover.md#page-top) appears:

- On the **main page**, the message popover displays errors coming from the main page and error summaries coming from all related subpages. To help the user find the item and solve the issue, an indicator in the line item of the table shows which subpage contains errors. In addition, the errors in the message popover are grouped by page, tab, and section. For more information about how error messages are grouped, see [message popover components](../../../../ui-elements/message-popover.md#usage-components).
- On a **subpage**, validation only applies for the current subpage. The message popover lists only errors related to this subpage.

For more information about messaging, see [message handling](../messaging/messaging.md#page-top).

<a id="page-related-links"></a>

## Related Links

<a id="page-elements-and-controls-1"></a>

#### Elements and Controls

- [Object Handling (Create, Edit, Delete)](manage-objects.md#page-top) (guidelines)
- [Form](../../../../ui-elements/form.md#page-top) (guidelines)

<a id="page-implementation-1"></a>

#### Implementation

- [Form](https://ui5.sap.com/#/entity/sap.ui.layout.form.Form) (SAPUI5 samples)
- [Simple Form](https://ui5.sap.com/#/entity/sap.ui.layout.form.SimpleForm) (SAPUI5 samples)

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/foundations/best-practices/global-patterns/object-handling/manage-objects-with-the-global-flow": {"": "page-top", "complex-objects--global-flow-create-edit": "page-top", "intro": "page-intro", "global-vs-local-flow": "page-global-vs-local-flow", "create-items": "page-create-items", "full-screen-layout": "page-full-screen-layout", "flexible-column-layout": "page-flexible-column-layout", "edit-items": "page-edit-items", "full-screen-layout-1": "page-full-screen-layout-1", "flexible-column-layout-1": "page-flexible-column-layout-1", "message-handling": "page-message-handling", "related-links": "page-related-links", "elements-and-controls-1": "page-elements-and-controls-1", "implementation-1": "page-implementation-1"}} -->
