# UX Illustrations

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/visual/ux-illustrations)

<a id="page-intro"></a>

## Intro

UX illustrations simplify complex information, enhance comprehension, and boost engagement through visual storytelling in user interfaces. Thoughtful use of illustrations supports a human-centered experience, making interactions feel approachable, relatable, and meaningful.

To be effective, illustrations must reflect cultural, regional, and individual diversity, avoiding stereotypes or misunderstandings. Always pair illustrations with clear written messages, like those in the [illustrated message](../../ui-elements/illustrated-message.md#page-top) component, to ensure context and clarity.

![Collage showcasing examples of UX illustrations, including color tokens, illustration guidelines, and illustrations for success and empty state messages.](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/visual/media_1cc1ee328b1daa942b7556ee6a8df7bd3433e8125.png?width=750&format=png&optimize=medium)

*Examples of UX illustrations*

<a id="page-when-to-use"></a>

## When to Use

Do

- Use solution-oriented messages.
- Clearly explain empty states.
- Pair illustrations with clear, supportive text.

Don't

- Don’t let visuals overpower text.
- Don't use illustrations for warnings or messages that block users from proceeding.
- Don’t use illustrations to present data or explain complex information.
- Don’t use illustrations to represent functions or statuses. Use icons instead.
- Don’t use illustrations solely for decoration.

Always pair UX illustrations with written messages to ensure they don't take the leading role in the user experience. They should remain supportive and noticeable without obstructing the user's path.

<a id="page-ux-illustrations-for-empty-states"></a>

## UX Illustrations for Empty States

UX illustrations are designed to pair solution-oriented messages with visuals to make [empty state](../best-practices/global-patterns/designing-for-empty-states.md#page-top) communications more effective and engaging than text alone. To support responsive design and various UI elements, illustrations come in four sizes. Use the [illustrated message](../../ui-elements/illustrated-message.md#page-top) component to easily integrate these combinations into your applications.

<a id="page-illustration-sizes"></a>

### Illustration Sizes

<a id="page-large-l"></a>

#### Large (L)

Size: 320x240px\
\
Best for full-screen scenarios where maximum visual impact is needed.

![Illustration of a hammock in size L, revealing detailed features not visible in sizes S and XS.](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/visual/media_1b38e4bf8f07074d09a329a8b31947d31f33b1117.png?width=750&format=png&optimize=medium)

*Example – Size L*

<a id="page-medium-m"></a>

#### Medium (M)

Size: 160x160px\
\
Ideal for dialogs and modal windows with moderate space.

![Illustration of a hammock in size M, revealing detailed features not visible in sizes S and XS.](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/visual/media_14e050ad97fa04e2e6ac4e360e287eb8379c2104f.png?width=750&format=png&optimize=medium)

*Example – Size M*

<a id="page-small-s"></a>

#### Small (S)

Size: 128x128px\
\
Designed for compact UI elements, such as medium-sized cards.

![Illustration of a hammock in size S, with simplified features compared to sizes M and L.](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/visual/media_138629857a9d51c5b3642a7039943b91e1bcb78fb.png?width=750&format=png&optimize=medium)

*Example – Size S*

<a id="page-extra-small-xs"></a>

#### Extra Small (XS)

Size: 45x45px\
\
Suitable for areas with limited vertical space.

![Illustration of a hammock in size XS, with minimal features compared to size S.](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/visual/media_19547218c9308ee0e99bd2b739a6c2c1f17d587ae.png?width=750&format=png&optimize=medium)

*Example – Size XS*

<a id="page-illustration-style"></a>

### Illustration Style

The illustration style is inclusive and human-centered. Each illustration highlights a single main object to maintain focus. Background elements are generally avoided to reduce visual noise and distraction. They're only used when UI elements are needed to reinforce the concept or support the metaphor.

<a id="page-colors"></a>

#### Colors

Illustrations follow a defined color system to ensure visual consistency:

- **Background and shadow:** These colors are reserved exclusively for shadows and backgrounds to create visual harmony across illustrations.
- **Muted background elements:** Up to three additional shades of blue are available for background elements that aren’t in focus, helping them blend subtly into the scene.
- **Foreground elements:** Illustration designers can choose from three primary color pairs and a selection of complementary basic colors to bring focus and variety to key illustration components.
- **Accent color:** A single red accent is available for semantic elements (for example, error icons) or subtle highlights within the illustration.

![Color design tokens for the Morning Horizon theme, showcasing color samples for Background, Shadow, Accent, Foreground Elements, Basic Colors, Muted Background Elements, and Skin Colors, along with their theme values.](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/visual/media_12d7dcbe2124ebef488e02039ee6618cdc354fbb0.png?width=750&format=png&optimize=medium)

*Example – color design tokens for Morning Horizon*

<a id="page-illustration-naming"></a>

### Illustration Naming

The following naming convention applies across all themes.

\<div\> \<div\>\</div\> \<div\>Naming Component\</div\> \<div\>Description\</div\> \</div\> \<div\> \<div\>\<strong\>1\</strong\>\</div\> \<div\>\<strong\>Library prefix\</strong\>\</div\> \<div\>Indicates the source library, such as \<code\>sapIllus\</code\> for the core library.\</div\> \</div\> \<div\> \<div\>\<strong\>2\</strong\>\</div\> \<div\>\<strong\>Use case\</strong\>\</div\> \<div\>Describes the illustration’s purpose or context.\</div\> \</div\> \<div\> \<div\>\<strong\>3\</strong\>\</div\> \<div\>\<strong\>Size\</strong\>\</div\> \<div\>Specifies the size: \<code\>Large\</code\>, \<code\>Medium\</code\>, \<code\>Small\</code\>, or \<code\>ExtraSmall\</code\>\</div\> \</div\>

![Illustration name example: "sapIllus-NoFilterResults-Large", demonstrating naming components joined by hyphens.](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/visual/media_12dd132333e57b1e525fb568254ca5729d59bfa9e.png?width=750&format=png&optimize=medium)

*How to read illustration names*

<a id="page-best-practices"></a>

## Best Practices

<a id="page-level-of-detail"></a>

### Level of Detail

Illustrations can feature varying levels of detail in both foreground and background elements. In large and medium sizes, all components should appear detailed and dimensional to create depth and richness.

As illustrations scale down, the illustration designer can simplify or adjust elements as needed. For example, when the size of the illustration below is reduced, the number of table columns decreases, and the arrow element becomes thicker to ensure visibility at smaller sizes.

![Illustration for adding dimensions to a chart in different sizes, with detail decreasing as illustration sizes become smaller.](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/visual/media_17e39f64784c09a6b415d79efac7de8a395ed959b.png?width=750&format=png&optimize=medium)

*Illustrations with different levels of detail as they become smaller*

<a id="page-inclusive-objects"></a>

### Inclusive Objects

Use region-neutral objects and metaphors that are easily understood across various contexts and cultures. Focus on universally relatable metaphors and language, especially when designing for business software, to ensure inclusivity and clarity for a global audience.

Do

![Trophy illustration representing achievement, used as a universally recognizable metaphor.](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/visual/media_1c9954910ec61631d8d235f4eae0badf2b23ac863.png?width=750&format=png&optimize=medium)

Use metaphors that are easily understood everywhere

Don't

![Illustration of a tent, an example of ambiguous or unclear metaphors.](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/visual/media_1073a3a10174908a4bf296a95727ed5848f4040dd.png?width=750&format=png&optimize=medium)

Don’t use metaphors that are ambiguous or unclear

<a id="page-related-links"></a>

## Related Links

<a id="page-elements-and-controls-1"></a>

#### Elements and Controls

- [Illustrated Message](../../ui-elements/illustrated-message.md#page-top) (SAPUI5)
- [Illustrated Message](../../ui-elements/illustrated-message-web-component.md#page-top) (SAP Web Components)
- [Empty States](../best-practices/global-patterns/designing-for-empty-states.md#page-top)

<a id="page-implementation-1"></a>

#### Implementation

- [Illustrated Message](https://ui5.sap.com/#/entity/sap.m.IllustratedMessage) (SAPUI5 samples)
- [Illustrated Message](https://ui5.sap.com/#/api/sap.m.IllustratedMessage) (SAPUI5 API reference)
- [Illustrated Message](https://sap.github.io/ui5-webcomponents/components/fiori/IllustratedMessage/) (UI5 Web Components)

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/foundations/visual/ux-illustrations": {"": "page-top", "ux-illustrations": "page-top", "intro": "page-intro", "when-to-use": "page-when-to-use", "ux-illustrations-for-empty-states": "page-ux-illustrations-for-empty-states", "illustration-sizes": "page-illustration-sizes", "large-l": "page-large-l", "medium-m": "page-medium-m", "small-s": "page-small-s", "extra-small-xs": "page-extra-small-xs", "illustration-style": "page-illustration-style", "colors": "page-colors", "illustration-naming": "page-illustration-naming", "best-practices": "page-best-practices", "level-of-detail": "page-level-of-detail", "inclusive-objects": "page-inclusive-objects", "related-links": "page-related-links", "elements-and-controls-1": "page-elements-and-controls-1", "implementation-1": "page-implementation-1"}} -->
