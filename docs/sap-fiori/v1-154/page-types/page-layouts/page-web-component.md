# Page

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/page-layouts/page-web-component)

The flexible column layout displays multiple responsive floorplans on a single page, adaptable to various screen sizes.

<a id="page-ui5-page--v10"></a>

#### ui5-page \| v1.0

<a id="tab-usage"></a>

[Sumber Usage](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/page-layouts/page-web-component/usage)

<a id="usage-intro"></a>

## Intro

The page is a container component for a full application screen comprising a header, content area, and footer.

[https://www.sap.com/design-system/live-examples/Page/page\_LE\_intro.html](https://www.sap.com/design-system/live-examples/Page/page_LE_intro.html)

*Page – live example*

<a id="usage-when-to-use"></a>

## When to Use

Use the page as a base for any screen you need for your application.

<a id="usage-anatomy"></a>

## Anatomy

1. **Header**\
   A. Home icon\
   B. Title\
   C. Button
2. **Content**
3. **Footer (optional)**. The footer can float or be fixed at the bottom of the page.\
   D. Button

![Anatomy of a page](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/page-layouts/page-web-component/media_1428b3579991178bdf89b7030feff3a9afed9db4d.png?width=750&format=png&optimize=medium)

*Anatomy of a page*

<a id="usage-types"></a>

## Types

The page can have a floating or fixed footer bar.

![Page with floating footer bar](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/page-layouts/page-web-component/media_1da1b77c2c40b933322c6fcdf32fa64a175b9ee32.png?width=750&format=png&optimize=medium)

*Page with floating footer bar*

![Page with fixed footer bar](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/page-layouts/page-web-component/media_10a36f11dde1b8005fcc37d20f109734b2248b794.png?width=750&format=png&optimize=medium)

*Page with fixed footer bar*

<a id="usage-behavior-and-interaction"></a>

## Behavior and Interaction

The page itself has no specific interactions. All interactions belong to the components within the page container and depend on the application use case.

For details, see the guidelines for the individual components, such as the [button](../../ui-elements/button-web-component.md#page-top).

![Example: Using a button in the header to navigate between pages](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/page-layouts/page-web-component/media_12b4000553b1b1deef9978d640250f5564ad1fad0.png?width=750&format=png&optimize=medium)

*Example: Using a button in the header to navigate between pages*

<a id="usage-responsive-behavior"></a>

## Responsive Behavior

The page offers considerable freedom and flexibility and the page header and the footer are designed to adapt automatically to small, medium, and large screen sizes.

- The title truncates if needed.
- The actions in the header and in the footer should stay as long as possible but when the space is not enough, they should transform to an overflow menu from right to left.
- If a priority is set to the actions, the highest priority button is the last to move to the overflow menu.
- It is also possible to assign one button never to move to the overflow menu.

Letterboxing is used to limit the width of the content area to 1280 px. This prevents the app content from becoming too “stretched” on wide screens, and optimises readability. Letterboxing can be used if the use case requires it. However, most business apps offer so much content that the page is typically shown across the entire screen, without letterboxing.

The page supports both cozy and compact mode.

![Toolbar actions move to an overflow menu if there is not enough space](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/page-layouts/page-web-component/media_1d807cd07e5aa9ec9fe61e11922fac0b3f64d0ee5.png?width=750&format=png&optimize=medium)

*Toolbar actions move to an overflow menu if there is not enough space*

<a id="usage-globalization-and-localization"></a>

## Globalization and Localization

When designing an application, have in mind that this component also can be used with languages that use right-to-left direction for writing and reading. In this case the UI should be mirrored in order to be more convenient for the users to interact with it.

[https://www.sap.com/design-system/live-examples/Page/page\_LE\_RTL.html](https://www.sap.com/design-system/live-examples/Page/page_LE_RTL.html)

*Page in RTL mode – live example*

<a id="usage-related-links"></a>

## Related Links

<a id="usage-components-1"></a>

#### Components

- [Button](../../ui-elements/button-web-component.md#page-top)
- [Title](../../ui-elements/title-web-component.md#page-top)

<a id="usage-implementation-1"></a>

#### Implementation

- [Page](https://sap.github.io/ui5-webcomponents/components/fiori/Page/)\
  (UI5 Web Components documentation)

<!-- SAP Fiori tabs: /design-system/fiori-design-web/v1-154/page-types/page-layouts/page-web-component/usage -->

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/page-types/page-layouts/page-web-component": {"": "page-top", "page": "page-top", "ui5-page--v10": "page-ui5-page--v10", "usage": "tab-usage", "intro": "usage-intro", "when-to-use": "usage-when-to-use", "anatomy": "usage-anatomy", "types": "usage-types", "behavior-and-interaction": "usage-behavior-and-interaction", "responsive-behavior": "usage-responsive-behavior", "globalization-and-localization": "usage-globalization-and-localization", "related-links": "usage-related-links", "components-1": "usage-components-1", "implementation-1": "usage-implementation-1"}, "/design-system/fiori-design-web/v1-154/page-types/page-layouts/page-web-component/usage": {"": "tab-usage", "intro": "usage-intro", "when-to-use": "usage-when-to-use", "anatomy": "usage-anatomy", "types": "usage-types", "behavior-and-interaction": "usage-behavior-and-interaction", "responsive-behavior": "usage-responsive-behavior", "globalization-and-localization": "usage-globalization-and-localization", "related-links": "usage-related-links", "components-1": "usage-components-1", "implementation-1": "usage-implementation-1"}} -->
