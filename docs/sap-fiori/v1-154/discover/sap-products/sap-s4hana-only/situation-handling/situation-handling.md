# Situation Handling

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/discover/sap-products/sap-s4hana-only/situation-handling/situation-handling)

<a id="page-intro"></a>

## Intro

Situation Handling helps businesses run smoothly by automatically informing the right users about the issues that require their attention, for example, consumed contracts, pending confirmations and approvals, deviating deliveries, and upcoming deadlines.

Users can see situations displayed in business apps and in an app dedicated to situations. They can also be informed by notifications on SAP Fiori launchpad or by email.

![Situation Handling notifies the right users of issues that require their attention](https://www.sap.com/design-system/fiori-design-web/v1-154/discover/sap-products/sap-s4hana-only/situation-handling/media_173754a7d980d39caa18928049982bdeb292a1b57.png?width=750&format=png&optimize=medium)

*Situation Handling notifies the right users of issues that require their attention*

Situation Handling is available for [SAP S/4HANA](https://help.sap.com/docs/SAP_S4HANA_ON-PREMISE/8308e6d301d54584a33cd04a9861bc52/516c8ecb7462453ca430a42481cc33ec.html) and [SAP S/4HANA Cloud](https://help.sap.com/docs/SAP_S4HANA_CLOUD/a630d57fc5004c6383e7a81efee7a8bb/516c8ecb7462453ca430a42481cc33ec.html). In addition to informing users about issues, Situation Handling also monitors how the situations are addressed. The collected context data can be exported to [Intelligent Situation Automation](https://help.sap.com/docs/intelligent-situation-automation) on SAP BTP, which has advanced analytics capabilities and enables the automatic resolution of situations.

Situation Handling consists of the following:

- The [standard framework](https://help.sap.com/docs/SAP_S4HANA_CLOUD/a630d57fc5004c6383e7a81efee7a8bb/19460b5cabb746b0b5198fc82f14335a.html?locale=en-US) that provides situation cases that you can use out of the box.
- The [extended framework](https://help.sap.com/docs/SAP_S4HANA_CLOUD/a630d57fc5004c6383e7a81efee7a8bb/92a58a164a4c4320bd6bf563d745baca.html) that enables you to both create your own situation cases and benefit from predefined situation cases.

<a id="page-when-to-use"></a>

## When to Use

Do

Use Situation Handling if:

- You want to bring exceptional circumstances to the attention of the right user.
- The business issue is not part of an application.
- The business issue is not part of a standard business process.
- You want to support users with contextual information and solution proposals.

Don't

Don’t use Situation Handling if:

- You just want to send notifications.
- Your issue is compliance relevant.
- Something is, or should be, a standard feature of your application.
- The issue is based on a standard business process and is unexceptional.

toptip

- **Situation granularity**: Situation Handling is designed to support users in exceptional circumstances. Limit the number of situations per user so that users can focus on their daily business.
- **Texts for the user**: Describe the situation to the users in a way that supports them in understanding and resolving the issue. Follow the [UI text guidelines for situation handling](../../../../foundations/writing-and-wording/ux-writing/situation-handling-framework-ui-text-guidelines.md#page-top).
- **Use of notifications**: Use notifications with care and avoid overwhelming users. Restrict notifications to urgent and important issues. Also consider aggregating notifications where possible.
- **Solution proposals**: Where possible, offer concrete actions that can close a situation (such as *Assign Contract* and *Reschedule Purchase*). If the solution is more complex, offer navigation options to related business apps.

<a id="page-components-for-progressive-disclosure"></a>

## Components for Progressive Disclosure

Situation Handling comes with multiple components for the UX pattern of progressive disclosure. It improves usability by delivering users information and capabilities, gradually: Initially, users see the appropriate situation component displayed according to where they are on the interface. They can seek additional levels of detail about the situation according to their needs and goals.

<a id="page-situation-indicator"></a>

### Situation Indicator

The minimum display is the situation indicator (XS).

![Situation indicator](https://www.sap.com/design-system/fiori-design-web/v1-154/discover/sap-products/sap-s4hana-only/situation-handling/media_1c7ddef71242268f3d8766e15dabc717be1ee6374.png?width=750&format=png&optimize=medium)

*Situation indicator*

<a id="page-description-of-a-situation"></a>

### Description of a Situation

The short description of a situation (S) is used, for instance, for list items or for the situation message strip embedded in business apps.

It must include:

- Situation title
- Date of occurrence
- Situation description

**Examples**

- Situation message strip
- Situation notification

![](https://www.sap.com/design-system/fiori-design-web/v1-154/discover/sap-products/sap-s4hana-only/situation-handling/media_133ddd79a4a804de40c21c4da32e3600f926705fb.png?width=750&format=png&optimize=medium)

![](https://www.sap.com/design-system/fiori-design-web/v1-154/discover/sap-products/sap-s4hana-only/situation-handling/media_1ac2e1942f55abe1ecfc55eeb0e3accc4474e0bb4.png?width=750&format=png&optimize=medium)

<a id="page-situation-preview"></a>

### Situation Preview

The situation preview (M) is used, for example, when selecting a situation indicator.

It includes:

- Description of a situation
- Navigation to detail view

**Examples**

- Situation card
- Situation preview

![](https://www.sap.com/design-system/fiori-design-web/v1-154/discover/sap-products/sap-s4hana-only/situation-handling/media_14756d0b482a3c93abd784d19dbdc8b73581ba44e.png?width=750&format=png&optimize=medium)

![](https://www.sap.com/design-system/fiori-design-web/v1-154/discover/sap-products/sap-s4hana-only/situation-handling/media_131902548886313bf26e099733af264672e18d723.png?width=750&format=png&optimize=medium)

<a id="page-situation-detail-view"></a>

### Situation Detail View

The situation detail view (L) is displayed on the situation page in the Situations app or on an object page of a business app.

This view contains a brief description and contextual information that helps the user make an educated decision. It also includes either actions to resolve the situation or navigation options to related applications, or both actions and navigation options.

**Examples**

- Situation page
- Object page section

Texts for the User

Describe the situation to the users in a way that supports them in understanding and resolving the issue. For guidance, see: [Situation Handling Framework – UI Text Guidelines](../../../../foundations/writing-and-wording/ux-writing/situation-handling-framework-ui-text-guidelines.md#page-top).

Situation Proposals

Where possible, offer concrete actions that can close a situation, such as *Assign Contract* and *Reschedule Purchase*. If the solution is more complex, offer navigation options to related business apps.

![Situation detail view](https://www.sap.com/design-system/fiori-design-web/v1-154/discover/sap-products/sap-s4hana-only/situation-handling/media_1cfefd8ff24edbd23f6a40392dca3a11f285dae5e.png?width=750&format=png&optimize=medium)

*Situation detail view*

information

For more information about the components and their use, see:

- [Situation Handling Controls](situation-handling-controls.md#page-top)
- [Overview in a Situations App](overview-in-a-situations-app.md#page-top)
- [Situation Detail View](situation-detail-view.md#page-top)

For best practices for informing users, see: [Situation Handling Framework – UI Text Guidelines](../../../../foundations/writing-and-wording/ux-writing/situation-handling-framework-ui-text-guidelines.md#page-top).

<a id="page-behavior-and-interaction"></a>

## Behavior and Interaction

Situations are displayed in various locations in the SAP Fiori environment. The navigation adheres to the principle of progressive disclosure in a well-defined way.

![Navigation paths](https://www.sap.com/design-system/fiori-design-web/v1-154/discover/sap-products/sap-s4hana-only/situation-handling/media_1baf018e6463a2281b642e95a175ef0f6df7d07c0.png?width=750&format=png&optimize=medium)

*Navigation paths*

The navigation paths take various use scenarios into consideration. Here are some examples:

**A. Navigation from a situation card or a notification**

Users select a [situation card](situation-handling-controls.md#page-situation-card) on the *My Home* page or a notification on SAP Fiori launchpad **(1)** and navigate to the [situation detail view](../situation-handling.md). Depending on the configuration, this is the situation page in the [My Situations – Extended](https://help.sap.com/docs/SAP_S4HANA_CLOUD/a630d57fc5004c6383e7a81efee7a8bb/5137227e8fce4240830d20a875b99704.html?locale=en-US) app **(4)** or an object page in a business app **(5)**.

**B. Navigation from the Situations app**

Users open the Situations app **(2)** and it displays the list of situations **(2.1)** in their area of responsibility. They select a situation to navigate to the [situation detail view](../situation-handling.md), **(4)** or **(5)** depending on the configuration.

**C. Navigation from the situation indicator displayed with a list item in a business app**

In a business app **(3)**, users choose the [interactive situation indicator](situation-handling-controls.md#page-interactive-situation-indicator) next to a list item and a popover displays the [situation preview](situation-handling-controls.md#page-situation-preview-m) **(3.1)**. They select *Show Details* to navigate to the [situation detail view](https://www.sap.com/design-system/fiori-design-web/foundations/ai-and-joule-design/guidelines/situation-handling#situation-detail-view), **(4)** or **(5)** depending on the configuration.

**D. Navigation from the situation indicator in the header of a business app**

In a business app, on an object page, users select the [interactive situation indicator](situation-handling-controls.md#page-interactive-situation-indicator) **(3.2)** after the object page title and a popover displays the [situation preview](situation-handling-controls.md#page-situation-preview-m) **(3.3)**. They select *Show Details* to navigate to the [situation detail view](../situation-handling.md), **(4)** or **(5)** depending on the configuration.

<a id="page-related-links"></a>

## Related Links

Related Guidelines

- [Situation Handling Controls](situation-handling-controls.md#page-top)
- [Overview in a Situations App](overview-in-a-situations-app.md#page-top)
- [Situation Detail View](situation-detail-view.md#page-top)
- [Situation Handling Framework – UI Text Guidelines](../../../../foundations/writing-and-wording/ux-writing/situation-handling-framework-ui-text-guidelines.md#page-top)
- [Situation Handling in SAP Community with Best Practices](https://community.sap.com/topics/intelligent-situation-handling?lng=en)

Implementation

- [Situation Handling in SAP S/4HANA](https://help.sap.com/docs/SAP_S4HANA_ON-PREMISE/8308e6d301d54584a33cd04a9861bc52/516c8ecb7462453ca430a42481cc33ec.html?locale=en-US)
- [Situation Handling in SAP S/4HANA Cloud](https://help.sap.com/docs/SAP_S4HANA_CLOUD/a630d57fc5004c6383e7a81efee7a8bb/516c8ecb7462453ca430a42481cc33ec.html?locale=en-US)
- [Intelligent Situation Handling on SAP Business Technology Platform](https://help.sap.com/docs/intelligent-situation-automation?version=LATEST&locale=en-US)

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/discover/sap-products/sap-s4hana-only/situation-handling/situation-handling": {"": "page-top", "situation-handling": "page-top", "intro": "page-intro", "when-to-use": "page-when-to-use", "components-for-progressive-disclosure": "page-components-for-progressive-disclosure", "situation-indicator": "page-situation-indicator", "description-of-a-situation": "page-description-of-a-situation", "situation-preview": "page-situation-preview", "situation-detail-view": "page-situation-detail-view", "behavior-and-interaction": "page-behavior-and-interaction", "related-links": "page-related-links"}} -->
