# Integration of Classic SAP UIs (SAP Fiori Elements List Report)

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/discover/frameworks/sap-fiori-elements/list-report/integration-of-classic-sap-uis-sap-fiori-elements-list-report)

<a id="page-intro"></a>

## Intro

This article describes how to navigate to create, display, and edit screens from a list report when you need to integrate classic UIs for some or all of these actions.

<a id="page-sap-fiori-apps-vs-classic-uis"></a>

### SAP Fiori apps vs. Classic UIs

In addition to SAP Fiori, SAP S/4HANA uses other UI technologies, such as SAP Web GUI and WebDynpro, which were available prior to SAP Fiori. We refer to these technologies as classic UIs.

In many cases, an SAP Fiori app and a classic UI are available. They are often used in parallel to create, edit, or display objects. The SAP Fiori app can differ from the classic UI in two ways:

- The SAP Fiori app covers parts of the broader scope of the classic UI. This can be due to strategic decisions to exclude edge cases or because the full scope isn’t yet covered.
- The SAP Fiori app offers additional functions not available in the classic UI.

<a id="page-navigation-to-classic-uis"></a>

### Navigation to Classic UIs

Classic UIs for create, edit, and display actions were not part of the standard SAP Fiori [navigation flow](../../../../foundations/best-practices/global-patterns/navigation/navigation.md#page-top) from the SAP Fiori elements list report. This means that each classic UI needed a tile on the launchpad.

Now, the list report supports direct navigation to the classic UIs, thus supporting the standard navigation from a list report to business objects. Tiles on the launchpad are not necessarily needed. See the [example](integration-of-classic-sap-uis-sap-fiori-elements-list-report.md#page-example).

**Technical Background**

Classic UIs for displaying and editing objects start with a selection screen that requires the ID of the object. After entering the ID, the user navigates to the display or edit screens.

The SAP Fiori elements list report skips the entry screen and navigates directly to the classic UI. Changes carried out in the classic edit UI are reflected in the list report. Objects created using the classic create UI are also reflected in the list report.

<a id="page-when-to-use"></a>

## When to Use

Use the list report as the entry point for:

- Searching, filtering, and navigating to objects in classic UIs to edit and display them
- Creating objects using a classic UI

<a id="page-components"></a>

## Components

In the list report, you can offer navigation to classic UIs via the table toolbar or within a line item. If users need to access both the SAP Fiori and classic UIs for the same task, you can offer both side by side. This section outlines which UI elements to use.

guideline

If your SAP Fiori apps and the corresponding classic UIs cover the same features, just offer navigation to the SAP Fiori apps.

![List report – UI elements](https://www.sap.com/design-system/fiori-design-web/v1-154/discover/frameworks/sap-fiori-elements/list-report/media_137a3107e4949629e0dbac7627abd70d05f747730.png?width=750&format=png&optimize=medium)

*List report – UI elements*

1. **Table toolbar**\
   For the create action, you can choose either a simple or a split menu button:

   1. [Simple button](../../../../ui-elements/button.md#page-top)\
      Use it if you want to offer direct access to the create app.
   2. [Split menu button](../../../../ui-elements/button.md)\
      Use it if both an SAP Fiori app and a classic UI are available for the create action.
2. **Line item**\
   For display and edit, you have the following options:

   1. Navigation :icon-navigation-right-arrow : Use it to navigate directly to the object in display mode.
   2. Edit :icon-edit : Use it to navigate directly to the object in edit mode.
   3. [Smart link](../../../../ui-elements/smart-link.md#page-top)\
      Use it to show all edit and display navigation options.

warning

Currently, you can show either the edit icon :icon-edit**or** the navigation icon :icon-navigation-right-arrow per line item. The default is the navigation icon :icon-navigation-right-arrow.\
Showing both the edit and navigation icons is not yet possible.

guideline

**Table toolbar:**

Offer a button (simple button or split menu) only for creating an object. For editing and displaying an object, use the line item UI elements. In a split menu button, show the SAP Fiori app first. Keep in mind that the [menu button](../../../../ui-elements/button.md) always shows the last action selected by the user.

**Line item:**

- Since you can only choose either the edit icon :icon-edit or the navigation icon :icon-navigation-right-arrow, show the one most relevant for your use case.
- Offer all navigation options in the [smart link](../../../../ui-elements/smart-link.md#page-top).
- In the smart link, structure the entries in a meaningful way and show the most important first. If an SAP Fiori app and a classic UI are available for the same task, show the SAP Fiori app first, followed by the classic UI.

**Naming:**

- Whenever you need to offer both the SAP Fiori app and the classic UI in a UI element, add the transaction code for the classic UI in parentheses: \<action (transaction code)\>.\
  Otherwise, apply the guidance for [Word Choice](../../../../foundations/writing-and-wording/ux-writing/ui-text-guidelines-for-sap-fiori.md#page-word-choice).
- In a [split menu button](../../../../ui-elements/button.md), show *Create* on the button and the object type (such as *Purchase Order*) only in the menu list.

<a id="page-navigation-flows"></a>

## Navigation Flows

The navigation flows depend on the mix of SAP Fiori apps and classic UIs that you need to open from your list report. This section outlines the typical navigation flows for three use cases:

- **[Classic UIs only](integration-of-classic-sap-uis-sap-fiori-elements-list-report.md#page-classic-uis-only)**\
  Classic UIs are used for all actions (create, display, edit)
- **[Mainly SAP Fiori apps](integration-of-classic-sap-uis-sap-fiori-elements-list-report.md#page-mainly-sap-fiori-apps)** (\~80% SAP Fiori apps)\
  For most create, edit, and display tasks, SAP Fiori apps are available and cover the most essential features. The corresponding classic UIs offer features not yet implemented in the SAP Fiori app. For a few tasks, only classic UIs are available.
- **[Mainly classic UIs](integration-of-classic-sap-uis-sap-fiori-elements-list-report.md#page-mainly-classic-uis)** (\~20% SAP Fiori apps)\
  For create, edit, and display tasks, classic UIs are available. SAP Fiori apps are either not available or do not offer all features of the corresponding classic UI.

<a id="page-classic-uis-only"></a>

### Classic UIs Only

Use the list report as the entry point for navigating to the classic UIs.

<a id="page-create-edit-delete--classic-uis-only"></a>

#### Create, Edit, Delete – Classic UIs Only

![Create, display, edit – navigation to classic UIs only](https://www.sap.com/design-system/fiori-design-web/v1-154/discover/frameworks/sap-fiori-elements/list-report/media_117e0430126fae7dc30816b90c51b1052c567a3c9.png?width=750&format=png&optimize=medium)

*Create, display, edit – navigation to classic UIs only*

In the list report, the user chooses:

1. ***Create*** **button**\
   The classic create UI opens. On the create page, the main navigation options are:

   - Finalizing action *Create*: Saves the object and goes back to the list report.
   - *Exit* action: Exits the create UI and navigates to the list report.
   - *Cancel* action: Discards any entries and goes back to the list report.
2. **Navigation**:icon-navigation-right-arrow\
   The classic display UI opens. On the display page, the main navigation options are:

   - Shell bar back icon :icon-nav-back : Goes back to previous page (list report).
   - *Edit* action: Switches to the classic edit UI.
3. **Edit** :icon-edit The classic edit UI opens. On the edit page, the main navigation options are:

   - Finalizing action *Save*: Saves the object and goes back to the list report.
   - Shell bar back icon :icon-nav-back : Goes back to previous page (list report).
   - *Exit* action: Exits the edit UI and navigates to the list report
   - *Display* action: Switches to classic display UI.
   - *Cancel* action: Discards any entries and goes back to the list report.

<a id="page-mainly-sap-fiori-apps"></a>

### Mainly SAP Fiori Apps

This section outlines the flows for the following scenario:

- For creating a purchase order, both an SAP Fiori app (most essential features) and a classic UI (all features) are available. Depending on their needs, users can decide where to create the purchase order. See [Create \- Classic UI Only](integration-of-classic-sap-uis-sap-fiori-elements-list-report.md#page-create--classic-ui-only).
- For displaying and editing a purchase order, both an SAP Fiori app (most essential features) and a classic UI (all features) are available. The default navigation points to the SAP Fiori app. However, the [smart link](../../../../ui-elements/smart-link.md#page-top) also allows users to navigate to the classic edit and display UIs. See [Display – SAP Fiori App (Default) and Classic UI](integration-of-classic-sap-uis-sap-fiori-elements-list-report.md#page-display--sap-fiori-app-default-and-classic-ui) and [Edit – Classic UI Only](integration-of-classic-sap-uis-sap-fiori-elements-list-report.md#page-edit--classic-ui-only).

<a id="page-create--sap-fiori-app-and-classic-ui"></a>

#### Create – SAP Fiori app and Classic UI

![Create – navigation to SAP Fiori app or classic UI via split menu button](https://www.sap.com/design-system/fiori-design-web/v1-154/discover/frameworks/sap-fiori-elements/list-report/media_1356cc5368615d698449ab8bd433d44eb8907be70.png?width=750&format=png&optimize=medium)

*Create – navigation to SAP Fiori app or classic UI via split menu button*

In the list report, the user chooses from the split menu button ***Create***:

1. ***Purchase Order***\
   The SAP Fiori create app opens. The main navigation options are:

   - Finalizing action *Create*: Saves the object and goes back to the list report.
   - Shell bar back icon :icon-nav-back : Goes back to previous page (list report).
   - *Cancel* action: Discards any entries and goes back to the list report.
2. ***Purchase Order (ME21N)***\
   The classic create UI opens. The main navigation options are:

   - Finalizing action (*Create* in the example): Saves the object and goes back to the list report.
   - *Exit* action: Exits the create app and navigates to the list report.
   - *Cancel* action: Discards any entries and goes back to the list report.

<a id="page-display-edit--sap-fiori-app-default-and-classic-uis"></a>

#### Display, Edit – SAP Fiori App (Default) and Classic UIs

![Display, edit – navigation to SAP Fiori app or classic UIs](https://www.sap.com/design-system/fiori-design-web/v1-154/discover/frameworks/sap-fiori-elements/list-report/media_11496108e82f67ec48ac519184da333b28a498b0d.png?width=750&format=png&optimize=medium)

*Display, edit – navigation to SAP Fiori app or classic UIs*

In the list report, the user chooses:

1. **Navigation** :icon-navigation-right-arrow The SAP Fiori display app opens. On the display page, the main navigation options are:

   - Shell bar back icon :icon-nav-back : Goes back to previous page (list report).
   - *Edit* action: Switches to SAP Fiori edit app.
2. **Edit**:icon-edit\
   The SAP Fiori edit app opens. On the edit page, the main navigation options are:

   - Finalizing action *Save*: Saves the object and goes back to the list report.
   - Shell bar back icon :icon-nav-back : Goes back to previous page (list report).
   - *Cancel* action. Discards any entries and goes back to the list report.
3. **[Smart Link](../../../../ui-elements/smart-link.md#page-top)**\
   Both SAP Fiori and classic display and edit apps are available.

<a id="page-mainly-classic-uis"></a>

### Mainly Classic UIs

This section outlines the flows for the following scenario:

- For creating a purchase order, only a classic UI is available.
- For displaying a purchase order, both an SAP Fiori app (most essential features) and a classic UI (all features) are available. In this case, the SAP Fiori app is used.
- For editing a purchase order, only a classic UI is available.

<a id="page-create--classic-ui-only"></a>

#### Create – Classic UI Only

![Create – navigation to classic UI only](https://www.sap.com/design-system/fiori-design-web/v1-154/discover/frameworks/sap-fiori-elements/list-report/media_123c3e37a5001dcc3deb3d13526a5e5d601390f56.png?width=750&format=png&optimize=medium)

*Create – navigation to classic UI only*

In the list report, the user chooses ***Create*** (1).

The classic create UI is opened. On the create page, the main navigation options are:

- Finalizing action (*Create* in the example): Saves the object and goes back to the list report.
- *Exit* action: Exits the create app and navigates to the list report.
- *Cancel* action. Discards any entries and goes back to the list report.

<a id="page-display--sap-fiori-app-default-and-classic-ui"></a>

#### Display – SAP Fiori App (Default) and Classic UI

![Display – navigation to SAP Fiori app or classic UI](https://www.sap.com/design-system/fiori-design-web/v1-154/discover/frameworks/sap-fiori-elements/list-report/media_1cb220c45c692082c2d0b3fe1839b6338aa898f53.png?width=750&format=png&optimize=medium)

*Display – navigation to SAP Fiori app or classic UI*

In the list report, the user chooses the **navigation icon** :icon-navigation-right-arrow(2).

The SAP Fiori display app opens. On the display page, the main navigation options are:

- *Edit* action: Switches to the classic edit UI.
- Shell bar back icon :icon-nav-back : Goes back to previous page (list report).

The user can navigate to the classic display UI using the [smart link](../../../../ui-elements/smart-link.md#page-top).

<a id="page-edit--classic-ui-only"></a>

#### Edit – Classic UI Only

![Edit – navigation to classic UI only](https://www.sap.com/design-system/fiori-design-web/v1-154/discover/frameworks/sap-fiori-elements/list-report/media_1c6dbaff450a4df6c7a9cf8662b488bbd30707544.png?width=750&format=png&optimize=medium)

*Edit – navigation to classic UI only*

In the list report, the user chooses the **edit icon** :icon-edit(3).

The classic edit UI opens. On the edit page, the main navigation options are:

- Finalizing action (*Save* in the example): Saves the object and goes back to the list report.
- Shell bar back icon :icon-nav-back : Goes back to previous page (list report).
- *Exit* action: Exits the edit UI and navigates to the list report.
- *Display* action: Switches to the SAP Fiori display app.
- *Cancel* action: Discards any entries and goes back to the list report.

<a id="page-example"></a>

## Example

**Before**: In *Purchasing*, the user navigates to the classic UIs to create, edit, and display purchase orders using tiles on the launchpad.

![Launchpad](https://www.sap.com/design-system/fiori-design-web/v1-154/discover/frameworks/sap-fiori-elements/list-report/media_1c794f61aabbe48d4179e378b63a3d610803a8eb1.png?width=750&format=png&optimize=medium)

*Launchpad*

**Now**: The user navigates to the classic UIs via the *Manage Purchase Orders* list report.

![Launchpad and list report](https://www.sap.com/design-system/fiori-design-web/v1-154/discover/frameworks/sap-fiori-elements/list-report/media_19b0672c628dc4349d65b2dadfb94ff83f4b84aa4.png?width=750&format=png&optimize=medium)

*Launchpad and list report*

From the list report, the user can:

1. Create a purchase order.\
   The split menu button enables navigation to both the SAP Fiori app and the classic UI (ME21N).
2. Edit a purchase order (classic UI ME22).
3. Display a purchase order (classic UI ME23N).

<a id="page-top-tips"></a>

## Top Tips

- If your SAP Fiori apps and the corresponding classic UIs cover the same features, just offer the SAP Fiori apps within your navigation.
- Collect all SAP Fiori and classic UIs for create, edit, and display actions and define a navigation flow, starting from the list report.\
  Use the [example flows](integration-of-classic-sap-uis-sap-fiori-elements-list-report.md#page-navigation-flows) as a reference.
- For navigating from the list report:

  - For create, use a button.
  - For edit and display, use the line item edit :icon-edit and navigation :icon-navigation-right-arrow icons and a [smart link](../../../../ui-elements/smart-link.md#page-top).
- If you need to offer both an SAP Fiori app and a classic UI via the create button or a smart link:

  - Place the SAP Fiori app first and the classic UI below.
  - Add the transaction code for classic UIs in parentheses:\
    \<action (transaction code)\>
  - In the split menu button, show *Create* on the button and the object type (such as *Purchase Order*) in the menu list.
  - In the smart link, show all edit and display apps and UIs.

<a id="page-related-links"></a>

## Related Links

<a id="page-elements-and-controls-1"></a>

#### Elements and Controls

- [Managing Objects](../../../../foundations/best-practices/global-patterns/object-handling/manage-objects.md#page-top) (guidelines)

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/discover/frameworks/sap-fiori-elements/list-report/integration-of-classic-sap-uis-sap-fiori-elements-list-report": {"": "page-top", "integration-of-classic-sap-uis-sap-fiori-elements-list-report": "page-top", "intro": "page-intro", "sap-fiori-apps-vs-classic-uis": "page-sap-fiori-apps-vs-classic-uis", "navigation-to-classic-uis": "page-navigation-to-classic-uis", "when-to-use": "page-when-to-use", "components": "page-components", "navigation-flows": "page-navigation-flows", "classic-uis-only": "page-classic-uis-only", "create-edit-delete--classic-uis-only": "page-create-edit-delete--classic-uis-only", "mainly-sap-fiori-apps": "page-mainly-sap-fiori-apps", "create--sap-fiori-app-and-classic-ui": "page-create--sap-fiori-app-and-classic-ui", "display-edit--sap-fiori-app-default-and-classic-uis": "page-display-edit--sap-fiori-app-default-and-classic-uis", "mainly-classic-uis": "page-mainly-classic-uis", "create--classic-ui-only": "page-create--classic-ui-only", "display--sap-fiori-app-default-and-classic-ui": "page-display--sap-fiori-app-default-and-classic-ui", "edit--classic-ui-only": "page-edit--classic-ui-only", "example": "page-example", "top-tips": "page-top-tips", "related-links": "page-related-links", "elements-and-controls-1": "page-elements-and-controls-1"}} -->
