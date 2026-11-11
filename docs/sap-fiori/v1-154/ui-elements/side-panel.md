# Side Panel

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/side-panel)

The side panel is a feature located on the side of an app page, and provides quick access to frequently used actions and content without leaving the page.

<a id="tab-usage"></a>

[Sumber Usage](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/side-panel/usage)

<a id="usage-intro"></a>

## Intro

The side panel is a feature located on the side of an app page, and provides quick access to frequently used actions and content without leaving the page. It can easily be expanded and collapsed, depending on the user’s needs.

The side panel is reserved for:

- Additional context and information related to the overall page content or to an item on the page.
- Interactive tools, such as actions and list elements.

The side panel can be positioned on the right or left side of the main page content. It can contain multiple tabs or a single tab. When expanded, the side panel pushes the main page content sideways.

![Collapsed side panel](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/side-panel/media_12ab0765a3bd29b6815fdf9a3d04cae3e71c07382.png?width=750&format=png&optimize=medium)

*Collapsed side panel*

![Expanded side panel](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/side-panel/media_125ba158db6e86444b0427b52cd51d4317650a539.png?width=750&format=png&optimize=medium)

*Expanded side panel*

<a id="usage-when-to-use"></a>

## When to Use

Do

You can use the side panel to give users easy access to information relating to the main content, such as comments, attachments, or a change log.

<a id="usage-sap-s4hana-only"></a>

#### SAP S/4HANA Only

You can use the side panel together with a list report, worklist, or analytical list page.

Use the side panel **only** for the following use cases:

- Comments
- Attachments
- Table filter and layout for pivot tables
- Message handling and notifications
- Activity history / change log

Don't

Don’t use the side panel:

- In the object page floorplan. Use the [dynamic side content](dynamic-side-content.md#page-top) instead.
- In the flexible column layout.
- As a navigation tool.
- To provide controls or information that are unrelated to the content of the app page.

<a id="usage-components"></a>

## Components

The side panel has the following components:

1\. Content panel icon and title.

2\. Content area

3\. Resize handle (optional)

4\. *Close* button

5\. Side bar

6\. *Expand/Collapse* side panel

7\. Icon tab (selected)

8\. Icon tab (not selected)

9\. Overflow button. See [Multiple actions with overflow](side-panel.md#usage-multiple-actions-with-overflow).

![Side panel components](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/side-panel/media_1ea67740da928714e24662e52bd4865c3b521e754.png?width=750&format=png&optimize=medium)

*Side panel components*

guideline

We recommend offering a maximum of 5 actions in a side panel.

<a id="usage-panel-width"></a>

### Panel Width

By default, the side panel is 320 px wide when expanded. You change this setting as needed for your use case.

<a id="usage-behavior-and-interaction"></a>

## Behavior and Interaction

<a id="usage-side-bar-and-content-panel-navigation"></a>

### Side Bar and Content Panel Navigation

By default, the side panel is collapsed and no tabs are selected. You can change this as needed for your use case.

The interaction depends on how many actions you offer via the side panel.

<a id="usage-side-bar-with-one-action"></a>

#### Side bar with one action

If only one action is available, the side bar contains only the expand/collapse button.

The expand button :icon-navigation-left-arrow opens the content panel. The collapse button :icon-navigation-right-arrow closes it.

On mouseover, the expand button :icon-navigation-left-arrow shows a tooltip with the name of the action.

guideline

Ensure that the tooltip text for the *Expand* button matches the title of the content area.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/side-panel/media_1bd1d8c2a6e8112365462f5f24e4b25fb572dcf47.png?width=750&format=png&optimize=medium)

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/side-panel/media_15591c8f94a275f5497095c16b8a1fafb7f57f0b9.png?width=750&format=png&optimize=medium)

<a id="usage-side-bar-with-multiple-actions"></a>

#### Side bar with multiple actions

Clicking a tab in the side bar opens the corresponding content panel directly.

To close the content panel, users can either click the tab in the side bar again or use the *Close* button :icon-decline at the top of the content panel.

information

Ensure that the tooltip for the icon tab matches the title of the content area.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/side-panel/media_1f5ac1b793acc8e848365a6cdee1a6f03c7fbe5a0.png?width=750&format=png&optimize=medium)

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/side-panel/media_1d25059a7274ae36ee8d9239d35be0ce1072270f8.png?width=750&format=png&optimize=medium)

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/side-panel/media_1a3396cceb62059c62b24848eea052252cc4c7b96.png?width=750&format=png&optimize=medium)

The *Expand* button :icon-navigation-left-arrow at the top of the side bar expands the side bar. The available actions are now visible in full. The *Collapse* button :icon-navigation-right-arrow collapses the side bar again.

From the list of actions, users can navigate to the individual content panels. Opening a content panel collapses the side bar and the tab displays as selected.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/side-panel/media_195b06c4fe6bf3f8214a678b8261ee77c11276828.png?width=750&format=png&optimize=medium)

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/side-panel/media_11a474acf37db46e0ea4d41f21186bba2b2d2ef88.png?width=750&format=png&optimize=medium)

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/side-panel/media_16cfa768b1fba8147b989bdcd1c189c214f3cc330.png?width=750&format=png&optimize=medium)

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/side-panel/media_16df3f1087e216d0ca41d02e9fb1f9d9bbdf55874.png?width=750&format=png&optimize=medium)

<a id="usage-multiple-actions-with-overflow"></a>

#### Multiple actions with overflow

If the side bar can’t accommodate all the available actions, or the screen size is reduced, an overflow button (…) appears as the last option.

Clicking the overflow button opens a list of additional actions.

