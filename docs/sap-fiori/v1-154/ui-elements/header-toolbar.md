# Header Toolbar

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/header-toolbar)

The header toolbar always appears in the header of the page.

<a id="page-sapmtoolbar"></a>

#### sap.m.Toolbar

<a id="tab-usage"></a>

[Sumber Usage](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/header-toolbar/usage)

<a id="usage-intro"></a>

## Intro

The header toolbar always appears in the header of the page. One main advantage of the header bar is that this bar is always visible and will not scroll away. It contains actions that are relevant for the entire page.

Our general guideline is to use only icon buttons **or** text buttons. Icon and text should not be combined into one button. Buttons are always right-aligned.

Buttons are sorted from frequently-used to seldom-used. This ensures that the most important buttons go into the overflow last.

<a id="usage-usage"></a>

## Usage

<a id="usage-use-the-header-toolbar-if"></a>

### Use the header toolbar if:

- Your page contains several controls, and the actions are valid for the entire page.

<a id="usage-do-not-use-the-header-toolbar-if"></a>

### Do not use the header toolbar if:

- You have closing or finalizing actions for the whole page. Place them in the footer toolbar instead.
- You have actions that belong to a specific UI element. Place them as close as possible to the corresponding object (for example, in a table or chart toolbar).

<a id="usage-responsiveness"></a>

## Responsiveness

