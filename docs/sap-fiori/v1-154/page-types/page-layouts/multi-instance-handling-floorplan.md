# Multi-Instance Layout

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/page-layouts/multi-instance-handling-floorplan)

The multi-instance layout lets users view and edit multiple objects on one page, with each object displayed in a separate tab.

<a id="tab-usage"></a>

[Sumber Usage](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/page-layouts/multi-instance-handling-floorplan/usage)

<a id="usage-intro"></a>

## Intro

The multi-instance layout allows the user to display and edit multiple objects within one page.\
Beforehand, the user selects the objects from another page, usually a list report or a table. Each object then appears on a separate tab.\
As a result, the user can work on several objects simultaneously and switch between them easily.

![1\. Select items in a list report](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/page-layouts/multi-instance-handling-floorplan/media_160f9aa8b157b53358b5ba41370d30d02d39fdeb3.png?width=750&format=png&optimize=medium)

*1\. Select items in a list report*

![2\. New page with several editable tabs](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/page-layouts/multi-instance-handling-floorplan/media_193b33fffbb885a4734bd035512755f6f505fdf18.png?width=750&format=png&optimize=medium)

*2\. New page with several editable tabs*

![3\. Tab in edit mode](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/page-layouts/multi-instance-handling-floorplan/media_1a65ee0e99a487306e7dfbebc1ae4d5be7d77aeff.png?width=750&format=png&optimize=medium)

*3\. Tab in edit mode*

information

The multi-instance layout must be implemented by the app team.

<a id="usage-usage"></a>

## Usage

**Use** the multi-instance layout if users need to open and edit multiple objects simultaneously.

