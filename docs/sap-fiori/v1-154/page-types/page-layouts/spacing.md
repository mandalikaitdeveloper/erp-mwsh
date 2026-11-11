# Responsive Spacing System

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/page-layouts/spacing)

<a id="page-intro"></a>

## Intro

The responsive spacing system uses responsive padding and margin style sheet classes to control and optimize padding between elements that are common to all SAP Fiori interfaces.

<a id="page-responsive-padding-and-margin-classes"></a>

## Responsive Padding and Margin Classes

Responsive padding and margin classes control:

- The left and right spacing within the header and content areas
- The space between components, such as tables and forms

These classes adapt to different screen sizes at specific breakpoints to ensure that no space is wasted on small screens and that content has more room to breathe on large screens:

- Size S screen: Up to 599 pixels
- Size M screen: Between 600 pixels and 1023 pixels
- Size L screen: Between 1024 pixels and 1439 pixels
- Size XL screen: 1440 pixels or more

The visual below illustrates how the padding adapts to different screen sizes.

![Spacing adapts to different screen sizes](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/page-layouts/media_1fd5b5e55fc67f3332ddbc43a7387f26f68b76a5e.png?width=750&format=png&optimize=medium)

*Spacing adapts to different screen sizes*

hint

The spacing system is built into SAP Fiori Elements, but it must be implemented manually in freestyle SAP Quartz-themed applications using the responsive margin and padding classes in SAPUI5. You can use individual spacing and padding classes to apply individual spacing inside or around controls.

<a id="page-more-information"></a>

#### More Information

- [How to Code Padding and Margin Classes](https://www.youtube.com/watch?v=2QQL7CIlsuk) (YouTube video)
- [Enabling Responsive Paddings](https://sapui5nightly.int.sap.eu2.hana.ondemand.com/#/topic/c71f6df62dae47ca8284310a6f5fc80a) (SAPUI5 Demo Kit)
- [Using Predefined CSS Margin Classes](https://sapui5nightly.int.sap.eu2.hana.ondemand.com/#/topic/3b718b5372fa457c92cf5087a673e953) (SAPUI5 Demo Kit)

<a id="page-related-links"></a>

## Related Links

<a id="page-guidelines-1"></a>

#### Guidelines

**Foundations**

- [Content Density](../../foundations/visual/cozy-compact.md#page-top)

<a id="page-implementation-1"></a>

#### Implementation

**SAPUI5**

- [Standard Margins](https://sapui5.hana.ondemand.com/#/entity/sap.ui.core.StandardMargins) (samples)
- [Standard Paddings](https://sapui5.hana.ondemand.com/#/entity/sap.ui.core.ContainerPadding) (samples)

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/page-types/page-layouts/spacing": {"": "page-top", "responsive-spacing-system": "page-top", "intro": "page-intro", "responsive-padding-and-margin-classes": "page-responsive-padding-and-margin-classes", "more-information": "page-more-information", "related-links": "page-related-links", "guidelines-1": "page-guidelines-1", "implementation-1": "page-implementation-1"}} -->
