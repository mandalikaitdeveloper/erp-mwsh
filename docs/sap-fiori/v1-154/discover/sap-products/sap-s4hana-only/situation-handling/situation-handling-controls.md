# Situation Handling Controls

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/discover/sap-products/sap-s4hana-only/situation-handling/situation-handling-controls)

<a id="page-intro"></a>

## Intro

Situation Handling comes with multiple controls for the UX pattern of progressive disclosure that improves usability by delivering users information and capabilities gradually: Initially, users see the minimal display for a situation. They can seek additional levels of detail about it, according to their needs and goals.

The controls are displayed in multiple places in the SAP Fiori UI.

They are:

- Situation indicator (XS)
- Situation description (S)
- Situation preview (M)
- Situation detail view (L)

Additionally, a standard dialog for **closing a situation** manually is part of various situation components.

<a id="page-situation-indicator-xs"></a>

## Situation Indicator (XS)

The situation indicator illustrates that a business object is affected by a situation. It is the smallest control for flagging an issue.

Two types of situation indicator exist:

- [Situation indicator](situation-handling-controls.md#page-situation-indicator)
- [Interactive situation indicator](situation-handling-controls.md#page-interactive-situation-indicator)

<a id="page-situation-indicator"></a>

### Situation Indicator

The situation indicator consists of an icon that represents a business situation.

<a id="page-control"></a>

#### Control

A situation corresponds to a warning so the general warning icon is used.

\<div\> \<div\>Control\</div\> \<div\>Icon\</div\> \<div\>State\</div\> \</div\> \<div\> \<div\>sap.m.ObjectStatus\</div\> \<div\>sap-icon://alert\</div\> \<div\>Warning\</div\> \</div\>

![Situation indicator](https://www.sap.com/design-system/fiori-design-web/v1-154/discover/sap-products/sap-s4hana-only/situation-handling/media_122fa8305bb7a1865512b64dcc67f175f05a449fc.png?width=750&format=png&optimize=medium)

*Situation indicator*

<a id="page-usage"></a>

### Usage

The situation indicator is displayed in front of a situation title in controls such as the [situation description](situation-handling-controls.md#page-situation-description-s), the [situation preview](situation-handling-controls.md#page-situation-preview-m), or the [situation page](situation-detail-view.md#page-situation-page).

<a id="page-interactive-situation-indicator"></a>

### Interactive Situation Indicator

The interactive situation indicator is shown with the affected business object and acts as a button that allows users to see additional details, according to the principle of progressive disclosure.

<a id="page-control-1"></a>

#### Control

A situation icon indicates a single situation.

A situation icon is followed by a number indicating multiple situations.

\<div\> \<div\>Control\</div\> \<div\>Icon\</div\> \<div\>Type\</div\> \</div\> \<div\> \<div\>sap.m.Button\</div\> \<div\>sap-icon://alert\</div\> \<div\>Attention\</div\> \</div\>

![Interactive situation indicator for single and multiple situations](https://www.sap.com/design-system/fiori-design-web/v1-154/discover/sap-products/sap-s4hana-only/situation-handling/media_1b696616a0edbbd80781d2ed96353338df6127c67.png?width=750&format=png&optimize=medium)

*Interactive situation indicator for single and multiple situations*

<a id="page-usage-1"></a>

#### Usage

Use the interactive indicator to mark a business object that is affected by a situation. It is displayed after the object name. You use it for list items and object page headers in business app. You can also use it as standalone icon in a list column so users can to filter for items affected by a situation.

<a id="page-interaction-and-behavior"></a>

#### Interaction and Behavior

The behavior of the interactive situation indicator differs depending on if there is one or more situations.

<a id="page-single-situation"></a>

##### Single Situation

When users hover over an interactive situation indicator, a tooltip displays the generic text: *There is one situation for this item*.

When they select an indicator, a popover displays a [situation preview](situation-handling-controls.md#page-situation-preview-m).

It contains the [situation description](situation-handling-controls.md#page-situation-description-s) and the *Show Details* button that takes users to the [situation detail view](situation-handling-controls.md#page-situation-detail-view-l).

![](https://www.sap.com/design-system/fiori-design-web/v1-154/discover/sap-products/sap-s4hana-only/situation-handling/media_1f199fee828acdb4661715ddfc795422fa469d66e.png?width=750&format=png&optimize=medium)

![](https://www.sap.com/design-system/fiori-design-web/v1-154/discover/sap-products/sap-s4hana-only/situation-handling/media_18b81051f736ac5c30d1cac0ed96d1e046c1232f8.png?width=750&format=png&optimize=medium)

<a id="page-multiple-situations"></a>

##### Multiple Situations

When users hover over an interactive situation indicator for multiple situations, a tooltip displays a generic text that includes the number of situations for the object, for example: *There are 3 situations for this item*.

When users select an interactive situation indicator, a popover is displayed with the [situation switch](situation-handling-controls.md#page-situation-switch).

They can select a situation from the list to open a [situation preview](situation-handling-controls.md#page-situation-preview-m) that provides further details about the situation.

The *Show Details* button takes them to the [situation detail view](situation-handling-controls.md#page-situation-detail-view-l).

![](https://www.sap.com/design-system/fiori-design-web/v1-154/discover/sap-products/sap-s4hana-only/situation-handling/media_19ef26295dc147ac5c33f5ea3470baa8420c21696.png?width=750&format=png&optimize=medium)

![](https://www.sap.com/design-system/fiori-design-web/v1-154/discover/sap-products/sap-s4hana-only/situation-handling/media_1ffa3fa1a1a37a9558df386200604f826b02ac04e.png?width=750&format=png&optimize=medium)

![](https://www.sap.com/design-system/fiori-design-web/v1-154/discover/sap-products/sap-s4hana-only/situation-handling/media_169f0e14291d23a9d5803b418ea8fae673b408cc3.png?width=750&format=png&optimize=medium)

<a id="page-situation-description-s"></a>

## Situation Description (S)

The situation description is a summary of the exceptional circumstance and its date of occurrence. It includes the following elements:

- Situation indicator
- Situation title
- Situation text, a brief description of the situation
- Occurrence of the situation as relative date

It is displayed in various controls:

- [Situation notification](situation-handling-controls.md#page-situation-notification)
- [Situation card](situation-handling-controls.md#page-situation-card)
- [Situation list item](situation-handling-controls.md#page-situation-list-item)
- [Situation message strip](situation-handling-controls.md#page-situation-message-strip)

It is also shown on the [situation page header](situation-detail-view.md#page-header).

<a id="page-situation-notification"></a>

### Situation Notification

You use notifications to alert users about urgent and important situations on SAP Fiori launchpad.

<a id="page-control-2"></a>

#### Control

For layout details see: [Notifications](../../../../ui-elements/notification-center.md#page-top).

<a id="page-usage-2"></a>

#### Usage

The notification is triggered automatically if it was configured in the [Situation Type](https://help.sap.com/docs/SAP_S4HANA_CLOUD/a630d57fc5004c6383e7a81efee7a8bb/bb5d6d504d5541cc8359990260255ffd.html?locale=en-US).

guideline

Consider [aggregating the notifications](https://help.sap.com/docs/SAP_S4HANA_CLOUD/a630d57fc5004c6383e7a81efee7a8bb/3791628c90a14cd8b659229e77266529.html?locale=en-US) so the user is not overwhelmed.

<a id="page-interaction-and-behavior-1"></a>

#### Interaction and Behavior

When users select a notification, they go to the [situation detail view](situation-handling-controls.md#page-situation-detail-view-l).

If multiple situations are aggregated in one notification, it takes users to a filtered list of situations in the business app or to the aggregated notification view in the [My Situations – Extended](https://help.sap.com/docs/SAP_S4HANA_CLOUD/a630d57fc5004c6383e7a81efee7a8bb/5137227e8fce4240830d20a875b99704.html?locale=en-US) app, depending on the configuration.

![Situation notification](https://www.sap.com/design-system/fiori-design-web/v1-154/discover/sap-products/sap-s4hana-only/situation-handling/media_1e0e6a3b9a3e76310bc52391130123649645f8f23.png?width=750&format=png&optimize=medium)

*Situation notification*

<a id="page-situation-card"></a>

### Situation Card

The situation card is shown in the To-Dos section of My Home on SAP S/4HANA Cloud Fiori launchpad.

<a id="page-usage-3"></a>

#### Usage

The latest situations in a user’s area of responsibility are displayed in the To-Dos section. The number of cards is automatically adapted to the screen width according to the responsive design. The number of cards displayed depends on the screen width,

<a id="page-interaction-and-behavior-2"></a>

#### Interaction and Behavior

Users select a card to go to the [situation detail view](situation-handling-controls.md#page-situation-detail-view-l).

<a id="page-control-3"></a>

#### Control

For layout details, see [Cards](../../../../page-types/floorplans/overview-page-ovp/overview-page-card.md#page-top).

![Situation card](https://www.sap.com/design-system/fiori-design-web/v1-154/discover/sap-products/sap-s4hana-only/situation-handling/media_103140529c82b643d78644db6f09333388c133ffb.png?width=750&format=png&optimize=medium)

*Situation card*

<a id="page-situation-list-item"></a>

### Situation List Item

The situation list item displays the [situation description](situation-handling-controls.md#page-situation-description-s) as a list item.

<a id="page-control-4"></a>

#### Control

For detailed layout see: [Standard List Item](../../../../ui-elements/standard-list-item.md#page-top).

<a id="page-usage-4"></a>

#### Usage

The situation list item is displayed in the [list view of the Situations app](overview-in-a-situations-app.md#page-list-view-of-situations-app).

<a id="page-interaction-and-behavior-3"></a>

#### Interaction and behavior

Users select a situation list item to go to the [situation detail view](situation-handling-controls.md#page-situation-detail-view-l).

![Situation list item](https://www.sap.com/design-system/fiori-design-web/v1-154/discover/sap-products/sap-s4hana-only/situation-handling/media_1526f2354c681f1ce2d446d1efcf0999537c33d62.png?width=750&format=png&optimize=medium)

*Situation list item*

<a id="page-situation-message-strip"></a>

### Situation Message Strip

The situation message strip is shown on an object page of a business app and is available only for the standard framework for Situation Handling. In addition to the other [situation description](situation-handling-controls.md#page-situation-description-s) controls, it can contain the following components:

- Link More Information (optional)
- Action Close Situation
- Situation Switch (dynamic)

<a id="page-control-5"></a>

#### Control

The control is based on the [message strip](../../../../ui-elements/message-strip.md#page-top).

<a id="page-usage-5"></a>

#### Usage

The message strip is part of the [situation section](situation-detail-view.md#page-situation-section-in-a-business-app) that dynamically appears as the first section on the object page in a business app. The situation section also contains contextual information and optional actions to resolve the situation.

<a id="page-interaction-and-behavior-4"></a>

#### Interaction and Behavior

The link *More Information* takes you to helpful information on, for example, a web page or a process handbook, which can be configured in the [Situation Type](https://help.sap.com/docs/SAP_S4HANA_CLOUD/a630d57fc5004c6383e7a81efee7a8bb/45d60edcf02d409c87076f9270372eb8.html?locale=en-US).

The *Close Situation* action opens the [close situation dialog](situation-handling-controls.md#page-close-situation-dialog).

The [switch in the situation message strip](situation-handling-controls.md#page-switch-for-situation-message-strip) appears dynamically as a transparent button if the business object is affected by more than one situation.

![Situation message strip](https://www.sap.com/design-system/fiori-design-web/v1-154/discover/sap-products/sap-s4hana-only/situation-handling/media_1317b58960d9c46f5f3b7c594ceb8cc676e16cb61.png?width=750&format=png&optimize=medium)

*Situation message strip*

<a id="page-situation-switch"></a>

### Situation Switch

If a business object is affected by more than one situation, the situation switch lets users choose one.

There are two kinds of situation switches:

- [Switch for interactive situation indicator](situation-handling-controls.md#page-switch-for-interactive-situation-indicator)
- [Switch for situation message strip](situation-handling-controls.md#page-switch-for-situation-message-strip)

![Situation switch](https://www.sap.com/design-system/fiori-design-web/v1-154/discover/sap-products/sap-s4hana-only/situation-handling/media_1bf0bffa77e2557096a3ccb7b4ce5d6336ea14339.png?width=750&format=png&optimize=medium)

*Situation switch*

<a id="page-switch-for-interactive-situation-indicator"></a>

#### Switch for Interactive Situation Indicator

The switch for the interactive situation indicator contains the following components:

- Situation indicator
- Situation title
- Occurrence of situation as a relative date

<a id="page-control-6"></a>

##### Control

The control is based on the [list Item](../../../../ui-elements/standard-list-item.md#page-top).

<a id="page-usage-6"></a>

##### Usage

The situation switch is displayed when the users select an [interactive situation indicator](situation-handling-controls.md#page-interactive-situation-indicator) for multiple situations. The popover contains a list of situations.

<a id="page-interaction-and-behavior-5"></a>

##### Interaction and Behavior

The situation switch contains a list of situations.

Users select a situation from the situation switch to open a [situation preview](situation-handling-controls.md#page-situation-preview-m) that provides further details about the situation.

![Multiple situations switch, the interactive situation indicator](https://www.sap.com/design-system/fiori-design-web/v1-154/discover/sap-products/sap-s4hana-only/situation-handling/media_10f3d31dd42321907afe2b67dc652fabf1a8b0dd0.png?width=750&format=png&optimize=medium)

*Multiple situations switch, the interactive situation indicator*

![Preview with situation details for the situation selected from a list](https://www.sap.com/design-system/fiori-design-web/v1-154/discover/sap-products/sap-s4hana-only/situation-handling/media_1431590f71f40f376bf55fbb4d2aec06c5fca6018.png?width=750&format=png&optimize=medium)

*Preview with situation details for the situation selected from a list*

<a id="page-hierarchical-situation-switch"></a>

#### Hierarchical Situation Switch

The standard framework for Situation Handling also supports the hierarchical situation switch. This switch both displays the situations for the affected object and indicates when objects below it in the hierarchy are also affected by a situation, for example, on an item or schedule level.

![Hierarchical situation switch](https://www.sap.com/design-system/fiori-design-web/v1-154/discover/sap-products/sap-s4hana-only/situation-handling/media_14ec230bda55ac3a2aabb3960c884d4c376c2a877.png?width=750&format=png&optimize=medium)

*Hierarchical situation switch*

<a id="page-switch-for-situation-message-strip"></a>

#### Switch for Situation Message Strip

The switch for the [situation message strip](situation-handling-controls.md#page-situation-message-strip) is available only for the [standard framework for Situation Handling](https://help.sap.com/docs/SAP_S4HANA_CLOUD/a630d57fc5004c6383e7a81efee7a8bb/19460b5cabb746b0b5198fc82f14335a.html?locale=en-US). It contains the following components:

- Situation indicator
- Situation title

<a id="page-control-7"></a>

##### Control

The control is based on the [list Item](../../../../ui-elements/standard-list-item.md#page-top).

<a id="page-usage-7"></a>

##### Usage

The situation switch is a popover that’s displayed when users select the arrow on the transparent button after the situation title in the [situation message strip](situation-handling-controls.md#page-situation-message-strip). contains the situation switch. The popover contains the situation switch

<a id="page-interaction-and-behavior-6"></a>

##### Interaction and Behavior

The situation switch contains a list of situations.

The selection of a situation from the situation switch changes both the data in the message strip and the contextual information in the [situation section](situation-detail-view.md#page-situation-section-in-a-business-app) of the business app’s object page.

![Switch for situation message strip](https://www.sap.com/design-system/fiori-design-web/v1-154/discover/sap-products/sap-s4hana-only/situation-handling/media_16d296e49ff7baa3e4b4dcdcf921bbe5332b1c48d.png?width=750&format=png&optimize=medium)

*Switch for situation message strip*

![Multiple situations switch for the situation message strip](https://www.sap.com/design-system/fiori-design-web/v1-154/discover/sap-products/sap-s4hana-only/situation-handling/media_13ededa543162a049f13b2c6c5a001f2e4591882e.png?width=750&format=png&optimize=medium)

*Multiple situations switch for the situation message strip*

<a id="page-situation-preview-m"></a>

## Situation Preview (M)

The situation preview provides information about the situation and an action. It contains the following components:

- Situation indicator
- Situation title
- Occurrence of situation
- Situation text
- *Show Details* button

<a id="page-control-8"></a>

### Control

The control is based on the [popover](../../../../ui-elements/popover.md#page-top).

<a id="page-usage-8"></a>

### Usage

Users open the situation preview by selecting an [interactive situation indicator](situation-handling-controls.md#page-interactive-situation-indicator) or an item belonging to the [situation switch](situation-handling-controls.md#page-situation-switch).

<a id="page-interaction-and-behavior-7"></a>

### Interaction and Behavior

When users choose the *Show Details* button they go to the [situation detail view](situation-handling-controls.md#page-situation-detail-view-l).

![Situation preview](https://www.sap.com/design-system/fiori-design-web/v1-154/discover/sap-products/sap-s4hana-only/situation-handling/media_1d2d814e045a37fe7085214ce431a321ad6031c8d.png?width=750&format=png&optimize=medium)

*Situation preview*

<a id="page-situation-detail-view-l"></a>

## Situation Detail View (L)

The [situation detail view](situation-detail-view.md#page-top) contains all the information users need to solve a situation.

- Situation description
- Contextual information
- Actions to solve a situation, if applicable

There are two versions of the situation detail view:

- Situation page. The situation page is part of the [My Situations – Extended](https://help.sap.com/docs/SAP_S4HANA_CLOUD/a630d57fc5004c6383e7a81efee7a8bb/5137227e8fce4240830d20a875b99704.html?locale=en-US) app and available with the [extended framework for Situation Handling](https://help.sap.com/docs/SAP_S4HANA_CLOUD/a630d57fc5004c6383e7a81efee7a8bb/92a58a164a4c4320bd6bf563d745baca.html?locale=en-US).
- Object page in business app. The situation details are embedded in the object page in a business app and available with the [standard framework for Situation Handling](https://help.sap.com/docs/SAP_S4HANA_CLOUD/a630d57fc5004c6383e7a81efee7a8bb/19460b5cabb746b0b5198fc82f14335a.html?locale=en-US).

<a id="page-close-situation-dialog"></a>

## Close Situation Dialog

Users can close a situation manually with the Close Situation dialog.

<a id="page-control-9"></a>

### Control

This control is based on a [dialog](../../../../ui-elements/dialog.md#page-top) of type *Message* and state *Information*.

<a id="page-usage-9"></a>

### Usage

Users can always close a situation manually. For example, in cases where the solution proposals offer no available quick actions or users want to overrule the system behavior because they resolved the situation through activities outside the system such as negotiating a new contract when the current one is about to expire. Sometimes, the situation may also be outdated or invalid. Users can provide the corresponding reason:

- Resolved – the situation is solved.
- Obsolete – the situation is outdated.
- Invalid – the situation is a false alarm.

![Close situation dialog](https://www.sap.com/design-system/fiori-design-web/v1-154/discover/sap-products/sap-s4hana-only/situation-handling/media_18ad23938dfa716c8ec90dd028ac24838f1d86906.png?width=750&format=png&optimize=medium)

*Close situation dialog*

<a id="page-interaction-and-behavior-8"></a>

### Interaction and Behavior

The close situation dialog opens when you select the *Close Situation* button. The button is available in various components, for example:

- [List view in the Situations app](overview-in-a-situations-app.md#page-list-view-of-situations-app)
- [Situation page](situation-detail-view.md#page-situation-page)
- [Situation message strip](situation-handling-controls.md#page-situation-message-strip)

After the users select the feedback and confirm, the situation is closed. A success message toast is displayed.

Depending on where the user has closed the situation, the display changes as follows:

- **List view**: The selected situation list items are removed, and the number of situations is reduced accordingly.
- **Situation page**: The page closes and users go back to the list of situations. The corresponding list item is removed, and the number of situations reduced by one.
- **Situation message strip**: The [situation section](situation-detail-view.md#page-situation-section-in-a-business-app) closes and users go to the object page. In case of multiple situations, the next situation is displayed.

After closing a situation, all the indicators in apps are removed.

![Message toast for situation closing](https://www.sap.com/design-system/fiori-design-web/v1-154/discover/sap-products/sap-s4hana-only/situation-handling/media_11ac3ae385e2bd0f6d93b55bb66d8fac36dbf8493.png?width=750&format=png&optimize=medium)

*Message toast for situation closing*

<a id="page-related-links"></a>

## Related Links

<a id="page-related-guidelines"></a>

#### Related Guidelines

- [Situation Handling](../situation-handling.md#page-top)
- [Overview in a Situations App](overview-in-a-situations-app.md#page-top)
- [Situation Detail View](situation-detail-view.md#page-top)
- [Situation Handling Framework – UI Text Guidelines](../../../../foundations/writing-and-wording/ux-writing/situation-handling-framework-ui-text-guidelines.md#page-top)
- [Situation Handling in SAP Community with Best Practices](https://community.sap.com/topics/intelligent-situation-handling?lng=en)

<a id="page-implementation"></a>

#### Implementation

- [Situation Handling in SAP S/4HANA](https://help.sap.com/docs/SAP_S4HANA_ON-PREMISE/8308e6d301d54584a33cd04a9861bc52/516c8ecb7462453ca430a42481cc33ec.html?locale=en-US)
- [Situation Handling in SAP S/4HANA Cloud](https://help.sap.com/docs/SAP_S4HANA_CLOUD/a630d57fc5004c6383e7a81efee7a8bb/516c8ecb7462453ca430a42481cc33ec.html?locale=en-US)
- [Intelligent Situation Handling on SAP Business Technology Platform](https://help.sap.com/docs/intelligent-situation-automation?version=LATEST&locale=en-US)

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/discover/sap-products/sap-s4hana-only/situation-handling/situation-handling-controls": {"": "page-top", "situation-handling-controls": "page-top", "intro": "page-intro", "situation-indicator-xs": "page-situation-indicator-xs", "situation-indicator": "page-situation-indicator", "control": "page-control", "usage": "page-usage", "interactive-situation-indicator": "page-interactive-situation-indicator", "control-1": "page-control-1", "usage-1": "page-usage-1", "interaction-and-behavior": "page-interaction-and-behavior", "single-situation": "page-single-situation", "multiple-situations": "page-multiple-situations", "situation-description-s": "page-situation-description-s", "situation-notification": "page-situation-notification", "control-2": "page-control-2", "usage-2": "page-usage-2", "interaction-and-behavior-1": "page-interaction-and-behavior-1", "situation-card": "page-situation-card", "usage-3": "page-usage-3", "interaction-and-behavior-2": "page-interaction-and-behavior-2", "control-3": "page-control-3", "situation-list-item": "page-situation-list-item", "control-4": "page-control-4", "usage-4": "page-usage-4", "interaction-and-behavior-3": "page-interaction-and-behavior-3", "situation-message-strip": "page-situation-message-strip", "control-5": "page-control-5", "usage-5": "page-usage-5", "interaction-and-behavior-4": "page-interaction-and-behavior-4", "situation-switch": "page-situation-switch", "switch-for-interactive-situation-indicator": "page-switch-for-interactive-situation-indicator", "control-6": "page-control-6", "usage-6": "page-usage-6", "interaction-and-behavior-5": "page-interaction-and-behavior-5", "hierarchical-situation-switch": "page-hierarchical-situation-switch", "switch-for-situation-message-strip": "page-switch-for-situation-message-strip", "control-7": "page-control-7", "usage-7": "page-usage-7", "interaction-and-behavior-6": "page-interaction-and-behavior-6", "situation-preview-m": "page-situation-preview-m", "control-8": "page-control-8", "usage-8": "page-usage-8", "interaction-and-behavior-7": "page-interaction-and-behavior-7", "situation-detail-view-l": "page-situation-detail-view-l", "close-situation-dialog": "page-close-situation-dialog", "control-9": "page-control-9", "usage-9": "page-usage-9", "interaction-and-behavior-8": "page-interaction-and-behavior-8", "related-links": "page-related-links", "related-guidelines": "page-related-guidelines", "implementation": "page-implementation"}} -->