**Do not use** this layout if your users need a side-by-side display on the same page. Use the [comparison pattern](../../ui-elements/comparison-pattern.md#page-top) instead.

<a id="usage-components"></a>

## Components

The multi-instance layout uses a [tab container](https://sapui5nightly.int.sap.eu2.hana.ondemand.com/#/entity/sap.m.TabContainer).

The content of each tab is managed using an embedded [object page floorplan](../floorplans/object-page.md#page-top).

![Components of the multi-instance layout](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/page-layouts/multi-instance-handling-floorplan/media_1cea3e8f419a0c48195a2a54e8f2c02cbfc621c58.png?width=750&format=png&optimize=medium)

*Components of the multi-instance layout*

The tab container holds:

1. Opened [tabs](multi-instance-handling-floorplan.md#usage-tabs)
2. [Scroll buttons and overview list](multi-instance-handling-floorplan.md#usage-scroll-buttons-and-overview-list) (if not all tabs can be shown on the screen)
3. A [*Create* button](multi-instance-handling-floorplan.md#usage-create-button) (optional)

<a id="usage-tabs"></a>

### Tabs

Each tab represents one object. One tab is always active, while the others are inactive.

The tab contains a title and a *Close* button:

- **Title**\
  ID or name of the object. If the title text exceeds 25 characters, it is truncated.\
  An asterisk next to the tab title indicates that the object was changed but not saved.\
  Guideline: Use the same title as in the object page.
- ***Close button*** (:icon-decline )\
  The *Close* button is shown on all tabs.\
  Guideline: If the user closes a tab without saving first, display a warning. See [Handling Unsaved Changes](multi-instance-handling-floorplan.md#usage-handling-unsaved-changes).

<a id="usage-scroll-buttons-and-overview-list"></a>

### Scroll Buttons and Overview List

The tab container has an overflow mechanism for cases where there are too many tabs to display on the screen:

- Horizontal scroll buttons ( :icon-slim-arrow-left and :icon-slim-arrow-right) can be used to scroll back and forth through the tabs.
- An overflow menu lists all the tabs, including the hidden tabs.

<a id="usage-create-button"></a>

### “Create” Button

You can offer a *Create* button on the far right of the tab container. Selecting this button opens a new tab containing an empty object page.

Guideline: Only use this button if the application allows users to create new objects.

<a id="usage-behavior-and-interaction"></a>

## Behavior and Interaction

<a id="usage-opening-tabs"></a>

### Opening Tabs

The multi-instance layout is always triggered from another page, such as a list report.

To work on multiple objects, users select the relevant objects and choose a triggering action, such as *Open in Tabs (3).* This opens a new page, in which the selected objects appear as tabs.

<a id="usage-closing-tabs"></a>

### Closing Tabs

To close a tab, the user can click the *Close* (:icon-decline ) button on the tab itself, or close the tab from the overflow menu.

<a id="usage-closing-the-last-tab"></a>

#### Closing the Last Tab

When the last remaining tab is closed, the complete page is closed and the user is returned to the page from which the items were selected.

<a id="usage-handling-unsaved-changes"></a>

### Handling Unsaved Changes

If objects have unsaved changes, the corresponding tabs show an asterisk (\*) next to the title.

To prevent data loss, show a warning message in the following cases:

Case 1: The user tries to **close a tab with unsaved changes**.

Message type: Warning\
Message text: *Your changes will be lost when you close this tab.* Buttons: *Close*, *Cancel*

![Warning: Closing a tab with unsaved changes](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/page-layouts/multi-instance-handling-floorplan/media_1a58fbc10f8b9d2451d89833ef2b91af7baa0b589.png?width=750&format=png&optimize=medium)

*Warning: Closing a tab with unsaved changes*

Case 2: The user tries to **leave the page when one or more tabs have unsaved changes** (by clicking the *Back* button or navigating to a different page).

Message type: Warning\
Message text: *If you leave this page, your changes to the following \[objects\] will be lost:*\
*\[Object 1\]*\
*\[Object 2\]*\
Buttons: *Leave Page*, *Cancel*

![Warning: Leave page when tabs have unsaved changes](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/page-layouts/multi-instance-handling-floorplan/media_13d7d36d5ec58a5c026bf73db760cb49e72d3ba0d.png?width=750&format=png&optimize=medium)

*Warning: Leave page when tabs have unsaved changes*

<a id="usage-responsiveness"></a>

## Responsiveness

The multi-instance layout is controlled by the sap.m.TabContainer control.

The tab container supports all three SAP Fiori responsive sizes: small, medium, and large.

![Size L](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/page-layouts/multi-instance-handling-floorplan/media_153e682d431e66e842a00a1cbc197418a17cb5f10.png?width=750&format=png&optimize=medium)

*Size L*

![Size M](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/page-layouts/multi-instance-handling-floorplan/media_1d0242fe6e35d0177f1258b41bcc23da7c0c87d20.png?width=750&format=png&optimize=medium)

*Size M*

![Size S](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/page-layouts/multi-instance-handling-floorplan/media_193794918fd7b23785df69fa6c9f3fea1fe13e926.png?width=750&format=png&optimize=medium)

*Size S*

<a id="usage-top-tips"></a>

## Top Tips

- To open the page containing the tabs, use a meaningful button text with the number of selected objects in brackets.\
  Recommended label: *Open in Tabs (number of objects)*\
  Example: *Open in Tabs (3).*
- Use the same tab title as the object page title.
- Always use an object page floorplan to display the content of a tab.
- Only offer a *Create* button if the application allows users to create new objects.

<a id="usage-related-links"></a>

## Related Links

<a id="usage-guidelines-1"></a>

#### Guidelines

**Components**

- [Message Handling](../../foundations/best-practices/global-patterns/messaging/messaging.md#page-top)

**Layouts and Floorplans**

- [List Report Floorplan](../floorplans/list-report-floorplan-sap-fiori-element.md#page-top)
- [Object Page Floorplan](../floorplans/object-page.md#page-top)

<a id="usage-implementation-1"></a>

#### Implementation

**SAPUI5**

- [Tab Container](https://sapui5nightly.int.sap.eu2.hana.ondemand.com/#/entity/sap.m.TabContainer) (samples)

<!-- SAP Fiori tabs: /design-system/fiori-design-web/v1-154/page-types/page-layouts/multi-instance-handling-floorplan/usage -->

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/page-types/page-layouts/multi-instance-handling-floorplan": {"": "page-top", "multi-instance-layout": "page-top", "usage": "tab-usage", "intro": "usage-intro", "components": "usage-components", "tabs": "usage-tabs", "scroll-buttons-and-overview-list": "usage-scroll-buttons-and-overview-list", "create-button": "usage-create-button", "behavior-and-interaction": "usage-behavior-and-interaction", "opening-tabs": "usage-opening-tabs", "closing-tabs": "usage-closing-tabs", "closing-the-last-tab": "usage-closing-the-last-tab", "handling-unsaved-changes": "usage-handling-unsaved-changes", "responsiveness": "usage-responsiveness", "top-tips": "usage-top-tips", "related-links": "usage-related-links", "guidelines-1": "usage-guidelines-1", "implementation-1": "usage-implementation-1"}, "/design-system/fiori-design-web/v1-154/page-types/page-layouts/multi-instance-handling-floorplan/usage": {"": "tab-usage", "intro": "usage-intro", "usage": "usage-usage", "components": "usage-components", "tabs": "usage-tabs", "scroll-buttons-and-overview-list": "usage-scroll-buttons-and-overview-list", "create-button": "usage-create-button", "behavior-and-interaction": "usage-behavior-and-interaction", "opening-tabs": "usage-opening-tabs", "closing-tabs": "usage-closing-tabs", "closing-the-last-tab": "usage-closing-the-last-tab", "handling-unsaved-changes": "usage-handling-unsaved-changes", "responsiveness": "usage-responsiveness", "top-tips": "usage-top-tips", "related-links": "usage-related-links", "guidelines-1": "usage-guidelines-1", "implementation-1": "usage-implementation-1"}} -->
