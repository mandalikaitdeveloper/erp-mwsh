# Focus States

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/interaction/states/interaction-foundations-focus-states)

<a id="page-intro"></a>

## Intro

Focus states determine which component receives the user’s input when the input doesn’t supply positioning information. The focus state is most important for keyboard users. The following focus states are available: focused and unfocused.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/interaction/states/media_1d3d4e285d3d03675d5ff5bfc0f5317b07c3f9bd8.png?width=750&format=png&optimize=medium)

<a id="page-focused"></a>

## Focused

The component shows the focus state when it receives user input. If a keyboard is available, all interactive elements must provide a focus state.

Only one element can be focused at a time. If another element is focused, the previously focused element becomes unfocused.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/interaction/states/media_160285482bc65b8b883a8faff14a7b271030fcd90.png?width=750&format=png&optimize=medium)

Button, input – focused

**Do**

Use the focused state:

- If an element is interactive.
- If a device has a remote control attached that allows users to move the focus (like remote controls for TVs).

**Don't**

Don’t use the focused state:

- If the component is disabled or hidden.\
  Exceptions are allowed for a few special cases, such as a disabled menu item.

<a id="page-unfocused"></a>

## Unfocused

The unfocused state is applied to all elements that aren’t focused.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/interaction/states/media_1b7fe7c7b6b35d9db9411d12a12148d5d9b4f6ecd.png?width=750&format=png&optimize=medium)

Button, input – unfocused

<a id="page-related-links"></a>

## Related Links

<a id="page-guidelines-1"></a>

#### Guidelines

- [States](../interaction-design-foundations-states.md#page-top)

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/foundations/interaction/states/interaction-foundations-focus-states": {"": "page-top", "focus-states": "page-top", "intro": "page-intro", "focused": "page-focused", "unfocused": "page-unfocused", "related-links": "page-related-links", "guidelines-1": "page-guidelines-1"}} -->
