# AI Input Assistance

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/discover/frameworks/sap-fiori-elements/ai-features/ai-input-assistance)

<a id="page-intro"></a>

## Intro

AI input assistance eases data entry for a new or existing object by recommending values for the input fields, based on previous input or business data. The intelligent suggestions are displayed as recommended values in the input fields for users to accept or to reject.

After the user rejects a recommended value, the AI input assistance doesn’t recommend it again until the user ends the “object session,” by saving and closing the object. Instead, it recommends other available values.

All values rejected in one object session become available for recommendation again in the next session after the user reopens the closed object or opens another object to create or edit it.

AI input assistance is available in applications developed with SAP Fiori elements for OData V4.

![A screenshot of a computer AI-generated content may be incorrect.](https://www.sap.com/design-system/fiori-design-web/v1-154/discover/frameworks/sap-fiori-elements/ai-features/media_1281d3b8dc3fe49b96107778160bbda4d82ed62ab.png?width=750&format=png&optimize=medium)

*Input field with grouped recommendations and autocomplete suggestions*

<a id="page-when-to-use"></a>

## When to Use

Do

Use the AI input assistance in workflows where the user enters data in input fields on the object page:

- To streamline repetitive or common actions, for example, creating many objects of the same type
- To enhance and speed up the user’s workflow
- When previously entered data is available to propose with intelligent recommendations for input fields

Don't

Don’t use the AI input assistance:

- When the user’s intent is unpredictable
- To provide recommendations unrelated to AI

information

Input assistance isn't available for the following fields:

- Fields without value help (except those with a dropdown list)
- Fields with multiple values
- Custom fields
- Fields that have more than one key field in their value help entity. For example, if the field "Plant" has two key fields, namely "PlantID" and ''RegionID", to uniquely identify a given plant, the field "Plant" must be excluded from providing recommendations.

<a id="page-anatomy"></a>

## Anatomy

The AI input assistance extends the following components and properties to enable new AI-specific interactions:

- [Input field](../../../../ui-elements/input-field.md#page-top)
- Input field with [autocomplete suggestions](../../../../ui-elements/input-field.md) and [grouping](../../../../ui-elements/input-field.md#usage-grouping)
- Input field with [tabular suggestions](../../../../ui-elements/input-field.md) and [grouping](../../../../ui-elements/input-field.md#usage-grouping)
- Unaccepted recommendations [message box](../../../../ui-elements/message-box.md#page-top)

<a id="page-input-field"></a>

### Input Field

1. **Label**
2. **AI-recommended value** is displayed in placeholder text
3. **Input field** in the information value state

![](https://www.sap.com/design-system/fiori-design-web/v1-154/discover/frameworks/sap-fiori-elements/ai-features/media_1ed54a6e537adc996cf939a0789d7d58e103fe3c9.png?width=750&format=png&optimize=medium)

Anatomy of the input field

<a id="page-grouped-recommendations-and-suggestions"></a>

### Grouped Recommendations and Suggestions

1. **Message strip** at the top of the select dropdown displays a message to inform the user of the AI recommendations
2. **Group header “Recommendations”** followed by the AI-recommended values in the dropdown
3. **Group header “Other”** followed by the remaining items in the dropdown

![A screenshot of a computer AI-generated content may be incorrect.](https://www.sap.com/design-system/fiori-design-web/v1-154/discover/frameworks/sap-fiori-elements/ai-features/media_14a653b739d72a733b9572e6f831c55fb42cc0425.png?width=750&format=png&optimize=medium)

Anatomy of the input field control with grouped recommendations and suggestions

<a id="page-unaccepted-recommendations-message-box"></a>

### Unaccepted Recommendations Message Box

![](https://www.sap.com/design-system/fiori-design-web/v1-154/discover/frameworks/sap-fiori-elements/ai-features/media_12b61966b20b63752b813cee3fb58c674ea80cf97.png?width=750&format=png&optimize=medium)

Anatomy of the ‘Unaccepted Recommendations’ dialog

1. **Information icon and header**
2. **Label of each input field** with the value of the unaccepted recommendation
3. **Footer with buttons** for accepting the recommendations, ignoring them, or continuing to edit the object by closing the dialog without acting on the recommendations

<a id="page-behavior--interaction"></a>

## Behavior \& Interaction

Recommendations are displayed in empty input fields on an object page in both create and edit modes.

The display of additional recommendations or new recommended values are triggered when the user:

- Scrolls to a new section
- Displays a new tab
- Creates a new table row inline
- Refreshes the object page
- Changes the value of a field that is configured for recommendation update

The user can accept or reject the recommendations:

- Individually via the input field
- As a group in the *Unaccepted Recommendations* dialog

After the user rejects a recommended value, the AI input assistance doesn’t recommend it again until the user ends the “object session,” by saving and closing the object. Instead, it recommends other values, if available.

All values rejected in one object session become available for recommendation in the next session after the user reopens the closed object or opens another one to create or edit it.

<a id="page-accepting-or-rejecting-recommendations-in-the-input-field"></a>

### Accepting or Rejecting Recommendations in the Input Field

![](https://www.sap.com/design-system/fiori-design-web/v1-154/discover/frameworks/sap-fiori-elements/ai-features/media_10b55825b4d32ae9aedd4643d910461b9f1680c0f.png?width=750&format=png&optimize=medium)

Input field with recommendations

**A.** The input field displays the recommended value in the information value state and placeholder text. Only one recommended value is visible in the field, although there may be others.

**B.** The user selects the input field, and the dropdown menu is displayed with a message strip that highlights the recommended value or values.

- To accept a recommended value, the user selects it from the dropdown.
- To reject the recommended value, the user selects a different value.

**C.** The input field displays the selected value in a regular state.

<a id="page-accepting-or-rejecting-recommendations-in-the-unaccepted-recommendations-dialog"></a>

### Accepting or Rejecting Recommendations in the “Unaccepted Recommendations” Dialog

The *Unaccepted Recommendations* dialog is displayed after the user selects the create or save action, before acting on all the recommendations for each input field.

In the dialog, the user selects the actions to apply to all the unaccepted recommendations or the action to continue editing the object.

<a id="page-unaccepted-recommendations-dialog"></a>

#### Unaccepted Recommendations Dialog

\<div\> \<div\>Button\</div\> \<div\>Result\</div\> \</div\> \<div\> \<div\> \<p\>\<em\>Accept and Create\</em\>\</p\> \<p\>\<em\>Accept and Save\</em\>\</p\> \</div\> \<div\> \<p\>All AI input assistance recommendations are accepted for the corresponding input fields.\</p\> \<p\>If all the required fields have values, the object is also created or saved.\</p\> \<p\>If not, the create or save action is blocked. An error is displayed in the message popover.\</p\> \</div\> \</div\> \<div\> \<div\> \<p\>\<em\>Reject and Create\</em\>\</p\> \<p\>\<em\>Reject and Save\</em\>\</p\> \</div\> \<div\> \<p\>All AI input assistance recommendations are rejected from the corresponding input fields.\</p\> \<p\>If all the required fields have values, the object is created or saved.\</p\> \<p\>If not, the create or save action is blocked. An error is displayed in the message popover.\</p\> \</div\> \</div\> \<div\> \<div\>\<em\>Continue Editing\</em\>\</div\> \<div\>All unaccepted recommendations remain on the object page.\</div\> \</div\>

<a id="page-related-links"></a>

## Related Links

<a id="page-elements-and-controls"></a>

#### Elements and Controls

- [Object Page](../../../../page-types/floorplans/object-page.md#page-top)
- [Input Field](../../../../ui-elements/input-field.md#page-top)
- [Message Box](../../../../ui-elements/message-box.md#page-top)

<a id="page-implementation"></a>

#### Implementation

- [Object Page](https://sapui5.hana.ondemand.com/#/entity/sap.uxap.HeaderFacetPattern/sample/sap.uxap.sample.ObjectPageWithLinksAndObjectStatus)
- [Input Field](https://sapui5.hana.ondemand.com/#/entity/sap.m.Input/sample/sap.m.sample.InputGrouping)
- [Message Box](https://sapui5.hana.ondemand.com/#/entity/sap.m.MessageBox/sample/sap.m.sample.MessageBox)

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/discover/frameworks/sap-fiori-elements/ai-features/ai-input-assistance": {"": "page-top", "ai-input-assistance": "page-top", "intro": "page-intro", "when-to-use": "page-when-to-use", "anatomy": "page-anatomy", "input-field": "page-input-field", "grouped-recommendations-and-suggestions": "page-grouped-recommendations-and-suggestions", "unaccepted-recommendations-message-box": "page-unaccepted-recommendations-message-box", "behavior--interaction": "page-behavior--interaction", "accepting-or-rejecting-recommendations-in-the-input-field": "page-accepting-or-rejecting-recommendations-in-the-input-field", "accepting-or-rejecting-recommendations-in-the-unaccepted-recommendations-dialog": "page-accepting-or-rejecting-recommendations-in-the-unaccepted-recommendations-dialog", "unaccepted-recommendations-dialog": "page-unaccepted-recommendations-dialog", "related-links": "page-related-links", "elements-and-controls": "page-elements-and-controls", "implementation": "page-implementation"}} -->
