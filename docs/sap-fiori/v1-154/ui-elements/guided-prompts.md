# Guided Prompts

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/guided-prompts)

Guide users in instructing the generative Al model.

<a id="tab-usage"></a>

[Sumber Usage](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/guided-prompts/usage)

information

This guideline focuses on guided prompts within dialogs. Variants for popovers and side panels are not included. Product teams may adapt the example provided to fit their use cases.

<a id="usage-intro"></a>

## Intro

Guided prompts provide structured input fields and controls that help users instruct the generative AI model on the desired output without having to write descriptive custom prompts. Guided prompts are useful when users want to specify attributes, styles, or criteria for the generated content, such as length or language.

Users can provide specific details through form fields and guided UI elements. The system combines these inputs into a backend prompt, offering control and precision in generating output that aligns with user preferences.

![Image shows the guided prompts pattern in a dialog with form inputs and options for setting AI generation parameters. The form inputs include a select dropdown option for text structure, with the 'paragraph' option selected; a range slider selector for adjusting length, with the range between 250 and 750 characters selected; a select dropdown option for language, with 'English' selected; and a segmented button for changing the tone of the content, with the middle option 'neutral' selected. The dialog options can be confirmed using the primary AI button labeled 'Apply' or the tertiary 'Cancel' button.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/guided-prompts/media_1c6a941720ead4c23eb57fc04b79798a674cb9f94.png?width=750&format=png&optimize=medium)

*Guided prompt in a dialog*

<a id="usage-when-to-use"></a>

## When to Use

**Do**

Use guided prompts when:

- Users typically submit a limited set of queries.
- The system supports only a specific set of actions.
- Users lack experience in writing prompts.
- Users need consistent and predictable outcomes.
- Users need ways to direct the AI model’s output.

**Don't**

Don’t use guided prompts when:

