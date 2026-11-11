# Carousel

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/carousel)

The carousel allows the user to browse through a set of items. It can display one or several items at a time. From the displayed item or items, the user can navigate to either the next or the previous item.Optionally, a paging indicator displays the user’s current position inside the set of items.The carousel control is best used for browsing through a set of images. Viewing images one by one helps users to distinguish between different items. In a comparison scenario, it can also be useful to display several items side by side. The carousel is not limited to displaying images; it can contain any sap.m control.

<a id="page-sapmcarousel"></a>

#### sap.m.Carousel

<a id="tab-usage"></a>

[Sumber Usage](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/carousel/usage)

<a id="usage-intro"></a>

## Intro

The carousel allows the user to browse through a set of items. It can display one or several items at a time. From the displayed item or items, the user can navigate to either the next or the previous item.

Optionally, a paging indicator displays the user’s current position inside the set of items.

The carousel control is best used for browsing through a set of images. Viewing images one by one helps users to distinguish between different items. In a comparison scenario, it can also be useful to display several items side by side. The carousel is not limited to displaying images; it can contain any sap.m control.

<a id="usage-usage"></a>

## Usage

<a id="usage-use-the-carousel-if"></a>

### Use the carousel if:

- You have strong visual representations of the items you want to display.
- You want to display items sequentially or side by side.

<a id="usage-do-not-use-the-carousel-if"></a>

### Do not use the carousel if:

- The items you want to display are uniform.

<a id="usage-responsiveness"></a>

## Responsiveness

The size of the control’s content area is adjusted automatically, depending on the amount of space available.

On non-touch devices, the user can navigate with the paging buttons displayed on the left and right of the control.

On touch devices, users can navigate through the pages by swiping or by tapping the arrow buttons, which are always visible. The tap interaction is required as an alternative to swiping to comply with accessibility standards.

The paging indicator (when activated) shows on all form factors. The paging indicator wraps if it is too long to fit onto one line.

![Carousel \- Size S](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/carousel/media_1dc2820fc95aafa66306509643071ad960bfab90f.png?width=750&format=png&optimize=medium)

*Carousel \- Size S*

Section Metadata

style

column-section-1-1, no-footprint

Section Metadata

style

column-section-1-1, no-footprint

![Carousel \- Size M](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/carousel/media_12dff712e80898c03c771a363fa0abdbdda9fcaa1.png?width=750&format=png&optimize=medium)

*Carousel \- Size M*

Section Metadata

style

column-section-1-1, no-footprint

Section Metadata

style

column-section-1-1, no-footprint

Section Metadata

style

column-section-1-1, no-footprint

Section Metadata

style

column-section-1-1, no-footprint

![Carousel \- Size L](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/carousel/media_164aadebfef7ab67260cd109450f3d62019710bc4.png?width=750&format=png&optimize=medium)

*Carousel \- Size L*

<a id="usage-layout"></a>

## Layout

The main component of the carousel control is the content area in which the different items are displayed.

The (optional) paging indicator can float above or below the content area.

On non-touch devices, paging buttons either float above the left and right sides of the content area, or appear in the paging indicator area. This is controlled by the arrowsPlacement property.

**Displaying multiple items**

The layout of the carousel does not change when multiple items are displayed in the content area.

<a id="usage-behavior-and-interaction"></a>

## Behavior and Interaction

The content area contains either the current item or a set of items.

<a id="usage-navigation-for-single-items"></a>

### Navigation for Single Items

When the user navigates from the current item to another item, the current item is moved out of the content area, and the next or previous item slides in (depending on the direction of navigation).

On touch devices, users navigate with swipe gestures (swipe right or swipe left).

On non-touch devices, users navigate with paging buttons.

If the item set contains only one item, navigation is deactivated.

![Paging button – Previous page](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/carousel/media_173c001c57ea7d4131a3293609a155606dcaa070d.png?width=750&format=png&optimize=medium)

