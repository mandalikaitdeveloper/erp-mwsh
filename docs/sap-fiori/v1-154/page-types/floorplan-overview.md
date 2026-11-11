# Page Layouts and Floorplans

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/floorplan-overview)

<a id="page-intro"></a>

## Intro

This article provides an overview of how SAP Fiori layouts and floorplans are used to build application pages.

<a id="page-page-layouts-vs-floorplans"></a>

## Page Layouts vs. Floorplans

The standard page **layout** in SAP Fiori is the [dynamic page](page-layouts/dynamic-page-layout.md#page-top), which is made up of a header, content area, and footer toolbar.

**Floorplans** are usually based on the dynamic page. Floorplans serve specific use cases and therefore come with a specific combination of UI elements in the header, content area, and footer toolbar.

The following visual shows the composition of the dynamic page layout and how the elements of a list report floorplan are built into it. Never insert a whole floorplan into just the content area of the dynamic page layout.

![Page \- Dynamic page \- Floorplan](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/media_1c4d78afccc080f19471585c3c3a457cddaaef55e.png?width=750&format=png&optimize=medium)

*Page \- Dynamic page \- Floorplan*

<a id="page-full-screen-vs-flexible-column-layout"></a>

## Full Screen vs. Flexible Column Layout

You can decide whether your app uses a full screen layout (one page at a time) or a [flexible column layout](page-layouts/flexible-column-layout.md#page-top) for list-detail relationships (up to three pages side by side). The flexible column layout enables fast and fluid navigation between pages.

![Full screen layout](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/media_18cf353fe2c8ff1204ab31fc18e1a91976a123d18.png?width=750&format=png&optimize=medium)

*Full screen layout*

![Flexible column layout](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/media_108986a0738f310241d7f627d6abb4a387912ad62.png?width=750&format=png&optimize=medium)

*Flexible column layout*

<a id="page-more-information"></a>

#### More Information

- For a general introduction, see [Get to know the information architecture: Layouts, floorplans, UI elements](https://www.sap.com/design-system/fiori-design-web/discover/get-started/best-practices-for-designing-sap-fiori-apps#get-to-know-the-information-architecture-layouts-floorplans-ui-elements).
- For a description of all floorplans, their characteristics, and when to use them, see [When to use which floorplan](https://www.sap.com/design-system/fiori-design-web/page-types/when-to-use-which-floorplan).
- For structuring business data in the page header and content areas, SAP Fiori offers a variety of layouts and containers. Examples are [forms](../ui-elements/form.md#page-top) and [the dynamic side content](../ui-elements/dynamic-side-content.md#page-top).\
  Find more in the UI Elements section *Form / Layout / Container*.

information

To control and optimize the left and right spacing between header and content area and between UI elements (such as tables and forms), we offer a [responsive spacing system](https://www.sap.com/design-system/fiori-design-web/page-types/layouts/spacing).

<a id="page-additional-layouts"></a>

## Additional Layouts

The following layouts have been designed for special use cases:

\<div\> \<div\>Layout\</div\> \<div\>Use Case\</div\> \</div\> \<div\> \<div\>\<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fui-elements%2Fcomparison-pattern%2F"\>Comparison\</a\>\</div\> \<div\>Allows users to select items from a list and display them side-by-side. This makes it easier to compare the characteristics of multiple items.\</div\> \</div\> \<div\> \<div\>\<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fpage-types%2Fpage-layouts%2Fmulti-instance-handling-floorplan%2F"\>Multi Instance\</a\>\</div\> \<div\>Allows users to open multiple documents in a tabular view. After selecting items from a list, the user opens them in a tab container.\</div\> \</div\>

<a id="page-related-links"></a>

## Related Links

The following frameworks are also used to design pages:

\<div\> \<div\>Framework\</div\> \<div\>Characteristics\</div\> \</div\> \<div\> \<div\>\<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fdiscover%2Fframeworks%2Fsap-fiori-elements%2Fsmart-templates"\>SAP Fiori elements\</a\>\</div\> \<div\>Generates the user interface automatically, thus making app development more efficient, available for nearly all floorplans (besides Wizard and Initial Page)\</div\> \</div\> \<div\> \<div\>\<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fdiscover%2Fframeworks%2Fanalytical-frameworks%2Fanalysis-path-framework"\>Analysis Path Framework\</a\>\</div\> \<div\>For creating interactive, chart-oriented analytical drilldown apps by configuration\</div\> \</div\> \<div\> \<div\>\<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fdiscover%2Fframeworks%2Fanalytical-frameworks%2Fsmart-business-drilldown-app"\>SAP Smart Business\</a\>\</div\> \<div\>For viewing and analyzing the data for one key performance indicator (KPI)\</div\> \</div\>

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/page-types/floorplan-overview": {"": "page-top", "page-layouts-and-floorplans": "page-top", "intro": "page-intro", "page-layouts-vs-floorplans": "page-page-layouts-vs-floorplans", "full-screen-vs-flexible-column-layout": "page-full-screen-vs-flexible-column-layout", "more-information": "page-more-information", "additional-layouts": "page-additional-layouts", "related-links": "page-related-links"}} -->
