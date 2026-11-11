# Value States

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/interaction/states/interaction-foundations-value-states)

<a id="page-intro"></a>

## Intro

Value states show the semantic meaning of a UI element in a specific use case and context. A UI element can have only one value state at any given time.

By default, the value states are depicted using the standard semantic colors for the respective theme (such as [Morning Horizon](../../visual/colors/morning-horizon.md#page-semantic-colors)). The following value states are available: none, positive, negative, warning, information, and custom.

**Note on naming:**

These standard names for the value states are generic. They might not reflect the most appropriate term for the state in the business context, or the technical names used in some existing implementations.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/interaction/states/media_16d2d5a627af8f1914830df888979ec0f220c5057.png?width=750&format=png&optimize=medium)

<a id="page-none"></a>

## None

This is the default state of an element. It means that no semantic or industry-specific meaning is assigned to it.

Other names: Neutral

![](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/interaction/states/media_1f7c43d3e18ba1de5188cb4c322727b5fe92708e6.png?width=750&format=png&optimize=medium)

Input – none

**Do**

Use the neutral state:

- Before validation is triggered.
- After successful validation.
- If there is no reason to use another value state.
- If you want to indicate a neutral object status.
- If a message contains non-critical, additional information.

**Don't**

Don’t use the neutral state:

- After validation with problems.
- For information messages. In this case, use the [information value state](interaction-foundations-value-states.md#page-information).

<a id="page-positive"></a>

## Positive

Use this status to convey that the displayed element or value has a positive meaning for the given use case.

Other names: Success (messaging), Good

![](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/interaction/states/media_1c497f1a70fee6d62b18fd830bd2a6af44d01e876.png?width=750&format=png&optimize=medium)

Input – positive

**Do**

Use the positive state:

- If an action or validation was successful.
- If a message indicates that a process was finalized without any issues.

**Don't**

Don’t use the positive state:

- If issues occurred while finalizing a process.
- If issues occurred during validation.

<a id="page-negative"></a>

## Negative

This status is used for elements that carry negative meaning, such as errors. It indicates a bad or negative status or consequence and prevents users from continuing their work.

Other names: Error (messaging), Bad

![](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/interaction/states/media_13e3c6033f1a6bb58cb90470b28508349115b46ea.png?width=750&format=png&optimize=medium)

Input – negative

**Do**

Use the negative state:

- If users need to be prevented from finalizing the current mode or page.
- If validation for the user input failed and the problem must be fixed before the user can continue.
- If a message contains information about an error.
- If the component carries information that requires the user’s immediate attention.

**Don't**

Don’t use the negative state:

- If the user input was validated successfully.
- If the user input was validated and only minor problems occurred.

<a id="page-warning"></a>

## Warning

This state identifies a minor problem or warning that the user should take into consideration. Users can carry on working but might run into an error later.

Other names: Warning (messaging)

![](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/interaction/states/media_19d5ba319a7a5b958d8dd8c0662c8f1c32be5d9af.png?width=750&format=png&optimize=medium)

Input – critical

**Do**

Use the critical state:

- If the current content can be finalized but doing so might lead to an error later.
- If the user input was validated and a minor problem occurred. It is possible to continue without fixing the problem, but doing so might lead to an error later.
- If a message contains information about a warning.

**Don't**

Don’t use the critical state:

- If the input was validated successfully.
- If the user input was validated and a major problem occurred.

<a id="page-information"></a>

## Information

Depending on the component, this state can be enabled for the following cases:

- If used with inputs and any other form components, this state can indicate an **AI suggestion**.
- If used in a list, as a text, or in any type of dialog, it can indicate an **information message** or **highlighted element**.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/interaction/states/media_158bbd2b9ba01fbbe53e5b086fe0650072ac34645.png?width=750&format=png&optimize=medium)

Input – information

**Do**

Use the information state:

- If you need to display an information message.
- If you want to draw attention to a component (for example, to highlight that recommendations are available for a field).

**Don't**

Don’t use the information state:

- If the user input was validated successfully.
- If the user input was validated and a major problem occurred.

<a id="page-custom"></a>

## Custom

If there is no suitable semantic state, a custom state can be offered. The exact visualization depends on the colors set (custom state) or what is inherited (inherit state).

**Do**

Use the custom state:

- If additional states are required to support a special business use case.
- If the value states required have different semantics or no semantics.

**Don't**

Don’t use the custom state:

- If one of the value states already provided fits the use case.

<a id="page-semantic-and-industry-specific-colors"></a>

## Semantic and Industry-Specific Colors

<a id="page-semantic-colors"></a>

### Semantic Colors

Semantic colors denote standard value states (such as positive, negative, and warning). Each color has the same basic meaning in all contexts.

<a id="page-industry-specific-colors-indication-colors"></a>

### Industry-Specific Colors (Indication Colors)

Industry-specific colors reflect the color conventions in a line of business or industry (technical name: indication colors). The meaning of each color depends on the business context.

To apply the industry-specific colors, you can use the custom state.

<a id="page-related-links"></a>

## Related Links

<a id="page-components-1"></a>

#### Components

- [Button](../../../ui-elements/button-web-component.md#page-top)
- [Split Button](../../../ui-elements/split-button-web-component.md#page-top)
- [Input](../../../ui-elements/input-web-component.md#page-top)
- [Select](../../../ui-elements/select-web-component.md#page-top)
- [Radio Button](../../../ui-elements/radio-button-web-component.md#page-top)
- [List](../../../ui-elements/list-web-component.md#page-top)
- [Dialog](../../../ui-elements/dialog-web-component.md#page-top)
- [Switch](../../../ui-elements/switch-web-component.md#page-top)

<a id="page-design-system-foundations-1"></a>

#### Design System Foundations

- [Semantic Colors](../../visual/colors/morning-horizon.md#page-semantic-colors) (Morning Horizon)
- [Indication Colors](../../visual/colors/morning-horizon.md#page-indication-colors) (Morning Horizon)
- [States](../interaction-design-foundations-states.md#page-top)

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/foundations/interaction/states/interaction-foundations-value-states": {"": "page-top", "value-states": "page-top", "intro": "page-intro", "none": "page-none", "positive": "page-positive", "negative": "page-negative", "warning": "page-warning", "information": "page-information", "custom": "page-custom", "semantic-and-industry-specific-colors": "page-semantic-and-industry-specific-colors", "semantic-colors": "page-semantic-colors", "industry-specific-colors-indication-colors": "page-industry-specific-colors-indication-colors", "related-links": "page-related-links", "components-1": "page-components-1", "design-system-foundations-1": "page-design-system-foundations-1"}} -->