Users can close the list by:

- Selecting an item
- Clicking the overflow button again
- Clicking anywhere else on the screen

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/side-panel/media_1f50cb6f144675252444b5529c40f43defa46983d.png?width=750&format=png&optimize=medium)

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/side-panel/media_14a8b1a0a52417a3af880c78c3a2d34e999c74401.png?width=750&format=png&optimize=medium)

<a id="usage-resizing-the-content-panel"></a>

### Resizing the Content Panel

You can allow users to adjust the width of the content panel.

<a id="usage-mouse-interaction"></a>

#### Mouse Interaction

- **Click and drag** the resize handle to the left or to the right.
- **Double-click** the resize handle to adjust the side panel width size as follows: Maximum width :icon-arrow-right minimum width :icon-arrow-right default width
- **Right-click** the resize handle or anywhere within the side panel to open the context menu with the following options:

  - *Expand to Maximum Width*
  - *Collapse to Minimum Width*
  - *Reset to Default Width*

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/side-panel/media_127214bd87be2e9efddc3f6f6d74c13c3eae95554.png?width=750&format=png&optimize=medium)

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/side-panel/media_1444a135e4d78ce7fbee88a206ffb9460f0318639.png?width=750&format=png&optimize=medium)

<a id="usage-keyboard-interaction"></a>

#### Keyboard Interaction

- Press **Left Arrow** or **Right Arrow** to expand or collapse the panel by 10 px.
- Press **Shift\+Left Arrow** or **Shift\+Right Arrow** to expand or collapse the panel by 100 px.

<a id="usage-screen-width-limits"></a>

#### Screen Width Limits

For legibility, we recommend limiting the screen width allowed for the side panel display as follows:

- Maximum: 90% of the screen
- Minimum: 15% of the screen

You can change these values, depending on the use case.

If the app page contains two side panels – one to the left and one to the right of the screen – the expanded side panel is limited to 50% of the screen width. Users can only expand one panel at once.

guideline

To keep your UI simple, avoid using more than one side panel.

<a id="usage-accessibility"></a>

## Accessibility

Users can perform all the following actions with both a mouse and keyboard:

- Expand and collapse the side bar
- Select and deselect the tabs on the side bar to open and close the content panel
- Set the focus on a tab
- Move the focus from the side bar to the content panel
- Resize the side panel

<a id="usage-responsiveness"></a>

## Responsiveness

Information on the design for tablet and phone devices will be added soon.

<a id="usage-related-links"></a>

## Related Links

<a id="usage-elements-and-controls-1"></a>

#### Elements and Controls

- [List Report Floorplan](../page-types/floorplans/list-report-floorplan-sap-fiori-element.md#page-top) (guidelines)
- [Object Page Floorplan](../page-types/floorplans/object-page.md#page-top) (guidelines)
- [Analytical List Page](../page-types/floorplans/analytical-list-page.md#page-top) (guidelines)

<a id="usage-implementation-1"></a>

#### Implementation

- [Side Panel](https://ui5.sap.com/#/entity/sap.f.SidePanel) (SAPUI5 samples)
- [Side Panel](https://ui5.sap.com/#/api/sap.f.SidePanel) (SAPUI5 API reference)

<!-- SAP Fiori tabs: /design-system/fiori-design-web/v1-154/ui-elements/side-panel/usage -->

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/ui-elements/side-panel": {"": "page-top", "side-panel": "page-top", "usage": "tab-usage", "intro": "usage-intro", "when-to-use": "usage-when-to-use", "sap-s4hana-only": "usage-sap-s4hana-only", "components": "usage-components", "panel-width": "usage-panel-width", "behavior-and-interaction": "usage-behavior-and-interaction", "side-bar-and-content-panel-navigation": "usage-side-bar-and-content-panel-navigation", "side-bar-with-one-action": "usage-side-bar-with-one-action", "side-bar-with-multiple-actions": "usage-side-bar-with-multiple-actions", "multiple-actions-with-overflow": "usage-multiple-actions-with-overflow", "resizing-the-content-panel": "usage-resizing-the-content-panel", "mouse-interaction": "usage-mouse-interaction", "keyboard-interaction": "usage-keyboard-interaction", "screen-width-limits": "usage-screen-width-limits", "accessibility": "usage-accessibility", "responsiveness": "usage-responsiveness", "related-links": "usage-related-links", "elements-and-controls-1": "usage-elements-and-controls-1", "implementation-1": "usage-implementation-1"}, "/design-system/fiori-design-web/v1-154/ui-elements/side-panel/usage": {"": "tab-usage", "intro": "usage-intro", "when-to-use": "usage-when-to-use", "sap-s4hana-only": "usage-sap-s4hana-only", "components": "usage-components", "panel-width": "usage-panel-width", "behavior-and-interaction": "usage-behavior-and-interaction", "side-bar-and-content-panel-navigation": "usage-side-bar-and-content-panel-navigation", "side-bar-with-one-action": "usage-side-bar-with-one-action", "side-bar-with-multiple-actions": "usage-side-bar-with-multiple-actions", "multiple-actions-with-overflow": "usage-multiple-actions-with-overflow", "resizing-the-content-panel": "usage-resizing-the-content-panel", "mouse-interaction": "usage-mouse-interaction", "keyboard-interaction": "usage-keyboard-interaction", "screen-width-limits": "usage-screen-width-limits", "accessibility": "usage-accessibility", "responsiveness": "usage-responsiveness", "related-links": "usage-related-links", "elements-and-controls-1": "usage-elements-and-controls-1", "implementation-1": "usage-implementation-1"}} -->
