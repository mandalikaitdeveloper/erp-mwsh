# Value States

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/interaction/interaction-foundations-value-states)

<a id="page-intro"></a>

## Intro

Value states show the semantic meaning of a UI element in a specific use case and context. A UI element can have only one value state at any given time.

By default, the value states are depicted using the standard semantic colors for the respective theme (such as [Morning Horizon](../visual/colors/morning-horizon.md#page-top)).

<a id="page-variants"></a>

## Variants

The following value states are available:

- [None](states/interaction-foundations-value-states.md#page-none)
- [Positive](states/interaction-foundations-value-states.md#page-positive)
- [Negative](states/interaction-foundations-value-states.md#page-negative)
- [Warning](states/interaction-foundations-value-states.md#page-warning)
- [Information](states/interaction-foundations-value-states.md#page-information)
- [Custom](states/interaction-foundations-value-states.md#page-custom)

<a id="page-none"></a>

### None

This is the default state of an element. It means that no semantic or industry-specific meaning is assigned to it.

:icon-sys-enter-2**Use:**

- Before validation is triggered.
- After successful validation.

:icon-sys-cancel-2**Don’t Use:**

- After validation with problems.
- For information messages. In this case, use the [information](states/interaction-foundations-value-states.md#page-information) value state.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/interaction/media_10e851a8c8f40f08eebacbf1c12e300572e4cecee.png?width=750&format=png&optimize=medium)

*“None” state for an input field*

<a id="page-positive"></a>

### Positive

Use this status to convey that the displayed element or value has a positive meaning for the given use case.

:icon-sys-enter-2**Use:**

- If an action or validation was successful.
- If a message indicates that a process was finalized without any issues.

:icon-sys-cancel-2**Don’t Use:**

- If issues occurred while finalizing a process.
- If issues occurred during validation.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/interaction/media_10485fb32b98df746164fee2e541022f2e26676a6.png?width=750&format=png&optimize=medium)

*“Positive” state for an input field*

<a id="page-negative"></a>

### Negative

This status is used for elements that carry negative meaning, such as errors. It indicates a bad or negative status or consequence and prevents users from continuing their work.

:icon-sys-enter-2**Use:**

- If users need to be prevented from finalizing the current mode or page.
- If validation for the user input failed and the problem must be fixed before the user can continue.
- If a message contains information about an error.
- If the component carries information that requires the user’s immediate attention.

:icon-sys-cancel-2**Don’t Use:**

- If the user input was validated successfully.
- If the user input was validated and only minor problems occurred.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/interaction/media_16dfc994395173e92343c85addc502bde796b970f.png?width=750&format=png&optimize=medium)

*“Negative” state for an input field*

<a id="page-warning"></a>

### Warning

This state identifies a minor problem or warning that the user should take into consideration. Users can carry on working, but might run into an error later on.

:icon-sys-enter-2**Use:**

- If the current content can be finalized, but doing so might lead to an error later on.
- If the user input was validated and a minor problem occurred. It is possible to continue without fixing the problem, but doing so might lead to an error later on.
- If a message contains information about a warning.

:icon-sys-cancel-2**Don’t Use:**

- If the input was validated successfully.
- If the user input was validated and a major problem occurred.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/interaction/media_11c4ec7c87545f0ee74eb8273ba46df20337bc53c.png?width=750&format=png&optimize=medium)

*“Warning” state for an input field*

<a id="page-information"></a>

### Information

Depending on the component, this state can be enabled for the following cases:

- If used with inputs and any other form components, this state can indicate an **AI suggestion**.
- If used in a list, as a text, or in any type of dialog, it can indicate an **information message** or **highlighted element**.

:icon-sys-enter-2**Use:**

- If you need to display an information message.
- If you want to draw attention to a component (for example, to highlight that recommendations are available for a field).

:icon-sys-cancel-2**Don’t Use:**

- If the user input was validated successfully.
- If the user input was validated and a major problem occurred.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/interaction/media_1c6fea4e51fd2b16b4012e9e381f8b4046d4c7b2e.png?width=750&format=png&optimize=medium)

*“Information” state for an input field*

<a id="page-custom"></a>

### Custom

If there is no suitable semantic state, a custom state can be offered. The exact visualization depends on the colors set (custom state) or what is inherited (Inherit state).

:icon-sys-enter-2**Use:**

- If additional states are required to support a special business use case.
- If the value states required have different semantics or no semantics.

:icon-sys-cancel-2**Don’t Use:**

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

- [Button](../../ui-elements/button-web-component.md#page-top)
- [Split Button](../../ui-elements/split-button-web-component.md#page-top)
- [Input](../../ui-elements/input-web-component.md#page-top)
- [Select](../../ui-elements/select-web-component.md#page-top)
- [Radio Button](../../ui-elements/radio-button-web-component.md#page-top)
- [List](../../ui-elements/list-web-component.md#page-top)
- [Dialog](../../ui-elements/dialog-web-component.md#page-top)
- [Switch](../../ui-elements/switch-web-component.md#page-top)

<a id="page-design-system-foundations-1"></a>

#### Design System Foundations

- [Semantic Colors](../visual/colors/morning-horizon.md#page-top) (Morning Horizon)
- [Indication Colors](../visual/colors/morning-horizon.md#page-top) (Morning Horizon)
- [States](interaction-design-foundations-states.md#page-top)

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/foundations/interaction/interaction-foundations-value-states": {"": "page-top", "value-states": "page-top", "intro": "page-intro", "variants": "page-variants", "none": "page-none", "positive": "page-positive", "negative": "page-negative", "warning": "page-warning", "information": "page-information", "custom": "page-custom", "semantic-and-industry-specific-colors": "page-semantic-and-industry-specific-colors", "semantic-colors": "page-semantic-colors", "industry-specific-colors-indication-colors": "page-industry-specific-colors-indication-colors", "related-links": "page-related-links", "components-1": "page-components-1", "design-system-foundations-1": "page-design-system-foundations-1"}} -->