*Paging button – Previous page*

![Paging button – Next page (hover)](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/carousel/media_1e87ab25e1cf141dc4f08a54ad99c6191b161642d.png?width=750&format=png&optimize=medium)

*Paging button – Next page (hover)*

<a id="usage-navigation-for-multiple-items"></a>

### Navigation for Multiple Items

When the user clicks one of the paging buttons, the rightmost or leftmost item is moved out of the content area, and the next or previous item slides in (depending on the navigation direction).

In addition, you can set the navigation to move through multiple items or an entire row with a single click on the paging button.

![Carousel with multiple items](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/carousel/media_19714e09a39247238fc9e950253d1e19d3c5b4844.png?width=750&format=png&optimize=medium)

*Carousel with multiple items*

<a id="usage-looping"></a>

### Looping

The carousel can be set to loop (property: loop). In this case, the carousel jumps back to the first item once all items have been displayed. If looping is not enabled, there is no forward navigation on the last item.

<a id="usage-paging"></a>

### Paging

The current position inside the set of items is displayed using an optional paging indicator (properties: showPageIndicator, pageIndicatorPlacement).

![Paging indicator \- Icons](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/carousel/media_1d96f83474ef92f67150befbca0cce8c5f49fec5c.png?width=750&format=png&optimize=medium)

*Paging indicator \- Icons*

If there are more than 8 pages, the paging indicator changes from icons to numbers.

![Paging indicator \- Count](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/carousel/media_1398429cdebc1cb0e567669f5a743a23de1dd33ba.png?width=750&format=png&optimize=medium)

*Paging indicator \- Count*

<a id="usage-resources"></a>

## Resources

Want to dive deeper? Follow the links below to find out more about related controls, the SAPUI5 implementation, and the visual design.

<a id="usage-elements-and-controls-1"></a>

#### Elements and Controls

[Image](image.md#page-top) (guidelines)

<a id="usage-implementation-1"></a>

#### Implementation

- [Carousel](https://ui5.sap.com/#/entity/sap.m.Carousel) (sample in SAPUI5 Demo Kit)
- [Carousel](https://ui5.sap.com/#/api/sap.m.Carousel) (SAPUI5 API reference)

<!-- SAP Fiori tabs: /design-system/fiori-design-web/v1-154/ui-elements/carousel/usage -->

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/ui-elements/carousel": {"": "page-top", "carousel": "page-top", "sapmcarousel": "page-sapmcarousel", "usage": "tab-usage", "intro": "usage-intro", "use-the-carousel-if": "usage-use-the-carousel-if", "do-not-use-the-carousel-if": "usage-do-not-use-the-carousel-if", "responsiveness": "usage-responsiveness", "layout": "usage-layout", "behavior-and-interaction": "usage-behavior-and-interaction", "navigation-for-single-items": "usage-navigation-for-single-items", "navigation-for-multiple-items": "usage-navigation-for-multiple-items", "looping": "usage-looping", "paging": "usage-paging", "resources": "usage-resources", "elements-and-controls-1": "usage-elements-and-controls-1", "implementation-1": "usage-implementation-1"}, "/design-system/fiori-design-web/v1-154/ui-elements/carousel/usage": {"": "tab-usage", "intro": "usage-intro", "usage": "usage-usage", "use-the-carousel-if": "usage-use-the-carousel-if", "do-not-use-the-carousel-if": "usage-do-not-use-the-carousel-if", "responsiveness": "usage-responsiveness", "layout": "usage-layout", "behavior-and-interaction": "usage-behavior-and-interaction", "navigation-for-single-items": "usage-navigation-for-single-items", "navigation-for-multiple-items": "usage-navigation-for-multiple-items", "looping": "usage-looping", "paging": "usage-paging", "resources": "usage-resources", "elements-and-controls-1": "usage-elements-and-controls-1", "implementation-1": "usage-implementation-1"}} -->
