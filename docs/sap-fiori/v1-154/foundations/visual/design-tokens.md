# Design Tokens

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/visual/design-tokens)

<a id="page-intro"></a>

## Intro

SAP offers design tokens for color, typography, shadow, and metrics in a central repository. The central design token styles can be used in Figma and are linked directly to the SAP base theming content implementation that is used for all products to adopt the SAP standard and accessibility themes across all SAP technologies and platforms. Using design tokens instead of hard-coded values can streamline the work of building, maintaining, and scaling products with a design system.

<a id="page-what-are-design-tokens"></a>

## What Are Design Tokens?

Tokens help maintain alignment and consistency in a design system and replace hard-coded values, such as hex codes for style values, with self-explanatory names that are easy to map to UI components. Tokens work across SAP technologies and are mapped 1:1 with theming variables provided in multiple formats in the SAP theming base content.

<a id="page-token-hierarchy"></a>

### Token Hierarchy

There are three kinds of token:

1\. **Internal reference tokens**

Reference tokens contain primary and secondary colors that make up the essence of the theme and can be very different in each theme. These tokens are not intended for use in the control implementation.

guideline

**Do not use reference tokens in the CSS of UI controls.** Reference tokens are used within component mapping but may change from theme to theme.

2\. **Main/base tokens**

These are high-level tokens, such as sapBrandColor, sapBaseColor, sapHighlightColor, and sapTextColor. They provide a base token that can connect to several component tokens. This also allows quick themeability of SAP applications.

3\. **Component tokens**

Component tokens are semantically named tokens that represent all of the component parts at an atomic level. Component tokens enable detailed themeability of SAP UI components, and are the styles documented in design specifications. Component tokens use names that remain stable from theme to theme. They are aligned 1:1 with the CSS variables provided for all SAP UI technologies.

![Relationship between reference tokens, main/base tokens, and component tokens](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/visual/media_19f44ec8c49dbcb36970036ed3b9aae7d422ed116.png?width=750&format=png&optimize=medium)

*Relationship between reference tokens, main/base tokens, and component tokens*

<a id="page-why-are-design-tokens-important"></a>

### Why are design tokens important?

Tokens serve as a single source of truth for recording design decisions and modifications for each supported theme in the SAP design system. With tokens, style changes are spread consistently throughout the entire SAP framework of technologies. Because tokens are meaningful and reusable, they allow for standardized updates to themes and other requirements, such as implementing a high-contrast color scheme for better visibility. Design tokens also help keep track of changes as the design system evolves, ensuring consistent experiences over time.

<a id="page-sap-component-tokens-consist-of-3-parts"></a>

### SAP component tokens consist of 3 parts:

- **Token name**: An understandable semantic name that is connected to a UI component. For example, sapButton\_Background or\
  sapButton\_BorderCornerRadius
- **Token value**: An associated value, such as a color value (like HEX or HLSA), metrics (like 0.5rem / 8px), or even a combination of values. The value of a token can refer to any CSS-compatible property value.\
  Component tokens are usually mapped to main tokens or can map to other component tokens. The mapping of tokens is based on the logic of the theming concept and also helps to ensure that style values can be reused within several components.
- **Token type**: Specifies the type of value associated with a design token. This information allows any tool that supports the standard structure to interpret those values reliably. Examples of token types are: color, font-size, font-family, dimension, corner-radius, border-style.

![One stable set of design tokens with different values per theme](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/visual/media_147eb1652b5e8e6d16f9d9e68c25aec7f1b80d45d.png?width=750&format=png&optimize=medium)

*One stable set of design tokens with different values per theme*

Design tokens meaningfully connect style choices that would otherwise lack a clear relationship.\
For example, if a designer’s mock-up and a developer’s implementation both reference the same component token called sapButton\_Emphasized\_Background, then design and development can be confident that the same color will be used in both places. This consistency remains in place even when the color value assigned to a token gets updated.

![Design tokens are named the same as theming variables.](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/visual/media_1402c11f29ada3a1f2c3fd9a85e75b247103d98da.png?width=750&format=png&optimize=medium)

*Design tokens are named the same as theming variables.*

<a id="page-cross-technology-design-tokens"></a>

## Cross-Technology Design Tokens

SAP has invested in applying theming variables to all of the UI components over the years and this has paid off. The names of the design tokens match 1:1 with the names of the theme variables that are implemented within SAP’s central theming base content repository. With design tokens, you can now download, customize, and apply SAP styles and integrate them across your design and development process.

Tokens and theming variables allow design decisions to be documented in a cross-technology and shareable format.

![The SAP theming base content repository provides all of the foundational theme assets for all of the main SAP UI technology frameworks.](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/visual/media_187bb38d3fbbe01faab741a0b7b3e83629816a7a6.png?width=750&format=png&optimize=medium)

*The SAP theming base content repository provides all of the foundational theme assets for all of the main SAP UI technology frameworks.*

<a id="page-how-to-read-tokens"></a>

