# Quick Prompts

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/quick-prompts)

Prompts that are integrated into workflows for easy access.

<a id="tab-usage"></a>

[Sumber Usage](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/quick-prompts/usage)

<a id="usage-intro"></a>

## Intro

In generative AI, prompts are essential for guiding the AI's output. Clear and effective instructions ensure that the output aligns with the user’s needs.

Quick prompts are predefined actions integrated into workflows for easy access. These types of prompts are crafted by experts known as prompt engineers, who focus on the efficiency of AI.

![Animated GIF content generation with quick prompts. Initial stage shows a dialog containing a text area and a footer bar with two buttons being on primary button and one secondary button. At the top right of the text area there's a ”Generate” secondary AI button. On click ”Generate” AI button initiates content generation with AI. When generation begins, the AI button switches to Stop Generating and the text area displays a busy indicator. When output starts streaming in, the busy indicator is replaced by the generated text. During this time, primary actions are temporarily disabled to prevent interaction with partially generated content. After generation the button transitions to an AI menu button, offering quick prompts users can apply.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/quick-prompts/media_12fad6d326285ab52d279656de345cd01164cbcce.gif?width=750&format=gif&optimize=medium)

Content generation with quick prompts

<a id="usage-when-to-use"></a>

## When to Use

**Do**

Use quick prompts when:

- Tasks are repetitive or for common actions within a workflow.
- The system can only assist with specific actions.
- Users lack expertise in the subject matter.
- It’s crucial to minimize any bias introduced by users’ writing prompts.
- Maintaining consistent and predictable output is essential.

**Don't**

Don’t use quick prompts:

- When a user’s intent is unpredictable.
- When users need more flexibility in directing the output of the AI model.
- For non-AI functions.
- For multiple fields in the form – use actions at the form level instead.
- When implemented through the [AI button](ai-button.md#page-top) or menu button alongside the [AI writing assistant](ai-writing-assistant.md#page-top).

toptip

- Clearly identify quick prompts with the AI icon.
- Make sure that the AI output is unbiased, inclusive, and aligns with the company tone and identity.
- Use recommended [AI action labels](quick-prompts.md).
- Follow the [action placement](../foundations/best-practices/global-patterns/action-placement.md#page-top) guidelines and use the emphasized button style only when a quick prompt is the page’s primary action.
- Ensure users can complete the task without using quick prompts and without using AI.

<a id="usage-components"></a>

## Components

The quick prompts pattern extends the following components to enable new AI-specific interactions:

- [AI button](ai-button.md#page-top)
- [Menu](menu-web-component.md#page-top)

<a id="usage-ai-button"></a>

### AI button

Use an AI button when only one quick prompt is available. Style it properly with the AI icon to show that the action uses AI and use a clear label to describe the action.

![AI button comprising an AI icon followed by the ’Generate’ button label for a quick prompt.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/quick-prompts/media_10d565f3e0843cf82c3c9a5bf1b2bb813a9bab3ba.png?width=750&format=png&optimize=medium)

AI button with a quick prompt

<a id="usage-ai-menu-button"></a>

### AI menu button

Use an AI menu button when multiple quick prompts are available. Pair it with the AI icon and a label that describes the set of AI actions accessible from the menu.

![AI menu button comprising of an AI icon followed by the ’Revise’ button label, and arrow down icon. The menu is open with the following quick prompts as menu items: Regenerate, Fix Spelling and Grammar, Change Tone (submenu), Adjust Length (submenu), Make Bulleted List, Translate (submenu).](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/quick-prompts/media_1cc609e829077951b19d9a7cdc95bbd41f3e92f71.png?width=750&format=png&optimize=medium)

AI menu button with multiple quick prompts

For more information, see [Menu Button](menu-button-web-component.md#page-top), [Menu](menu-web-component.md#page-top), and the [Terminology](quick-prompts.md#usage-terminology) section.

<a id="usage-behavior-and-interaction"></a>

## Behavior and Interaction

<a id="usage-generating-content"></a>

### Generating content

<a id="usage-starting-the-generation-process"></a>

##### Starting the generation process

Clicking the AI button initiates content generation with AI.

![Image shows a dialog containing a text area and a footer bar with two buttons being on primary button and one secondary button. At the top right of the text area there's a ”Generate” secondary AI button.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/quick-prompts/media_113fb2cfdaef5e17b02438acb66ff4d6cfedc1d25.png?width=750&format=png&optimize=medium)

Generating content with quick prompts

<a id="usage-during-generation"></a>

##### During generation

When generation begins, the AI button switches to *Stop Generating*, giving users the option to interrupt the process at any time. The text area first displays a busy indicator to show that the request is being processed. As soon as output starts streaming in, the busy indicator is replaced by the generated text. During this time, primary actions are temporarily disabled to prevent interaction with partially generated content.

![Image shows a dialog containing a text area where content is being generated. At the top right of the text area the button that once was ”Generate” changed to a ”Stop Generating” secondary button. At the footer bar of the dialog the two buttons are disabled.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/quick-prompts/media_1fbabc3b9f783cbdab8f1c524c261aa1ae304ed40.png?width=750&format=png&optimize=medium)

During content generation with quick prompts

<a id="usage-refining"></a>

### Refining

When generation finishes or is stopped, the button transitions to an AI menu button, offering quick prompts users can apply to refine the output. Users can also edit the content directly.

![Image shows a dialog containing a text area with AI generated text within. At the top right of the text area the ”Revise” secondary AI menu button is open and its menu with submenus shows the following quick prompt options: Regenerate, Fix spelling and Grammar, Rewrite Text (submenu), Adjust Length (submenu), Make Bulleted List and Translate (submenu).](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/quick-prompts/media_1197ee108a50042ae1ffc3d7cf9b3ffe7a52e030f.png?width=750&format=png&optimize=medium)

Refining generated content with quick prompts

For information on handling warnings when versioning is not supported, see [AI Writing Assistant](ai-writing-assistant.md#page-top) and [Regenerate](regenerate.md#page-top).

For information on how to display the text area during generation, see [Busy Indicator](busy-indicator-web-component.md#page-top).

<a id="usage-handling-errors"></a>

### Handling Errors

If the quick prompt is interrupted or fails, follow the guidance for error messages in the [message handling](../foundations/best-practices/global-patterns/messaging/messaging.md#page-top) article.

For a consistent user experience, we suggest using the following error message:\
*Something went wrong while generating your content. Please try again.*

![Image shows a dialog containing a text area in the error value state and a value state message below it with the following text: Something went wrong while generating your content. Please try again. The dialog has a footer bar with two buttons being on primary button and one secondary button. At the top right of the text area there's a ”Generate” secondary AI button.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/quick-prompts/media_1ebb4585dafb107ca61a3063d676ececec8054710.png?width=750&format=png&optimize=medium)

Error handling for content generation using quick prompts

<a id="usage-grouping"></a>

### Grouping

If necessary, organize prompts into submenus to improve navigation and reduce visual clutter. Group them by purpose or task, prioritize essential actions at the top, and keep group sizes manageable to avoid overwhelming users.

![Image shows a secondary AI menu button with button label ”Revise”. Below its open menu with submenus shows the following quick prompt options: Regenerate, Fix spelling and Grammar, Adjust Length (submenu), Make Bulleted List and Translate (submenu). The ’Adjust Length’ submenu is open with the following options: Make Shorter, Make Longer.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/quick-prompts/media_18662931705abfb28e6364090422beef25a01aae8.png?width=750&format=png&optimize=medium)

AI menu grouping quick prompts in a submenu

<a id="usage-grouping-ai-and-non-ai-actions"></a>

##### Grouping AI and non-AI actions

Group related actions by purpose or outcome, whether they are AI or non-AI functions. When combining both in the same menu, use the AI icon to identify quick prompts that use AI and visual dividers to clearly separate them from non-AI actions.

For more information and labels for submenus, refer to the [terminology](quick-prompts.md#usage-terminology) section.

![Image shows a secondary menu button with button label ”Create”. Below its open menu with submenus shows the following quick prompt options: Document (submenu), Task (submenu), Request (submenu). The ”Document’ submenu is open with the following options: "Create Manually" and the ”Generate Draft” quick prompt identified by the AI icon.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/quick-prompts/media_1de8fda3535f1aa20105725c32de2618f7cd5105e.png?width=750&format=png&optimize=medium)

AI menu grouping non-AI actions and quick prompts in a submenu

<a id="usage-terminology"></a>

## Terminology

Use the default labels provided below for text generation scenarios. To ensure a consistent and familiar experience for users, we recommend using the suggested wording. Only make changes to the default text if absolutely necessary for your specific use case.

<a id="usage-recommended-ai-ui-text-for-ai-text-generation-and-transformation"></a>

### Recommended AI UI text for AI text generation and transformation

\<div\> \<div\>AI Button Labels\</div\> \<div\>Description\</div\> \</div\> \<div\> \<div\>Generate\</div\> \<div\>Create or produce something, such as text, using AI.\</div\> \</div\> \<div\> \<div\>Revise\</div\> \<div\>Modify existing content or data using AI.\</div\> \</div\>

\<div\> \<div\>AI Action Labels for Menu Items\</div\> \<div\>Description\</div\> \</div\> \<div\> \<div\>Regenerate\</div\> \<div\>Regenerate text using the same prompt.\</div\> \</div\> \<div\> \<div\>Fix Spelling and Grammar\</div\> \<div\>Correct errors in spelling and grammar using AI.\</div\> \</div\> \<div\> \<div\>Summarize\</div\> \<div\>Condense information while retaining the key points.\</div\> \</div\> \<div\> \<div\>Paraphrase\</div\> \<div\>Rewrite text to convey the same meaning.\</div\> \</div\> \<div\> \<div\>Make Bulleted List\</div\> \<div\>Organize information into a list format.\</div\> \</div\> \<div\> \<div\>Explain Content\</div\> \<div\>Clarify the meaning of content or data using AI.\</div\> \</div\>

\<div\> \<div\>Menu Items with Submenu\</div\> \<div\>Labels for Submenu Items\</div\> \<div\>Description\</div\> \</div\> \<div\> \<div\>Rewrite Text\</div\> \<div\>Simplify\</div\> \<div\>Makes text easier to understand.\</div\> \</div\> \<div\> \<div\>\</div\> \<div\>Expand\</div\> \<div\>Elaborate on the content, providing more detail or depth.\</div\> \</div\> \<div\> \<div\>Change Tone\</div\> \<div\>Make More Casual\</div\> \<div\>Make writing less formal.\</div\> \</div\> \<div\> \<div\>\</div\> \<div\>Make More Professional\</div\> \<div\>Make writing more formal.\</div\> \</div\> \<div\> \<div\>Adjust Length\</div\> \<div\>Make Shorter\</div\> \<div\>Reduce the length of the text.\</div\> \</div\> \<div\> \<div\>\</div\> \<div\>Make Longer\</div\> \<div\>Increase the length of the text.\</div\> \</div\> \<div\> \<div\>Translate\</div\> \<div\>Language 1\</div\> \<div\>Translate text into the selected language.\</div\> \</div\> \<div\> \<div\>\</div\> \<div\>Language 2\</div\> \<div\>Translate text into the selected language.\</div\> \</div\>

guideline

For actions not covered above, apply the following guidelines:

- Use a verb in the imperative.
- Keep AI action labels as short as possible while prioritizing clarity for users.
- Use the same AI action labels consistently.

For more information, see [UI Text Guidelines for SAP Fiori Apps](../foundations/writing-and-wording/ux-writing/ui-text-guidelines-for-sap-fiori.md#page-word-choice).

<a id="usage-responsible-ai"></a>

## Responsible AI

<a id="usage-appropriate-use-of-quick-prompts"></a>

### Appropriate use of quick prompts

Quick prompts are designed to make interactions easier by providing clear, predefined options. They help users complete tasks faster and reduce confusion. However, it's important to use them appropriately. Quick prompts should align with the user's needs. In complex scenarios where more detail or context is required, they may fall short. In such cases, guided or custom prompts can lead to more accurate and comprehensive responses.

<a id="usage-user-autonomy"></a>

### User autonomy

Empower users by enabling them to disable quick prompts and AI features in their workflow. Ensure alternative methods are available for users to complete their tasks without relying on AI.

<a id="usage-ai-transparency"></a>

### AI transparency

Ensure clarity in the deployment of quick prompts, making their use and purpose transparent to users. Use clear indicators, like AI icons or buttons, to ensure users know when they’re interacting with AI. Follow our design guidelines to maintain consistency in how these features are presented.

<a id="usage-prevent-bias-in-prompt-design"></a>

### Prevent bias in prompt design

Ensure the prompt design process actively involves measures to prevent bias. Like biased training data, poorly designed prompts can produce skewed or harmful results.

Advocate for a diverse group of users and technical experts to focus on thoughtful prompt design, conduct comprehensive evaluations of user needs and outcomes, and iterate to ensure that AI-generated content is as free from bias as possible.

<a id="usage-prompt-engineering"></a>

## Prompt Engineering

Prompt engineering is the process of designing and refining instructions to guide the behavior and output of generative AI models.

Your product team is responsible for engineering effective prompts tailored to the underlying AI model, ensuring users get the desired results when using quick prompts.

Follow the best practices and, where necessary, use advanced LLM techniques like embeddings and fine-tuning to get the best outcomes.

<a id="usage-helpful-terms"></a>

## Helpful Terms

<a id="usage-foundation-models"></a>

### Foundation models

Large deep learning models trained on massive unlabeled data with self-supervised learning. They provide general-purpose capabilities across domains (text, images, audio, multimodal).

<a id="usage-large-language-models-llms"></a>

### Large language models (LLMs)

A subset of foundation models specialized in natural language. Trained on vast text datasets, they excel at understanding and generating human language and can be fine-tuned for specific tasks or domains.

<a id="usage-prompt-engineering-1"></a>

### Prompt engineering

The process of designing and refining instructions to guide the behavior and output of generative AI models.

<a id="usage-embeddings"></a>

### Embeddings

A way to represent language or data as numbers that capture meaning and similarity. This enables AI to recognize when different words or phrases convey similar ideas, allowing it to retrieve relevant information even without exact word matches and to generalize beyond its training data.

<a id="usage-fine-tuning"></a>

### Fine-tuning

Fine-tuning LLMs is the resource-intensive process of customizing a pre-trained language model on specific tasks or datasets to make it more proficient and accurate in generating relevant text.

<a id="usage-related-links"></a>

## Related Links

<a id="usage-guidelines-1"></a>

#### Guidelines

- [AI Button](ai-button.md#page-top)
- [Menu](menu-web-component.md#page-top)

<a id="usage-implementation-1"></a>

#### Implementation

- [Button](https://ui5.github.io/webcomponents/nightly/components/main/Button/)(UI5 Web Components documentation)
- [AI Button](https://sap.github.io/ui5-webcomponents/nightly/components/ai/Button/) (UI5 Web Components documentation)
- [Quick Prompts](https://ui5.github.io/webcomponents/nightly/components/patterns/AI%20QuickPrompt/) (UI5 Web Components documentation)

<!-- SAP Fiori tabs: /design-system/fiori-design-web/v1-154/ui-elements/quick-prompts/usage -->

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/ui-elements/quick-prompts": {"": "page-top", "quick-prompts": "page-top", "usage": "tab-usage", "intro": "usage-intro", "when-to-use": "usage-when-to-use", "components": "usage-components", "ai-button": "usage-ai-button", "ai-menu-button": "usage-ai-menu-button", "behavior-and-interaction": "usage-behavior-and-interaction", "generating-content": "usage-generating-content", "starting-the-generation-process": "usage-starting-the-generation-process", "during-generation": "usage-during-generation", "refining": "usage-refining", "handling-errors": "usage-handling-errors", "grouping": "usage-grouping", "grouping-ai-and-non-ai-actions": "usage-grouping-ai-and-non-ai-actions", "terminology": "usage-terminology", "recommended-ai-ui-text-for-ai-text-generation-and-transformation": "usage-recommended-ai-ui-text-for-ai-text-generation-and-transformation", "responsible-ai": "usage-responsible-ai", "appropriate-use-of-quick-prompts": "usage-appropriate-use-of-quick-prompts", "user-autonomy": "usage-user-autonomy", "ai-transparency": "usage-ai-transparency", "prevent-bias-in-prompt-design": "usage-prevent-bias-in-prompt-design", "prompt-engineering": "usage-prompt-engineering", "helpful-terms": "usage-helpful-terms", "foundation-models": "usage-foundation-models", "large-language-models-llms": "usage-large-language-models-llms", "prompt-engineering-1": "usage-prompt-engineering-1", "embeddings": "usage-embeddings", "fine-tuning": "usage-fine-tuning", "related-links": "usage-related-links", "guidelines-1": "usage-guidelines-1", "implementation-1": "usage-implementation-1"}, "/design-system/fiori-design-web/v1-154/ui-elements/quick-prompts/usage": {"": "tab-usage", "intro": "usage-intro", "when-to-use": "usage-when-to-use", "components": "usage-components", "ai-button": "usage-ai-button", "ai-menu-button": "usage-ai-menu-button", "behavior-and-interaction": "usage-behavior-and-interaction", "generating-content": "usage-generating-content", "starting-the-generation-process": "usage-starting-the-generation-process", "during-generation": "usage-during-generation", "refining": "usage-refining", "handling-errors": "usage-handling-errors", "grouping": "usage-grouping", "grouping-ai-and-non-ai-actions": "usage-grouping-ai-and-non-ai-actions", "terminology": "usage-terminology", "recommended-ai-ui-text-for-ai-text-generation-and-transformation": "usage-recommended-ai-ui-text-for-ai-text-generation-and-transformation", "responsible-ai": "usage-responsible-ai", "appropriate-use-of-quick-prompts": "usage-appropriate-use-of-quick-prompts", "user-autonomy": "usage-user-autonomy", "ai-transparency": "usage-ai-transparency", "prevent-bias-in-prompt-design": "usage-prevent-bias-in-prompt-design", "prompt-engineering": "usage-prompt-engineering", "helpful-terms": "usage-helpful-terms", "foundation-models": "usage-foundation-models", "large-language-models-llms": "usage-large-language-models-llms", "prompt-engineering-1": "usage-prompt-engineering-1", "embeddings": "usage-embeddings", "fine-tuning": "usage-fine-tuning", "related-links": "usage-related-links", "guidelines-1": "usage-guidelines-1", "implementation-1": "usage-implementation-1"}} -->
