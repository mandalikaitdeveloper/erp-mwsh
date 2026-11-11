# Object Handling – Delete

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/global-patterns/object-handling/delete-objects)

<a id="page-intro"></a>

## Intro

You can delete objects either from a list report or from the corresponding object page. If the object contains subitems, the delete flow for the items depends on the structure of the object ([simple](manage-objects.md#page-simple-vs-complex-objects) or [complex](manage-objects.md#page-simple-vs-complex-objects)).

To avoid accidental deletion, display a message dialog asking the user to [confirm deletion](../../../../ui-elements/message-box.md). In some non-critical use cases, you can omit this message (see [Top Tips](delete-objects.md#page-top-tips)).

The examples below show all delete flows in a full screen layout.

<a id="page-delete-from-list-report"></a>

## Delete from List Report

To keep it simple, the example below shows the flow for deleting just one object. The flow is the same for deleting multiple objects.

![Deleting an object from within the list report](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/global-patterns/object-handling/media_1420ac552e13b7b375167d6c0dc74f30370306117.png?width=750&format=png&optimize=medium)

*Deleting an object from within the list report*

1. From a list report, the user selects an object and clicks *Delete*.
2. A message dialog prompts the user to [confirm deletion](../../../../ui-elements/message-box.md).

   1. *Delete* closes the dialog. The user sees the updated list report and a confirmation [message toast](../../../../ui-elements/message-toast.md#page-top).
   2. *Cancel* closes the dialog. The object is still selected.

<a id="page-delete-from-object-page"></a>

## Delete from Object Page

Usually, *Delete* is only shown in display mode for the object page, since the user does not edit and delete an object at the same time. Nevertheless, you might need to offer a *Delete* button in edit mode (for example, if there is no display mode).

If an object contains items, the delete flows for the items depend on the page structure ([simple vs. complex](manage-objects.md#page-simple-vs-complex-objects)). The object itself can be in display or edit mode.

For both simple and complex objects, you can offer *Delete* in the toolbar of the table that contains the items. For complex objects, you can also show *Delete* in the header toolbar of the item subpage.

For the flows see:

[Delete Complete Object](delete-objects.md#page-delete-complete-object)

[Delete Item from Table](delete-objects.md#page-delete-item-from-table-simple-and-complex-objects)

[Delete Item from Subpage](delete-objects.md#page-delete-item-from-subpage-complex-objects)

<a id="page-delete-complete-object"></a>

### Delete Complete Object

The flow is as follows:

![Deleting an object from the object page](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/global-patterns/object-handling/media_1f171d2c160a99caac794e52ff58da1a42e7d1aad.png?width=750&format=png&optimize=medium)

*Deleting an object from the object page*

1. From a list report, the user navigates to the object details.
2. The user selects *Delete* in the header toolbar of the object page.
3. A message dialog prompts the user to [confirm deletion](../../../../ui-elements/message-box.md).

   1. *Delete* closes the dialog. The user sees the updated list report and a confirmation [message toast](../../../../ui-elements/message-toast.md#page-top).
   2. *Cancel* closes the dialog and shows the object in display mode.

If your app uses a [flexible column layout](../../../../page-types/page-layouts/flexible-column-layout.md#page-top) and the user confirms deletion, the object page column is closed.

<a id="page-delete-item-from-table-simple-and-complex-objects"></a>

### Delete Item from Table (Simple and Complex Objects)

To keep it simple, the example below shows the flow for deleting just one item. The flow is the same for deleting multiple items.

![Deleting an item from a table on the object page](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/global-patterns/object-handling/media_1c3f47423f509b769e997cd573c53c0c5f724d358.png?width=750&format=png&optimize=medium)

*Deleting an item from a table on the object page*

1. On the object page, the user selects an item and clicks *Delete* in the table toolbar.
2. If necessary, a message dialog prompts the user to [confirm deletion](../../../../ui-elements/message-box.md).

   1. *Delete* closes the dialog. The user sees the updated object page and a confirmation [message toast](../../../../ui-elements/message-toast.md#page-top).
   2. *Cancel* closes the dialog. The object is still selected.

<a id="page-delete-item-from-subpage-complex-objects"></a>

### Delete Item from Subpage (Complex Objects)

The flow is as follows:

![Deleting an item from the subpage](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/global-patterns/object-handling/media_17444b9e83305ccee509ec95eb5c993fb22aa1662.png?width=750&format=png&optimize=medium)

*Deleting an item from the subpage*

1. On the object page, the user navigates to the item subpage.
2. The user selects *Delete* in the header toolbar of the subpage.
3. If necessary, a message dialog prompts the user to [confirm deletion](../../../../ui-elements/message-box.md)

   1. *Delete* closes the dialog. The user sees the updated object page and a confirmation [message toast](../../../../ui-elements/message-toast.md#page-top).
   2. *Cancel* closes the dialog and shows the item subpage in display mode.

<a id="page-top-tips"></a>

## Top Tips

**Delete in Display Mode**

In display mode, always show the [delete confirmation dialog](../../../../ui-elements/message-box.md).\
Reason: The objects or items are deleted in the back end and the user has no option to undo the action.

**Delete in Edit Mode**

- You can leave out the message dialog for confirming deletion if:

  - A subitem is being deleted from a table in an object page (global or local flow)
  - A subitem is being deleted from a subpage (global flow only)

Only omit the dialog **non-critical use cases** (for example, if the user can add the item easily again or just needs to simulate different data constellations).

- In the local edit flow, we recommend offering an additional option to delete items from the table in the main page, and not just from the item subpages.\
  Reason: Deleting from a subpage always shows the message dialog to confirm deletion. This may annoy users if several items need to be deleted.

<a id="page-related-links"></a>

## Related Links

[Message Handling](../messaging/messaging.md#page-top) (guidelines)

[Message Box](../../../../ui-elements/message-box.md#page-top) (guidelines)

[Message Toast](../../../../ui-elements/message-toast.md#page-top) (guidelines)

[UI Text Guidelines for Messages](delete-objects.md) (guidelines)

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/foundations/best-practices/global-patterns/object-handling/delete-objects": {"": "page-top", "object-handling--delete": "page-top", "intro": "page-intro", "delete-from-list-report": "page-delete-from-list-report", "delete-from-object-page": "page-delete-from-object-page", "delete-complete-object": "page-delete-complete-object", "delete-item-from-table-simple-and-complex-objects": "page-delete-item-from-table-simple-and-complex-objects", "delete-item-from-subpage-complex-objects": "page-delete-item-from-subpage-complex-objects", "top-tips": "page-top-tips", "related-links": "page-related-links"}} -->