- Users need a high degree of flexibility and control over the outcome. Use custom prompts instead.
- Tasks are repetitive or common within a workflow. Use [quick prompts](quick-prompts.md#page-top) instead.
- The use case requires only one or a few specific actions. Use [quick prompts](quick-prompts.md#page-top) instead.
- User intents or desired outcomes are uncertain or undefined. Use custom prompts instead.
- Tasks are complex or multi-step, requiring nuanced input. Use custom prompts instead.

<a id="usage-anatomy"></a>

## Anatomy

The guided prompt pattern uses a variety of components to enable new AI-specific interactions. In this example, it is based on a [dialog](dialog-web-component.md#page-top) container that can be triggered via an [AI button](ai-button.md#page-top) or [AI menu button](ai-button.md#usage-ai-menu-button-1). Any container or input component available in the design system can be selected and configured by product teams to afford the options provided in the guided prompt. Examples are: [label](label-web-component.md#page-top), [select](select-web-component.md#page-top), [range slider](range-slider-web-component.md#page-top), and [segmented button](segmented-button-web-component.md#page-top). Refer to each component guideline when adopting it in your use case.

1. **Container:** A guided prompt is always based on a container, which provides the structure for content input.
2. **Content:** The content consists of a selection of form input components. The structure and visual design depend on the respective guidelines.\
   \
   Choose input components based on the use case. Select components appropriate to the context and output, and avoid using dropdown menus as the default for all inputs.
3. **Action:** The action is implemented using the [AI button](ai-button.md#page-top) or [AI menu button](ai-button.md#usage-ai-menu-button-1).\
   \
   The action applies the chosen prompt criteria and ensures AI processing only begins with user confirmation.\
   \
   This prevents automatic regeneration or loss of content, avoiding unintended AI modifications.\
   \
   The container includes an explicit cancel option as a safeguard, allowing users to explore guided prompt options and exit at any point, with clear control over the process.\
   \
   Action placement follows the general guideline for the container. Wording should be ultimately defined depending on the use case. For more guidance on terminology, refer to the [quick prompts](quick-prompts.md#usage-terminology) or [AI writing assistant](ai-writing-assistant.md#usage-terminology) guideline.

![Image shows a schematic representation of the guided prompt pattern in a dialog, highlighting the container, the form and inputs in the content section, and the action options to confirm and apply the prompt at the footer.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/guided-prompts/media_1c21d19edeeac113f88f8bb24bb36f139f29c5f56.png?width=750&format=png&optimize=medium)

*Anatomy of a guided prompt in a dialog container*

<a id="usage-behavior-and-interaction"></a>

## Behavior and Interaction

The guided prompt flow follows a standard interaction pattern based on the chosen container. In this example, users open the dialog, adjust criteria, and confirm to generate content.

<a id="usage-opening-a-dialog"></a>

### Opening a dialog

Clicking the AI button opens a menu with actions (for example, *Compose Text*) that can trigger the guided prompt.

![Image shows a schematic of an object page floor plan highlighting the guided prompt secondary AI button labelled “Compose Text” applied on the top right of a text area contained in a form.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/guided-prompts/media_159521cae62aeb44c2ce356458dc3b9d4a2e4707b.png?width=750&format=png&optimize=medium)

*Guided prompt button applied to a form input in an object page Floorplan schematic*

<a id="usage-adjusting-criteria"></a>

### Adjusting criteria

The guided prompt dialog opens with controls to adjust criteria and refine the generated content.

![Image shows the guided prompt dialog overlayed in an object page floor plan schematic. The guided prompt parameter controls are displayed under the title 'Text Composer,' with confirmation buttons in the footer: a primary AI button labeled 'Apply' and a tertiary button labeled 'Cancel.' The example includes parameter options for Structure, Adjust Length (in characters), Language, and Change Tone.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/guided-prompts/media_1bd6fc1f3f46d89e92b2603183190bc42bef51b41.png?width=750&format=png&optimize=medium)

*Guided prompt in a dialog*

<a id="usage-generating-content"></a>

### Generating content

Clicking the confirmation action starts content generation based on the specified criteria. As the generation process begins, a busy state is displayed, and the AI button changes into the *Stop Generating* button, allowing users to stop generation at any time.

![Image shows a schematic of an object page floor plan showing a text area with a busy indicator, after the selected prompt parameters were applied and the content generation process has begun. The guided prompt AI button has transitioned to a 'Stop Generation' button, enabling users to halt the process.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/guided-prompts/media_1eb10ee7d0c114345ed19352927522fde4dc4d334.png?width=750&format=png&optimize=medium)

*Busy state behavior during the generative AI process*

Refer to the [AI writing assistant](ai-writing-assistant.md#page-top) and [regenerate](regenerate.md#page-top) guidelines for how to handle warnings about overwriting content when versioning is not supported.

Refer to the [busy indicator](busy-indicator-web-component.md#page-top) guideline for when and how to display the indicator during content generation.

<a id="usage-after-generation"></a>

### After generation

The AI-generated content appears in the respective field, and the AI button transitions back to the default state.

![Image shows a schematic of an object page floor plan showing a focused text area with AI-generated content. The 'Stop Generation' button has transitioned back to guided prompt AI button labeled ‘Compose Text’.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/guided-prompts/media_15eeac531ccb75697cda40b5215c26368c51ed5b9.png?width=750&format=png&optimize=medium)

*Content generated with guided prompt*

<a id="usage-handling-errors"></a>

### Handling errors

If the guided prompt is interrupted or fails, follow the guidelines for error messages in the [message handling](../foundations/best-practices/global-patterns/messaging/messaging.md#page-top) guidelines.

For a consistent user experience, we suggest using the following error message:

*Something went wrong while generating your content. Please try again.*

![Image shows a dialog containing a text area in the error value state and a value state message below. At the top right of the text area there's a ”Compose Text” secondary AI button.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/guided-prompts/media_10de4cc24dbda169d7bebd8db613226b67933d160.png?width=750&format=png&optimize=medium)

*Error handling for content generation using guided prompts*

<a id="usage-combining-with-quick-prompts"></a>

### Combining with quick prompts

The AI menu button can be used to combine the easy access for predefined actions of quick prompts with the structured controls of guided prompts.

Add a meaningful action to trigger the guided prompt dialog. In the example, the menu item is labeled *Compose Text*, but the final wording should be tailored to the use case.

For more information, see the guidelines for [quick prompts](quick-prompts.md#page-top) guidelines and [grouping AI actions](quick-prompts.md#usage-grouping).

![Animated GIF shows a schematic page containing a text area with some content and a quick prompt menu button labeled 'Revise.' On click, the AI menu appears and reveals quick prompts options like 'Regenerate' and 'Translate.' The last option, identified under a line separator, triggers the guided prompts dialog and is labeled 'Compose Text.' A dialog titled 'Text Composer' overlays the center of the screen and presents the guided prompt parameters controls. The 'Text Length' selector is adjusted to between 250 and 500 characters, the parameters are confirmed using the primary AI button labeled 'Apply,' and the dialog closes. The text area now shows a busy indicator and a 'Stop generating' button on top right, allowing the AI generation process to be stopped. After a delay, the generation process continues, transitioning to text streaming, which replaces the busy indicator and all the original content. Finally, the 'Stop Generating' button transitions back to the AI menu button labeled 'Revise'.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/guided-prompts/media_19e8e7af53f08ea71d4b734622466fe9a632e7db3.gif?width=750&format=gif&optimize=medium)

*AI menu for quick prompts, extended with a guided prompt option labeled ‘Compose Text’*

<a id="usage-recommendations"></a>

## Recommendations

<a id="usage-example-scenario-text-composition"></a>

### Example scenario: Text composition

One of the most common scenarios for using guided prompts is text composition. Since the guided prompt pattern reuses existing components, you must follow the guidelines for the chosen components.

The following are some examples of prompt criteria that could be used in the context of text composition.

<a id="usage-language"></a>

#### Language

![Image shows a dropdown select control labeled 'Language' with the option 'English' selected.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/guided-prompts/media_157aa3e54ba2b296b3fb7def378685175b1bfc49e.png?width=750&format=png&optimize=medium)

*Select component used to provide language options*

<a id="usage-tone-of-voice"></a>

#### Tone of voice

![Image shows a segmented button control labeled 'Tone of Voice' with the options 'Casual', 'Neutral' and 'Formal'. The 'Neutral' option is selected.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/guided-prompts/media_1bffa9a67eb8a0b79304bc74516f99246788f9b4b.png?width=750&format=png&optimize=medium)

*Segmented buttons used to show tone of voice options*

<a id="usage-text-length"></a>

#### Text length

![Image shows a range slider control labeled 'Text Length (in characters)' with the options between 250 and 750 selected.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/guided-prompts/media_1227cb36a71d038e7798ef8c89d7c2600167c61d3.png?width=750&format=png&optimize=medium)

*Range slider used to set the length of generated output*

<a id="usage-structure"></a>

#### Structure

![Image shows a select control labeled 'Structure' with the dropdown showing a list in alphabetic order with the item 'Paragraph' selected. Other items are 'Bulleted List' and 'Long Form Text'.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/guided-prompts/media_11eb268027b79f3960e10570eae7c70d3fddae82e.png?width=750&format=png&optimize=medium)

*Select component used to configure the response structure*

<a id="usage-application-specific-criteria"></a>

#### Application-specific criteria

For scenarios such as generating a customer response or handling different types of support responses, criteria such as *Type of Response* can be added, and the selected type can be used as a reference for the content generation process.

![Image shows a select control labeled 'Type of Response' with the dropdown showing a list in alphabetic order with the item 'Suggest a Call' selected. Other items are 'Empathize with Feedback', 'Propose Solution as a Technical Expert', 'Provide Product/Service Details', and 'Request More Information'.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/guided-prompts/media_15df1b667928652eb650c85e5ed828199b16c7192.png?width=750&format=png&optimize=medium)

*Select component used to choose a type of response*

<a id="usage-terminology"></a>

## Terminology

The following guidance is based on the default labels provided in the [quick prompts](quick-prompts.md#usage-terminology) guidelines. We strongly recommend maintaining these labels to ensure consistency and support user familiarity across AI tooling. Adjust the labels only as needed for your specific use case.

<a id="usage-standard-ai-action-labels-for-ai-text-generation-and-transformation"></a>

#### Standard AI action labels for AI text generation and transformation

\<div\> \<div\>AI Button Labels\</div\> \<div\>Description\</div\> \</div\> \<div\> \<div\>Compose Text\</div\> \<div\>Compose text using predefined criteria to guide the AI generation.\</div\> \</div\> \<div\> \<div\>Revise\</div\> \<div\>Modify existing content or data using AI.\</div\> \</div\>

\<div\> \<div\>AI Action Labels for Input Components\</div\> \<div\>Description\</div\> \</div\> \<div\> \<div\>Structure\</div\> \<div\>Organize information into different text structures like paragraph or list.\</div\> \</div\> \<div\> \<div\>Text Length\</div\> \<div\>Adjust the length of the text.\</div\> \</div\> \<div\> \<div\>Language\</div\> \<div\>Generate content with the selected language.\</div\> \</div\> \<div\> \<div\>Tone of Voice\</div\> \<div\>Adjust the style or emotional quality of text.\</div\> \</div\>

guideline

For actions not covered above, apply the following guidelines:

- Use a verb in the imperative.
- Keep AI action labels as short as possible while prioritizing clarity for users.
- Use the same AI action labels consistently.

For more information, see [UI Text Guidelines for SAP Fiori Apps](../foundations/writing-and-wording/ux-writing/ui-text-guidelines-for-sap-fiori.md#page-word-choice).

<a id="usage-related-links"></a>

## Related Links

<a id="usage-guidelines-1"></a>

#### Guidelines

- [Form](form-web-component.md#page-top)
- [AI Button](ai-button.md#page-top)
- [Dialog](dialog-web-component.md#page-top)
- [Quick Prompts](quick-prompts.md#page-top)

<a id="usage-implementation-1"></a>

#### Implementation

- [Button](https://ui5.github.io/webcomponents/nightly/components/main/Button/)(UI5 Web Components documentation)
- [AI Button](https://sap.github.io/ui5-webcomponents/nightly/components/ai/Button/) (UI5 Web Components documentation)
- [Guided Prompts](https://ui5.github.io/webcomponents/nightly/components/patterns/AI%20GuidedPrompt/) (UI5 Web Components documentation)

<!-- SAP Fiori tabs: /design-system/fiori-design-web/v1-154/ui-elements/guided-prompts/usage -->

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/ui-elements/guided-prompts": {"": "page-top", "guided-prompts": "page-top", "usage": "tab-usage", "intro": "usage-intro", "when-to-use": "usage-when-to-use", "anatomy": "usage-anatomy", "behavior-and-interaction": "usage-behavior-and-interaction", "opening-a-dialog": "usage-opening-a-dialog", "adjusting-criteria": "usage-adjusting-criteria", "generating-content": "usage-generating-content", "after-generation": "usage-after-generation", "handling-errors": "usage-handling-errors", "combining-with-quick-prompts": "usage-combining-with-quick-prompts", "recommendations": "usage-recommendations", "example-scenario-text-composition": "usage-example-scenario-text-composition", "language": "usage-language", "tone-of-voice": "usage-tone-of-voice", "text-length": "usage-text-length", "structure": "usage-structure", "application-specific-criteria": "usage-application-specific-criteria", "terminology": "usage-terminology", "standard-ai-action-labels-for-ai-text-generation-and-transformation": "usage-standard-ai-action-labels-for-ai-text-generation-and-transformation", "related-links": "usage-related-links", "guidelines-1": "usage-guidelines-1", "implementation-1": "usage-implementation-1"}, "/design-system/fiori-design-web/v1-154/ui-elements/guided-prompts/usage": {"": "tab-usage", "intro": "usage-intro", "when-to-use": "usage-when-to-use", "anatomy": "usage-anatomy", "behavior-and-interaction": "usage-behavior-and-interaction", "opening-a-dialog": "usage-opening-a-dialog", "adjusting-criteria": "usage-adjusting-criteria", "generating-content": "usage-generating-content", "after-generation": "usage-after-generation", "handling-errors": "usage-handling-errors", "combining-with-quick-prompts": "usage-combining-with-quick-prompts", "recommendations": "usage-recommendations", "example-scenario-text-composition": "usage-example-scenario-text-composition", "language": "usage-language", "tone-of-voice": "usage-tone-of-voice", "text-length": "usage-text-length", "structure": "usage-structure", "application-specific-criteria": "usage-application-specific-criteria", "terminology": "usage-terminology", "standard-ai-action-labels-for-ai-text-generation-and-transformation": "usage-standard-ai-action-labels-for-ai-text-generation-and-transformation", "related-links": "usage-related-links", "guidelines-1": "usage-guidelines-1", "implementation-1": "usage-implementation-1"}} -->
