# Theming

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/visual/theming)

<a id="page-intro"></a>

## Intro

The latest theme for SAP applications is called **Morning Horizon**. In addition, SAP provides alternative themes: **Evening Horizon** as an optional dark theme and also **Quartz Light**, **Quartz Dark** and the accessibility themes **High-Contrast Black (HCB)** and **High-Contrast White (HCW)**.

<a id="page-sap-fiori-themes"></a>

#### SAP Fiori Themes

![Morning Horizon](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/visual/media_1a45413ea46ccff86dd6b5add932ebb90eca1d89a.png?width=750&format=png&optimize=medium)

*Morning Horizon*

![Evening Horizon](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/visual/media_1d4b0a0505f0096a26ccc61e8f7bb67658c7b71d5.png?width=750&format=png&optimize=medium)

*Evening Horizon*

![Quartz Light](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/visual/media_1acde4e1f8732de4ba24639519bad6f7d88287e69.png?width=750&format=png&optimize=medium)

*Quartz Light*

![Quartz Dark](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/visual/media_1ecb006217ab12a3bd4c97b56889d4495adf389b3.png?width=750&format=png&optimize=medium)

*Quartz Dark*

<a id="page-sap-fiori-high-contrast-themes"></a>

#### SAP Fiori High Contrast Themes

![High-Contrast Black theme](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/visual/media_1c80cf091c5e0c132e6fedce9a03681f4754ed5f7.png?width=750&format=png&optimize=medium)

*High-Contrast Black theme*

![High-Contrast White theme](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/visual/media_1cc1d3763c700e40336199dbd64cdf6ddbcc8cb8c.png?width=750&format=png&optimize=medium)

*High-Contrast White theme*

