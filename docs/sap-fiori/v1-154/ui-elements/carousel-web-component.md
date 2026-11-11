# Carousel

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/carousel-web-component)

The carousel allows users to browse through a set of items by swiping right or left.

<a id="page-ui5-carousel"></a>

#### ui5-carousel

## Usage

<a id="tab-usage"></a>

[Sumber Usage](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/carousel-web-component/usage)

<a id="usage-intro"></a>

### Intro

The carousel allows users to browse through a set of items by swiping right or left. The component is mostly used for showing a gallery of images, but can hold any other HTML element. It can display a single content element or show several content elements at once. Users can cycle through the content using navigation buttons and the paginator.

[https://www.sap.com/design-system/live-examples/Carousel/Carousel\_LE\_basic.html](https://www.sap.com/design-system/live-examples/Carousel/Carousel_LE_basic.html)

*Carousel – live example*

<a id="usage-when-to-use"></a>

### When to Use

Do

Use the carousel:

- To let users browse through a set of items by paging back and forth.
- To display items sequentially.
- To display items side by side.

Don't

Don’t use the carousel:

- If the items you want to display need to be visible at the same time.
- If the items you want to display are very similar.

<a id="usage-anatomy"></a>

### Anatomy

**1\. Container**: Holds the content, navigation buttons, and page indicator.

**2\. Navigation buttons**: Allow users to page backward and forward between items. You can place the navigation buttons either in the content area or on each side of the page indicator.

**3\. Page indicator**: Indicates the current page in the sequence. If there are fewer than 9 pages, the page indicator is visualized as a series of dots by default. For more information, see [Show/Hide Page Indicator](carousel-web-component.md#usage-showhide-page-indicator) and [Page Indicator Style](carousel-web-component.md#usage-page-indicator-style).

**4\. Content**: Can contain any component.

![Anatomy of a carousel](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/carousel-web-component/media_1b6ba5c09ce59400edbded9b46613cd89b8738c7e.png?width=750&format=png&optimize=medium)

*Anatomy of a carousel*

<a id="usage-types"></a>

### Types

You can adapt the following carousel parameters:

- Position and visibility of the navigation buttons
- Visibility of the page indicator
- Style of the page indicator
- Looping behavior
- Number of items per page

<a id="usage-navigation-buttons"></a>

#### Navigation Buttons

You can configure the navigation buttons in three ways:

- Show in the content area
- Show with the page indicator
- Hide completely

By default, navigation buttons are never shown on touch devices.

<a id="usage-in-the-content-area"></a>

##### In the Content Area

If you place the navigation buttons in the content area, they are initially hidden. They only become visible when the user hovers over the carousel content.

[https://www.sap.com/design-system/live-examples/Carousel/Carousel\_LE\_HiddenArrows.html](https://www.sap.com/design-system/live-examples/Carousel/Carousel_LE_HiddenArrows.html)

*Navigation buttons on top of the content – live example*

<a id="usage-with-the-page-indicator"></a>

##### With the Page Indicator

The navigation buttons appear on each side of the indicator.

[https://www.sap.com/design-system/live-examples/Carousel/Carousel\_SE\_basic.html](https://www.sap.com/design-system/live-examples/Carousel/Carousel_SE_basic.html)

*Navigation buttons with the page indicator*

<a id="usage-hidden"></a>

##### Hidden

You can opt to hide the navigation buttons on all types of device. In this case, desktop users navigate through the pages using the keyboard.

[https://www.sap.com/design-system/live-examples/Carousel/Carousel\_SE\_HiddenArrows.html](https://www.sap.com/design-system/live-examples/Carousel/Carousel_SE_HiddenArrows.html)

*Hidden navigation buttons*

<a id="usage-showhide-page-indicator"></a>

#### Show/Hide Page Indicator

By default, the page indicator is located below the content. You can also hide it.

[https://www.sap.com/design-system/live-examples/Carousel/Carousel\_SE\_basic.html](https://www.sap.com/design-system/live-examples/Carousel/Carousel_SE_basic.html)

*Page indicator below the content*

[https://www.sap.com/design-system/live-examples/Carousel/Carousel\_SE\_HiddenPageIndicator.html](https://www.sap.com/design-system/live-examples/Carousel/Carousel_SE_HiddenPageIndicator.html)

*Hidden page indicator*

<a id="usage-page-indicator-style"></a>

#### Page Indicator Style

You can display the page indicator as a series of dots or numerically.

<a id="usage-dot-style"></a>

##### Dot Style

The page indicator shows a horizontal series of dots, each of which represents a page in the carousel. The dot for the current page is highlighted.

By default, the page indicator uses the dot style if there are fewer than 9 pages.

[https://www.sap.com/design-system/live-examples/Carousel/Carousel\_SE\_basic.html](https://www.sap.com/design-system/live-examples/Carousel/Carousel_SE_basic.html)

*Page indicator – dot style*

<a id="usage-numeric-style"></a>

##### Numeric Style

The numeric page indicator shows the current page and the total number of pages (for example, “2 of 4”).

By default, the page indicator switches to the numeric style if there are 9 pages or more.

[https://www.sap.com/design-system/live-examples/Carousel/Carousel\_SE\_NumericPageIndicator.html](https://www.sap.com/design-system/live-examples/Carousel/Carousel_SE_NumericPageIndicator.html)

*Page indicator – numeric style*

<a id="usage-cyclic"></a>

#### Cyclic

You can set the carousel to loop. Navigating forward on the last page then returns the user to the first page, and vice versa.

[https://www.sap.com/design-system/live-examples/Carousel/Carousel\_SE\_NonCyclic.html](https://www.sap.com/design-system/live-examples/Carousel/Carousel_SE_NonCyclic.html)

*Non-cyclic carousel*

[https://www.sap.com/design-system/live-examples/Carousel/Carousel\_SE\_Cyclic.html](https://www.sap.com/design-system/live-examples/Carousel/Carousel_SE_Cyclic.html)

*Cyclic carousel*

<a id="usage-multiple-items-per-page"></a>

#### Multiple Items Per Page

You can display multiple items at once. The page navigation buttons then have the following effect:

- *Previous Page*: The previous item slides into view on the left. The right-most item slides out of view on the right.
- *Next Page*: The next item slides into view on the right. The left-most item slides out of view on the left.

[https://www.sap.com/design-system/live-examples/Carousel/Carousel\_LE\_MultipleItems.html](https://www.sap.com/design-system/live-examples/Carousel/Carousel_LE_MultipleItems.html)

*Carousel with multiple items per page – live example*

<a id="usage-behavior-and-interaction"></a>

### Behavior and Interaction

<a id="usage-click"></a>

#### Click

The user can click the arrow buttons to go to the previous or next page.

[https://www.sap.com/design-system/live-examples/Carousel/Carousel\_LE\_basic.html](https://www.sap.com/design-system/live-examples/Carousel/Carousel_LE_basic.html)

*Carousel – live example*

<a id="usage-hover"></a>

#### Hover

If navigation arrows are placed in the content area: When the user hovers over the page, the navigation buttons appear.

[https://www.sap.com/design-system/live-examples/Carousel/Carousel\_LE\_MultipleItemsHiddenArrows.html](https://www.sap.com/design-system/live-examples/Carousel/Carousel_LE_MultipleItemsHiddenArrows.html)

*Navigation in the content area – navigation buttons appear on hover – live example*

<a id="usage-touch-enablement"></a>

#### Touch Enablement

On touch devices, the carousel component makes use of the swipe gesture to page through the items. The navigation buttons are not displayed on touch devices.

<a id="usage-responsive-behavior"></a>

### Responsive Behavior

<a id="usage-responsive-behaviour"></a>

#### Responsive Behaviour

- If the width and height of the carousel is set to 100% (default), the component content area is adjusted automatically, depending on the amount of space available.
- On touch devices, swipe gestures are used to navigate through the pages.
- The paging indicator wraps if it is too long to fit onto one line.

<a id="usage-content-density"></a>

#### Content Density

The content inside the carousel can appear in two different sizes:

- The **cozy** size uses component dimensions large enough to enable fingertip interaction. This factor is ideal for devices operated by touch.
- The **compact** size reduces the component dimensions, allowing more information to be displayed on the UI. This factor is ideal for devices operated by mouse and keyboard.

The page indicator (when activated) shows on all form factors.

[https://www.sap.com/design-system/live-examples/Carousel/Carousel\_SE\_OneItemCompact.html](https://www.sap.com/design-system/live-examples/Carousel/Carousel_SE_OneItemCompact.html)

*Carousel in compact mode*

[https://www.sap.com/design-system/live-examples/Carousel/Carousel\_SE\_OneItemLTR.html](https://www.sap.com/design-system/live-examples/Carousel/Carousel_SE_OneItemLTR.html)

*Carousel in cozy mode*

<a id="usage-globalization-and-localization"></a>

#### Globalization and Localization

When using the carousel, bear in mind that it may be used with languages that read and write from right to left.

The arrow navigation and looping behavior (if activated) adapt accordingly.

[https://www.sap.com/design-system/live-examples/Carousel/Carousel\_SE\_OneItemLTR.html](https://www.sap.com/design-system/live-examples/Carousel/Carousel_SE_OneItemLTR.html)

*Carousel in left-to-right mode*

[https://www.sap.com/design-system/live-examples/Carousel/Carousel\_SE\_OneItemRTL.html](https://www.sap.com/design-system/live-examples/Carousel/Carousel_SE_OneItemRTL.html)

*Carousel in right-to-left mode*

<a id="usage-related-links"></a>

### Related Links

<a id="usage-components-1"></a>

##### Components

- [Button](button-web-component.md#page-top)

<a id="usage-implementation-1"></a>

##### Implementation

- [Carousel](https://sap.github.io/ui5-webcomponents/components/Carousel/)\
  (UI5 Web Components documentation)

## Style

<a id="tab-style"></a>

[Sumber Style](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/carousel-web-component/style)

<a id="style-accessing-the-component-in-the-sap-web-ui-kit"></a>

### Accessing the component in the SAP Web UI Kit

The SAP Web UI Kit represents the visual appearance of the component. Design characteristics such as color, metrics and general states can be directly inspected. All the variants of the component can be turned on and off when used in a design file via the property list on the right side of the canvas.

[https://www.figma.com/proto/sJJYBiIu2FVY2MFYmvM1Gx/%CD%8F?page-id\=253%3A795\&node-id\=253-921\&viewport\=117%2C60%2C0.83\&t\=Yzbvit3VGk0nxctb-1\&scaling\=scale-down-width\&content-scaling\=fixed](https://www.figma.com/proto/sJJYBiIu2FVY2MFYmvM1Gx/%CD%8F?page-id=253%3A795&node-id=253-921&viewport=117%2C60%2C0.83&t=Yzbvit3VGk0nxctb-1&scaling=scale-down-width&content-scaling=fixed)

<a id="style-related-links"></a>

### Related Links

[Design Language Basics](../foundations/visual/look-feel-and-wording.md#page-top)

Check the Visual Foundations section for design language essentials.

<!-- SAP Fiori tabs: /design-system/fiori-design-web/v1-154/ui-elements/carousel-web-component/usage /design-system/fiori-design-web/v1-154/ui-elements/carousel-web-component/style -->

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/ui-elements/carousel-web-component": {"": "page-top", "carousel": "page-top", "ui5-carousel": "page-ui5-carousel", "usage": "tab-usage", "intro": "usage-intro", "when-to-use": "usage-when-to-use", "anatomy": "usage-anatomy", "types": "usage-types", "navigation-buttons": "usage-navigation-buttons", "in-the-content-area": "usage-in-the-content-area", "with-the-page-indicator": "usage-with-the-page-indicator", "hidden": "usage-hidden", "showhide-page-indicator": "usage-showhide-page-indicator", "page-indicator-style": "usage-page-indicator-style", "dot-style": "usage-dot-style", "numeric-style": "usage-numeric-style", "cyclic": "usage-cyclic", "multiple-items-per-page": "usage-multiple-items-per-page", "behavior-and-interaction": "usage-behavior-and-interaction", "click": "usage-click", "hover": "usage-hover", "touch-enablement": "usage-touch-enablement", "responsive-behavior": "usage-responsive-behavior", "responsive-behaviour": "usage-responsive-behaviour", "content-density": "usage-content-density", "globalization-and-localization": "usage-globalization-and-localization", "related-links": "usage-related-links", "components-1": "usage-components-1", "implementation-1": "usage-implementation-1", "style": "tab-style", "accessing-the-component-in-the-sap-web-ui-kit": "style-accessing-the-component-in-the-sap-web-ui-kit"}, "/design-system/fiori-design-web/v1-154/ui-elements/carousel-web-component/usage": {"": "tab-usage", "intro": "usage-intro", "when-to-use": "usage-when-to-use", "anatomy": "usage-anatomy", "types": "usage-types", "navigation-buttons": "usage-navigation-buttons", "in-the-content-area": "usage-in-the-content-area", "with-the-page-indicator": "usage-with-the-page-indicator", "hidden": "usage-hidden", "showhide-page-indicator": "usage-showhide-page-indicator", "page-indicator-style": "usage-page-indicator-style", "dot-style": "usage-dot-style", "numeric-style": "usage-numeric-style", "cyclic": "usage-cyclic", "multiple-items-per-page": "usage-multiple-items-per-page", "behavior-and-interaction": "usage-behavior-and-interaction", "click": "usage-click", "hover": "usage-hover", "touch-enablement": "usage-touch-enablement", "responsive-behavior": "usage-responsive-behavior", "responsive-behaviour": "usage-responsive-behaviour", "content-density": "usage-content-density", "globalization-and-localization": "usage-globalization-and-localization", "related-links": "usage-related-links", "components-1": "usage-components-1", "implementation-1": "usage-implementation-1"}, "/design-system/fiori-design-web/v1-154/ui-elements/carousel-web-component/style": {"": "tab-style", "accessing-the-component-in-the-sap-web-ui-kit": "style-accessing-the-component-in-the-sap-web-ui-kit", "related-links": "style-related-links"}} -->