To enable responsiveness, use the OverflowToolbar control. For more information, see the corresponding section in the [Toolbar Overview](toolbar-overview.md#page-top) article.

The height of the toolbar changes on desktops (compact mode), tablets, and smartphones (cozy mode). For more information about cozy and compact modes, see [Content Density](../foundations/visual/cozy-compact.md#page-top).

![Header toolbar – Size S](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/header-toolbar/media_16211bc4d4ad8145a4c8bbb2e6676c81d00b3112a.png?width=750&format=png&optimize=medium)

*Header toolbar – Size S*

![Header toolbar – Size M](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/header-toolbar/media_1e10644ddd1e286218fe861a88a6824771978fa1b.png?width=750&format=png&optimize=medium)

*Header toolbar – Size M*

![Header toolbar – Size XL](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/header-toolbar/media_1637134ad1db52a3dbda6ee707f4dad189a8b8cfa.png?width=750&format=png&optimize=medium)

*Header toolbar – Size XL*

<a id="usage-components"></a>

## Components

The header toolbar can contain the following components:

- App-specific business actions
- Generic actions

The following actions count as **generic**:

- Flag and Favorite
- Share menu
- Overflow
- Paging

<a id="usage-behavior-and-interaction"></a>

## Behavior and Interaction

<a id="usage-business-actions"></a>

### Business Actions

If needed, the app team can define their own actions for the app. In this case, the text buttons should contain a short, unambiguous text that explains what action the button performs. A button text is usually a single-word verb (for example, *Synchronize)*. Note that translated UIs may increase the length of the text string.

<a id="usage-text-vs-icon-buttons"></a>

#### Text vs. Icon Buttons

Use text-only buttons for all business actions (such as *Edit* and *Create*).\
Use icon buttons only for generic actions (such as :icon-action for *Share*). For icons, always provide a suitable text label as a tooltip.

![Business action with icon button in header toolbar](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/header-toolbar/media_1e435c89c39d09f91fdc5d6320d4a5e8732ddb66f.png?width=750&format=png&optimize=medium)

*Business action with icon button in header toolbar*

![Actions in the header toolbar](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/header-toolbar/media_1fa8fd37205a78d3e3e875e729042fb1666e661bf.png?width=750&format=png&optimize=medium)

*Actions in the header toolbar*

<a id="usage-edit-and-delete-1"></a>

### Edit and Delete (1)

If you want to perform a global edit action, use the *Edit* button.

If you want to perform a global delete action, use the *Delete* button.

<a id="usage-add--create-2"></a>

### Add / Create (2)

Place the *Add* or *Create* (item or row) action as close to the content as possible.

If the *Add* or *Create* action is a main function, don’t move the action into the overflow.

For more information on when to use *add* or *create, see [UI Text Guidelines](../foundations/writing-and-wording/ux-writing/ui-text-guidelines-for-sap-fiori.md#page-creating-an-object-or-item).*

<a id="usage-favorite-and-flag-generic-3"></a>

### Favorite and Flag (Generic) (3)

Users can mark objects as a favorite or flag objects for quick subsequent retrieval. The user does this by clicking the relevant generic *Favorite* or *Flag* button in the header toolbar. For more information, see [Flag and Favorite](flag-and-favorite.md#page-top).

<a id="usage-share-generic-4"></a>

### Share (Generic) (4)

The *Share* menu allows users to work with content outside the app they are currently using. It can include a variety of actions. All the buttons contain either text only or a combination of an icon and text. The following actions can be used and complemented by each app:

- *Send Email* (icon: email :icon-email)
- *Discuss in SAP Jam* (icon: discussion-2 :icon-discussion-2)
- *Share in SAP Jam* (icon: share-2 :icon-share-2)
- *Send Message* (icon: post :icon-post)
- *Save as Tile* (icon: add favorite :icon-add-favorite)
- *Print* (icon: print :icon-print)
- *Export as Excel* (icon: Excel attachment :icon-excel-attachment)
- *Export as PDF* (icon: pdf attachment :icon-pdf-attachment)
- *Export As…*
- *Open In…*

If you expect the user to use the *Open In…* functionality frequently, place it directly in the header toolbar.

The *Share* action can appear on the full screen or the details screen, and is never moved into the overflow menu. It is always right-aligned. The overflow starts to the right side of the *Share* icon.

![Possible actions in the 'Share' menu](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/header-toolbar/media_153a432d94d013f6bac3e6630d76d216f77e2b48f.png?width=750&format=png&optimize=medium)

*Possible actions in the 'Share' menu*

![Open share popover in header toolbar](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/header-toolbar/media_1faaca562a310707f185da401266424934fc6da5e.png?width=750&format=png&optimize=medium)

*Open share popover in header toolbar*

<a id="usage-overflow-generic-5"></a>

### Overflow (Generic) (5)

If apps use the overflow toolbar, the overflow is generated automatically. The overflow is activated if there is not enough space for all the actions on the toolbar, or if some actions are considered less important than others. In this case, the app team decides that only certain actions appear in the overflow.

The app team also decides whether some actions are so important that they should never move into the overflow.

The “**…**” (*overflow*) button can be used to toggle the overflow menu on and off.

The user clicks the overflow button to open a popover. In this action sheet, all icon buttons are labeled with text and the user can overflow the following controls:

- sap.m.[SegmentedButton](button.md#page-top) – when in the overflow, the segmented button is in select mode and looks like a select button, although it is technically still a segmented button
- sap.m.[Select](select.md#page-top) – when in the overflow, it is always in default mode to take advantage of the extra space, even if it was set to icon-only mode in the toolbar
- sap.m.[ToggleButton](button.md#page-top)
- sap.m.[Checkbox](checkbox.md#page-top)
- sap.m.[Input](input-field.md#page-top)
- sap.m.[SearchField](search.md#page-top)
- sap.m.[ComboBox](combo-box.md#page-top)
- sap.m.[DateTimeInput](https://www.sap.com/internal/fiori-design-web/date-time-input/)

Split-screen layouts have their own overflow menus.

All buttons go into the overflow from right to left. This ensures that the most important buttons are the last to be moved into the overflow menu.

![Header toolbar with open overflow](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/header-toolbar/media_1dec6a02284c336f70dcf4f8af3d4fa28fb238dc0.png?width=750&format=png&optimize=medium)

*Header toolbar with open overflow*

<a id="usage-paging-layout"></a>

### Paging (Layout)

Use the paging buttons if you want to navigate to the previous or next object.

Use the following tooltip labels:

- Icon: Up arrow\
  Tooltip label: *Previous \[Object\]*\
  Example: *Previous Purchase Order Item*
- Icon: Down arrow\
  Tooltip label: *Next \[Object\]*\
  Example: *Next Purchase Order Item*

To avoid translation issues, never use “Next” and “Previous” as standalone labels. Always state the object you are navigating to.

If you are using the *Share* button, place paging buttons to the right of the *Share* button.

![Paging buttons in header toolbar](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/header-toolbar/media_16fc2b8ab0b4091add0fbb1b51e2239ae3b50d022.png?width=750&format=png&optimize=medium)

*Paging buttons in header toolbar*

<a id="usage-styles"></a>

## Styles

- Use button styles only if they help the user, and not for decoration.
- Use them for primary actions, such as *Edit* and *Create*.
- Use a positive/negative style (property: type \= accept or reject) **or** an emphasized style (property: type \= emphasized).
- Use only one emphasized button per toolbar and never mix emphasized and semantic buttons.\
  Exception 1: Messaging button appears\
  Exception 2: Object has been flagged or marked as a favorite

For more information, see [Button](button.md#page-top).

<a id="usage-guidelines"></a>

## Guidelines

For more information, see the *Guidelines* section in the [toolbar overview](toolbar-overview.md#usage-guidelines) article.

<a id="usage-resources"></a>

## Resources

<a id="usage-elements-and-controls-1"></a>

#### Elements and Controls

- [Button](button.md#page-top) (guidelines)
- [Action Placement](../foundations/best-practices/global-patterns/action-placement.md#page-top) (guidelines)
- [Action Sheet](action-sheet.md#page-top) (guidelines)
- [Flag and Favorite](flag-and-favorite.md#page-top) (guidelines)

<a id="usage-implementation-1"></a>

#### Implementation

- [Overflow Toolbar](https://ui5.sap.com/#/sample/sap.m.sample.OverflowToolbarSimple) (SAPUI5 samples)
- [Footer Toolbar](https://ui5.sap.com/#/api/sap.m.Toolbar) (SAPUI5 API reference)
- [Action Sheet](https://ui5.sap.com/#/api/sap.m.ActionSheet) (SAPUI5 API reference)

<!-- SAP Fiori tabs: /design-system/fiori-design-web/v1-154/ui-elements/header-toolbar/usage -->

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/ui-elements/header-toolbar": {"": "page-top", "header-toolbar": "page-top", "sapmtoolbar": "page-sapmtoolbar", "usage": "tab-usage", "intro": "usage-intro", "use-the-header-toolbar-if": "usage-use-the-header-toolbar-if", "do-not-use-the-header-toolbar-if": "usage-do-not-use-the-header-toolbar-if", "responsiveness": "usage-responsiveness", "components": "usage-components", "behavior-and-interaction": "usage-behavior-and-interaction", "business-actions": "usage-business-actions", "text-vs-icon-buttons": "usage-text-vs-icon-buttons", "edit-and-delete-1": "usage-edit-and-delete-1", "add--create-2": "usage-add--create-2", "favorite-and-flag-generic-3": "usage-favorite-and-flag-generic-3", "share-generic-4": "usage-share-generic-4", "overflow-generic-5": "usage-overflow-generic-5", "paging-layout": "usage-paging-layout", "styles": "usage-styles", "guidelines": "usage-guidelines", "resources": "usage-resources", "elements-and-controls-1": "usage-elements-and-controls-1", "implementation-1": "usage-implementation-1"}, "/design-system/fiori-design-web/v1-154/ui-elements/header-toolbar/usage": {"": "tab-usage", "intro": "usage-intro", "usage": "usage-usage", "use-the-header-toolbar-if": "usage-use-the-header-toolbar-if", "do-not-use-the-header-toolbar-if": "usage-do-not-use-the-header-toolbar-if", "responsiveness": "usage-responsiveness", "components": "usage-components", "behavior-and-interaction": "usage-behavior-and-interaction", "business-actions": "usage-business-actions", "text-vs-icon-buttons": "usage-text-vs-icon-buttons", "edit-and-delete-1": "usage-edit-and-delete-1", "add--create-2": "usage-add--create-2", "favorite-and-flag-generic-3": "usage-favorite-and-flag-generic-3", "share-generic-4": "usage-share-generic-4", "overflow-generic-5": "usage-overflow-generic-5", "paging-layout": "usage-paging-layout", "styles": "usage-styles", "guidelines": "usage-guidelines", "resources": "usage-resources", "elements-and-controls-1": "usage-elements-and-controls-1", "implementation-1": "usage-implementation-1"}} -->