All of the user interface components are specified using cross-technology [design tokens](design-tokens.md#page-top) that are mapped 1:1 with theming variables provided in multiple formats in the SAP theming base content. Theming variables come in the form of CSS variables, LESS, SASS, and JSON. This enables customers to apply their own brand identity to the user interface using the UI theme designer, which works across all SAP UI technologies. It allows customers to easily change a few basic colors (quick theming) as well as individual control colors (detailed theming).

<a id="page-concept"></a>

## Concept

Customers can apply their own branding by adapting the standard SAP Fiori theme. **Some customers will simply replace the logo or change the main branding colors of the UI** by replacing the default brand and base colors of the theme. **Other customers want more control to change the colors of the UI controls.** Some companies even create multiple themes to reflect the various sub-brands of their different divisions.

<a id="page-from-quick-theming-to-detailed-control-theming"></a>

### From Quick Theming to Detailed Control Theming

Theming is driven by customer requirements and works using a **top down** approach, from quick to detailed UI control adaptations:

- **Quick theming**: replacing logo and main brand colors
- **Detailed theming**: replacing detailed color values of specific UI controls

<a id="page-quick-theming"></a>

## Quick Theming

Customers can easily change the logo and a few colors in the UI by replacing the colors in the UI theme designer. This automatically creates a recalculated tonal color palette that is applied to various UI elements, creating a harmonious look and feel.

One of the main parts of a corporate branding guide is a set of primary and secondary branding colors. When creating a custom theme, these colors can simply be added to the custom palette of the UI theme designer, making it easy to replace the default SAP Fiori colors.

The following example shows a combination of quick theming changes.

<a id="page-example-before-and-after-customer-branding"></a>

#### Example: Before and After Customer Branding

![Quick Theming](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/visual/media_1d85dc259a2547427376f41fa83f692d0fd3d35de.png?width=750&format=png&optimize=medium)

![](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/visual/media_1411eb8cdc6e99ae60917a28459b71560cf756a0b.png?width=750&format=png&optimize=medium)

<a id="page-detailed-theming"></a>

## Detailed Theming

All of the main brand colors used for quick theming are also interlinked within the controls. Quick theming variables (main/base tokens) like the **brand color** are connected to individual control parameters (component tokens), such as icons and emphasized buttons. They can even be connected to interaction states, such as the selected and active state colors. Other quick theming parameters (main/base tokens) like the **base color** are connected to cards, lists, and table backgrounds.

<a id="page-example-before-and-after-customer-branding-1"></a>

#### Example: Before and After Customer Branding

![](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/visual/media_197cb5d6a6be4698cc4534b5450ce86b7da6846d4.png?width=750&format=png&optimize=medium)

![](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/visual/media_110895b9c9a013160bbea8e1fcd2289e9f308d130.png?width=750&format=png&optimize=medium)

Detailed theming isn’t simply changing colors in the UI, but rather determining how specific colors are used. For example, all of the theme parameters for input controls (input field, radio button, checkbox, and so on) have been grouped together and contain the word “**field**“. Similarly, all the color parameters for all types of buttons, menus, and tokens (background, borders, and so on) have been grouped together and contain the word “**button**“. Theme parameters are set for each semantically named part of the control. These semantically named **control parameters remain stable and do not change from theme to theme.** Each theme has specific color values that are linked into these stable control parameters. For example, a parameter called **sapButton\_Background** may have a gray color value in the Morning Horizon theme, a black value in the High Contrast Black theme, and a white value in the High Contrast White theme.

<a id="page-accessibility"></a>

## Accessibility

As well as the accessibility themes High Contrast Black (HCB) and High Contrast White (HCW), all SAP’s visual themes have been aligned with Web Content Accessibility Guidelines (WCAG) and follow the recommendations for the “Perceivable” principle.

SAP visual themes follow the WCAG target version that was valid at the time of the theme release. See below for details.

<a id="page-horizon"></a>

### Horizon

\<div\> \<div\>Theme Name\</div\> \<div\>WCAG Target Version\</div\> \</div\> \<div\> \<div\>Morning Horizon\</div\> \<div\>\<a href\="https%3A%2F%2Fwww.w3.org%2FTR%2FWCAG22%2F"\>WCAG 2.2\</a\> AA\</div\> \</div\> \<div\> \<div\>Evening Horizon\</div\> \<div\>\<a href\="https%3A%2F%2Fwww.w3.org%2FTR%2FWCAG22%2F"\>WCAG 2.2\</a\> AA\</div\> \</div\> \<div\> \<div\>Horizon High Contrast Black\</div\> \<div\>\<a href\="https%3A%2F%2Fwww.w3.org%2FTR%2FWCAG22%2F"\>WCAG 2.2\</a\> AAA\</div\> \</div\> \<div\> \<div\>Horizon High Contrast White\</div\> \<div\>\<a href\="https%3A%2F%2Fwww.w3.org%2FTR%2FWCAG22%2F"\>WCAG 2.2\</a\> AAA\</div\> \</div\>

<a id="page-quartz"></a>

### Quartz

\<div\> \<div\>Theme Name\</div\> \<div\>WCAG Target Version\</div\> \</div\> \<div\> \<div\>Quartz Light\</div\> \<div\>\<a href\="https%3A%2F%2Fwww.w3.org%2FTR%2FWCAG21%2F"\>WCAG 2.1\</a\> AA\</div\> \</div\> \<div\> \<div\>Quartz Dark\</div\> \<div\>\<a href\="https%3A%2F%2Fwww.w3.org%2FTR%2FWCAG21%2F"\>WCAG 2.1\</a\> AA\</div\> \</div\> \<div\> \<div\>Quartz High Contrast Black\</div\> \<div\>\<a href\="https%3A%2F%2Fwww.w3.org%2FTR%2FWCAG21%2F"\>WCAG 2.1\</a\> AAA\</div\> \</div\> \<div\> \<div\>Quartz High Contrast White\</div\> \<div\>\<a href\="https%3A%2F%2Fwww.w3.org%2FTR%2FWCAG21%2F"\>WCAG 2.1\</a\> AAA\</div\> \</div\>

<a id="page-belize"></a>

### Belize

\<div\> \<div\>Theme Name\</div\> \<div\>WCAG Target Version\</div\> \</div\> \<div\> \<div\>Belize\</div\> \<div\>\<a href\="https%3A%2F%2Fwww.w3.org%2FTR%2FWCAG20%2F"\>WCAG 2.0\</a\> AA\</div\> \</div\> \<div\> \<div\>Belize Plus\</div\> \<div\>\<a href\="https%3A%2F%2Fwww.w3.org%2FTR%2FWCAG20%2F"\>WCAG 2.0\</a\> AA\</div\> \</div\> \<div\> \<div\>Belize High Contrast Black\</div\> \<div\>\<a href\="https%3A%2F%2Fwww.w3.org%2FTR%2FWCAG20%2F"\>WCAG 2.0\</a\> AAA\</div\> \</div\> \<div\> \<div\>Belize High Contrast White\</div\> \<div\>\<a href\="https%3A%2F%2Fwww.w3.org%2FTR%2FWCAG20%2F"\>WCAG 2.0\</a\> AAA\</div\> \</div\>

guideline

Please make sure you choose the appropriate theme if you need to support a specific WCAG policy in your company or organization.

<a id="page-related-links"></a>

## Related Links

Follow the links below to find out more about theming and the UI theme designer.

<a id="page-related-guidelines-1"></a>

#### Related Guidelines

[Design Tokens](design-tokens.md#page-top)

[Morning Horizon Colors](colors/morning-horizon.md#page-top)

[Evening Horizon Colors](colors/evening-horizon.md#page-top)

[Quartz Light Colors](colors/quartz-light-colors.md#page-top)

[Quartz Dark Colors](colors/quartz-dark-colors.md#page-top)

[Belize Colors](colors/colors.md#page-top)

<a id="page-using-the-ui-theme-designer-1"></a>

#### Using the UI Theme Designer

[UI Theme Designer Documentation](https://help.sap.com/viewer/09f6818d8e064537973102d6289e2aca/Cloud/en-US)\
Learn how to apply custom themes.

[Walkthrough Process](https://sapvideoa35699dc5.hana.ondemand.com/?entry_id=1_dou6jgdc) (video)\
See how the UI theme designer can be used to adapt a corporate theme in this step-by-step example.

[UI Theme Designer Community](https://www.sap.com/community/topics/ui-theme-designer.html)\
Learn more about the UI theme designer and engage with the community.

<a id="page-implementation-1"></a>

#### Implementation

[SAP Theming Base Content](https://github.com/SAP/theming-base-content)\
GitHub repository of SAP themes.

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/foundations/visual/theming": {"": "page-top", "theming": "page-top", "intro": "page-intro", "sap-fiori-themes": "page-sap-fiori-themes", "sap-fiori-high-contrast-themes": "page-sap-fiori-high-contrast-themes", "concept": "page-concept", "from-quick-theming-to-detailed-control-theming": "page-from-quick-theming-to-detailed-control-theming", "quick-theming": "page-quick-theming", "example-before-and-after-customer-branding": "page-example-before-and-after-customer-branding", "detailed-theming": "page-detailed-theming", "example-before-and-after-customer-branding-1": "page-example-before-and-after-customer-branding-1", "accessibility": "page-accessibility", "horizon": "page-horizon", "quartz": "page-quartz", "belize": "page-belize", "related-links": "page-related-links", "related-guidelines-1": "page-related-guidelines-1", "using-the-ui-theme-designer-1": "page-using-the-ui-theme-designer-1", "implementation-1": "page-implementation-1"}} -->
