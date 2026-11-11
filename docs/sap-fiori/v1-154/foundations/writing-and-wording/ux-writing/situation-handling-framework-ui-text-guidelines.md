# Situation Handling Framework – UI Text Guidelines

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/writing-and-wording/ux-writing/situation-handling-framework-ui-text-guidelines)

<a id="page-intro"></a>

## Intro

This guideline applies to the texts that you can define for [Situation Handling](https://help.sap.com/docs/SAP_S4HANA_CLOUD/a630d57fc5004c6383e7a81efee7a8bb/516c8ecb7462453ca430a42481cc33ec.html). The guidelines apply to the ***standard framework*** and the ***extended framework.*** The goal of this guideline is to provide you with formulation patterns and best practices to support you when creating text.

In general, there are two categories:

<a id="page-configuration-texts"></a>

#### Configuration texts:

[Configuration texts](situation-handling-framework-ui-text-guidelines.md#page-configuration-texts-1) describe technical objects defined by extensibility specialists and key users. Meaningful names and proper descriptions support the user in modeling situations using these apps:

- *Manage Situation Types*
- *Manage Situation Types – Extended*
- *Manage Situation Scenarios*
- *Manage Situation Objects*

<a id="page-end-user-texts"></a>

#### End user texts:

[End user texts](situation-handling-framework-ui-text-guidelines.md#page-end-user-texts-1) describe the business situation displayed to the users who are responsible for solving a situation. A precise description and recommendations on how to solve a situation support the user and ultimately optimize the business process. The user texts are displayed through various channels:

- *My Situations*
- *My Situations – Extended*
- SAP Fiori launchpad notifications
- Email notifications
- Related business apps

<a id="page-configuration-texts-1"></a>

## Configuration Texts

You configure Situation Handling in a layered approach:

- Standard framework: *situation templates* and *situation types*
- Extended framework: *situation objects*, *situation scenarios*, *situation templates*, and *situation types*

Configuration texts ***describe these objects and their elements***. The items and elements are ***visible throughout the various layers***. Therefore, they should be ***meaningful and consistent*** to help extensibility specialists and key users choosing the relevant elements.

There are three types of configuration text:

- [ID](situation-handling-framework-ui-text-guidelines.md#page-id)
- [Name](situation-handling-framework-ui-text-guidelines.md#page-name)
- [Description](situation-handling-framework-ui-text-guidelines.md#page-description)

These elements are often used in combination. Make sure that they complement each other.

Don’t use the terms “object”, “scenario”, “situation”, “situation handling”, or “notification” (or abbreviations or variants thereof, such as “sit” ). The use is already implicit from the context of the object.

![Example of configuration texts:\<br /\> (1) ID\<br /\> (2) Name\<br /\> (3) Description](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/writing-and-wording/ux-writing/media_1ceba85e2a0519b5016378ad08e04e98de45fc1fb.png?width=750&format=png&optimize=medium)

*Example of configuration texts: (1) ID (2) Name (3) Description*

<a id="page-id"></a>

### ID

<a id="page-use"></a>

#### Use

IDs are non-translatable unique object IDs in the system (such as situation object or situation scenario) and their elements (such as structures or events).

<a id="page-guidelines-1"></a>

#### Guidelines

- Use a combination of a prefix and a descriptive name.
- Ensure that the prefixes are meaningful and used consistently.
- Avoid abbreviations in descriptive names unless needed because of length limitations.
- If you need to create a variant of an existing ID, add a suffix: use an underscore and count up by one.

<a id="page-ids-for-situation-objects-situation-scenarios-situation-templates-and-situation-types"></a>

#### IDs for Situation Objects, Situation Scenarios, Situation Templates, and Situation Types

<a id="page-guidelines-2"></a>

##### Guidelines

- Use a prefix that is commonly known to SAP experts and represents the business area or industry it’s used for. For example, you want to clearly distinguish between Sales Order, Purchase Order, and Service Order.
- If required, you can also combine prefixes to express subareas, such as **FIN\_APM** for Advanced Payment Management in Finance.

<a id="page-examples"></a>

##### Examples

**Prefixes for business areas**

- **CA\_** for Cross Applications
- **ENG\_** for R\&D / Engineering
- **FIN\_** for Finance
- **MAN\_** for Manufacturing
- **PROC\_** for Procurement
- **SD\_** for Sales…

**Prefixes for industries**

- **ISA**\_ for Automotive
- **ISAD**\_ for Defense
- **ISPRS**\_ for Professional Services
- **PSM**\_ for Public Sector…

- After the prefix, use a descriptive name.

- *Situation object*: **SD\_SALES\_QUOTATION**
- *Situation scenario*: **SD\_QUOTATION\_VALIDITY**
- *Situation template*: **SD\_OBSOLETE\_SALES\_QUOTATION**

- If you need to create a new version or variant of an element for which an ID already exists, add a suffix: use an underscore and count up by one.

- *Situation object*: **SD\_SALES\_QUOTATION\_2**
- *Situation scenario*: **SD\_QUOTATION\_VALIDITY\_2**
- *Situation template*: **SD\_OBSOLETE\_SALES\_QUOTATION\_2**

<a id="page-ids-for-elements-in-situation-objects"></a>

##### IDs for Elements in Situation Objects

<a id="page-guidelines-3"></a>

##### Guidelines

- The elements you define in *situation objects* are used in all other Situation Handling configuration apps. Therefore, use the naming pattern of prefix and meaningful name as described above.
- The IDs used in *situation objects* are local IDs, which means they’re not unique. We recommend that you use the prefixes below for the elements in the table:

| Element | Prefix | Example |
| --- | --- | --- |
| Value Help Service ID | **VH\_** | **VH\_SALES** |
| Structure ID | **CDS\_** for CDS views **MEM\_** for in memory structures | **CDS\_SALESORDERITEM** **MEM\_SYSTEMMESSAGES** |
| Event ID | **EV\_** | **EV\_CHANGED** |
| Navigation ID | **NAV\_** | **NAV\_MANAGE\_SALESORDER** |
| Callback ID | **CB\_** | **CB\_DELETE\_SALESORDERITEM** |
| Action ID | **ACT\_** | **ACT\_MANAGE\_SALESORDER** |

<a id="page-name"></a>

### Name

<a id="page-use-1"></a>

#### Use

In most cases, names describe the object IDs in the system and their elements in a short and human-readable way. Like IDs, they are visible in all Situation Handling configuration apps. Names are not unique.

<a id="page-guidelines-4"></a>

#### Guidelines

- Use nouns.
- Use title case.
- Explain the object referring to the ID. You can use the same structure you used in the ID without the business area or industry prefix: Example ID: **WLF\_FCADOC**, corresponding name: **Freight Cost Allocation Document**.
- Remember not to mention the terms “object”, “scenario”, “situation”, “situation handling”, or “notification” (or abbreviations or variants thereof, such as “sit”).
- Use a meaningful text that will help the user find the right object in the subsequent configuration steps. Don’t just copy the ID.
- Be as concise as possible to save space. Leave out unnecessary articles or verbs.
- Don’t end with a period.

<a id="page-examples-1"></a>

##### Examples

- *Situation object*: **Sales Quotation**
- *Situation scenario*: **Sales Quotation Validity**

<a id="page-name-for-template-and-trigger"></a>

##### Name for Template and Trigger

Template and trigger name are special cases. Sometimes, they show the result of a process, a changing status, or an action that has already been performed or will be performed. This means you can add the participle of a verb. Additionally, the trigger refers to the object on which the action has been performed.

- Template and event-based trigger name

  - Use a noun to name the corresponding template or trigger object, for example, **Contract**
  - Use a participle to describe the action that has happened in the past or will happen, for example, **Created**, **Approaching**
  - Use the pattern: Object – Participle

<a id="page-examples-2"></a>

##### Examples

- **Contract Created**
- **Project Budget Threshold Exceeded**
- **Cancellation Deadline Approaching**

- Batch-based trigger name
  - Because batches are periodically performed checks, use the pattern: **Periodical** – Object – **Check**

<a id="page-example"></a>

##### Example

- **Periodical Contract Check**

<a id="page-description"></a>

### Description

<a id="page-use-2"></a>

#### Use

The description provides additional details about objects in the system and their elements, mostly to enhance an ID and name. Descriptions are visible in the various Situation Handling configuration apps.

information

For guidelines about the *Button Description* and *Situation Text Description* fields, see [Buttons](https://www.sap.com/design-system/fiori-design-web/v1-151/foundations/writing-and-wording/ux-writing/situation-handling-framework-ui-text-guidelines#buttons) and [Situation Display](https://www.sap.com/design-system/fiori-design-web/v1-151/foundations/writing-and-wording/ux-writing/situation-handling-framework-ui-text-guidelines#situation-display) in the [End User Texts](https://www.sap.com/design-system/fiori-design-web/v1-151/foundations/writing-and-wording/ux-writing/situation-handling-framework-ui-text-guidelines#end-user-texts-1) section.

<a id="page-guidelines-5"></a>

#### Guidelines

- Don’t just copy the name.
- Start with a verb.
- If there are similar objects, make sure you provide a description that clearly distinguishes them and emphasize the differences.
- End with a period.

<a id="page-examples-3"></a>

##### Examples

- *Situation object*: Describe how this object is used in Situation Handling and which of its features are relevant. Example name: **Collector**, corresponding description: **Contains all system messages that are relevant for Financial Accounting**.
- *Situation scenario*: Describe the business scope, which is covered by the scenario: **Covers all application jobs in Financial Accounting and its associated system messages that can be used to monitor occurring messages.**
- *Situation template*: Describe the specific use case: **Inform the financial accounting specialist if there are issues in payment dunning runs.**

<a id="page-end-user-texts-1"></a>

## End User Texts

There are three types of text that you can create and that are displayed to end users:

- [Situation Display](situation-handling-framework-ui-text-guidelines.md#page-situation-display): information about the situation displayed in apps, such as notifications, or in public channels, such as email.
- [Buttons](situation-handling-framework-ui-text-guidelines.md#page-buttons): texts in buttons that help end users solve a situation.
- [Labels](situation-handling-framework-ui-text-guidelines.md#page-labels): texts for columns and sections that help end users to better understand the context of a situation.

<a id="page-situation-display"></a>

### Situation Display

In the Situation Display section of the *Manage Situation Types* or *Manage Situation Types – Extended* app, you can specify the texts with which users are informed about situations. This includes the following texts:

- Situation texts displayed in the *My Situations* app (when defined in the *Manage Situation Types* app) and *My Situations – Extended* app (when defined in the *Manage Situation Types – Extended* app)
- Situation texts displayed directly in the corresponding business app
- Notification texts shown on SAP Fiori launchpad
- Notification texts shown in public channels, such as email

The texts, except public notification channels, can embed variables that contain information from the anchor object, the trigger object, or from the event.

<a id="page-use-3"></a>

#### Use

The title summarizes the situation. It helps end users to see, at a glance, what the situation is about. Text fields have different labels in the configuration apps of the *standard framework* and the *extended framework* of Situation Handling.

In the *Manage Situation Types* app, the same title is used for both in-app messages and notification texts on SAP Fiori launchpad.

In the *Manage Situation Types – Extended* app, the same title is used for the situation and the notification, but it can also be changed.

In the template, you can see a preview as it appears in an app or notification.

![Extended Framework: Title, Notification Title](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/writing-and-wording/ux-writing/media_18f88f2bb40212b3f07fa1bd41927aafd22bf41be.png?width=750&format=png&optimize=medium)

*Extended Framework: Title, Notification Title*

![Standard Framework: Short Description](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/writing-and-wording/ux-writing/media_1e1e1f28c5ebaf57360b7d0cd4d04b92d4fee6c1f.png?width=750&format=png&optimize=medium)

*Standard Framework: Short Description*

<a id="page-guidelines-6"></a>

##### Guidelines

- Phrase the text with the end user in mind. This may differ from the template name you defined.
- Use title case.
- Don’t end with a period, even if your text is a (short) sentence.\
  Reason: The short descriptions can also appear in a list (table), so a consistent format is required. Most short description texts will not be a complete sentence.

<a id="page-examples-4"></a>

##### Examples

- Staffing Request Updated Soon
- Digital License Nearly Used Up
- Blocked Invoice Overdue Soon
- Ticket Sales Low
- Overbooked Flight

<a id="page-details-text"></a>

##### Details Text

<a id="page-use-4"></a>

##### Use

The details text describes the situation with additional details to help business users respond to the situation.

The text fields have different labels in the configuration apps of the standard framework and the extended framework for Situation Handling.

In the template, you can see a preview as it appears in an app or notification.

![Extended Framework: Description, Notification Text, Public Text](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/writing-and-wording/ux-writing/media_17174601fc9e0e7021bc8c5000be8eb99ba92770e.png?width=750&format=png&optimize=medium)

*Extended Framework: Description, Notification Text, Public Text*

![Standard Framework: Message Details, Secure Notification Details, Public Notification Details](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/writing-and-wording/ux-writing/media_1f9592d49c8893d32bfe4036a055cfda637f733cc.png?width=750&format=png&optimize=medium)

*Standard Framework: Message Details, Secure Notification Details, Public Notification Details*

<a id="page-guidelines-7"></a>

##### Guidelines

- Don’t just repeat the short description or title.
- Start with describing the condition or facts that have happened.

  - Present: **Delivery date of item \<item\> of purchase requisition \<requisition\> is about to expire.; The flight \<airline\> \<connection\> on \<date\> has a critical eco index of \<index\>%.**
  - Past: **An error occurred while requesting market data**.
  - Future: **The purchase contract \<contract\> will expire soon**.
- Continue with a call to action: **Check the inconsistencies**. Only use “please” if it’s absolutely necessary.
- Write full sentences in sentence case.
- End with a period.
- You can use a maximum of 15 variables. If you include variables, ensure that their meaning is clear in your context.

Texts for public notification channels do not allow variables because they appear outside the SAP Fiori launchpad (for example, email notifications). They are not allowed to contain sensitive information.

<a id="page-examples-5"></a>

##### Examples

- **The project manager has updated the staffing requirements in the resource request. Check the staffed resources in the Resource Management app.**
- **You have used 80% of your digital access entitlement. Please renew the license if you want to continue using this service.**
- **A staffing request was updated. Check the staffed resources in the Resource Management app.**
- **You have nearly used up your digital access entitlement. Please renew the license if you want to continue using this service.**

<a id="page-buttons"></a>

### Buttons

<a id="page-use-5"></a>

#### Use

You can configure the buttons for the *My Situations – Extended* app that are displays on the *situation page* for solution proposals and navigation to related business apps. The configuration takes part in the *Manage Situation Objects* app. A button consists of a name and a description.

You can see a preview of the button in the *Manage Situation Objects* app.

![Definition of buttons in the Manage Situation Objects app](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/writing-and-wording/ux-writing/media_13e01c602d25e2954329cef5b205c0a215e4d48b1.png?width=750&format=png&optimize=medium)

*Definition of buttons in the Manage Situation Objects app*

<a id="page-callback-actions"></a>

### Callback Actions

<a id="page-use-6"></a>

#### Use

Callback actions are transactions that close situations. The buttons for callback actions are displayed in the My Situations – Extended app under “Solution Proposals”.

![Buttons under](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/writing-and-wording/ux-writing/media_1a027fc56e494b76977be90e534ffa6054def7759.png?width=750&format=png&optimize=medium)

*Buttons under "Solution Proposals"*

<a id="page-callback-action-button-name"></a>

##### Callback Action: Button Name

<a id="page-guidelines-8"></a>

##### Guidelines

- Use title case.
- Start with a verb describing which action is triggered followed by a noun.
- Don’t end with a period.

<a id="page-examples-6"></a>

##### Examples

- **Cancel Bookings**
- **Release Collective Settlement Document**

<a id="page-callback-action-button-description"></a>

##### Callback Action: Button Description

<a id="page-guidelines-9"></a>

##### Guidelines

- Don’t just repeat the button name.
- Describe in detail which action is performed.
- Don’t end with a period.

<a id="page-examples-7"></a>

##### Examples

- **Set flight status to unscheduled**
- **Change bookings to the next flight with the same airline and connection ID**
- **Upgrade economy passengers to business class**

<a id="page-navigation-targets"></a>

##### Navigation Targets

<a id="page-use-7"></a>

##### Use

Navigation targets lead to business apps that help end users resolve a situation. The buttons for navigation targets are displayed in the *My Situations – Extended* app under “Related Apps”.

![Navigation targets under](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/writing-and-wording/ux-writing/media_1f9e944d6c0aaaf85cd07db3dbe310d20f2c68382.png?width=750&format=png&optimize=medium)

*Navigation targets under "Related apps"*

<a id="page-navigation-targets-button-name"></a>

##### Navigation Targets: Button Name

<a id="page-guidelines-10"></a>

##### Guidelines

- Use the app name in title case.

<a id="page-example-1"></a>

##### Example

- **Manage Purchase Contracts**

<a id="page-navigation-targets-button-description"></a>

##### Navigation Targets: Button Description

<a id="page-guidelines-11"></a>

##### Guidelines

- Don’t just repeat the button name.
- Provide additional information such as the specific page that opens in the target app or which specific item is displayed.
- Use sentence style.
- Don’t end with a period.

<a id="page-examples-8"></a>

##### Examples

- **Maintain flight booking details**
- **Check the key fields of the freight cost allocation document**

<a id="page-labels"></a>

### Labels

<a id="page-use-8"></a>

#### Use

In the *Manage Situation Scenarios* app, you customize the layout for the *My Situations – Extended* app. This includes the labels for columns and sections. They help end users to better understand the context of a situation. You can find more information about where the labels are displayed in the [documentation on SAP Help Portal](https://help.sap.com/docs/SAP_S4HANA_CLOUD/a630d57fc5004c6383e7a81efee7a8bb/71557c869a5643c48492d10c2a1cff56.html).

<a id="page-guidelines-12"></a>

#### Guidelines

- Use title case.
- Use nouns.
- Don’t end with a period.

Columns and sections that refer to anchor object data should be labeled with the same name as the object, for example: Sales Order, Material, Supplier.

Columns and sections that refer to the trigger object should have a generic label if the scenario configuration includes more than one situation trigger, for example: *Additional Information*.

<a id="page-resources"></a>

## Resources

<a id="page-elements-and-controls-1"></a>

#### Elements and Controls

- [Situation Handling](../../../discover/sap-products/sap-s4hana-only/situation-handling-guidelines.md#page-top) (guidelines)

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/foundations/writing-and-wording/ux-writing/situation-handling-framework-ui-text-guidelines": {"": "page-top", "situation-handling-framework--ui-text-guidelines": "page-top", "intro": "page-intro", "configuration-texts": "page-configuration-texts", "end-user-texts": "page-end-user-texts", "configuration-texts-1": "page-configuration-texts-1", "id": "page-id", "use": "page-use", "guidelines-1": "page-guidelines-1", "ids-for-situation-objects-situation-scenarios-situation-templates-and-situation-types": "page-ids-for-situation-objects-situation-scenarios-situation-templates-and-situation-types", "guidelines-2": "page-guidelines-2", "examples": "page-examples", "ids-for-elements-in-situation-objects": "page-ids-for-elements-in-situation-objects", "guidelines-3": "page-guidelines-3", "name": "page-name", "use-1": "page-use-1", "guidelines-4": "page-guidelines-4", "examples-1": "page-examples-1", "name-for-template-and-trigger": "page-name-for-template-and-trigger", "examples-2": "page-examples-2", "example": "page-example", "description": "page-description", "use-2": "page-use-2", "guidelines-5": "page-guidelines-5", "examples-3": "page-examples-3", "end-user-texts-1": "page-end-user-texts-1", "situation-display": "page-situation-display", "use-3": "page-use-3", "guidelines-6": "page-guidelines-6", "examples-4": "page-examples-4", "details-text": "page-details-text", "use-4": "page-use-4", "guidelines-7": "page-guidelines-7", "examples-5": "page-examples-5", "buttons": "page-buttons", "use-5": "page-use-5", "callback-actions": "page-callback-actions", "use-6": "page-use-6", "callback-action-button-name": "page-callback-action-button-name", "guidelines-8": "page-guidelines-8", "examples-6": "page-examples-6", "callback-action-button-description": "page-callback-action-button-description", "guidelines-9": "page-guidelines-9", "examples-7": "page-examples-7", "navigation-targets": "page-navigation-targets", "use-7": "page-use-7", "navigation-targets-button-name": "page-navigation-targets-button-name", "guidelines-10": "page-guidelines-10", "example-1": "page-example-1", "navigation-targets-button-description": "page-navigation-targets-button-description", "guidelines-11": "page-guidelines-11", "examples-8": "page-examples-8", "labels": "page-labels", "use-8": "page-use-8", "guidelines-12": "page-guidelines-12", "resources": "page-resources", "elements-and-controls-1": "page-elements-and-controls-1"}} -->
