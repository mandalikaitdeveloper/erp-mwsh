# Typography – Horizon

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/visual/typography/typography-horizon)

<a id="page-intro"></a>

## Intro

SAP applications use SAP’s proprietary typeface **72**, with a fallback to sans-serif system fonts if 72 can’t be loaded.

Designing 72 from the ground up made it possible to meet SAP Fiori’s typographic requirements, including:

- **Legibility enhancements:** Optimize for screen use.
- **Font styles:** Support a robust typographic hierarchy.
- **Brand voice:** Be credible and humane.
- **Character set:** Accommodate complex content.
- **Language support:** Support Windows Glyph List.
- **Accessibility:** Improve character recognition.

<a id="page-typography-with-72"></a>

## Typography with 72

“**72**” replaces the default system fonts to improve the typographic system for SAP applications. The design has been meticulously crafted to portray a look and feel that is more trustworthy, friendly and modern, communicating the visual language of SAP. The metrics have been optimized to ensure compatibility with the corresponding fallback fonts such as Arial. Improvements of the individual characters have been made to enhance legibility and ensure better accessibility recognition. With all these enhancements, along with the humanist influences within the fine details, 72 greatly improves the legibility of SAP applications.

![72, a bespoke typeface created for SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/visual/typography/media_126fff8004eae3494a9ce27ad773cf89155ea3d41.png?width=750&format=png&optimize=medium)

*72, a bespoke typeface created for SAP*

<a id="page-language-support-and-fallback-to-system-fonts"></a>

## Language Support and Fallback to System Fonts

Language coverage is one of the most important requirements of a typeface, depending on the number of countries in which your applications need to be available. Beyond the languages the font supports, fallback solutions need to be considered. If the defined fonts cannot be displayed when an application initially loads, fallback fonts are defined in the style sheet. Defining a fallback to sans-serif system fonts that are readily available on every user’s device is a simple solution for loading applications in any language. The font stack that is used within the CSS includes 72 with a fallback to system fonts such as Arial and Helvetica in combination, or Roboto for Android.

Here is an example of how theme parameters are used to specify font stacks. Notice that there are two versions of the 72 font; the first is a smaller subset to help improve performance and the second is the full version:

**sapFontFamily**: “72”, “72full”, Arial, Helvetica, sans-serif;

The fallback system fonts also have the advantage of zero loading time, ensuring that there is always a consistent font available that works with the fresh, clean, and minimalist SAP visual style. The font stacks used come with a full Unicode solution when special characters are needed. System fonts are available for all the languages that SAP products need to support. 72 is integrated into the control set, making customization easy. The font stacks can also be modified to achieve a custom result.

<a id="page-accessibility"></a>

## Accessibility

Optimized for screen consumption, 72’s design enhancements increase legibility, readability and ultimately, accessibility. A wider apex and open counters help with character recognition at smaller sizes. Differentiation of character details, such as the number “1” and the lower case “l” versus the capital “I”, makes the characters easier to distinguish and improves the overall reading experience.

![Example of improved accessibility features](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/visual/typography/media_1845acdbb249cd189a684a479424b99f8e8b474e5.png?width=750&format=png&optimize=medium)

*Example of improved accessibility features*

<a id="page-headlines-and-font-styles-for-ui-controls"></a>

## Headlines and Font Styles for UI Controls

- **Headlines 1 to 6:** Titles are defined in several sizes and styles that help to visually identify the context of application pages or grouped content within the user interface. Examples of headlines include the page title, object header title, list, form, table, chart, timeline, and feed titles. Headlines generally use the 72 Bold font weight by default and 72 Black for the key titles in the Horizon theme, but this is flexible depending on the control component or product application context.
- **Small text**: Used for exceptional use cases within controls, such as time stamps or a unit of measurement. We do not recommend using small text size as the main UI text size within controls.
- **Medium text:** Default text size used in controls, such as buttons, inputs, tables, or a tree.
- **Large text**: Stand-out text controls, such as titles within standard list items.
- **Key performance indicators or custom display sizes:** KPI numbers or custom display text sizes may have individually-specified sizes and font weights depending on the control component or application context. Consider visual accessibility and the typographic hierarchy before choosing any custom size or font weight. Light font weights are recommended only for large sizes that are clearly visible and should never be used for small textual information or labeling. If a UI is specially designed to be visible on very large displays from far away, consider emphasizing key information using a bold font weight.

