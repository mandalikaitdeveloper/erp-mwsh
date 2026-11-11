# Typography – Quartz

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/visual/typography/typography)

<a id="page-intro"></a>

## Intro

SAP Fiori uses SAP’s proprietary typeface **72**, with a fallback to a sans-serif system font if 72 can’t be loaded.

Designing 72 from the ground up made it possible to meet SAP Fiori’s typographic requirements, including:

- **Legibility enhancements:** Optimize for screen use.
- **Font styles:** Support a robust typographic hierarchy.
- **Brand voice:** Be credible and humane.
- **Character set:** Accommodate complex content.
- **Language support:** Support Windows Glyph List.
- **Accessibility:** Improve character recognition.

<a id="page-typography-with-72"></a>

## Typography with 72

“**72**” replaces the default system fonts to improve the typographic system for SAP Fiori applications. The design has been meticulously crafted to portray a look and feel that is more trustworthy, friendly and modern, communicating the visual language of SAP Fiori. The metrics of the system fonts have been kept, to ensure compatibility within all controls. Improvements of the individual characters have been made, which also means that less screen width is required, resulting in reduced truncation issues. With all these enhancements, along with the humanist influences within the fine details, 72 greatly improves the legibility of SAP Fiori applications.

![72, a bespoke typeface created for SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/visual/typography/media_126fff8004eae3494a9ce27ad773cf89155ea3d41.png?width=750&format=png&optimize=medium)

*72, a bespoke typeface created for SAP*

<a id="page-language-support-and-fallback-to-system-font"></a>

## Language Support and Fallback to System Font

Language coverage is one of the most important requirements of a typeface, depending on the number of countries in which your applications need to be available. Beyond the languages the font supports, fallback solutions need to be considered. If the defined fonts cannot be displayed when an application initially loads, a fallback font is defined in the style sheet. Defining a fallback to a sans-serif system font that is readily available on every user’s device is a simple solution to load applications in any language. The font stack that is used within the CSS includes 72 with a fallback to system fonts such as Arial and Helvetica in combination, or Roboto for Android.

Here is an example of how theme parameters are used to specify a font stack. Notice that there are two versions of the 72 font; the first is a smaller subset to help improve performance and the second is the full version:

**sapFontFamily**: “72”, “72full”, Arial, Helvetica, sans-serif;

The fallback system fonts also have the advantage of zero loading time, ensuring that there is always a consistent font available that works with the fresh, clean, and minimalist SAP Fiori style. The font stack used comes with a full Unicode solution when special characters are needed. For all the languages that SAP Fiori will need to support, system fonts are available. 72 is integrated into the control set, making customization easy. The font stack can also be modified to achieve an individual result.

<a id="page-accessibility"></a>

## Accessibility

Optimized for screen consumption, 72’s design enhancements increase legibility, readability and ultimately, accessibility. A wider apex and open counters help with character recognition at smaller sizes. Differentiation of character details, such as the number “1” and the lower case “l” versus the capital “I”, makes the characters easier to distinguish and improves the overall reading experience.

![Example of improved accessibility features](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/visual/typography/media_1845acdbb249cd189a684a479424b99f8e8b474e5.png?width=750&format=png&optimize=medium)

*Example of improved accessibility features*

<a id="page-headlines-and-font-styles-for-ui-controls"></a>

## Headlines and Font Styles for UI Controls

- **Headlines 1 to 6:** Titles are defined in several sizes and styles that help to visually identify the context of application pages or grouped content within the user interface. Examples of headlines include the page title, object header title, list, form, table, chart, timeline, and feed titles. Headlines generally use a regular font weight by default, but this is flexible depending on the control component or application context.
- **Small text**: Used for exceptional use cases within controls, such as time stamps or a unit of measurement. We do not recommend using small text size as the main UI text size within controls.
- **Medium text:** Default text size used in controls, such as buttons, inputs, tables, or a tree.
- **Large text**: Stand-out text controls, such as the author name in a feed, or the file name for a collection of uploaded files.
- **Key performance indicators or custom display sizes:** KPI numbers or custom display text sizes may have individually-specified sizes and font weights depending on the control component or application context. Consider visual accessibility and the typographic hierarchy before choosing any custom size or font weight. Light font weights are recommended only for large sizes that are clearly visible and should never be used for small textual information or labeling. If a UI is specially designed to be visible on very large displays from far away, consider emphasizing key information using a bold font weight.

\<div\> \<div\>\</div\> \<div\>\</div\> \</div\> \<div\> \<div\>36 px\<br\>2.25 rem\</div\> \<div\>Header 1\</div\> \</div\> \<div\> \<div\>24 px\<br\>1.5 rem\</div\> \<div\>Header 2\</div\> \</div\> \<div\> \<div\>20 px\<br\>1.25 rem\</div\> \<div\>Header 3\</div\> \</div\> \<div\> \<div\>18 px\<br\>1.125 rem\</div\> \<div\>Header 4\</div\> \</div\> \<div\> \<div\>16 px\<br\>1 rem\</div\> \<div\>Header 5\</div\> \</div\> \<div\> \<div\>14 px\<br\>0.875 rem\</div\> \<div\>Header 6\</div\> \</div\> \<div\> \<div\>\<em\>Headline sizes\</em\>\</div\> \</div\>

\<div\> \<div\>\</div\> \<div\>\</div\> \</div\> \<div\> \<div\>16 px\<br\>1 rem\</div\> \<div\>Large Text\</div\> \</div\> \<div\> \<div\>14 px\<br\>0.875 rem\</div\> \<div\>Medium Text\</div\> \</div\> \<div\> \<div\>12 px\<br\>0.75 rem\</div\> \<div\>Small Text\</div\> \</div\> \<div\> \<div\>\<em\>General font sizes\</em\>\</div\> \</div\>

<a id="page-related-links"></a>

## Related Links

[72 Showcase](https://www.sap.com/72/)

Overview of “**72**“, SAP’s proprietary typeface.

[Download Fonts](../../../resources/downloads.md#page-top)

72 is now available to download as part of the UI kit.

[SAP Theming Base Content](https://github.com/SAP/theming-base-content)

GitHub repository of SAP themes, including downloadable font files.

<a id="page-internal_onlyinternal_only"></a>

#### ​

[UI Foundations – Typography](https://wiki.wdf.sap.corp/wiki/pages/viewpage.action?pageId=2020615116)

Typography specification and theme parameters.

<a id="page-internal_onlyinternal_only-1"></a>

#### ​

[Visual Design UI Foundations](https://wiki.wdf.sap.corp/wiki/pages/viewpage.action?pageId=2020615066)

Overview of the most relevant visual design topics.

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/foundations/visual/typography/typography": {"": "page-top", "typography--quartz": "page-top", "intro": "page-intro", "typography-with-72": "page-typography-with-72", "language-support-and-fallback-to-system-font": "page-language-support-and-fallback-to-system-font", "accessibility": "page-accessibility", "headlines-and-font-styles-for-ui-controls": "page-headlines-and-font-styles-for-ui-controls", "related-links": "page-related-links", "internal_onlyinternal_only": "page-internal_onlyinternal_only", "internal_onlyinternal_only-1": "page-internal_onlyinternal_only-1"}} -->
