# Buttons - Overview

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/buttons-overview)

This guideline now covers both SAPUI5 and SAP Web Components. [Learn more](../../../discover/get-started/ui-elements-sap-design-system.md#page-transition-to-unified-component-guidelines).

Information

Icon

false

<a id="page-intro"></a>

## Intro

Buttons are UI components used to trigger actions. Different button types help communicate purpose and importance. Their appearance adapts based on user interaction, context, and task requirements.

In the SAP Design System for Web, action triggering is supported by the following components:

- Button
- Toggle Button
- Segmented Button
- Menu Button

Each component supports a different interaction pattern and use case. Use this overview to choose the appropriate component for your use case.

<a id="page-variants"></a>

## Variants

<a id="page-button"></a>

### Button

A UI component used to trigger a single action.

- **Use when:** Users need a clear, direct action such as *Save*, *Cancel*, or *Next*.
- **Behavior:** Completes a single action immediately.
- **Example:** *Submit* button on a form.

![Button with blue text and a gray border, labeled Button.](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/media_1b645fd4b5614dadf73a80c248d482df5774cbc93.png?width=750&format=png&optimize=medium)

Button

For complete guidance, see the [Button](../../../ui-elements/button.md#page-top).

<a id="page-toggle-button"></a>

### Toggle Button

A button that switches between active and inactive states.

- **Use when:** Users need to activate or deactivate a feature.
- **Behavior:** Supports active (pressed) and inactive (unpressed) states.
- **Example:** *Bold*, *Italic*, or *Underline* formatting in an editor.

![Two toggle buttons showing inactive and active states, with the first button displayed on a white background and the second on a blue background.](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/media_1545ab3edc53a4863d29b12ae07b6a1ab1289ac8b.png?width=750&format=png&optimize=medium)

Toggle button

For complete guidance, see the [Toggle Button](../../../ui-elements/toggle-button.md#page-top).

<a id="page-segmented-button"></a>

### Segmented Button

A UI component that groups related buttons into multiple selectable or deselectable segments.

- **Use when:** Users need to switch between mutually exclusive modes or views.
- **Behavior:** Displays the view or mode for the selected option.
- **Example:** Switching between Month, Week, or Day views.

![Segmented button containing Button 1, Button 2, and Button 3, with Button 2 selected and displayed on a blue background.](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/media_1c0d591c0ed06e57a4ceb64929e5f1fc765484404.png?width=750&format=png&optimize=medium)

Segmented button

For complete guidance, see the [Segmented Button](../../../ui-elements/segmented-button.md#page-top).

<a id="page-menu-button"></a>

### Menu Button

A button that opens a menu containing a list of related actions.

- **Use when:** Users need a single trigger displaying several related actions.
- **Behavior:** Opens a dropdown menu after released from the press.
- **Example:** *Paste* menu button containing in its menu *Paste*, *Paste as Plain Text,* and *Paste as Hyperlink* actions.

![Menu button labeled Menu Button with a downward-pointing dropdown arrow.](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/media_17876a00602e76541f6245b7ee94c271ffb3100b0.png?width=750&format=png&optimize=medium)

Menu button

For complete guidance, see the [Menu Button](../../../ui-elements/menu-button.md#page-top).

<a id="page-component-usage-guidance"></a>

## Component Usage Guidance

\<div\> \<div\>Component\</div\> \<div\>Use when...\</div\> \<div\>Behavior\</div\> \<div\>Example\</div\> \</div\> \<div\> \<div\>\<strong\>Button\</strong\>\</div\> \<div\>Triggering a single action.\</div\> \<div\>Completes a single action immediately.\</div\> \<div\>*Save* in a form, *Cancel* in a dialog.\</div\> \</div\> \<div\> \<div\>\<strong\>Toggle Button\</strong\>\</div\> \<div\>Activating or deactivating a feature.\</div\> \<div\>Stays active (pressed) or inactive (unpressed).\</div\> \<div\>“Bold” or “Italic” formatting in a text editor.\</div\> \</div\> \<div\> \<div\>\<strong\>Segmented Button\</strong\>\</div\> \<div\>Switching between mutually exclusive modes or views.\</div\> \<div\>Supports typing a date in the input or selecting a date.\</div\> \<div\>Switching between “Week” or “Day”.\</div\> \</div\> \<div\> \<div\>\<strong\>Menu Button\</strong\>\</div\> \<div\>Displaying multiple related actions through a single trigger.\</div\> \<div\>Opens a dropdown menu with options.\</div\> \<div\>*Paste* menu button containing in its menu *Paste*, *Paste as Plain Text*, and *Paste as Hyperlink* actions.\</div\> \</div\>

For detailed design guidelines, see the individual pages for each component variant.

<a id="page-related-links"></a>

## Related Links

<a id="page-guidelines"></a>

#### Guidelines

**Components**\
[Button](../../../ui-elements/button.md#page-top)\
[Toggle Button](../../../ui-elements/toggle-button.md#page-top)\
[Segmented Button](../../../ui-elements/segmented-button.md#page-top)\
[Menu Button](../../../ui-elements/menu-button.md#page-top)

<a id="page-implementation"></a>

#### Implementation

**SAPUI5**\
[Button](https://ui5.sap.com/#/entity/sap.m.Button) (samples)\
[Button](https://ui5.sap.com/#/api/sap.m.Button) (API reference)\
[Toggle Button](https://ui5.sap.com/#/entity/sap.m.ToggleButton) (samples)\
[Toggle Button](https://ui5.sap.com/#/api/sap.m.ToggleButton) (API reference)\
[Segmented Button](https://ui5.sap.com/#/entity/sap.m.SegmentedButton) (samples)\
[Segmented Button](https://ui5.sap.com/#/api/sap.m.SegmentedButton) (API reference)\
[Menu Button](https://ui5.sap.com/#/entity/sap.m.MenuButton) (samples)\
[Menu Button](https://ui5.sap.com/#/api/sap.m.MenuButton) (API reference)

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/buttons-overview": {"": "page-top", "buttons---overview": "page-top", "intro": "page-intro", "variants": "page-variants", "button": "page-button", "toggle-button": "page-toggle-button", "segmented-button": "page-segmented-button", "menu-button": "page-menu-button", "component-usage-guidance": "page-component-usage-guidance", "related-links": "page-related-links", "guidelines": "page-guidelines", "implementation": "page-implementation"}} -->