These recommended sizes and weights are offered by default. However, SAP product lines have the flexibility to define their own type scale.

<a id="page-header-scale"></a>

### Header Scale

[https://www.sap.com/design-system/live-examples/\_Foundations/Typography/Typography\_SE\_HeaderScale.html](https://www.sap.com/design-system/live-examples/_Foundations/Typography/Typography_SE_HeaderScale.html)

<a id="page-ui-control-text-sizes"></a>

### UI Control Text Sizes

[https://www.sap.com/design-system/live-examples/\_Foundations/Typography/Typography\_SE\_TextSizes.html](https://www.sap.com/design-system/live-examples/_Foundations/Typography/Typography_SE_TextSizes.html)

<a id="page-font-styles"></a>

## 72 Font Styles

<a id="page-additional-styles"></a>

### Additional Styles

SAP can now benefit from the additional font styles that have been added to 72, such as 72 Semibold Duplex. These font styles help to expand the possibilities of how to best visualize the information hierarchy within products and websites.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/visual/typography/media_1e0027286a539692ebcdbd30ebe47fb8be2027c0a.png?width=750&format=png&optimize=medium)

*Font styles*

<a id="page-semibold-duplex"></a>

### 72 Semibold Duplex

72 Semibold Duplex also enables additional accessibility improvements by providing a visual weight distinction to the regular font weight without any visual jump in the width of the letters. This helps bring more interactive affordance to the text used for general actions and also helps bring a more consistent weight when paired with the new stronger weight of the icon style for the Horizon theme.

![72 Semibold Duplex](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/visual/typography/media_1fbe44dd29190e7cea60389bd949a7a7b5e157f30.png?width=750&format=png&optimize=medium)

*72 Semibold Duplex*

<a id="page-line-heights"></a>

## Line Heights

In general, **no line height is applied to text,** since the line height affects the padding and leads to misaligned content.\
If a more generous line height is required for long continuous text, a consistent line height of 1.5 is recommended:

- **Normal line height**: This is the default auto line height used in bread and butter controls (such as buttons, inputs, lists, and tables with no wrapping text).
- **1.5 line-height**: Line height recommended by WCAG accessibility guidelines for long continuous or wrapped text (for example, text area or feed list item).

<a id="page-brand-and-product-versions"></a>

##

<a id="page-related-links"></a>

## Related Links




<a id="page-download-fonts-1"></a>

##### Download Fonts

72 is now available to download as part of the UI kit.

[Download Fonts](../../../resources/downloads.md#page-top)

<a id="page-sap-theming-base-content-1"></a>

##### SAP Theming Base Content

GitHub repository of SAP themes, including downloadable font files.

[SAP Theming Base Content](https://github.com/SAP/theming-base-content)

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/foundations/visual/typography/typography-horizon": {"": "page-top", "typography--horizon": "page-top", "intro": "page-intro", "typography-with-72": "page-typography-with-72", "language-support-and-fallback-to-system-fonts": "page-language-support-and-fallback-to-system-fonts", "accessibility": "page-accessibility", "headlines-and-font-styles-for-ui-controls": "page-headlines-and-font-styles-for-ui-controls", "header-scale": "page-header-scale", "ui-control-text-sizes": "page-ui-control-text-sizes", "font-styles": "page-font-styles", "additional-styles": "page-additional-styles", "semibold-duplex": "page-semibold-duplex", "line-heights": "page-line-heights", "brand-and-product-versions": "page-brand-and-product-versions", "related-links": "page-related-links", "download-fonts-1": "page-download-fonts-1", "sap-theming-base-content-1": "page-sap-theming-base-content-1"}} -->