## How To Read Tokens

Although some components may have deviating names, the rules below describe the **common naming conventions for SAP**.

\<div\> \<div\>\</div\> \</div\> \<div\> \<div\>\<strong\>1\</strong\>\</div\> \<div\> \<p\>All token names in a design system start with our company name in lower case, such as\</p\> \<p\>\<strong\>sap\</strong\>\</p\> \<p\>Button\_Background.\</p\> \<p\>The direct component name or semantic usage is then connected to the sap name.\</p\> \<p\>Examples of main/base parameters: sap \<strong\>BrandColor\</strong\>, sap \<strong\>BaseColor\</strong\>, sap \<strong\>TextColor\</strong\>\</p\> \<p\>Examples of component names: sap \<strong\>Button\</strong\>, sap \<strong\>List\</strong\>\</p\> \</div\> \</div\> \<div\> \<div\>\<strong\>2\</strong\>\</div\> \<div\> \<p\>For components, additional styles or semantics are separated by underscores.\</p\> \<p\>Example: sapButton \<strong\>\_Emphasized\</strong\>\_Hover\_Background\</p\> \</div\> \</div\> \<div\> \<div\>\<strong\>3\</strong\>\</div\> \<div\> \<p\>Component states or additional identifiers should ideally be placed after the component name and before the direct usage name.\</p\> \<p\>Example: sapButton\_Emphasized\_\<strong\>Hover\</strong\>\_Background\</p\> \</div\> \</div\> \<div\> \<div\>\<strong\>4\</strong\>\</div\> \<div\> \<p\>The token name ends with a name that should directly describe exactly what the token is used for. The usage is separated with an underscore.\</p\> \<p\>Examples: sapButton \<strong\>\_Background\</strong\>, sapField\_\<strong\>BorderColor\</strong\>\</p\> \</div\> \</div\>

![How to read SAP design token naming](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/visual/media_1c31bd6cae3dfafa0690e1c301c0f1bbbfe006cdb.png?width=750&format=png&optimize=medium)

*How to read SAP design token naming*

<a id="page-tokens-and-style-variable-libraries"></a>

## Tokens and Style Variable Libraries

Design tokens are the basis for the Horizon-themed style libraries that are available as Figma assets. **The Horizon styles and variables are included in UI kits provided by SAP design teams. They are created to enable teams to connect styles that come directly from the SAP technology implementations.**

SAP customers or partners who wish to preview the themes, or even simulate the creation of custom themes directly in the Figma design tool, have the following options:

**Using Figma Variables**

- ⁠UI kits produced by SAP design teams inherit centrally created Figma variables.
- You can preview the light and dark themes by switching modes using Figma variables.

**Simulating Custom Theming**

- To view variable collections within SAP product UI kits, you can set SAP-created Figma variables locally with the use of a 3rd-party plugin.
- Design tokens can be pulled from the base theming content repository provided by SAP.
- You can simulate custom theme creation using a 3rd-party token plugin. These token connections simulate the style mapping connections used in SAP theming tools, like the UI theme designer provided by SAP.
- Token plugins allow the creation of custom Figma variable modes (simulating custom theme creation). It is then possible to easily switch between the standard and custom themes within Figma.

![Variables created by SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/visual/media_12596d4c13d4177276545d884e51feaefe2c3cac9.png?width=750&format=png&optimize=medium)

*Variables created by SAP*

<a id="page-related-links"></a>

## Related Links

<a id="page-related-guidelines-1"></a>

#### Related Guidelines

[Theming](theming.md#page-top)\
An explanation of the theming concept.

[Morning Horizon Colors](colors/morning-horizon.md#page-top)\
An overview of the Morning Horizon theme colors.

[Evening Horizon Colors](colors/evening-horizon.md#page-top)\
An overview of the Evening Horizon theme colors.

[SAP S/4HANA UI Kit](https://www.sap.com/design-system/fiori-design-web/resources/libraries/cloud-erp/design-stencils-for-figma)\
Morning \& Evening Figma style libraries as part of the Figma download assets.

<a id="page-implementation-1"></a>

#### Implementation

[SAP Theming Base Content](https://github.com/SAP/theming-base-content)\
GitHub repository of SAP themes.

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/foundations/visual/design-tokens": {"": "page-top", "design-tokens": "page-top", "intro": "page-intro", "what-are-design-tokens": "page-what-are-design-tokens", "token-hierarchy": "page-token-hierarchy", "why-are-design-tokens-important": "page-why-are-design-tokens-important", "sap-component-tokens-consist-of-3-parts": "page-sap-component-tokens-consist-of-3-parts", "cross-technology-design-tokens": "page-cross-technology-design-tokens", "how-to-read-tokens": "page-how-to-read-tokens", "tokens-and-style-variable-libraries": "page-tokens-and-style-variable-libraries", "related-links": "page-related-links", "related-guidelines-1": "page-related-guidelines-1", "implementation-1": "page-implementation-1"}} -->
