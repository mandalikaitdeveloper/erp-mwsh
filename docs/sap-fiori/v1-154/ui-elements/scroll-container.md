# Scroll Container

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/scroll-container)

The scroll container is an empty area that can be filled with content, such as other UI elements.

<a id="page-sapmscrollcontainer"></a>

#### sap.m.ScrollContainer

<a id="tab-usage"></a>

[Sumber Usage](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/scroll-container/usage)

<a id="usage-intro"></a>

## Intro

The scroll container is an empty area that can be filled with content, such as other UI elements. The user can scroll through the content.

<a id="usage-when-to-use"></a>

## When to Use

<a id="usage-use-a-scroll-container-if"></a>

### Use a scroll container if:

- You want to provide a content area that would otherwise be partly or completely covered or hidden.

<a id="usage-do-not-use-a-scroll-container-if"></a>

### Do not use a scroll container if:

- A page uses a full screen element that can handle vertical scrolling.
- You are using other controls that come with their own scroll container, such as a [dialog](dialog.md#page-top), [timeline](timeline.md#page-top), or [panel](panel.md#page-top).
- You plan to nest different scroll containers that scroll in the same direction.
- You plan to have several scroll containers with different scroll directions (horizontally and vertically) on one page. This may lead to confusion about when to use which scrolling direction and how it all fits together.

<a id="usage-behavior-and-interaction"></a>

## Behavior and Interaction

The scroll container displays a scrollbar on the side for vertical scrolling and on the bottom for horizontal scrolling.

In addition, the scroll container is also focusable.

![Vertical scrolling in a list](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/scroll-container/media_1685d43a2e70460d15841eee27d8a56c3ad9d4b3f.png?width=750&format=png&optimize=medium)

*Vertical scrolling in a list*

<a id="usage-responsiveness"></a>

## Responsiveness

The scroll container is responsive and adapts to the screen size. By default, the width consumes the complete available width and the height reflects the height of the content. You can also set a fixed width or height. Always use responsive controls for the content, so that they also adapt to the available width and height.

guideline

If you are only using horizontal scrolling, do not set the height, or ensure that the height of the container always exceeds the height of the content.

<a id="usage-related-links"></a>

## Related Links

<a id="usage-elements-and-controls-1"></a>

#### Elements and Controls

- [Dialog](dialog.md#page-top) (guidelines)
- [Timeline](timeline.md#page-top) (guidelines)
- [Panel](panel.md#page-top) (guidelines)

<a id="usage-implementation-1"></a>

#### Implementation

- [Scroll Container](https://ui5.sap.com/#/entity/sap.m.ScrollContainer) (SAPUI5 samples)
- [Scroll Container](https://ui5.sap.com/#/api/sap.m.ScrollContainer) (SAPUI5 API)

<!-- SAP Fiori tabs: /design-system/fiori-design-web/v1-154/ui-elements/scroll-container/usage -->

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/ui-elements/scroll-container": {"": "page-top", "scroll-container": "page-top", "sapmscrollcontainer": "page-sapmscrollcontainer", "usage": "tab-usage", "intro": "usage-intro", "when-to-use": "usage-when-to-use", "use-a-scroll-container-if": "usage-use-a-scroll-container-if", "do-not-use-a-scroll-container-if": "usage-do-not-use-a-scroll-container-if", "behavior-and-interaction": "usage-behavior-and-interaction", "responsiveness": "usage-responsiveness", "related-links": "usage-related-links", "elements-and-controls-1": "usage-elements-and-controls-1", "implementation-1": "usage-implementation-1"}, "/design-system/fiori-design-web/v1-154/ui-elements/scroll-container/usage": {"": "tab-usage", "intro": "usage-intro", "when-to-use": "usage-when-to-use", "use-a-scroll-container-if": "usage-use-a-scroll-container-if", "do-not-use-a-scroll-container-if": "usage-do-not-use-a-scroll-container-if", "behavior-and-interaction": "usage-behavior-and-interaction", "responsiveness": "usage-responsiveness", "related-links": "usage-related-links", "elements-and-controls-1": "usage-elements-and-controls-1", "implementation-1": "usage-implementation-1"}} -->
