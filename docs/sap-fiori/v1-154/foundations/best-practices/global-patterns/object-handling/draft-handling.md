# Draft Handling

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/global-patterns/object-handling/draft-handling)

<a id="page-intro"></a>

## Intro

A draft is a temporary version of a business entity that has not yet been explicitly saved as an active version.

Drafts are used:

- To keep unsaved changes if an editing activity is interrupted, allowing users to resume editing later.
- To prevent data loss if an app terminates unexpectedly.
- As a locking mechanism to prevent multiple users from editing the same object at the same time, and to make users aware when there are unsaved changes by another user.

When a user starts creating a new business entity or edits an existing one, a draft is created in parallel in the background to enable **field validation** and **dynamic field control** based on user interaction, and to provide **default values** for fields based on recent data entry. A draft can be validated for consistency and completeness at any time using the different message types and controls described in the [message handling](../messaging/messaging.md#page-top) article.

While the user is modifying a business entity, the draft is saved every 20 seconds. Clicking the *Save* button is still necessary in order to incorporate the changes into an active business entity, which is called the saved version.

![Draft popover](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/global-patterns/object-handling/media_14824efef9dca768e282b67d962819d953809c925.png?width=750&format=png&optimize=medium)

*Draft popover*

information

In SAP Fiori elements, draft handling behaviour is only implemented for the [global flow](manage-objects-with-the-global-flow.md#page-top), which allows users to navigate between the main object page and sub-object pages in edit mode without explicitly saving their changes.

<a id="page-responsiveness"></a>

## Responsiveness

![Size S](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/global-patterns/object-handling/media_1db7d67df7b9052fd71d1dd438c6601b6a21725ad.png?width=750&format=png&optimize=medium)

*Size S*

![Size M/L](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/global-patterns/object-handling/media_1918ed9023930e982771ac5f1a9e8b1ffa1314ad8.png?width=750&format=png&optimize=medium)

*Size M/L*

<a id="page-types"></a>

## 

<a id="page-draft-types"></a>

###

<a id="page-types-1"></a>

## Types

<a id="page-draft-types-1"></a>

### Draft Types

Drafts can differ in terms of their visibility to different users and the interactions allowed. SAP Fiori currently employs an **exclusive draft scenario**. In this type of scenario, one user is the owner of the draft. As long as a user is working on an object, the business entity remains locked for other users until the lock period expires. When the lock expires, other users can discard any unsaved changes and start editing.

<a id="page-editing-status"></a>

### Editing Status

In a draft context, we differentiate between the following editing statuses:

- **Saved version**
  - If all mandatory fields have been filled, and the entries are consistent in the business context, the user can save. When a draft entity is saved, the changes are transferred to the saved version. After saving, the draft is deleted.
- **Draft**
  - A user’s own draft is tagged as *Draft*. The *editing status* to filter for a user’s own drafts is called *Own Draft*.
- **Locked**
  - If a user is editing a business entity, it is locked for other users. The object remains locked until the user has finished editing or until the locking time has passed. The *editing status* to filter for locked entities is called *Locked by Another User*.
- **Unsaved changes**
  - If the locking time has expired, other users can see that there are unsaved changes by the person who edited the object The *editing status* to filter for unsaved entities by other users is called *Unsaved Changes by Another User*.

The sap.m.objectMarker was developed to express the technical status of an object. The user name cannot be represented with the object marker.

For more information about the sap.m.objectMarker, see the article on [object display elements](../../../../ui-elements/object-display-elements.md#page-top).

<a id="page-behavior-and-interaction"></a>

## Behavior and Interaction

When a user creates a new business entity or edits an existing one, it remains in *Draft* state until the user saves it.

The following interaction flow shows how the draft concept helps users to create and edit new business entities.

<a id="page-create-and-edit"></a>

### Create and Edit

<a id="page-create-flow"></a>

#### Create Flow

![](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/global-patterns/object-handling/media_1b79e96be42117c81b264f0944805326038f4ed72.png?width=750&format=png&optimize=medium)

![](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/global-patterns/object-handling/media_1f0773ac05ccd450e520170c257b7019233bf4e31.png?width=750&format=png&optimize=medium)

In a **create scenario**, drafts belong to a single user. No other user has access to the draft while the object is being created.

New business entities that have not been explicitly created (activated) are known as “create-drafts”.

In scenarios where the object entity does not have a name or ID, use the format *New \[entity\|* as a placeholder in tables, lists, or messages. If an ID or name is available, use this information instead.

<a id="page-edit-flow"></a>

#### Edit Flow

![](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/global-patterns/object-handling/media_1adc0ae4db21c66b2ed6c2a4e922ae11edb620b92.png?width=750&format=png&optimize=medium)

![](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/global-patterns/object-handling/media_1467e0cc9916562da8ccb29a5a2276609fb23abc9.png?width=750&format=png&optimize=medium)

In an **edit scenario**, when a user is actively editing an object, no other user has access to the edit mode of that object. In parallel, a draft is created, which is a deep copy of the business document. As soon as the user starts editing, the editing status of the object changes to *Draft*.

Saved versions of business entities that are edited by someone are known as “edit-drafts”.

The list report reflects the information of the “edit-draft”. If the document is unchanged, the list report reflects the information of the saved version.

<a id="page-draftsaved-version-switch"></a>

#### Draft/Saved Version Switch

When the user changes to edit mode, the main page no longer shows the *Edit* button. Instead, a draft/saved version switch is shown next to the title of the page that allows the user to switch between the draft version and the current saved version of the business entity.

![Draft/saved version switch](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/global-patterns/object-handling/media_1af76dcac114ef893878bb46ae6cacc63488e6daf.png?width=750&format=png&optimize=medium)

*Draft/saved version switch*

<a id="page-select-multiple-items--list-in-a-list-detail-layout"></a>

### Select Multiple Items – List in a List-Detail Layout

The user can select multiple items in the list as follows:

- **Display first or last item (default)**: Either the first or last (default) selected item remains visible in the details area. If the first or last selected item is a draft, show the object in edit mode and enable the *Save* and *Discard* buttons.
- **Display aggregate**: The details area displays a summary of the selected items and offers some added value or functionality. If the selection includes a draft, use the data that is currently displayed in the draft, and not the last activated or saved data.

For more information about multiple selection of items, see the [Mass Edit](mass-editing.md#page-top) guideline.

![List in a list-detail layout – Selecting multiple items](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/global-patterns/object-handling/media_11b739739ded7b01fecebeab36791615224184110.png?width=750&format=png&optimize=medium)

*List in a list-detail layout – Selecting multiple items*

<a id="page-resume-editing"></a>

### Resume Editing

Once the user returns to the draft, the UI is displayed in edit mode and the user can resume editing. When the user exits the draft, the last modified status is auto-saved.

![Resume editing](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/global-patterns/object-handling/media_16f909ea74a5fb75cca8e9a626cdc834b34a541e1.png?width=750&format=png&optimize=medium)

*Resume editing*

<a id="page-save"></a>

### Save

If all mandatory fields have been filled and the entity has a consistent state independently and also within its business environment and business processes, users can incorporate the edits into an active business entity.

Saving an entity executes all necessary application logic and saves a consistent state. If errors occur that prevent the entity from being saved, users must first resolve these issues.

For more information, see [messaging](../messaging/messaging.md#page-top) and [form field validation](../../../../ui-elements/form-field-validation.md#page-top).

If your use case requires further buttons apart from *Save* (for existing objects) or *Create* (for new objects), place them next to the *Save* or *Create* button. Examples might be *Save and Next* or *Create and Next*. For more information, see [Manage Objects](manage-objects.md#page-top).

![Saving a draft](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/global-patterns/object-handling/media_1c713d9214563eef1e8c3443518adb011ef9afe5a.png?width=750&format=png&optimize=medium)

*Saving a draft*

<a id="page-save-action--outdated-draft"></a>

#### Save action – outdated draft

If the lock time expires due to a user’s inactivity, and another user starts editing in the meantime, display the following message:

Type: Error

Title: *Error*

Message text:

*\[Object\] cannot be saved. A more recent version is available. Any changes you didn’t save were discarded.*

Button: *Close*

![Error message – Saving](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/global-patterns/object-handling/media_18407ee601930dd60adb10b7e6dc1fbc76928930b.png?width=750&format=png&optimize=medium)

*Error message – Saving*

<a id="page-discard-draft"></a>

### Discard Draft

![](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/global-patterns/object-handling/media_11d5f25feb173310d5a3b95b7bb4c0fc9403e6dd6.png?width=750&format=png&optimize=medium)

![](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/global-patterns/object-handling/media_14ed26a4ff8c2c325d3c5102ead6ca3d0738a39f3.png?width=750&format=png&optimize=medium)

![](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/global-patterns/object-handling/media_1cf71cfb4152b7ec9c9c32804b736ef24bf18c16c.png?width=750&format=png&optimize=medium)

<a id="page-discard-popover"></a>

#### Discard Popover

If the user makes changes and clicks the *Discard* button, display a popover (sap.m.Popover) to confirm that the draft should be deleted. The user must click outside the popover to close it.

If the user has not made any changes, the draft should be deleted, even if fields were already prefilled. To do so, use the *CreatedAt* and *ChangedAt* timestamps of the administrative data to check whether changes have been made to the draft entity.

<a id="page-create-draft"></a>

#### Create-draft

For a create-draft, show the following in the message:

**Message text:** *Discard this draft?*

**Button:** *Discard*

When the user clicks *Discard*, show the following message text: *Draft discarded*

<a id="page-edit-draft"></a>

#### Edit-Draft

For an edit-draft, show the following in the message:

**Message text:** *Discard all changes?*

**Button:** *Discard*

When the user clicks *Discard*, display the following message text: *Changes discarded*

<a id="page-guidelines"></a>

## Guidelines

<a id="page-when-to-show-which-editing-status"></a>

### When to Show Which Editing Status

When multiple users work on the same work list, there is always a chance that more than one user will try to edit the same object simultaneously. This can lead to important edits being lost when multiple users submit their changes without informing one another. Therefore, a draft for a business entity acts as an **edit lock**, which forces object information to be changed sequentially.

In an edit scenario, when a user actively edits an object, no other user has access to the edit mode of that object. In parallel, a draft is created, which is a deep copy of the business entity.

The **object remains locked** until the user has finished editing. When the user who is blocking the object has been idle for 30 minutes, the lock expires automatically. Other **users can then take over editing**, and the draft of the previous user is discarded.

The following scenarios and graphics show how the draft locking concept works and when to display which message.

<a id="page-scenario-1"></a>

#### Scenario 1

1\. From the SAP Fiori Launchpad, the user opens application XYZ.

2\. The user opens an object in display mode.

3\. The user starts editing the object.\
The object status changes to *Draft* (Status 1\) and is locked to other users for a fixed period of time.

4\. The lock expires due to inactivity from the user. No other users edit the object.

5\. The user saves the object.

6\. The object is saved.

![Status shown to user who is editing](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/global-patterns/object-handling/media_12397c0a4bbaf97d9254b3d445eb465399363febe.png?width=750&format=png&optimize=medium)

Scenario for one user

<a id="page-scenario-2"></a>

#### Scenario 2

![Editing status shown](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/global-patterns/object-handling/media_14bca0fa76966542b33d9c78e06d4f1698e3532b6.png?width=750&format=png&optimize=medium)

Two users working on the same object

| Step | User 1 | User 2 |
| --- | --- | --- |
| 1 | Opens application XYZ from the SAP Fiori Launchpad. | No action |
| 2 | Opens object 321 in display mode. | Opens application XYZ from the SAP Fiori Launchpad. |
| 3\. | Starts editing object 321\.  The editing status for the object changes to *Draft* (Status 1\) and is locked to other users for a fixed period of time. | Opens object 321 in display mode.  The object shows the editing status *:icon-private Locked* (Status 2). |
| 4 | Stops editing the object without saving the changes or closing the object.  The lock expires due to inactivity and is released for editing by other users. | Refreshes the object.  The editing status for the object shows *:icon-user-edit Unsaved Changes* (Status 3). |
| 5\. | Chooses *Save*. | Chooses *Edit*. |
| 6\. | The following message is displayed (Dialog 1):   - **Message type:** Error - **Message text:** *\<Object name\> cannot be saved. A more recent version is available. Any changes you didn’t save were discarded.* - **Button:** *Close* | The following message is displayed (Dialog 3):   - **Message type:** Warning - **Message text:** Another user edited this \<object\> without saving the changes: \<user name\> If you take over, those changes will be lost - **Buttons:** *Edit* and *Cancel* |
| 7\. | No action | Chooses *Edit*.  The editing status for the object changes to *Draft* (Status 1). |

<a id="page-how-to-display-the-editing-status"></a>

### How to Display the Editing Status

In most controls the **editing status** is **clickable** and provides access to additional information related to the draft, such as when the draft was created or who the owner of a draft is. Clicking the status **opens a responsive popover** that displays all relevant information.

<a id="page-controls-that-display-the-editing-status"></a>

#### Controls That Display the Editing Status

<a id="page-object-list-item-object-header-and-object-page-header"></a>

#### Object list item, object header, and object page header

If an object has a certain editing status, use one of the status properties of the object list item or object header. Do not overwrite existing status properties. Instead, use an additional status line to ensure that no information gets overwritten.

If an object is locked, has unsaved changes or is in draft state, set the ShowMarkers property of the object list item or object header to *true* and use the sap.m.objectMarker.

![(1) Split-screen layout \- Object list item; object view; (2) object page](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/global-patterns/object-handling/media_1b75e4aef914d0d9d055f0667ef53cbb3dfa15b4a.png?width=750&format=png&optimize=medium)

*(1) Split-screen layout \- Object list item; object view; (2) object page*

<a id="page-tables"></a>

#### Tables

If you need to indicate the editing status of a business entity in a [responsive table](../../../../ui-elements/responsive-table.md#page-top), place a link below the key information. Use *sapUiTinyMarginTop* to align the information in a responsive table.

If you need to indicate the editing status of a business entity in a **non-responsive** table, such as an analytical table, tree table, or grid table, provide an extra column for that information and place a transparent button inside. Name the column header *Editing Status*. The column should be placed after the main information on the table.

The editing status has different visualisations, such as icon only, icon and text, or text-only. Choose the one that is the most appropriate. *Draft* should always be displayed as text-only.

![(1) Responsive table ; (2) non-responsive table](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/global-patterns/object-handling/media_1b8514d1b506bd60f0c7fa86175a079ff40a159df.png?width=750&format=png&optimize=medium)

*(1) Responsive table ; (2) non-responsive table*

<a id="page-upload-set"></a>

#### Upload Set

The [upload set](../../../../ui-elements/upload-set.md#page-top) control uses sap.m.objectMarker to display the editing status. The default behavior for the editing status is as follows:

On L/M size:

- *Locked* and *Unsaved Changes* are displayed as icons and text, while *Draft* is displayed as text.

On S size:

- *Locked* and *Unsaved Changes* are displayed as icons, while *Draft* is displayed as text.

![Upload set \- Attachments with the statuses 'Locked', 'Draft', and 'Unsaved Changes'](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/global-patterns/object-handling/media_1b15c1b40f6634c8003d9a2f7a9782a25956ab3e8.png?width=750&format=png&optimize=medium)

*Upload set \- Attachments with the statuses 'Locked', 'Draft', and 'Unsaved Changes'*

<a id="page-editing-status-popovers"></a>

#### Editing Status Popovers

<a id="page-emtriggerem"></a>

#### \<em\>Trigger\</em\>

When the user clicks the editing status, a responsive popover appears and displays draft-related administrative information.

![Popover trigger: (1) responsive table; (2) non-responsive table; (3) object page header](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/global-patterns/object-handling/media_12b9f90b85ccd25ec62cf4bcd02d17c5a0d4d05eb.png?width=750&format=png&optimize=medium)

*Popover trigger: (1) responsive table; (2) non-responsive table; (3) object page header*

<a id="page-types-2"></a>

#### *Types*

When the user clicks the editing status, a popover will appear with information on who has locked an object or who has unsaved changes.

If the user’s name is not available or cannot be retrieved, replace the user’s actual name with “*another user”*.

The images show the different use cases.

![Popovers \- User name unknown](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/global-patterns/object-handling/media_188328c06eee60048a86d69194af6da9b8435c5fd.png?width=750&format=png&optimize=medium)

*Popovers \- User name unknown*

![Draft popover](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/global-patterns/object-handling/media_132958b19ee6064111a26e16e2f96374ec118975e.png?width=750&format=png&optimize=medium)

*Draft popover*

<a id="page-which-information-is-shown"></a>

### Which Information Is Shown

If the user edits an entity, update the changed information immediately in the corresponding lists, such as the list report, worklist, or object list item. All other users will see the most recently saved version of the entity.

![Graphic displaying which information is shown, for example in a worklist](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/global-patterns/object-handling/media_138e7d82e35f5fbc7b2efbfd3e5f88ac614fd3aba.png?width=750&format=png&optimize=medium)

*Graphic displaying which information is shown, for example in a worklist*

<a id="page-bookmarking-and-deep-linking"></a>

### Bookmarking and Deep Linking

A page of an application that is not its entry page can be bookmarked or shared as a deep link. Ideally, the full UI state of the page will be retrieved. Technically this includes every part that is represented in the URL. For more information, see the article on [deep linking](../navigation/navigation.md#page-top).

<a id="page-bookmarking-an-entity-in-active-status"></a>

#### Bookmarking an entity in active status

If a bookmark is called for an active entity for which no draft exists, open the entity in display mode.

If a bookmark is called for an active entity for which a draft exists, display a dialog asking the user whether he or she wants to resume editing or discard the draft.

The dialog contains the following information:

Type: Confirmation

Title: *Resume Editing*

Message text:

*We saved a draft of your changes to \[entity\] on August 8, 2015 17:35.*

*Do you want to resume editing or discard the changes?*

Buttons: *Resume \| Discard*

If the user resumes editing via *Resume*, the last implicitly updated draft state will be displayed in edit mode. If the user clicks the *Back* button, the active entity will not be displayed. Instead, the previous entry before the user navigated to the active instance will be displayed. Navigation to the draft does not create an entry for back navigation.

If the user chooses *Discard*, show the original saved version in display mode and the following message informing the user that the draft was deleted:

Message text:

*Changes discarded*

![Bookmarking an active entity](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/global-patterns/object-handling/media_17bb617b37f7212881c1b8734c898af93dfd27d36.png?width=750&format=png&optimize=medium)

*Bookmarking an active entity*

![Bookmarking an active entity with draft](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/global-patterns/object-handling/media_19abb5f694a3e5e661e1e42aea813d02ce139a779.png?width=750&format=png&optimize=medium)

*Bookmarking an active entity with draft*

<a id="page-bookmarking-a-draft"></a>

#### Bookmarking a draft

If a bookmark is called for an entity that was bookmarked while in draft state, open the entity in edit mode.

If the bookmark relates to an entity that no longer exists due to an action that triggered its deletion, such as *Save* or *Discard*, or if it cannot be accessed, display an empty page.

Message text:

*The \[entity\] is no longer available.*\
\[App name as link\]

If a user shares a link to an entity with another user, the other user will be taken to the display view of the entity. If a different user’s draft exists, the page shows the appropriate editing status, such as *Locked by \[user name\]*.

![Bookmarking a draft](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/global-patterns/object-handling/media_15d1f76c8ea2503142b5fccaa8ed5c8a9bf1de421.png?width=750&format=png&optimize=medium)

*Bookmarking a draft*

![Bookmarked draft no longer availalble](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/global-patterns/object-handling/media_13b3bd60e8920c510765e2d4f06ed3e66e107b13d.png?width=750&format=png&optimize=medium)

*Bookmarked draft no longer availalble*

<a id="page-deep-linking"></a>

#### Deep Linking

When one user navigates from one application to an entity in another application, and this entity has a draft created by that particular user, display a dialog asking whether the user wants to resume editing or discard the draft.

The dialog contains the following information:

Type: Confirmation

Title: *Resume Editing*

Message text:

*We saved a draft of your changes to \[entity\] on August 8, 2015 17:35.*

*Do you want to resume editing or discard the changes?*

Buttons: *Resume \| Discard*

If the user resumes editing via *Resume*, the last implicitly updated draft state will be displayed in edit mode. If the user clicks the *Back* button, the active entity will not displayed. Instead, the previous entry before the user navigated to the active instance will be displayed. Consequently, navigation to the draft does not create an entry for back navigation.

If the user selects *Discard*, the page will show the original (active) document in display mode, and the following message informing the user that the draft was deleted:

Message text:

*Changes discarded*

![Deep linking](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/global-patterns/object-handling/media_114fa1d7cecb986fbe38a8c22d1a730328550fecf.png?width=750&format=png&optimize=medium)

*Deep linking*

<a id="page-sorting-filtering-and-grouping"></a>

### Sorting, Filtering, and Grouping

<a id="page-sorting"></a>

#### Sorting

The table in a list report is sorted by a property defined either by the app (default sorting) or by the user, such as a key identifier, date, or status.\
Draft entities are sorted by the same criteria. If the property is empty in the draft entity, the item appears at top. The table can also be sorted by *Draft*. In an ascending order, the entities that are in draft state or locked appear at the top. In a descending order, these items appear at the bottom.

<a id="page-filtering"></a>

#### Filtering

The table in a worklist is filtered by the properties defined by the app (by default) or by the user. Draft objects are filtered by the same criteria. If those properties are empty in the draft entity, the item will not match the criteria and will not be shown.

The table can also be filtered by *Editing Status* with the following values:

\<div\> \<div\>Editing Status\</div\> \<div\>Description\</div\> \</div\> \<div\> \<div\>All\</div\> \<div\>Displays all entities\</div\> \</div\> \<div\> \<div\>Own Draft\</div\> \<div\>Displays a user’s own draft only\</div\> \</div\> \<div\> \<div\>Locked by Another User\</div\> \<div\>Displays all entities that are currently in progress by someone\</div\> \</div\> \<div\> \<div\>Unsaved Changes by Another User\</div\> \<div\>Displays all entities with unsaved changes (lock expired, draft of someone is still available)\</div\> \</div\> \<div\> \<div\>Unchanged\</div\> \<div\>Displays all entities that have no draft\</div\> \</div\>

<a id="page-grouping"></a>

#### Grouping

The table in a list report is grouped by the properties defined by the app (by default) or by the user. Draft entities are grouped accordingly. If the property is empty in the draft entity, this creates a group of its own, which appears at the top of the table.

Follow this guideline for empty properties:

*\[Filter criteria\]: Not Defined*

<a id="page-actions-and-messaging"></a>

### Actions and Messaging

The editing status of an entity also has implications for any actions the user executes:

- Locked items can never be edited, updated, or deleted.
- Update actions cannot be applied to a user’s own draft.
- Users can delete their drafts and any objects for which the lock expired.

If your app offers mass actions with multiple selection, you may also need to consider potential conflicts – some actions may not be feasible if only some of the selected items can be processed. The sections below outline the different use cases and corresponding user messages.

<a id="page-message-handling"></a>

#### Message Handling

We distinguish between **edit**, **update**, and **delete** actions:

- **Edit**: Open an object in edit mode.
- **Update**: Trigger changes to the latest active version, such as *Post* and *Approve.*
- **Delete**: Remove from the database.

\<div\> \<div\>Editing Status/Action\</div\> \<div\>Edit\</div\> \<div\>Update\</div\> \<div\>Delete\</div\> \</div\> \<div\> \<div\>Active Version (actively saved, no draft or unsaved changes exist)\</div\> \<div\>Editing allowed; no message\</div\> \<div\>Update allowed; no message\</div\> \<div\>Deletion allowed; warning\</div\> \</div\> \<div\> \<div\>Locked (draft locked by another user)\</div\> \<div\>Never allow editing; error\</div\> \<div\>Never update; error\</div\> \<div\>Never delete; error\</div\> \</div\> \<div\> \<div\>Draft (user’s own draft)\</div\> \<div\>Editing allowed; no message\</div\> \<div\>Use case-dependent\</div\> \<div\>Deletion allowed; warning\</div\> \</div\> \<div\> \<div\>Unsaved Changes (draft by another user)\</div\> \<div\>Editing allowed; warning\</div\> \<div\>Update allowed; warning\</div\> \<div\>Deletion allowed; warning\</div\> \</div\>

<a id="page-decision-dialog"></a>

### Decision Dialog

The user has made some changes and attempts to **navigate away** from the object while in edit mode.

- Type: Warning Message Box
- Title: *Warning*
- Message text: *You’ve made changes to this object. What would you like to do?*
- Option 1: *Save: Apply changes to the saved version.*
- Option 2: *Keep Draft: Changes are only visible to you and have no effect on dependent processes and functions.*
- Option 3: *Discard Draft: All changes will be lost.*
- Buttons: *OK \| Cancel*

![Decision dialog](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/global-patterns/object-handling/media_11e66bebfbf43c3ea9db9665db98057bce352d58a.png?width=750&format=png&optimize=medium)

*Decision dialog*

information

Note that, for technical reasons, an SAP Fiori message box **cannot be displayed with a JavaScript UI5 implementation**. Instead, only a native browser popup can be displayed.

Typically, this applies to:

- Navigation away from a page with unsaved data using browser controls, for example, when the user clicks the browser back button to leave an object page in an application without draft handling
- Closing a browser page or tab with unsaved data
- Refreshing a browser page with the browser controls

However, the message box **can be displayed** for the following the actions, as described in the SAP Fiori guidelines:

- Navigation between applications
- Navigation away from pages in full or partial edit mode

<a id="page-message-patterns--actions-for-a-single-item"></a>

### Message Patterns – Actions for a Single Item

information

The message patterns below are intended to offer guidance on the information that your messages should include. The exact format will depend on the available messaging controls and infrastructure.

<a id="page-user-attempts-to-delete-"></a>

#### User attempts to DELETE …

<a id="page--own-draftactive-item"></a>

#### … own draft/active item

Type: Warning

Title: *Delete*

Message text:

*Delete \[entity\]?*

Buttons: *Delete \| Cancel*

![Delete: Own draft/ active item](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/global-patterns/object-handling/media_10cb9c56e1a20e17a4803e9a3dc8c101f8371479c.png?width=750&format=png&optimize=medium)

*Delete: Own draft/ active item*

<a id="page--a-locked-item"></a>

#### … a locked item

Type: Error

Title: *Error*

Message text:

User name known:

*\[entity\] cannot be deleted. It is currently locked by:*\
*\[clickable user name\]*

User name unknown:

*\[entity\] cannot be deleted. It is currently locked by another user.*

Button: *Close*

![Delete: Locked item](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/global-patterns/object-handling/media_1d874645ecda3917e28b8d1c222938192bf9ef571.png?width=750&format=png&optimize=medium)

*Delete: Locked item*

<a id="page--an-item-with-unsaved-changes-by-another-user"></a>

#### … an item with unsaved changes by another user

Type: Warning

Title: *Delete*

Message text:

User name known:

*Another user edited this \[entity\] without saving the changes:*\
*\[clickable user name\]*

*Delete anyway?*

User name unknown:

*Another user edited this \[entity\] without saving the changes. Delete anyway?*

Buttons: *Delete \| Cancel*

![Delete: Item with unsaved changes by another user](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/global-patterns/object-handling/media_1d11e7b39bc26fff10996a11a4b2e0b1c77a8e510.png?width=750&format=png&optimize=medium)

*Delete: Item with unsaved changes by another user*

<a id="page-user-attempts-to-edit-"></a>

#### User attempts to EDIT **…**

<a id="page--an-item-with-unsaved-changes-by-another-user-1"></a>

#### … an item with unsaved changes by another user:

Type: Warning

Title: *Warning*

Message text:

User name known:

*Another user edited this \[entity\] without saving the changes:\[clickable user name\]*

*If you take over, those changes will be lost.*

User name unknown:

*Another user edited this \[entity\] without saving the changes. If you take over, those changes will be lost.*

Buttons: *Edit \| Cancel*

![Edit: Item with unsaved changes by another user](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/global-patterns/object-handling/media_1623e783df5173b7309857f152d9280e80bc89a37.png?width=750&format=png&optimize=medium)

*Edit: Item with unsaved changes by another user*

<a id="page--a-locked-item-1"></a>

#### … a locked item:

Type: Error

Title: *Error*

Message text:

User name known:

*\[entity\] cannot be edited. It is currently locked by:*\
*\[clickable user name\]*

User name unknown:

*\[entity\] cannot be edited. It is currently locked by another user.*

Button: *Close*

![Edit: Locked item](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/global-patterns/object-handling/media_1a218f14ff8af1407516a56ccc6cfe0684ebc3065.png?width=750&format=png&optimize=medium)

*Edit: Locked item*

<a id="page-user-attempts-to-update-"></a>

#### User attempts to UPDATE …

<a id="page--own-draft"></a>

#### … own draft

Type: Error

Title: *Error*

Message text:

*\[entity\] cannot be \[action\]. Save your changes to the \[entity\] first.*

Button: *Close*

![Update: Draft](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/global-patterns/object-handling/media_169a1f7c44f4b75742d896dbfc8aa5b6aee324a86.png?width=750&format=png&optimize=medium)

*Update: Draft*

<a id="page--a-locked-item-2"></a>

#### … a locked item

Type: Error

Title: *Error*

Message text:

User name known:

*\[entity\] cannot be \[action\]. It is currently locked by:*\
*\[clickable user name\]*

User name unknown:

*\[entity\] cannot be \[action\]. It is currently locked by another user.*

Button: *Close*

![Update: Locked item](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/global-patterns/object-handling/media_1a218f14ff8af1407516a56ccc6cfe0684ebc3065.png?width=750&format=png&optimize=medium)

*Update: Locked item*

<a id="page--an-item-with-unsaved-changes-by-another-user-2"></a>

#### … an item with unsaved changes by another user

Type: Warning

Title: *Warning*

Message text:

User name known:

*Another user edited this \[entity\] without saving the changes:*\
*\[clickable user name\]*

*If you \[action\] this \[entity\], those changes will be lost.*

User name unknown:

*Another user edited this \[entity\] without saving the changes. If you \[action\] this \[entity\], those changes will be lost.*

Buttons: *\[Action\] \| Cancel*

![Update: Item with unsaved changes by another user](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/global-patterns/object-handling/media_14df5484e8b1586ebcda436dda8552e67cc7dc463.png?width=750&format=png&optimize=medium)

*Update: Item with unsaved changes by another user*

<a id="page-message-patterns--actions-for-multiple-items"></a>

### Message Patterns – Actions for Multiple Items

information

The message patterns below are intended to offer guidance on the information that your messages should include. The exact format will depend on the available messaging controls and infrastructure.

The following message patterns apply to multi selection cases. In case the user selects one item of one type show the entity name instead, e.g.

**Locked items \+ 1 item with unsaved changes:**

Message text:

*2 of 3 sales orders are currently locked by other users and cannot be deleted.* *Sales order 12345 has unsaved changes. Delete anyway?*

Buttons: *Delete \| Cancel*

**Locked items \+ 2 or more items with unsaved changes:**

Message text:

*2 of 4 sales orders are currently locked by other users and cannot be deleted.* *2 sales orders have unsaved changes.* *Do you still want to delete the sales orders with unsaved changes?*

Buttons: *Delete \| Cancel*

<a id="page-user-attempts-to-delete--1"></a>

#### User attempts to DELETE …

<a id="page--activedraft-items"></a>

#### … active/draft items

Type: Warning

Title: *Delete*

Message text:

*Delete the selected \[entities\]?*

Buttons: *Delete \| Cancel*

![Delete: Active items](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/global-patterns/object-handling/media_12422819ad32f4f96ab201f4cc29307098d0619f8.png?width=750&format=png&optimize=medium)

*Delete: Active items*

<a id="page--locked-items-and-activedraft-items"></a>

#### … locked items and active/draft items

Type: Warning

Title: *Delete*

Message text:

Short text:

*X of Y \[entities\] are currently locked by other users and cannot be deleted.*

*Do you still want to delete the remaining n \[entities\]?*

Long text:

Grouped list with entity information, e.g. ID and Description plus information who locks each item.

Buttons: *Delete \| Cancel*

![Delete: Locked and active/draft items](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/global-patterns/object-handling/media_1819de87245672252f5dacea836d375cf32b2553e.png?width=750&format=png&optimize=medium)

*Delete: Locked and active/draft items*

![Delete: Locked and active/draft items \- Details](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/global-patterns/object-handling/media_19dda8922dca19b14708b890da8034e371f829ea2.png?width=750&format=png&optimize=medium)

*Delete: Locked and active/draft items \- Details*

<a id="page--locked-items-and-items-with-unsaved-changes"></a>

#### … locked items and items with unsaved changes

Type: Warning

Title: *Delete*

Message text:

Short text:

*X of Y \[entities\] are currently locked by other users and cannot be deleted.*

*n \[entities\] have unsaved changes.*

*Do you still want to delete the \[entities\] with unsaved changes?*

Long text:

Grouped list with entity information, such as ID and description, as well as information on who is locking each item/ has unsaved changes.

Buttons: *Delete \| Cancel*

![Delete: Locked and unsaved changes](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/global-patterns/object-handling/media_191915953b638d7889f9b26c58ef2df328dd0caa5.png?width=750&format=png&optimize=medium)

*Delete: Locked and unsaved changes*

![Delete: Locked and unsaved changes \- Details](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/global-patterns/object-handling/media_1b1799676c887da2752d78e901b1b5e4fbe4dd949.png?width=750&format=png&optimize=medium)

*Delete: Locked and unsaved changes \- Details*

<a id="page--locked-unsaved-changes-and-active-draft-items"></a>

#### … locked, unsaved changes and active/ draft items

Type: Warning

Title: *Delete*

Message text:

Short text:

*X of Y \[entities\] are currently locked by other users and cannot be deleted.*

*Do you still want to delete the remaining n \[entities\]?*

*\[checkbox\] Also delete \[entities\] with unsaved changes*

Long text:

Grouped list with entity information, such as ID and description, as well as information on who is locking each item/ has unsaved changes.

Buttons: *Delete \| Cancel*

![Delete: Locked, unsaved changes and active/draft items](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/global-patterns/object-handling/media_1307f5be58242dc5babb5588e5886d19e0495bd2a.png?width=750&format=png&optimize=medium)

*Delete: Locked, unsaved changes and active/draft items*

![Delete: Locked, unsaved changes and active/draft items \- Details](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/global-patterns/object-handling/media_105e00f11c30aca68ccbfd5e70df59e697c45a818.png?width=750&format=png&optimize=medium)

*Delete: Locked, unsaved changes and active/draft items \- Details*

<a id="page--items-with-unsaved-changes"></a>

#### … items with unsaved changes

Type: Warning

Title: *Delete*

Message text:

Short text:

*Other users have edited the selected products without saving the changes.*

*Delete anyway?*

Long text:

Grouped list with entity information, such as ID and description, as well as information on who is locking each item/ has unsaved changes.

Buttons: *Delete \| Cancel*

![Delete: Items with unsaved changes by other users](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/global-patterns/object-handling/media_1b4290f49301cdd9bffd849cbbd9e80aae5354e6e.png?width=750&format=png&optimize=medium)

*Delete: Items with unsaved changes by other users*

![Delete: Items with unsaved changes by other users \- Details](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/global-patterns/object-handling/media_121cdf632121d61828e95a9226bdd2566a01ad48e.png?width=750&format=png&optimize=medium)

*Delete: Items with unsaved changes by other users \- Details*

<a id="page--items-with-unsaved-changes-and-active-draft-items"></a>

#### … items with unsaved changes and active/ draft items

Type: Warning

Title: *Delete*

Message text:

Short text:

*X of Y \[entities\] are currently locked by other users and cannot be deleted.*

*n \[entities\] have unsaved changes.*

*Do you still want to delete the \[entities\] with unsaved changes?*

Long text:

Grouped list with entity information, such as ID and description, as well as information on who is locking each item/ has unsaved changes.

Buttons: *Delete \| Cancel*

![Delete: Unsaved changes and active/draft items](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/global-patterns/object-handling/media_13fc385bd10fd8dd1652a40817c1f87c1bbdd6529.png?width=750&format=png&optimize=medium)

*Delete: Unsaved changes and active/draft items*

![Delete: Unsaved changes and active/draft items \- Details](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/global-patterns/object-handling/media_197bfcea0cc3cc94b569cbe7a8395453247b44d2f.png?width=750&format=png&optimize=medium)

*Delete: Unsaved changes and active/draft items \- Details*

**User attempts to UPDATE …**

The following section does not show any example pictures. Please refer to the section before for examples.

<a id="page--active-items"></a>

#### … active items

Type: Confirmation

Title: *\[action\]*

Message text:

*\[action\] the selected \[entities\]?*

Buttons: *\[action\] \| Cancel*

<a id="page--items-with-unsaved-changes-by-other-users-and-active-items"></a>

#### … items with unsaved changes by other users and active items

Type: Warning

Title: *Warning*

Message text:

Short text:

*Some of the \[entities\] you selected have been edited by other users, but not saved. These changes will be lost.*

*\[checkbox\] Also \[action\] \[entities\] with unsaved changes*

Long text:

Grouped list with entity information, such as ID and description, as well as information on who has unsaved changes.

Buttons: *\[action\] \| Cancel*

<a id="page--users-own-draft-and-locked-items"></a>

#### … user’s own draft and locked items

Type: Error

Title: *Error*

Message text:

Short text:

*The selected \[entities\] cannot be \[action\]. They are currently locked, or exist as draft versions.*

Long text:

*Grouped list with entity information, such as ID and description, as well as information on who is locking each item and user’s own draft.*

Button: *Close*

<a id="page--items-with-unsaved-changes-and-locked-items"></a>

#### … items with unsaved changes and locked items

Type: Warning

Title: *Warning*

Message text:

Short text:

*X of Y \[entities\] cannot be \[action\]. They are currently locked, or exist as draft versions.*

*Do you still want to \[action\] the remaining n \[entities\]?*

Long text:

Grouped list with entity information, such as ID and description, as well as information on who is locking each item.

Buttons: *\[action\] \| Cancel*

<a id="page--items-with-unsaved-changes-by-other-users-users-own-draft-and-locked-items"></a>

#### … items with unsaved changes by other users, user’s own draft and locked items

Type: Warning

Title: *Warning*

Message text:

Short text:

*X of Y \[entities\] cannot be \[action\]. They are currently locked, or exist as draft versions.*

*Do you still want to \[action\] the remaining n \[entities\]?*

*\[checkbox\] Also \[action\] \[entities\] with unsaved changes*

Long text:

*The following \[entities\] are currently locked by other users (n):*\
*\[entity\]*\
*Locked by: \[clickable user name\]*

*You have edited the following \[entities\] without saving the changes (n):\[entity\]*\
*Save your changes before \[action\] the \[entities\].*

*The following \[entities\] have been edited by other users, but not saved (n):\[entity\]*\
*Unsaved changes by: \[clickable user name\]*

Buttons: *\[action\] \| Cancel*

<a id="page-resources"></a>

## Resources

<a id="page-elements-and-controls-1"></a>

#### Elements and Controls

- [Dialog](../../../../ui-elements/dialog.md#page-top) (guidelines)
- [Messaging](../messaging/messaging.md#page-top) (guidelines)
- [Object Display Elements](../../../../ui-elements/object-display-elements.md#page-top) (guidelines)

<a id="page-implementation-1"></a>

#### Implementation

- [Object Marker](https://sapui5nightly.int.sap.eu2.hana.ondemand.com/#/entity/sap.m.ObjectMarker) (SAPUI5 samples)

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/foundations/best-practices/global-patterns/object-handling/draft-handling": {"": "page-top", "draft-handling": "page-top", "intro": "page-intro", "responsiveness": "page-responsiveness", "types": "page-types", "draft-types": "page-draft-types", "types-1": "page-types-1", "draft-types-1": "page-draft-types-1", "editing-status": "page-editing-status", "behavior-and-interaction": "page-behavior-and-interaction", "create-and-edit": "page-create-and-edit", "create-flow": "page-create-flow", "edit-flow": "page-edit-flow", "draftsaved-version-switch": "page-draftsaved-version-switch", "select-multiple-items--list-in-a-list-detail-layout": "page-select-multiple-items--list-in-a-list-detail-layout", "resume-editing": "page-resume-editing", "save": "page-save", "save-action--outdated-draft": "page-save-action--outdated-draft", "discard-draft": "page-discard-draft", "discard-popover": "page-discard-popover", "create-draft": "page-create-draft", "edit-draft": "page-edit-draft", "guidelines": "page-guidelines", "when-to-show-which-editing-status": "page-when-to-show-which-editing-status", "scenario-1": "page-scenario-1", "scenario-2": "page-scenario-2", "how-to-display-the-editing-status": "page-how-to-display-the-editing-status", "controls-that-display-the-editing-status": "page-controls-that-display-the-editing-status", "object-list-item-object-header-and-object-page-header": "page-object-list-item-object-header-and-object-page-header", "tables": "page-tables", "upload-set": "page-upload-set", "editing-status-popovers": "page-editing-status-popovers", "emtriggerem": "page-emtriggerem", "types-2": "page-types-2", "which-information-is-shown": "page-which-information-is-shown", "bookmarking-and-deep-linking": "page-bookmarking-and-deep-linking", "bookmarking-an-entity-in-active-status": "page-bookmarking-an-entity-in-active-status", "bookmarking-a-draft": "page-bookmarking-a-draft", "deep-linking": "page-deep-linking", "sorting-filtering-and-grouping": "page-sorting-filtering-and-grouping", "sorting": "page-sorting", "filtering": "page-filtering", "grouping": "page-grouping", "actions-and-messaging": "page-actions-and-messaging", "message-handling": "page-message-handling", "decision-dialog": "page-decision-dialog", "message-patterns--actions-for-a-single-item": "page-message-patterns--actions-for-a-single-item", "user-attempts-to-delete-": "page-user-attempts-to-delete-", "-own-draftactive-item": "page--own-draftactive-item", "-a-locked-item": "page--a-locked-item", "-an-item-with-unsaved-changes-by-another-user": "page--an-item-with-unsaved-changes-by-another-user", "user-attempts-to-edit-": "page-user-attempts-to-edit-", "-an-item-with-unsaved-changes-by-another-user-1": "page--an-item-with-unsaved-changes-by-another-user-1", "-a-locked-item-1": "page--a-locked-item-1", "user-attempts-to-update-": "page-user-attempts-to-update-", "-own-draft": "page--own-draft", "-a-locked-item-2": "page--a-locked-item-2", "-an-item-with-unsaved-changes-by-another-user-2": "page--an-item-with-unsaved-changes-by-another-user-2", "message-patterns--actions-for-multiple-items": "page-message-patterns--actions-for-multiple-items", "user-attempts-to-delete--1": "page-user-attempts-to-delete--1", "-activedraft-items": "page--activedraft-items", "-locked-items-and-activedraft-items": "page--locked-items-and-activedraft-items", "-locked-items-and-items-with-unsaved-changes": "page--locked-items-and-items-with-unsaved-changes", "-locked-unsaved-changes-and-active-draft-items": "page--locked-unsaved-changes-and-active-draft-items", "-items-with-unsaved-changes": "page--items-with-unsaved-changes", "-items-with-unsaved-changes-and-active-draft-items": "page--items-with-unsaved-changes-and-active-draft-items", "-active-items": "page--active-items", "-items-with-unsaved-changes-by-other-users-and-active-items": "page--items-with-unsaved-changes-by-other-users-and-active-items", "-users-own-draft-and-locked-items": "page--users-own-draft-and-locked-items", "-items-with-unsaved-changes-and-locked-items": "page--items-with-unsaved-changes-and-locked-items", "-items-with-unsaved-changes-by-other-users-users-own-draft-and-locked-items": "page--items-with-unsaved-changes-by-other-users-users-own-draft-and-locked-items", "resources": "page-resources", "elements-and-controls-1": "page-elements-and-controls-1", "implementation-1": "page-implementation-1"}} -->
