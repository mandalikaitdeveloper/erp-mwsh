# AI Button

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/ai-button)

AI buttons allow users to trigger AI-powered actions.

<a id="tab-usage"></a>

[Sumber Usage](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/ai-button/usage)

<a id="usage-intro"></a>

## Intro

AI buttons allow users to trigger actions with AI. Refer to the [quick prompts](quick-prompts.md#page-top) guidance for examples.

![AI buttons in text and icon, split menu, menu, and icon menu variants in emphasized, secondary and tertiary button types.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/ai-button/media_13f678ec89b54c773a9f26003000d08ac4a6bf640.png?width=750&format=png&optimize=medium)

*AI button variants*

<a id="usage-when-to-use"></a>

## When to Use

Do

Use the AI button:

- To enable users to access AI functions.
- To group AI actions related to one specific element or page.

Don't

Don't use the AI button:

- Where AI functions add no value.
- For non-AI functions.

toptip

- Adhere to the rules for SAP design system buttons. For details, see the button guidelines for [SAPUI5](button.md#page-top) and [SAP Web Components](button-web-component.md#page-top).
- Use secondary action buttons by default.
- Use primary buttons only for the primary action on the page or panel.
- Only use leading icons.
- Only use the sparkles icon.
- Use concise button labels that clearly describe the action they represent.
- Don’t include “AI” in the button label (such as *Create with AI*, *Enhance with AI*, *Generate with AI*).

<a id="usage-anatomy"></a>

## Anatomy

The AI button is made up of the following elements:

**Base components**

- [Button](button-web-component.md#page-top)
- [Menu button](menu-button-web-component.md#page-top)
- [Split button](split-button-web-component.md#page-top)
- [Menu](menu-web-component.md#page-top)

<a id="usage-ai-button"></a>

### AI Button

1. **Container:** Different background colors visualize the type and state of the AI button.
2. **Text:** Descriptive label that clearly conveys the action that is invoked by the AI button.
3. **Icon:** Appears alongside the label to indicate that the action will use AI.

![AI button anatomy comprises an AI icon followed by the button label.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/ai-button/media_1db83e11f2b40c2ab4b42aef155db945ce97e7590.png?width=750&format=png&optimize=medium)

*AI button anatomy*

<a id="usage-ai-menu-button"></a>

### AI Menu Button

1. **Container:** Different background colors visualize the type and state of the AI button.
2. **Text:** Descriptive label that clearly conveys the group of actions that can be triggered by the AI menu button.
3. **Icon:** Appears alongside the label to indicate that the action will use AI.
4. **Arrow:** Indicates that choosing this button opens a menu with a group of options.

![AI menu button anatomy comprises an AI icon followed by the button label and the menu down arrow icon.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/ai-button/media_1fbe211e43d26ed6b9afc4151ec659c0b9d447543.png?width=750&format=png&optimize=medium)

*AI menu button anatomy*

<a id="usage-ai-split-button"></a>

### AI Split Button

1. **Container:** Different background colors visualize the type and state of the AI button.
2. **Text:** Descriptive label that clearly conveys the action that can be triggered by the left interactive area.
3. **Icon:** Appears alongside the label to indicate that the action will use AI.
4. **Arrow:** Indicates that choosing this button opens a menu with a group of options.
5. **Separator:** Indicates that the two areas result in different actions.

![AI split menu button anatomy comprises an AI icon followed by the button label in the left interactive area. The separator follows as a delimiter to the the menu down arrow icon interactive area.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/ai-button/media_117689da54a824c760f25987ed391292e70debdb6.png?width=750&format=png&optimize=medium)

*AI split button anatomy*

<a id="usage-variants"></a>

## Variants

<a id="usage-ai-button-1"></a>

### AI Button

Use the simple variant for scenarios involving a single AI action.

![Simple AI button variant comprises an AI icon followed by the button label.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/ai-button/media_119a94d7a0a1c5ccd59a95b3d4f1c950a1fbd7dfb.png?width=750&format=png&optimize=medium)

*AI button with icon and label*

guideline

Your button label and tooltip must clearly reveal that the action is enabled by AI.

<a id="usage-ai-menu-button-1"></a>

### AI Menu Button

Use the menu variant to offer multiple AI actions. Users can select and trigger an AI action from the drop-down menu.

![AI menu button variant comprises an AI Icon followed by the button label and the menu down arrow icon.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/ai-button/media_1bd6c1552b59afbf4d7a59928dd2b3b8b15fc5001.png?width=750&format=png&optimize=medium)

*AI menu button with icon and label*

![AI icon menu button variant comprises an AI Icon followed by the menu down arrow icon.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/ai-button/media_1ce4b14512c5103b4c26d6802c735737756c11f22.png?width=750&format=png&optimize=medium)

*AI menu button with icon only*

guideline

Hiding the button label is allowed only for the menu button and within the [AI writing assistant](ai-writing-assistant.md#page-top).

<a id="usage-ai-split-button-1"></a>

### AI Split Button

Use the split variant to offer one main action with additional related options. The drop-down menu can list refinements or variations for the main action.

![The split button is separated into two areas: the left area with the AI icon and the main action label and the right area with the arrow icon that opens the menu. The separator between them signals that the two areas result in different actions.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/ai-button/media_1dbb15602d7b4540e6e52952fe167ec5bcb4955f5.png?width=750&format=png&optimize=medium)

*AI split button*

<a id="usage-behavior-and-interaction"></a>

## Behavior and Interaction

The example below shows how the AI button changes during the content generation process.

1. Choosing the *Generate* AI button triggers content generation.

![Dialog features a text area with a 'Generate' AI button positioned above the top right corner to start the content generation process.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/ai-button/media_1802432d5b9ff3b73daaa940f38d9589f088369c1.png?width=750&format=png&optimize=medium)

*AI button before triggering the content generation*

1. During content generation, the button changes its appearance and function. The *Generate* button changes into a *Stop Generating* button, allowing users to stop the process at any time.

![Dialog features a text area during the content generation process with a ’Stop generating’ button replacing the AI button above the top right corner of the text area.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/ai-button/media_1a5aefdf7fa8e715f0dc15ff0b88f8dab97bf3cf2.png?width=750&format=png&optimize=medium)

*AI button during content generation*

1. Once generation is complete or stopped by the user, the *Stop Generating* button changes into an AI menu button. In this example, it becomes *Revise* following the quick prompt pattern. This could otherwise be *Regenerate*.

![Dialog features a text area after the content generation process is completed with the ‘Stop generating’ button replaced by an AI menu button 'Revise’ above the top right corner of the text area.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/ai-button/media_1177873a4a2760d9d1a7c2c0adc33862dda2d6775.png?width=750&format=png&optimize=medium)

*AI button after content generation*

<a id="usage-related-links"></a>

## Related Links

<a id="usage-guidelines-1"></a>

#### Guidelines

- [Button](button-web-component.md#page-top)
- [Menu Button](menu-button-web-component.md#page-top)
- [Split Button](split-button-web-component.md#page-top)
- [Menu](menu-web-component.md#page-top)
- [Quick Prompts](quick-prompts.md#page-top)
- [Guided Prompts](guided-prompts.md#page-top)

<a id="usage-implementation-1"></a>

#### Implementation

- [Button](https://ui5.sap.com/#/entity/sap.m.Button) (UI5 Web Components documentation)
- [Menu Button](https://ui5.sap.com/#/entity/sap.m.MenuButton) (SAPUI5 samples)
- [AI Button](https://sap.github.io/ui5-webcomponents/nightly/components/ai/Button/) (UI5 Web Components documentation)

<!-- SAP Fiori tabs: /design-system/fiori-design-web/v1-154/ui-elements/ai-button/usage -->

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/ui-elements/ai-button": {"": "page-top", "ai-button": "page-top", "usage": "tab-usage", "intro": "usage-intro", "when-to-use": "usage-when-to-use", "anatomy": "usage-anatomy", "ai-menu-button": "usage-ai-menu-button", "ai-split-button": "usage-ai-split-button", "variants": "usage-variants", "ai-button-1": "usage-ai-button-1", "ai-menu-button-1": "usage-ai-menu-button-1", "ai-split-button-1": "usage-ai-split-button-1", "behavior-and-interaction": "usage-behavior-and-interaction", "related-links": "usage-related-links", "guidelines-1": "usage-guidelines-1", "implementation-1": "usage-implementation-1"}, "/design-system/fiori-design-web/v1-154/ui-elements/ai-button/usage": {"": "tab-usage", "intro": "usage-intro", "when-to-use": "usage-when-to-use", "anatomy": "usage-anatomy", "ai-button": "usage-ai-button", "ai-menu-button": "usage-ai-menu-button", "ai-split-button": "usage-ai-split-button", "variants": "usage-variants", "ai-button-1": "usage-ai-button-1", "ai-menu-button-1": "usage-ai-menu-button-1", "ai-split-button-1": "usage-ai-split-button-1", "behavior-and-interaction": "usage-behavior-and-interaction", "related-links": "usage-related-links", "guidelines-1": "usage-guidelines-1", "implementation-1": "usage-implementation-1"}} -->
