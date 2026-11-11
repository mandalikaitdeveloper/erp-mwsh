# Component States

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/interaction/states/interaction-foundations-component-states)

<a id="page-intro"></a>

## Intro

The component state determines the interactivity and the visibility of the component. A component can have only one component state at any given time. The following component states are available: enabled, disabled, read-only, and hidden.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/interaction/states/media_151c2b93f016ec87072ac607b17230f6f99ea9285.png?width=750&format=png&optimize=medium)

<a id="page-enabled"></a>

## Enabled

An enabled component can be interactive and can be used to perform the action. Usually, this is the default state for all components. The component is [focusable](interaction-foundations-focus-states.md#page-top), visible, and – if applicable – editable.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/interaction/states/media_19331379b4e5e4ba77c7194a597d705b39f50bd9a.png?width=750&format=png&optimize=medium)

Radio button, input, text area – enabled

**Do**

Use the enabled state:

- If a component can currently be used.

**Don't**

Don’t use the enabled state:

- If a component can’t currently be used.
- If a component can’t be used at all. [Hide it](interaction-foundations-component-states.md#page-hidden) instead.

<a id="page-disabled"></a>

## Disabled

A disabled component can’t currently be used. Disabled components have reduced visibility and aren’t focusable or editable.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/interaction/states/media_1690479e1be91aed8aafb8366fd7f2b68551e0315.png?width=750&format=png&optimize=medium)

Radio button, input, text area – disabled

**Do**

Use the disabled state:

- If a component can’t currently be used, but it’s obvious how to enable it.

**Don't**

Don’t use the disabled state:

- If the user can never enable the component. [Hide it](interaction-foundations-component-states.md#page-hidden) instead.
- If it wouldn’t be clear why a component is disabled. In this case, keep the component enabled and provide a message if it is used incorrectly.

<a id="page-read-only"></a>

## Read-Only

Read-only components are displayed in edit mode but aren’t editable. The component is fully legible and focusable. The value can be recognized and selected but not changed.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/interaction/states/media_1522496d54cbd2cf96210cfe3013e580512e5459f.png?width=750&format=png&optimize=medium)

Radio button, input, text area – read-only

**Do**

Use the read-only state:

- If a page or a part of it is in edit mode, and a component is currently not editable or changeable.
- If an input value must be readable.

**Don't**

Don’t use the read-only state:

- If a component can never become editable. Use alternatives instead (such as text or display only).

<a id="page-hidden"></a>

## Hidden

Hidden components are not visible, not focusable, and not editable. The component doesn’t take up any space.

**Do**

Use the hidden state:

- If a component can never be used (for example, because the role or group assigned to the user doesn’t include the necessary authorization).
- If hiding the component is a meaningful form of responsive behavior.\
  Example: A column of a table isn’t needed on phones.
- If the component isn’t available for the current context.
- If parts of the UI are changed based on a setting.

**Don't**

Don’t use the hidden state:

- If a component can’t currently be used but can be enabled by user actions.

<a id="page-related-links"></a>

## Related Links

<a id="page-guidelines-1"></a>

#### Guidelines

- [States](../interaction-design-foundations-states.md#page-top)

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/foundations/interaction/states/interaction-foundations-component-states": {"": "page-top", "component-states": "page-top", "intro": "page-intro", "enabled": "page-enabled", "disabled": "page-disabled", "read-only": "page-read-only", "hidden": "page-hidden", "related-links": "page-related-links", "guidelines-1": "page-guidelines-1"}} -->
