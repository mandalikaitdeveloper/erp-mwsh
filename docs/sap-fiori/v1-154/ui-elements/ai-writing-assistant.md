# AI Writing Assistant

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/ai-writing-assistant)

Assists users in creating, iterating, and improving text entries.

<a id="tab-usage"></a>

[Sumber Usage](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/ai-writing-assistant/usage)

<a id="usage-intro"></a>

## Intro

This article discusses the usage of the AI writing assistant.

The AI writing assistant streamlines interactions with generative AI, helping users complete tasks more efficiently and making the experience intuitive and valuable for them.

The AI writing assistant is available within an input field, text area, or rich text editor component to assist users in creating, iterating, and improving their text input through [quick prompts](quick-prompts.md#page-top). These instructions for generative AI are crafted by experts known as prompt engineers, who focus on prompt quality and achieving the most optimal output. The AI writing assistant menu provides writing-specific prompts such as *Change Tone*, *Adjust Length*, *Translate*, and *Make Bulleted List*, which users can apply to the entire text.

![On click, the AI writing assistant button appears on the right side of an empty text area. Clicking the AI button opens a menu with the ‘Generate’ option. Selecting ‘Generate’ triggers content generation, showing a busy indicator. The AI writing assistant toolbar appears at the bottom. It shows the selected AI prompt label and stop button. Once the generation is complete, AI-generated text is displayed in the text area as text streaming \- AI-generated text that appears token by token. The toolbar now shows the version indicator showing '2/2', previous version button and next version button for navigation between the versions of text, the performed AI prompt label and the AI icon menu button. Clicking the button again opens a menu with various AI prompts for refining text.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/ai-writing-assistant/media_1a133702a4ff992e0f00dec1e8164eaeffd414a1d.gif?width=750&format=gif&optimize=medium)

*AI writing assistant applied to a rich text editor*

<a id="usage-when-to-use"></a>

## When to Use

**Do**

Use the AI writing assistant:

- For repetitive text writing and editing tasks.
- To spark creativity with diverse, unexpected AI outputs.
- To enhance and speed up text iteration and refinement.

**Don't**

Don’t use the AI writing assistant:

- For non-AI functions.
- For non-text editing tasks.
- Together with the button or menu for [quick prompts](quick-prompts.md#page-top).
- For personalized or customized outputs. Use [guided prompts](guided-prompts.md#page-top), custom prompts, or Joule instead.
- Where AI-assisted editing adds no value, for example:

  - Pre-populated fields with confident AI recommendations
  - Unpredictable user intent
  - Lack of context or data for high-quality results; consider using [guided prompts](guided-prompts.md#page-top), custom prompts, or Joule instead.

toptip

- Make sure that the language used by the AI agent is unbiased and inclusive.
- Use recommended AI action labels and keyboard shortcuts.
- Ensure text area and rich text editor components have the proper minimum height to accommodate the AI writing assistant.
- Prioritize AI value and performance:

  - Enable the AI writing assistant only on key fields that benefit from creative or iterative suggestions.
  - Use a character limit as a parameter for content generation to reduce subscription costs and improve user outcomes.

<a id="usage-components"></a>

## Components

The AI writing assistant pattern extends the following components to enable new AI-specific interactions:

- [AI button](ai-button.md#page-top)
- [Menu](menu-web-component.md#page-top)
- [Input](input-web-component.md#page-top)
- [Text area](text-area-web-component.md#page-top)
- [Rich text editor](rich-text-editor.md#page-top)

<a id="usage-within-input"></a>

### Within input

In a single-line input, the AI writing assistant includes the following components:

1. **AI icon menu button:** Embedded within the input field, the button indicates AI writing assistance and offers a menu with AI prompts.
2. **Menu:** Popover menu consisting of AI prompts configured by product teams.
3. **Versioning:** Enables users to navigate through the different versions of text. Positioned within the menu, it includes:\
   **a. Version indicator**\
   \*\*b.\*\****Previous Version*** **button** for navigation\
   **c.** ***Next Version*** **button** for navigation

![AI writing assistant within input field with key elements labeled: 1\. AI icon menu button inside the right side of the input field, 2\. menu with 'Regenerate' option with shortcut 'Ctrl\+Enter', Fix Spelling and Grammar and Translate options, 3\. versioning elements with a. chevron pointing left icon for navigation to previous version, b. 'version indicator showing '2/2', c. chevron pointing right icon for navigation to next version, shown in disabled state](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/ai-writing-assistant/media_1c2553be828c34e3c8cdeeaa32bdd87f27fa4a209.png?width=750&format=png&optimize=medium)

*Anatomy of the AI writing assistant for single-line input*

<a id="usage-within-a-text-area-or-rich-text-editor"></a>

### Within a text area or rich text editor

In the text area and rich text editor components, the AI writing assistant includes the following components:

1. **AI writing assistant toolbar:** Embedded within the text area or rich text editor, the toolbar spans the entire width of the parent component. The AI icon menu button is shown alongside the performed AI prompt label and versioning elements when supported.
2. **Versioning**: Enables users to view different versions of AI-generated content. Positioned within the AI writing assistant toolbar, it includes:\
   ***a. Previous Version*** **icon button** for navigation\
   **b. Version indicator**\
   ***c. Next Version*** **icon button** for navigation
3. **Performed AI prompt:** Label displaying the AI prompt applied to this version of the content. When available, the prompt label is shown to the right of the versioning elements.
4. **AI icon menu button:** Positioned within the AI writing assistant toolbar, the button indicates AI writing assistance and provides a menu with AI prompts.

![Text area active with the text 'Join us to meet and connect with a diverse group of SAP experts, partners, customers, and peers. Engage in insightful discussions, share experiences, and build valuable relationships that can enhance your understanding and use of SAP solutions.' generated by AI and key elements labeled: 1\. The AI writing assistant toolbar 2\. versioning with a. previous version button for navigation, b. 'version indicator showing '2/2', c. next version button for navigation. 3\. Performed AI prompt: 'Rephrased text'. 4\. AI icon menu button located at the right-hand side of the toolbar.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/ai-writing-assistant/media_11a12e67fd17d60f3492362ae56ecf618f688808d.png?width=750&format=png&optimize=medium)

*Anatomy of the AI writing assistant for a text area or rich text editor*

<a id="usage-behavior-and-interaction"></a>

## Behavior and Interaction

When the user focuses on an AI-enabled field, the AI writing assistant appears within the component. Choosing the AI icon menu button opens the AI writing assistant menu, allowing users to generate content or refine existing text.

![Interface displaying a form for Create assignment. On click on the first field AI writing assistant appears inside the field. On click on the next field writing assistant moves from the previous field to the current field on focus.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/ai-writing-assistant/media_12f9e891d657a1d85b80eef6bbce9727bceec9e71.gif?width=750&format=gif&optimize=medium)

*AI writing assistant on a form*

<a id="usage-content-generation-in-input"></a>

### Content generation in input

<a id="usage-starting-the-generation-process"></a>

#### Starting the generation process

The AI icon menu button opens the menu for the AI writing assistant prompts, allowing the user to select the *Generate* AI action.

![Input field with a 'Title:’ label and placeholder text 'Write a descriptive title.' An AI button is located on the right-hand side of the input field, displaying an opened menu with the 'Generate' option and the shortcut 'Ctrl\+Enter.’](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/ai-writing-assistant/media_198ed7ca87cf3ef55cb922e5a594f7e23cb865874.png?width=750&format=png&optimize=medium)

*Initiating the AI writing assistant for an input*

<a id="usage-during-generation"></a>

#### During generation

1. **Busy indicator:** The input shows a busy indicator, informing the user that the AI is processing the request. Once the generation starts, the busy indicator is replaced by text streaming – AI-generated text that appears token by token in the input.
2. ***Stop Generating*** **icon button:** The AI icon menu button changes to a *Stop Generating* icon button, allowing the user to halt the AI process at any time. If the user chooses this button, the input reverts to its previous state.

![Input field with a ’Title:’ label and busy indicator overlaying the field. Stop generating button is located on the right-hand side of the input field where menu button previously was.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/ai-writing-assistant/media_160a322d94b58c0d5b88a1ef85574135ecea2db37.png?width=750&format=png&optimize=medium)

*Generating content for an input*

<a id="usage-after-generation"></a>

#### After generation

When generation is complete, the new text is displayed. A version control is embedded in the menu for refinement. The versioning element appears when an AI prompt is applied to a populated field, or when more than one AI prompt is applied to the same field.

![Input field with a 'Title:’ label and AI generated text ’AI Design Fellowship’, shown. An AI button is located on the right-hand side of the input field.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/ai-writing-assistant/media_11ef52b48d4f2f645a93c3990b730efda2b2c45c8.png?width=750&format=png&optimize=medium)

*Generation completed*

<a id="usage-content-generation-in-a-text-area-or-rich-text-editor"></a>

### Content generation in a text area or rich text editor

<a id="usage-starting-the-generation-process-1"></a>

#### Starting the generation process

The AI icon menu button, located in the AI writing assistant toolbar, opens the menu for the AI writing assistant prompts, allowing the user to choose the *Generate* AI action.

![The AI writing assistant integrated within the rich text editor interface, which includes a placeholder text 'Write your message here.' An AI button featuring a sparkles icon is located on the right-hand side of the toolbar showing an open menu with a 'Generate' option, accessible via the shortcut 'Ctrl\+Enter.'](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/ai-writing-assistant/media_1a9b07da0d22b90deafba69a8ec01afcbe36d10f6.png?width=750&format=png&optimize=medium)

*AI writing assistant in the rich text editor*

<a id="usage-during-generation-1"></a>

#### During generation

1. **Busy indicator:** The text area shows a busy indicator, informing the user that the AI is processing the request. Once the generation starts, the busy indicator is replaced by text streaming.
2. **AI writing assistant toolbar:** Embedded within the text area or rich text editor, the toolbar allows the user to see the applied prompt and the *Stop Generating* action.
3. ***Stop Generating*** **icon button:** The AI icon menu button changes to a *Stop Generating* icon button, allowing the user to halt the AI process at any time. If the user chooses this button, the text area reverts to its previous state.

![Rich text editor interface with AI writing assistant during generation process with key elements labeled: 1\. Text area with busy indicator. 2\. AI writing assistant toolbar at the bottom showing 'Generating text.' 3\. AI button on the right side of the toolbar, now showing a stop generating button.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/ai-writing-assistant/media_129eab07970fbc21e209e817cfff4a70ebf3d3316.png?width=750&format=png&optimize=medium)

*Generating content in the rich text editor*

<a id="usage-after-generation-1"></a>

#### After generation

Once the generation process is completed, the new text is displayed in the text area.

AI menu options now include recommended AI writing assistant quick prompts, which can be applied to the entire text.

![Rich text editor interface with AI writing assistant. The text area contains the generated text: 'Innovation managers operate with both creativity and business acumen, driving initiatives that cultivate an innovation-friendly culture, streamline the execution of new ideas, and ultimately unlock value for the organization and its customers.' An AI button with a sparkles icon is located at the bottom-right of the AI writing assistant toolbar, showing an open menu with options: Regenerate (Ctrl\+Enter), Fix Spelling and Grammar, Rewrite Text, Adjust Length, Make Bulleted List, Change Tone, and Translate.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/ai-writing-assistant/media_138ac219ca4c8b414ce2e830253431eef8047cc64.png?width=750&format=png&optimize=medium)

*Generation completed*

For details on how to display the busy indicator during content generation, see [Busy Indicator](busy-indicator-web-component.md#page-top).

<a id="usage-refining"></a>

### Refining

Users can iterate and refine the generated text as needed by applying more AI writing assistant prompts. The number of prompts should be determined by your product team, as it affects the customer’s AI subscription costs.

![Rich text editor interface with AI writing assistant. The text area contains the AI generated text partially edited by a user: 'oin us to meet and connect with a diverse group of SAP experts, partners, customers, and peers. Engage in insightful discussions, share experiences, and build valuable relationships that can enhance your understanding and use of SAP solutions.' Toolbar displays versioning with previous version button for navigation, version indicator showing '2/2', next version button for navigation and performed AI prompt: 'Fixed Spelling and Grammar.’ An AI button with a sparkles icon is located at the bottom-right of the AI writing assistant toolbar.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/ai-writing-assistant/media_1292a4a5709262117bca0af8e96bdfb2a654a7d1e.png?width=750&format=png&optimize=medium)

*AI writing assistant completed generation of content within the rich text editor*

<a id="usage-versioning"></a>

### Versioning

The versioning elements appear in the AI writing assistant when an AI prompt is applied to a populated field, or when more than one AI prompt is applied to the same field. If no prompts have been used, the versioning elements are hidden.

If versioning is supported, the versioning elements appear inside the menu for input fields. In text areas or rich text editors, the versioning elements appear in the toolbar.

Each time new content is generated through an AI prompt, a new version is created and the version number updates. The *Previous Version* and *Next Version* icon buttons adjust to the appropriate states (regular or disabled). If the user adds text, applies formatting, or manually edits the generated text, these changes are retained within the version and won’t create new versions.

After [form field validation](form-field-validation.md#page-top), the value state remains within each version.

![After the first generation, clicking the AI button opens a menu with various AI prompts for refining the text, version indicator showing '2/2', previous version button and next version button for navigation between the versions of text.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/ai-writing-assistant/media_11e5290b8a3e3909dd5d5a20b29032c6f8ddbd5fd.gif?width=750&format=gif&optimize=medium)

*Versioning for an input within the menu of the AI writing assistant*

![After the first generation, the AI writing assistant toolbar shows the version indicator showing '3/3', previous version button and next version button for navigation between the versions of text, the selected AI prompt label and the AI button. Clicking the AI button opens a menu with various AI prompts for refining text.](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/ai-writing-assistant/media_171556ec676a0e782299f27d3019c43540f7405b3.gif?width=750&format=gif&optimize=medium)

*AI writing assistant after generating content within the rich text editor*

guideline

**Align with your product team** on the use of the AI writing assistant:

- To manage costs and sustainability, follow product team guidance on the number of prompts users can apply in a given use case.
- Define the relationship between global AI actions and the AI writing assistant version control.
- If versioning functionality is not supported, we recommend adding a warning [dialog](dialog-web-component.md#page-top) to ensure users are aware of potential content loss when applying more prompts to fine-tune the content.

<a id="usage-quick-prompts"></a>

### Quick prompts

<a id="usage-using-ai-actions"></a>

#### Using AI actions

To ensure a consistent user experience across all SAP products, we recommend using the AI writing assistant prompts listed in the [terminology](https://www.sap.com/design-system/fiori-design-web/ui-elements/ai-writing-assistant/ai-writing-assistant#terminology) section below, as long as they align with your product use case.

We don’t recommend using *Make Bulleted List* and *Adjust Length* prompts for single-line input fields.

<a id="usage-grouping"></a>

#### Grouping

For guidance on menu and submenu terminology, see [Quick Prompts – Grouping](quick-prompts.md#usage-grouping) and the [Terminology](ai-writing-assistant.md#usage-terminology) section below.

<a id="usage-handling-errors"></a>

### Handling errors

If the AI writing assistant prompt is interrupted or fails, follow the guidance for error messages from the [message handling](../foundations/best-practices/global-patterns/messaging/messaging.md#page-top) pattern.

For a consistent user experience, we suggest using the following error message:\
*Something went wrong while generating your content. Please try again.*

<a id="usage-terminology"></a>

## Terminology

The following guidance is based on the default labels provided in the [quick prompts](quick-prompts.md#page-top) article. To ensure a consistent and familiar experience for users, we recommend using the suggested wording. Only make changes to the default text if absolutely necessary for your specific use case.

<a id="usage-recommended-ai-ui-text-for-the-ai-writing-assistant"></a>

### Recommended AI UI text for the AI writing assistant

\<div\> \<div\>Label for Menu Items\</div\> \<div\>Text for Performed AI Prompt\</div\> \<div\>Description\</div\> \</div\> \<div\> \<div\>Generate\</div\> \<div\>Generated Text\</div\> \<div\>Create first text version.\</div\> \</div\> \<div\> \<div\>Regenerate\</div\> \<div\>Regenerated Text\</div\> \<div\>Regenerate the text using the same prompt.\</div\> \</div\> \<div\> \<div\>Fix Spelling and Grammar\</div\> \<div\>Fixed Spelling and Grammar\</div\> \<div\>Correct errors in spelling and grammar.\</div\> \</div\> \<div\> \<div\>Rewrite Text\</div\> \<div\>\*\* choose performed AI prompt for applied submenu action\</div\> \<div\>Change the structure of the text.\</div\> \</div\> \<div\> \<div\>Adjust Length\</div\> \<div\>\*\* choose performed AI prompt for applied submenu action\</div\> \<div\>Adjust the length of the text.\</div\> \</div\> \<div\> \<div\>Make Bulleted List\</div\> \<div\>Made Bulleted List\</div\> \<div\>Organize information into a list.\</div\> \</div\> \<div\> \<div\>Change Tone\</div\> \<div\>\*\* choose performed AI prompt for applied submenu action\</div\> \<div\>Adjust the style or emotional quality of the text.\</div\> \</div\> \<div\> \<div\>Translate\</div\> \<div\>Translated to \< Language \# \>\</div\> \<div\>Convert text from one language to another.\</div\> \</div\>

\<div\> \<div\>Menu Items with Submenu\</div\> \<div\>Labels for Submenu Items\</div\> \<div\>Text for Performed AI Prompt\</div\> \<div\>Description\</div\> \</div\> \<div\> \<div\>Rewrite Text\</div\> \<div\>Simplify\</div\> \<div\>Simplified Text\</div\> \<div\>Make text easier to understand.\</div\> \</div\> \<div\> \<div\>\</div\> \<div\>Expand\</div\> \<div\>Expanded Text\</div\> \<div\>Elaborate on the content, providing more detail or depth.\</div\> \</div\> \<div\> \<div\>\</div\> \<div\>Summarize\</div\> \<div\>Summarized Text\</div\> \<div\>Condense information while retaining the key points.\</div\> \</div\> \<div\> \<div\>Change Tone\</div\> \<div\>Make More Casual\</div\> \<div\>Made More Casual\</div\> \<div\>Make text less formal.\</div\> \</div\> \<div\> \<div\>\</div\> \<div\>Make More Professional\</div\> \<div\>Made More Professional\</div\> \<div\>Makestext more formal.\</div\> \</div\> \<div\> \<div\>Adjust Length\</div\> \<div\>Make Shorter\</div\> \<div\>Shortened Text\</div\> \<div\>Reduce the length of the text.\</div\> \</div\> \<div\> \<div\>\</div\> \<div\>Make Longer\</div\> \<div\>Lengthened Text\</div\> \<div\>Increase the length of the text.\</div\> \</div\> \<div\> \<div\>Translate\</div\> \<div\>Language 1\</div\> \<div\>Translated to \< Language 1 \>\</div\> \<div\>Translate text into the selected language.\</div\> \</div\> \<div\> \<div\>\</div\> \<div\>Language 2\</div\> \<div\>Translated to \< Language 2 \>\</div\> \<div\>Translate text into the selected language.\</div\> \</div\>

guideline

For prompts not covered above, apply the following guidelines:

- Use an imperative verb.
- Keep AI action labels as short and clear as possible while prioritizing clarity for users.
- Use the same AI action labels consistently.

<a id="usage-responsible-ai"></a>

## Responsible AI

Responsible AI guidance for the AI writing assistant extends the following guidance:

- [Quick Prompts: Responsible AI](quick-prompts.md#usage-responsible-ai)

<a id="usage-appropriate-use-of-the-ai-writing-assistant"></a>

### Appropriate use of the AI writing assistant

To ensure responsible use, carefully assess which prompt types suit your use case. Remember that the AI writing assistant uses [quick prompts](quick-prompts.md#page-top). These are predefined AI prompts, crafted by prompt engineers, and provided by the system to save users from writing their own.

Use the AI writing assistant only when it enhances user experience by sparking creativity, improving and refining text, accelerating delivery, and improving user confidence and outcome quality.

Avoid using this pattern when the AI lacks the context to produce high-quality outcomes; use guided or custom prompts or a combination instead.

For guidance on menu and submenu terminology, see [Quick Prompts – Grouping](quick-prompts.md#usage-grouping) and the [Terminology](ai-writing-assistant.md#usage-terminology) section above.

<a id="usage-building-trust"></a>

### Building trust

<a id="usage-transparency-1"></a>

#### Transparency

Ensure users know they’re interacting with AI when they use the AI writing assistant. Follow the provided pattern guideline and incorporate recommended components and patterns, such as [AI menu button](ai-button.md). Use [consistent terminology](quick-prompts.md#usage-terminology).

For more information, refer to the [responsible AI guidance](quick-prompts.md#usage-responsible-ai) within the quick prompt guidelines.

<a id="usage-fairness-and-inclusion"></a>

#### Fairness and inclusion

Ensure our AI avoids using harmful stereotypes from its training data. To achieve this, it’s crucial to craft prompts carefully, rigorously evaluate data sources, regularly test LLMs for bias and fairness, and use methods like blocklists.

<a id="usage-designing-for-ai-safety"></a>

### Designing for AI safety

<a id="usage-fail-safes"></a>

#### Fail-safes

Ensure users are able to cancel generative AI actions in progress. Provide transparency into AI errors and interruptions using the [message strip](message-strip-web-component.md#page-top) component.

<a id="usage-give-users-control-over-the-system"></a>

#### Give users control over the system

People should always have control of what’s being created by generative AI applications, including the ability to turn it off or to override its decisions.

<a id="usage-designing-for-ai-sustainability"></a>

### Designing for AI sustainability

<a id="usage-energy-consumption"></a>

#### Energy consumption

Generative AI models use a lot of energy. This can have a significant environmental impact since the energy used to power these models comes from fossil fuels. Be proactive and mindful of keeping products energy-efficient by:

- Only applying the AI writing assistant when it delivers measurable value to users and customers.
- Limiting the number of times users can apply AI writing assistant prompts to an input field or text area.
- Using recommended quick prompts for text editing and limiting them to those most relevant to your use case.

<a id="usage-helpful-terms"></a>

## Helpful Terms

<a id="usage-blocklist"></a>

### Blocklist

A list of specific words, phrases, or types of content that are filtered out to prevent the AI from producing inappropriate outputs.

<a id="usage-fine-tuning"></a>

### Fine-tuning

Fine-tuning LLMs is the resource-intensive process of customizing a pre-trained language model on specific tasks or datasets to make it more proficient and accurate in generating relevant text.

<a id="usage-generative-ai"></a>

### Generative AI

A type of artificial intelligence that, when instructed by a user, can generate novel content — such as text, images, sound, or video — based on patterns learned from training data.

<a id="usage-quick-prompt"></a>

### Quick prompt

Predefined instructions provided by the system and expertly crafted by prompt engineers, eliminating the need for users to write their own prompts.

<a id="usage-related-links"></a>

## Related Links

<a id="usage-guidelines-1"></a>

#### Guidelines

- [AI Button](ai-button.md#page-top)
- [Menu](menu-web-component.md#page-top)
- [Quick Prompts](quick-prompts.md#page-top)
- [Input](input-web-component.md#page-top)
- [Text Area](text-area-web-component.md#page-top)
- [Rich Text Editor](rich-text-editor.md#page-top)

<a id="usage-implementation-1"></a>

#### Implementation

- [Button](https://sapui5nightly.int.sap.eu2.hana.ondemand.com/#/entity/sap.m.Button) (SAPUI5 samples)
- [AI Button](https://sap.github.io/ui5-webcomponents/nightly/components/ai/Button/) (UI5 Web Components documentation)
- [AI Writing Assistant for Text Area](https://rte-playground.internal.cfapps.eu12.hana.ondemand.com/samples/AI/rich-text-editor/) (UI5 Web Components documentation)

<!-- SAP Fiori tabs: /design-system/fiori-design-web/v1-154/ui-elements/ai-writing-assistant/usage -->

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/ui-elements/ai-writing-assistant": {"": "page-top", "ai-writing-assistant": "page-top", "usage": "tab-usage", "intro": "usage-intro", "when-to-use": "usage-when-to-use", "components": "usage-components", "within-input": "usage-within-input", "within-a-text-area-or-rich-text-editor": "usage-within-a-text-area-or-rich-text-editor", "behavior-and-interaction": "usage-behavior-and-interaction", "content-generation-in-input": "usage-content-generation-in-input", "starting-the-generation-process": "usage-starting-the-generation-process", "during-generation": "usage-during-generation", "after-generation": "usage-after-generation", "content-generation-in-a-text-area-or-rich-text-editor": "usage-content-generation-in-a-text-area-or-rich-text-editor", "starting-the-generation-process-1": "usage-starting-the-generation-process-1", "during-generation-1": "usage-during-generation-1", "after-generation-1": "usage-after-generation-1", "refining": "usage-refining", "versioning": "usage-versioning", "quick-prompts": "usage-quick-prompts", "using-ai-actions": "usage-using-ai-actions", "grouping": "usage-grouping", "handling-errors": "usage-handling-errors", "terminology": "usage-terminology", "recommended-ai-ui-text-for-the-ai-writing-assistant": "usage-recommended-ai-ui-text-for-the-ai-writing-assistant", "responsible-ai": "usage-responsible-ai", "appropriate-use-of-the-ai-writing-assistant": "usage-appropriate-use-of-the-ai-writing-assistant", "building-trust": "usage-building-trust", "transparency-1": "usage-transparency-1", "fairness-and-inclusion": "usage-fairness-and-inclusion", "designing-for-ai-safety": "usage-designing-for-ai-safety", "fail-safes": "usage-fail-safes", "give-users-control-over-the-system": "usage-give-users-control-over-the-system", "designing-for-ai-sustainability": "usage-designing-for-ai-sustainability", "energy-consumption": "usage-energy-consumption", "helpful-terms": "usage-helpful-terms", "blocklist": "usage-blocklist", "fine-tuning": "usage-fine-tuning", "generative-ai": "usage-generative-ai", "quick-prompt": "usage-quick-prompt", "related-links": "usage-related-links", "guidelines-1": "usage-guidelines-1", "implementation-1": "usage-implementation-1"}, "/design-system/fiori-design-web/v1-154/ui-elements/ai-writing-assistant/usage": {"": "tab-usage", "intro": "usage-intro", "when-to-use": "usage-when-to-use", "components": "usage-components", "within-input": "usage-within-input", "within-a-text-area-or-rich-text-editor": "usage-within-a-text-area-or-rich-text-editor", "behavior-and-interaction": "usage-behavior-and-interaction", "content-generation-in-input": "usage-content-generation-in-input", "starting-the-generation-process": "usage-starting-the-generation-process", "during-generation": "usage-during-generation", "after-generation": "usage-after-generation", "content-generation-in-a-text-area-or-rich-text-editor": "usage-content-generation-in-a-text-area-or-rich-text-editor", "starting-the-generation-process-1": "usage-starting-the-generation-process-1", "during-generation-1": "usage-during-generation-1", "after-generation-1": "usage-after-generation-1", "refining": "usage-refining", "versioning": "usage-versioning", "quick-prompts": "usage-quick-prompts", "using-ai-actions": "usage-using-ai-actions", "grouping": "usage-grouping", "handling-errors": "usage-handling-errors", "terminology": "usage-terminology", "recommended-ai-ui-text-for-the-ai-writing-assistant": "usage-recommended-ai-ui-text-for-the-ai-writing-assistant", "responsible-ai": "usage-responsible-ai", "appropriate-use-of-the-ai-writing-assistant": "usage-appropriate-use-of-the-ai-writing-assistant", "building-trust": "usage-building-trust", "transparency-1": "usage-transparency-1", "fairness-and-inclusion": "usage-fairness-and-inclusion", "designing-for-ai-safety": "usage-designing-for-ai-safety", "fail-safes": "usage-fail-safes", "give-users-control-over-the-system": "usage-give-users-control-over-the-system", "designing-for-ai-sustainability": "usage-designing-for-ai-sustainability", "energy-consumption": "usage-energy-consumption", "helpful-terms": "usage-helpful-terms", "blocklist": "usage-blocklist", "fine-tuning": "usage-fine-tuning", "generative-ai": "usage-generative-ai", "quick-prompt": "usage-quick-prompt", "related-links": "usage-related-links", "guidelines-1": "usage-guidelines-1", "implementation-1": "usage-implementation-1"}} -->
