# Situation Detail View

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/discover/sap-products/sap-s4hana-only/situation-handling/situation-detail-view)

<a id="page-intro"></a>

## Intro

The situation details view displays the situation with contextual information from the time the situation was created, so that users understand the circumstances that triggered the situation.

The situation details view contains the following sections:

- Situation description
- Contextual information/Situation details
- Actions to solve the situation, if applicable

There are two versions of the situation detail view:

- [Situation page](situation-detail-view.md#page-situation-page): The situation page is part of the [My Situations – Extended](https://help.sap.com/docs/SAP_S4HANA_CLOUD/a630d57fc5004c6383e7a81efee7a8bb/5137227e8fce4240830d20a875b99704.html?locale=en-US) app and available with the [extended framework for Situation Handling](https://help.sap.com/docs/SAP_S4HANA_CLOUD/a630d57fc5004c6383e7a81efee7a8bb/92a58a164a4c4320bd6bf563d745baca.html?locale=en-US).
- [Situation section in a business app](situation-detail-view.md#page-situation-section-in-a-business-app): The situation details are embedded in the object page in a business app and available with the [standard framework for Situation Handling](https://help.sap.com/docs/SAP_S4HANA_CLOUD/a630d57fc5004c6383e7a81efee7a8bb/19460b5cabb746b0b5198fc82f14335a.html?locale=en-US).

<a id="page-situation-page"></a>

## Situation Page

The situation page displays the situation with contextual information from the time the situation was created so users understand the circumstances that triggered the situation.

The situation page is based on an object page layout and contains the following sections:

- Header: The header is based on a default layout and contains the summary of the situation and standard actions.
- Contextual information/Situation details: This section contains [custom information](https://help.sap.com/docs/SAP_S4HANA_CLOUD/a630d57fc5004c6383e7a81efee7a8bb/71557c869a5643c48492d10c2a1cff56.html?locale=en-US).
- Actions: This section contains [solution proposals](situation-detail-view.md#page-solution-proposals) and navigation to related business apps, depending on the configuration.

![Situation page in My Situations – Extended app](https://www.sap.com/design-system/fiori-design-web/v1-154/discover/sap-products/sap-s4hana-only/situation-handling/media_18ab85828b1b9d5101165d6ea401415b23af397d9.png?width=750&format=png&optimize=medium)

*Situation page in My Situations – Extended app*

1. **Situation description**
2. **Navigation bar**
3. **Situation details**
4. **Solution proposals**
5. **Navigation to related business apps**
6. **Status**

1. **Processor**
2. **Situation actions such as Assign to Me, Close Situation**
3. **Dynamic page header**
4. **Contextual information**
5. **Actions**

<a id="page-behavior-and-interaction"></a>

### Behavior and Interaction

When the situation page is opened, the initial focus is on the first section.

<a id="page-components"></a>

### Components

<a id="page-header"></a>

#### Header

The header of the situation page contains the following components:

- [Situation description](situation-handling-controls.md#page-situation-description-s)
- Status: The status of the situation which is either *open* or *in progress*
- Processor: The name of the person assigned to the situation if the status is *in progress*
- Actions: *Close Situation* and *Assign to Me*

![Open situation with 'Assign to Me' and 'Close Situation' actions](https://www.sap.com/design-system/fiori-design-web/v1-154/discover/sap-products/sap-s4hana-only/situation-handling/media_1c69cd90e31dc21ce18539aef234fde6d65fa5f38.png?width=750&format=png&optimize=medium)

*Open situation with 'Assign to Me' and 'Close Situation' actions*

<a id="page-behavior-and-interaction-1"></a>

##### Behavior and Interaction

The *Close Situation* action opens the *Situation Close* dialog where users can close a situation manually.

With the *Assign to Me* action, users can assign the situation to themselves.

![Message toast after assign to me action](https://www.sap.com/design-system/fiori-design-web/v1-154/discover/sap-products/sap-s4hana-only/situation-handling/media_1f7b4bcafb2a451ed5040972a74776fa5edf7fbb2.png?width=750&format=png&optimize=medium)

*Message toast after assign to me action*

The status changes to *In Progress* and the user’s name is shown as the processor.

The name of the button changes to *Unassign*.

![Message toast after assign to me action](https://www.sap.com/design-system/fiori-design-web/v1-154/discover/sap-products/sap-s4hana-only/situation-handling/media_1ec8fe62c7cb4f942cb5f97fa652c916eefc749ca.png?width=750&format=png&optimize=medium)

*Message toast after assign to me action*

Selecting *Unassign* resets the situation to the status “open” and removes the processor label and name. The button name changes back to *Assign to Me*.

![Message toast after unassign action](https://www.sap.com/design-system/fiori-design-web/v1-154/discover/sap-products/sap-s4hana-only/situation-handling/media_1664ca63b456dfa3ba93cacae2cb0dd2c32a1b263.png?width=750&format=png&optimize=medium)

*Message toast after unassign action*

<a id="page-situation-details"></a>

#### Situation Details

Situation details help users make educated decisions when solving situations. It is entirely based on the [custom layout](https://help.sap.com/docs/SAP_S4HANA_CLOUD/a630d57fc5004c6383e7a81efee7a8bb/71557c869a5643c48492d10c2a1cff56.html?locale=en-US). Depending on the configuration, it contains contextual information from the affected business object and data from the object that triggered the situation.

![Situation details on situation page](https://www.sap.com/design-system/fiori-design-web/v1-154/discover/sap-products/sap-s4hana-only/situation-handling/media_1552e824f541d85aef6269c8422e2f0719aa1b56b.png?width=750&format=png&optimize=medium)

*Situation details on situation page*

<a id="page-actions"></a>

#### Actions

The situation page can contain the [action](https://help.sap.com/docs/SAP_S4HANA_CLOUD/a630d57fc5004c6383e7a81efee7a8bb/f88ebd535c0348219bb1889b2d241602.html) types described below:

- [Solution Proposals](situation-detail-view.md#page-solution-proposals)
- [Navigation to Related Apps](situation-detail-view.md#page-navigation-to-related-apps)

Both are configured in the [Situation Type](https://help.sap.com/docs/SAP_S4HANA_CLOUD/a630d57fc5004c6383e7a81efee7a8bb/45d60edcf02d409c87076f9270372eb8.html?locale=en-US).

![Actions on situation page](https://www.sap.com/design-system/fiori-design-web/v1-154/discover/sap-products/sap-s4hana-only/situation-handling/media_198f82bd9a32ed3f8bb0093480fb8cd7cc7c6b2b6.png?width=750&format=png&optimize=medium)

*Actions on situation page*

<a id="page-solution-proposals"></a>

##### Solution Proposals

Solution proposals are quick actions that resolve a situation and remove it so the situation is no longer displayed.

**Interaction and Behavior**

The tab *Solution Proposal/Common Action* is only visible if an action that closes a situation is configured.

Selecting a simple solution proposal opens a [confirmation message](../../../../ui-elements/message-box.md#usage-confirmation-message).

Confirming the proposal, for instance, *Cancel Order*, closes the situation and takes the users back to the list view where a success message toast is shown.

The corresponding list item is removed and the number of situations in the list is reduced by one.

For a complex solution proposal, users can also use a [value help dialog](../../../../ui-elements/value-help-dialog.md#page-top) for selecting the appropriate parameters before confirming the proposal.

![Message toast for closed situation](https://www.sap.com/design-system/fiori-design-web/v1-154/discover/sap-products/sap-s4hana-only/situation-handling/media_1767aa8a15001a8ea5226535e00553224f2014f84.png?width=750&format=png&optimize=medium)

*Message toast for closed situation*

<a id="page-navigation-to-related-apps"></a>

##### Navigation to Related Apps

These actions navigate to the business apps that support users in solving a situation.

**Behavior and Interaction**

The tab *Related Apps* is only displayed if an action that navigates to a business app is configured.

Selecting a related app navigates to the corresponding business app or to a specific object page, depending on the [configuration](https://help.sap.com/docs/SAP_S4HANA_CLOUD/a630d57fc5004c6383e7a81efee7a8bb/d973eb6d464d4dce84f354b9668ef43c.html?locale=en-US). The status of the situation remains unchanged.

<a id="page-situation-section-in-a-business-app"></a>

## Situation Section in a Business App

The situation section displays the situation with contextual information from when the situation was created, so that users understand the circumstances that triggered the situation. The situation section is displayed as the first section in the object page of a business app and contains the following subsections:

- Situation: the tab contains the [situation message strip](situation-handling-controls.md#page-situation-message-strip).
- Related information (optional): the tab contains contextual information that supports users in solving a situation, and a quick action that closes a situation.

Additionally, the title of the object page header is followed by an [interactive situation indicator](situation-handling-controls.md#page-switch-for-interactive-situation-indicator).

![Situation section in a business app](https://www.sap.com/design-system/fiori-design-web/v1-154/discover/sap-products/sap-s4hana-only/situation-handling/media_108a3180e42471690a99120390f22dab31771137a.png?width=750&format=png&optimize=medium)

*Situation section in a business app*

1. **Situation indicator**
2. **Situation tab in navigator bar**
3. **Situation message strip**
4. **Situation details**
5. **Situation proposals**

1. **Navigation to related business apps**
2. **Object page header**
3. **Situation section**
4. **Standard object page sections**

<a id="page-behavior-and-interaction-2"></a>

### Behavior and Interaction

When the object page of a business app is opened, it shows the [interactive situation indicator](situation-handling-controls.md#page-switch-for-interactive-situation-indicator). in the header.

When the users select the indicator, the [situation preview](../../../../foundations/writing-and-wording/ux-writing/situation-handling-framework-ui-text-guidelines.md) opens.

Choosing *Show Details* unhides the situation section. If users navigate from a situation preview outside the object page, for example, from the [My Situations](https://help.sap.com/docs/SAP_S4HANA_CLOUD/a630d57fc5004c6383e7a81efee7a8bb/67439c313b834f7ca2048da985824faa.html?locale=en-US) app, or from a [notification](situation-handling-controls.md#page-situation-notification), the situation section is displayed and the focus is on it.

![Situation section in a business app](https://www.sap.com/design-system/fiori-design-web/v1-154/discover/sap-products/sap-s4hana-only/situation-handling/media_1cd9c0f5a1602222f485376fd7ca4e305976b9cf6.png?width=750&format=png&optimize=medium)

*Situation section in a business app*

<a id="page-related-links"></a>

## Related Links

<a id="page-related-guidelines"></a>

#### Related Guidelines

- [Situation Handling](../situation-handling.md#page-top)
- [Situation Handling Controls](situation-handling-controls.md#page-top)
- [Overview in a Situations App](overview-in-a-situations-app.md#page-top)
- [Situation Handling Framework – UI Text Guidelines](../../../../foundations/writing-and-wording/ux-writing/situation-handling-framework-ui-text-guidelines.md#page-top)
- [Situation Handling in SAP Community with Best Practices](https://community.sap.com/topics/intelligent-situation-handling?lng=en)

<a id="page-implementation"></a>

#### Implementation

- [Situation Handling in SAP S/4HANA](https://help.sap.com/docs/SAP_S4HANA_ON-PREMISE/8308e6d301d54584a33cd04a9861bc52/516c8ecb7462453ca430a42481cc33ec.html?locale=en-US)
- [Situation Handling in SAP S/4HANA Cloud](https://help.sap.com/docs/SAP_S4HANA_CLOUD/a630d57fc5004c6383e7a81efee7a8bb/516c8ecb7462453ca430a42481cc33ec.html?locale=en-US)
- [Intelligent Situation Handling on SAP Business Technology Platform](https://help.sap.com/docs/intelligent-situation-automation?version=LATEST&locale=en-US)

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/discover/sap-products/sap-s4hana-only/situation-handling/situation-detail-view": {"": "page-top", "situation-detail-view": "page-top", "intro": "page-intro", "situation-page": "page-situation-page", "behavior-and-interaction": "page-behavior-and-interaction", "components": "page-components", "header": "page-header", "behavior-and-interaction-1": "page-behavior-and-interaction-1", "situation-details": "page-situation-details", "actions": "page-actions", "solution-proposals": "page-solution-proposals", "navigation-to-related-apps": "page-navigation-to-related-apps", "situation-section-in-a-business-app": "page-situation-section-in-a-business-app", "behavior-and-interaction-2": "page-behavior-and-interaction-2", "related-links": "page-related-links", "related-guidelines": "page-related-guidelines", "implementation": "page-implementation"}} -->
