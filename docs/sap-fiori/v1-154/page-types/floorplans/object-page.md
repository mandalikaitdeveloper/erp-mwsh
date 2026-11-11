# Object Page Floorplan

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/floorplans/object-page)

The object page floorplan is used to display and categorize all relevant information about an object. Categorized content can be accessed quickly using anchor or tab navigation, and users can switch from display to edit mode to change the content. To create a new object, users can switch to create mode. The object page floorplan comes with a flexible, responsive layout and a dynamic page header that can be adapted to display simple and complex business objects. This allows you to adjust the layout to a wide range of use cases.

<a id="tab-usage"></a>

[Sumber Usage](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/floorplans/object-page/usage)

information

This floorplan is available with [SAP Fiori elements](../../discover/frameworks/sap-fiori-elements.md#page-top).

For information on the default settings and other options for the SAP Fiori element implementation, see the topics for the object page [overview](../../discover/frameworks/sap-fiori-elements/object-page/object-page-overview-sap-fiori-elements.md#page-top), [header](../../discover/frameworks/sap-fiori-elements/object-page/object-page-header-sap-fiori-elements.md#page-top), [content area](../../discover/frameworks/sap-fiori-elements/object-page/object-page-content-area-sap-fiori-elements.md#page-top), and [footer bar](../../discover/frameworks/sap-fiori-elements/object-page/object-page-footer-bar-sap-fiori-elements.md#page-top) in the *SAP Fiori Elements Framework* section.

To explore the design capabilities of SAP Fiori elements for OData V4 and experiment with their behavior, see [Object Page](https://ui5.sap.com/test-resources/sap/fe/core/fpmExplorer/index.html#/topic/floorplanObjectPage/simpleObjectPage) in the [SAP Fiori development portal](https://sapui5.hana.ondemand.com/test-resources/sap/fe/core/fpmExplorer/index.html#/topic/introduction).

<a id="usage-intro"></a>

## Intro

The object page floorplan is used to display and categorize all relevant information about an object. Categorized content can be accessed quickly using anchor or tab navigation, and users can switch from display to edit mode to change the content. To create a new object, users can switch to create mode.

The object page floorplan comes with a flexible, responsive layout and a [dynamic page header](../page-layouts/dynamic-page-layout.md#page-top) that can be adapted to display simple and complex business objects. This allows you to adjust the layout to a wide range of use cases.

![Object page floorplan](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/floorplans/object-page/media_15f578a0c33aa6dda2b04ee87e20811a0a2c98a57.png?width=750&format=png&optimize=medium)

*Object page floorplan*

warning

- Always build the object page using the **dynamic page header** and not the former object page header. Using the old object page header creates issues that can’t be fixed retrospectively. Using the dynamic header will also ensure consistency across all floorplans and provide greater flexibility. For details, see the [Header](object-page.md) section below.
- **Do not use the current implementation of the “page variant” feature** in SAP Fiori elements. This feature is technically available for object pages, but we are still working on the final design.

<a id="usage-when-to-use"></a>

## When to Use

<a id="usage-use-the-object-page-floorplan-if"></a>

### Use the object page floorplan if:

- Users need to display, create, or edit an object.
- Users need to get an overview of an object and interact with different parts of the object.
- You need to structure your content into **different sections**.
- You have a page with one section and editable header content.

\<div\> \<div\> \<h3 id\="do-not-use-the-object-page-floorplan-if"\>Do not use the object page floorplan if:\</h3\> \</div\> \<div\> \<h3 id\="use-instead"\>Use instead:\</h3\> \</div\> \</div\> \<div\> \<div\> \<ul\> \<li\>Users need to edit several items at the same time.\</li\> \<li\>Users need to find relevant items without knowing the exact item details.\</li\> \</ul\> \</div\> \<div\>\<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fpage-types%2Ffloorplans%2Flist-report-floorplan-sap-fiori-element%2F"\>List report floorplan\</a\>\</div\> \</div\> \<div\> \<div\> \<ul\> \<li\>Users need to be guided through a series of steps when a new object is created.\</li\> \<li\>The creation process for a new object is not linear, but can have different paths, depending on the information selected.\</li\> \</ul\> \</div\> \<div\>\<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fui-elements%2Fwizard%2F"\>Wizard floorplan\</a\>\</div\> \</div\> \<div\> \<div\> \<ul\> \<li\>Users need to find one specific item, where the item or an identifying data point is known to the user (such as a code identified by a scanner).\</li\> \</ul\> \</div\> \<div\>\<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fpage-types%2Ffloorplans%2Finitial-page-floorplan%2F"\>Initial page floorplan\</a\>\</div\> \</div\> \<div\> \<div\> \<ul\> \<li\>Users need a way to analyze data step by step from different perspectives. They need to drill down to investigate a root cause and act on transactional content within one page.\</li\> \<li\>Users need to interact with interdependent chart and table views (rather than using charts for visualization only).\</li\> \</ul\> \</div\> \<div\>\<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fpage-types%2Ffloorplans%2Fanalytical-list-page%2F"\>Analytical list page\</a\>\</div\> \</div\> \<div\> \<div\> \<ul\> \<li\>Your content can be shown in just \<strong\>one section\</strong\> and you don’t have editable header content.\</li\> \</ul\> \</div\> \<div\>\<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fpage-types%2Fpage-layouts%2Fdynamic-page-layout%2F"\>Dynamic Page Layout page\</a\>\</div\> \</div\>

<a id="usage-components"></a>

## Components

The object page consists of the following elements:

- Dynamic page header (mandatory)
- Navigation bar (optional)
- Content area (mandatory)

The image below provides an overview of the object page components.

![Schematic visualization of the object page](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/floorplans/object-page/media_1ead90033e91b772d02109e98963f972520957131.png?width=750&format=png&optimize=medium)

*Schematic visualization of the object page*

1. Dynamic page header
2. Navigation bar
3. Content area
4. Shell bar
5. Breadcrumbs
6. Global actions
7. Header content
8. Footer toolbar

The following sections explain these components in more detail.

<a id="usage-dynamic-page-header-mandatory"></a>

### Dynamic Page Header (mandatory)

The dynamic page header contains key information about the object and provides the user with the necessary context. The header initially expands in display mode. It also contains global actions for the object, such as *Edit* or *Delete*.

![Object page with collapsed dynamic page header](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/floorplans/object-page/media_125b8e508bfcedd92d9c28036fe4665dc02892a43.png?width=750&format=png&optimize=medium)

Object page with expanded dynamic page header

The header consists of the following elements:

1. Breadcrumbs (optional)
2. Title (mandatory)
3. Subtitle (optional)
4. Header content (optional)
5. Object marker (optional)
6. [Header toolbar](../../ui-elements/header-toolbar.md#page-top) with global actions (optional)
7. Visual indicator for [header features](../page-layouts/dynamic-page-layout.md#usage-header-features) (mandatory if the header can be collapsed and expanded)

![Object page with collapsed dynamic page header](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/floorplans/object-page/media_1a8822c9c5becfe6aa4932c43dd8c24c4768cd8cd.png?width=750&format=png&optimize=medium)

Object page with collapsed dynamic page header

If the object page is used in the [flexible column layout](../page-layouts/flexible-column-layout.md#page-top), it can also contain layout actions.

Please note:

- To display images and placeholders in the header, use the [avatar](../../ui-elements/avatar.md#page-top) control.
- The subtitle is now below the title. (In the former object page header, it was next to the title.)

For more information, see the [Dynamic Page Header](../page-layouts/dynamic-page-layout.md#usage-header-title) section for the dynamic page layout.

warning

Always build the object page using the **dynamic page header** and not the former object page header. Using the old object page header creates issues that can’t be fixed retrospectively. Using the dynamic header will also ensure consistency across all floorplans and provide greater flexibility. For details, see the [Header](object-page.md#usage-header-content-optional) section below.

hint

To use the dynamic page header in SAP Fiori elements, set the class “objectPageHeaderType” to “Dynamic”.

<a id="usage-breadcrumbs"></a>

### Breadcrumbs

A breadcrumb is displayed above the object title. Limit the breadcrumb to the drilldown levels within the object page.

<a id="usage-header-content-optional"></a>

### Header Content (optional)

The header content displays app-specific contextual information. You build the content using containers, called facets.

The facets are arranged inline, with a left float. Each facet adapts its size to the content and makes optimal use of the space without truncating the texts. If the facets do not all fit on one line, those on the right wrap to the line below.

The header content is hidden by scrolling down the page or clicking the collapse indicator.

There are several types of header facets for different kinds of data. The facets must be implemented by the app team for standalone object pages. For SAP Fiori elements, they are predefined.

The following header facets are available:

- [Form (dataset)](object-page.md#usage-form-facet-dataset)
- [Plain text](object-page.md#usage-plain-text-facet)
- [Image](object-page.md#usage-image-facet)
- [Key value](object-page.md#usage-key-value-facet)
- [Micro chart](object-page.md#usage-micro-chart-facet)
- [Progress indicator](object-page.md#usage-progress-indicator-facet)
- [Rating indicator](object-page.md#usage-rating-indicator-facet)

<a id="usage-form-facet-dataset"></a>

#### Form Facet (Dataset)

You can use the form facet to display datasets.

![Header facets \-- Form facets](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/floorplans/object-page/media_15fc99d2911cbd569659cbc3b7a9b2f0a35e26b9d.png?width=750&format=png&optimize=medium)

Header facets \-- Form facet

A form facet consists of:

1. Title (optional)
2. Label-text pair (no more than 5 in a group)

- The labels can be invisible, but need to have a text for accessibility purposes.
- The labels can be icons, but need to have a text for accessibility purposes.
- Each text can hold a link.

hint

For **non-SAP Fiori element object pages** only:

For each label-value pair in the form header facet, use a *sap.m.Label* and a sap.m.Text or sap.m.Link, nested within an sap.m.HBox.

<a id="usage-plain-text-facet"></a>

#### Plain Text Facet

You can use the plain text facet to display a continuous text in the header.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/floorplans/object-page/media_1880358a67f2bb6bff41698b6df5c76a8ed75e08e.png?width=750&format=png&optimize=medium)

Header facets \- Plain text facet

![Rating indicator facet \- Single rating](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/floorplans/object-page/media_1f4afc1413e375a54faa4061ef421b36b85d8c6dd.png?width=750&format=png&optimize=medium)

A plain text facet consists of:

1. Title (optional)
2. Text

You can have links inline in the continuous text. They can navigate to another page or open a [quick view](../../ui-elements/quickview.md#page-top). The text can contain more than one link, with different actions.

The default width of the facet is 320 px. The width of the facet doesn’t adapt to its content, but when the headline is broader than the facet width, the header wraps. You can also set a specific width to make optimal use of the given space.

hint

For **non-SAP Fiori element object pages** only:

To set the width of the plain text facet, nest the text within an sap.m.HBox and set the property:width of the sap.m.HBox.

<a id="usage-image-facet"></a>

#### Image Facet

You can use the image facet to show a picture of the object or a user profile.

![Header facets \-- Form facets](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/floorplans/object-page/media_19cd59c3d4a0206df7771ff382ee326f82661ce62.png?width=750&format=png&optimize=medium)

Header facets – Image facet specification

The header can have either one image facet or no image facet. The position of the image facet is fixed to the left. The image can have a press event. The default press event enlarges the image. When the header collapses, the image facet moves to the left of the title and becomes smaller.

guideline

Always use the [avatar control](../../ui-elements/avatar.md#page-top) for the image in the header. This applies to both expanded and collapsed images.

<a id="usage-key-value-facet"></a>

#### Key Value Facet

You can use the key value facet to highlight important data or KPIs.

![Header facets – Key value facets with KPIs and a status](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/floorplans/object-page/media_1ce6c63f7af98a63e44cdb89149c8b20abbc941d3.png?width=750&format=png&optimize=medium)

Header facets – Key value facets with KPIs and a status

A key value facet contains:

1. Title (mandatory)
2. Text or number in a larger font size

If the key value facet is used with a text, such as a status, you can also display an icon to the right of the text. This icon must only be used as a visual cue for the text it relates to, and not to add more information.

hint

For **non-SAP Fiori element object pages** only:

Larger value texts are now possible following the introduction of new properties for the [object status](../../ui-elements/object-display-elements.md#usage-object-status) and [object number](../../ui-elements/object-display-elements.md).

<a id="usage-micro-chart-facet"></a>

#### Micro Chart Facet

![Header facets \-- Form facets](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/floorplans/object-page/media_10e0d707aeed175d788a406561cf4260ec3773a07.png?width=750&format=png&optimize=medium)

Header facets – Micro chart facets

A micro chart facet consists of:

1. Title (mandatory)
2. Subtitle (optional)
3. Micro chart (mandatory)
4. Footer text (optional)

To display the unit used in the micro chart, use the footer.

The following micro charts can be used in the micro chart facet:

- [Bullet chart](../../ui-elements/bullet-micro-chart.md#page-top)
- [Column chart](../../ui-elements/column-micro-chart.md#page-top)
- [Line micro chart](../../ui-elements/line-micro-chart.md#page-top)
- [Comparison chart](../../ui-elements/comparison-micro-chart.md#page-top)
- [Delta chart](../../ui-elements/delta-micro-chart.md#page-top)
- [Harvey ball chart](../../ui-elements/harvey-ball-micro-chart.md#page-top)
- [Radial chart](../../ui-elements/radial-micro-chart.md#page-top)

The micro chart facet can have a click event on the chart itself. This can lead to a page with a bigger chart or open a quick view, for example.

For more information, see [Micro Charts](../../ui-elements/micro-chart.md#page-top).

<a id="usage-progress-indicator-facet"></a>

#### Progress Indicator Facet

A progress indicator facet consists of:

1. Title (mandatory)
2. Subtitle (optional)
3. Progress indicator
4. Footer text (optional)

For more information, see [Progress Indicator](../../ui-elements/progress-indicator.md#page-top).

![Rating indicator facet \- Single rating](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/floorplans/object-page/media_1aaf070f5ba53d610c8d9b56405a91c65976767bb.png?width=750&format=png&optimize=medium)

Rating indicator facet \- Single rating

<a id="usage-rating-indicator-facet"></a>

#### Rating Indicator Facet

You can use the [rating indicator](../../ui-elements/rating-indicator.md#page-top) facet to display a single rating value or an aggregated rating (such as an average rating for a product). The facet structure is slightly different in each case.

<a id="usage-single-rating-value"></a>

##### Single rating value:

The single rating consists of:

1. Title (mandatory)
2. Subtitle (optional): Displays supplementary texts
3. Rating indicator

![Rating indicator facet \- Single rating](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/floorplans/object-page/media_12fcdadced869a3367b52e75ca99198ca66ecfdac.png?width=750&format=png&optimize=medium)

Rating indicator facet \- Single rating

<a id="usage-aggregated-rating"></a>

##### Aggregated rating

The aggregated rating consists of:

1. Title (mandatory)
2. Subtitle (optional): Indicates the amount of data being aggregated.
3. Rating indicator
4. Footer text (mandatory): Displays the exact aggregation value. Use the format “\<average rating\> out of \<maximum rating\>”. For the average rating, use the exact value with one decimal place.

![Rating indicator facet \- Aggregated rating](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/floorplans/object-page/media_120b353ab8619e1c8424996132c1d7d9ea23f4fc1.png?width=750&format=png&optimize=medium)

Rating indicator facet \- Aggregated rating

guideline

We recommend the following property settings when using the rating indicator in header facets:

- Show 5 symbols as the default.
- Use the *Favorite* icon as the symbol.
- Display half-stars to represent decimal values.

<a id="usage-navigation-bar"></a>

### Navigation Bar

In the object page layout, you can have several sections and structure them in one of two ways:

- [Anchor bar navigation (default)](https://www.sap.com/design-system/fiori-design-web/v1-145/page-types/floorplans/object-page#anchor-bar-navigation)
- [Tab navigation](object-page.md#usage-tab-navigation)

guideline

Use tab navigation if your object page covers different topics that each have complex content, such as long tables or lists. With it, the content area displays one section at a time.

<a id="usage-anchor-bar-navigation"></a>

#### Anchor Bar Navigation

The anchor bar is the default navigation control for the object page. It consists of a series of anchor links, arranged horizontally beneath the header. The anchors represent sections or subsections of the page. Clicking a link makes the screen scroll to the corresponding section of the page while the anchor bar remains visible.

![Object page – Anchor bar navigation](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/floorplans/object-page/media_175e17ef745bc46dd22fc2b2290fd7ad63ca25816.png?width=750&format=png&optimize=medium)

*Object page – anchor bar navigation*

1. Active anchor
2. Inactive anchor
3. Subsection dropdown
4. Subsection
5. Subsection dropdown indicator
6. Overflow carousel button
7. Overflow menu button
8. Overflow menu dropdown
9. Section (hover) in overflow menu
10. Section in overflow menu
11. Subsection in overflow menu

hint

Make sure that the UpperCaseAnchorBar property is disabled and that you enter the anchor bar labels in **title case** (for example: *Contact Information*).

<a id="usage-overflow"></a>

##### Overflow

If there are more anchors than the screen can accommodate, the remaining anchors move into an overflow menu. The overflow button on the right of the navigation bar (:icon-overflow) opens a hierarchical dropdown list of all sections and subsections. When the user scrolls down the page, the anchor links scroll horizontally to ensure that the active anchor is always visible.

You might also see a small right arrow on the anchor bar. This arrow allows you to scroll horizontally to reveal any hidden content, and only appears when you hover over the overflow menu. In the meantime, this arrow has been replaced by the overflow menu button, but is still supported technically for legacy reasons.

<a id="usage-responsiveness"></a>

##### Responsiveness

On small screens, the anchor bar becomes a dropdown list. The text field of the dropdown list shows the section currently selected. Clicking the dropdown menu opens a hierarchical list with all the sections and subsections of the page.

<a id="usage-behavior-and-interaction"></a>

##### Behavior and Interaction

\<div\> \<div\>\<strong\>Click / Select:\</strong\>\</div\> \<div\>\<strong\>Action:\</strong\>\</div\> \</div\> \<div\> \<div\>Anchor link\</div\> \<div\>Scrolls the page to the title of the selected section.\</div\> \</div\> \<div\> \<div\>Arrow next to section anchor with several subsections\</div\> \<div\>Opens the submenu.\</div\> \</div\> \<div\> \<div\>Item in the overflow list\</div\> \<div\>Scrolls the page to the title of the respective section or subsection.\</div\> \</div\> \<div\> \<div\>Keyboard left and right arrows\</div\> \<div\>Move between anchor links.\</div\> \</div\> \<div\> \<div\>Fade area to the left or right of the anchor bar\</div\> \<div\>Causes an overflow arrow button to appear (compact mode only). The overflow arrow button is always visible in cozy mode.\</div\> \</div\> \<div\> \<div\>Overflow scroll button (right arrow)\</div\> \<div\>Scrolls the anchors horizontally to bring anchors that are hidden in the overflow into view.\</div\> \</div\> \<div\> \<div\>Overflow menu button (\<span class\="icon icon-overflow"\>\</span\>)\</div\> \<div\>Displays a hierarchical dropdown list with all the sections and subsections of the page.\</div\> \</div\>

<a id="usage-tab-navigation"></a>

#### Tab Navigation

Tab navigation is a variant of anchor bar navigation and handled by the object page floorplan. The tab bar works in a similar way to the [icon tab bar](https://www.sap.com/design-system/fiori-design-web/v1-145/ui-elements/icontabbar#responsiveness), but is not the same control.

Like anchor bar navigation, tab navigation:

- Arranges a series of tab links horizontally beneath the header, and is always visible
- Represents page sections with the tabs, and displays subsection menus , when they exist

Unlike the anchor bar navigation, the tab navigation:

- Displays one section in the content area at a time, so scrolling to another section is not possible
- Displays no section title in the content area. The active tab displays the section title above the section content.

![Object page \-- tab bar navigation](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/floorplans/object-page/media_157bb3428716b62c0d646c905ad7286b8c42f642c.png?width=750&format=png&optimize=medium)

*Object page – Tab navigation*

1. Tab navigation
2. First subsection
3. Second subsection

If you set the tab bar property (useIconTabBar \= “true”), the navigation bar displays tabs instead of anchors. The object page only supports text-only tabs; icon tabs and icon/text tabs are not available. The object page sections and subsections are reflected in the tab navigation: sections of the object page become the tabs, and subsections become the internal content of the tab. The tabs can have an item counter, which is displayed in parentheses next to the title of the tab.

On small screens, the tab bar uses the same horizontal carousel [overflow](object-page.md#usage-anchor-bar-navigation) pattern as the icon tab bar. This differs from the dropdown approach used for the anchor bar.

<a id="usage-subnavigation"></a>

#### Subnavigation

To make it easier to reach specific content on a long tab page, tabs can have subnavigation. Subnavigation is optional, but the default state is set to “true” and a dropdown arrow is shown next to the tab. Clicking on the dropdown arrow displays a dropdown menu with the subsection anchors for that tab. Applications can decide which tabs are enabled for anchor subnavigation by setting their property to “true”.

<a id="usage-content-area"></a>

### Content Area

The object page content consists of sections and subsections arranged in a column layout.

<a id="usage-sections"></a>

#### Sections

Sections contain **only subsections**. They provide the basic structure for navigation.

A section consists of:

- A title that is displayed in the navigation bar
- Subsections

Sections cannot contain controls.

<a id="usage-subsections"></a>

#### Subsections

Subsections hold **content**.

A subsection includes:

- A title with an (optional) item counter
- A toolbar with actions (optional)
- Content
- Mixable related content (optional)
- Controls inside subsection (optional)

Subsection content is arranged according to the column layout approach for the respective screen size.

Subsections have a progressive disclosure mechanism to show and hide content. App developers can specify which content is shown initially, but the user can always choose to display everything by selecting the toggle button *Show More / Show Less* at the bottom right of the subsection.

<a id="usage-content-area-titles"></a>

#### Content Area Titles

For applications developed with SAP Fiori elements for OData V4, the object page automatically handles the titles according to the guidelines in the images and tables of this section.

For freestyle applications, developers may need to explicitly display or hide the titles, define their styling, and align actions to comply with the guidelines.

<a id="usage-for-anchor-bar-navigation"></a>

##### For Anchor Bar Navigation

guideline

To optimize space in the content area and avoid redundant titles, for each section, display:

- One title with section-level styling
- Additional titles only to label distinct contents in the section

See the following example.

![Object page \-- tab bar navigation](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/floorplans/object-page/media_1bc461ce11acc9cbbb42f237b0735bc7e001f3283.png?width=750&format=png&optimize=medium)

Titles in content area for anchor bar navigation

| Section content | In the content area, give a title to the: | The anchor bar displays titles for that: |
| --- | --- | --- |
| 1\. One subsection | Subsection only, the title is automatically displayed at the section level:  *General Information*  The subsection actions are aligned with the title. | Subsection, promoted to the section  No subsection menu  is displayed. |
| 2\. Two or more subsections | - Section: *Product Information* - Subsections:  *Features*  and *Detailed Specifications* | - Section - Subsection menu |
| 3\. Two or more subsections:   - The first contains one table control . - The second contains one or more facets, images, or forms . | - Section:  *Supplier* - Table:  *Alternative Suppliers (2)* - Second subsection:  *Supplier Details*   Give the same title to the first subsection and the table.  Hide the subsection title and apply subsection (H5) styling to the table title.  The table item counter is displayed in parentheses next to the title.  The table toolbar actions are aligned with the title. | - Section - Subsection menu   The first subsection title is displayed in the menu, although it’s hidden in the content area.  Give the same title to the first subsection and its table to help orient users. |
| 4\. One subsection that contains one table control | Table only:  *Bill of Materials (2)*  Give the same title to the subsection and the table.  Hide the subsection title and apply subsection (H4) styling to the table title.  The table item counter is displayed in parentheses next to the title. The table toolbar actions are aligned with the title. | - Subsection, promoted to the section   No subsection menu is displayed.  The subsection title is displayed in the menu, although it’s hidden in the content area.  Give the same title to the subsection and its table to help orient users. |

hint

Application developers need to ensure that the control title has the right styling and ARIA-level in the content area. The ARIA-level depends on the application.

**Title Styles with Anchor Bar Navigation**

When a section contains a single subsection with a single table **or** chart control, and:

- No other content, the control title should be H3 style
- Other content, the control title should be H4 style

When a subsection contains a form, the form title should be H5 style.

<a id="usage-responsiveness-1"></a>

#### Responsiveness

The content blocks in a subsection display in a row. The width of the row depends on the column layout for the respective screen size. If there is not enough space to display a content block, it wraps to the line below.

![Object page – Content responsiveness](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/floorplans/object-page/media_1a9865fd58532fe2af8e6ab50d62142a9761c10c3.png?width=750&format=png&optimize=medium)

*Object page – Content responsiveness*

hint

For **non-SAP Fiori element object pages** only:

The content of the dynamic page header, navigation bar, (sub)section titles, and subsections must be vertically aligned. To achieve this, apply the sapUxAPObjectPageSubSectionAlignContent CSS class to the content of the subsections and set the width property to “auto”.

<a id="usage-forms-within-the-object-page"></a>

#### Forms within the Object Page

Form columns can be displayed with the standard number of columns or more to allow application teams to efficiently handle information density.

guideline

We recommend you optimize the information density of forms on:

- Extra large screens that allow the display of 6 columns, if short titles are used.
- Large and medium screen that allow the display of more columns between the breakpoints for the screens.

For guidance on layout columns and content density for form content in the object page, see [Responsiveness](object-page.md#usage-responsiveness-2).

Forms are located within subsections. They follow the column design of the object page, whereby each form group is arranged into a column. The title of the form is given by the subsection header. To improve access to the different forms we recommend always using one subsection per form, rather than placing multiple forms into one subsection.

To add actions, use the subsection header. For actions at the group level, use a group header. To prevent confusion, we recommend inserting actions only in one place, depending on the use case.

Use top-aligned labels for form fields. Top-aligned labels are known to reduce completion times and are the best approach for forms requiring localization or long labels. Using top-aligned labels also prevents issues with the spacing between the label and form field, which can occur with left- and right-aligned labels.

You can enable users to show and hide forms, groups or label-value field pairs using the *Show More / Show Less* toggle button.

SAP Fiori elements provide an option to show or hide fields on small screen devices based on their importance.

hint

You can set the importance of a field using the UI.Importance annotation type ("High", "Medium", or "Low"), the fields are shown or hidden depending on the screen size. If you do not specify the UI.Importance annotation, the default is set to "High" and the field is shown on all device types.

<a id="usage-blocks"></a>

#### Blocks

Layout blocks allow content to be aligned within the columns as follows:

- Layout 1: Occupies the maximum available horizontal space of one column.
- Layout 2: Occupies the horizontal space of only two columns. If there is only one column available, it occupies one column.
- Layout 3: Occupies the horizontal space of three columns. If there is only one column available, it occupies one column. If there are only two columns available, it occupies two columns.

To show and hide blocks, you can use a *Show More* / *Show Less* toggle button. Do not use the [panel](../../ui-elements/panel.md#page-top) container in the object page content area.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/floorplans/object-page/media_1675d618d61f94694ce7152e0f40eccf5423747b8.png?width=750&format=png&optimize=medium)

*Object page – Block base*

<a id="usage-tables"></a>

#### Tables

When a section or subsection contains one table and no other content, remove the redundant table title so the section or subsection title serves as the table title. In the subsection, also reduce the vertical space.

Grid tables in sections must have at least 4 rows, and the maximum number of rows visible will depend on the window size. To prevent any need for the user to scroll to access the horizontal scrollbar, keep the table within the screen size limitations. This may not be possible in all use cases, for example, if the table contains a large data volume, then you must use two scrollbars.

In an object page with anchor bars, use no more than 4 grid tables to prevent cognitive overload. (Consider using different sections between multiple tables to ease the burden, except for table comparison use cases.) To include more than 4 grid tables, place them in individual tabs.

To embed analytical tables or tree tables in an object page, use an object page with tabs and place each table in its own tab. If you are using a scrollable object page without tabs, use responsive or grid tables instead, and offer navigation to another page with the respective table type.

Depending on the number of table items, use one of the following loading behaviors:

\<div\> \<div\>\<strong\>Number of Table Items:\</strong\>\</div\> \<div\>Use:\</div\> \</div\> \<div\> \<div\>Up to 20\</div\> \<div\>Items can be displayed right away\</div\> \</div\> \<div\> \<div\>Up to 100\</div\> \<div\>Lazy loading\</div\> \</div\> \<div\> \<div\>More than 50-100 but less than 200\</div\> \<div\>Tab navigation\</div\> \</div\> \<div\> \<div\>More than 200 or tab approach is unsuitable\</div\> \<div\>Navigation to another page\</div\> \</div\>

If a table is expected to have more than 20 items, use one of the 3 options below for long tables.

For all three options, we recommend **providing a search**, and if feasible, **sorting and filtering for the table** in the object page. **Avoid grouping.**

*1\. Lazy Loading Behavior (“More” button)*

If you expect up to 100 items, use the [*More* button](../../ui-elements/responsive-table.md#usage-layout) of the responsive table. The initial number of items shown depends on the height of the rows. We recommend initially showing 10 items, but not more than 20\. If there is more than one table in the object page, only use this option for tables with up to 50 expected items.

*2\. Tab Navigation*

If you expect to have more than 50 to 100 items, but fewer than 200, using the object page with tab navigation instead of anchor navigation also solves the problems associated with long tables. To enable the scroll-to-load behavior, the table must be the only or last element within a tab.

*3\. Navigation to Another Page*

For tables with more than 200 items, or when the tab approach is unsuitable, restrict the size of the table in the object page to a reasonable number of items. We recommend showing a preview of only 10 items, but not more than 20\. This can be achieved using predefined filters and/or by sorting the table. If necessary, you can also set a fixed number of items (such as the top 10). To enable the user to work with the entire table, offer navigation to a separate page, such as a list report, subobject page, or dynamic page with the respective table type. To do this, place a right-aligned link below the table with the label *Show All (x)*, where x represents the total number of items in the table.

![Table with navigation to a separate list report](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/floorplans/object-page/media_12702f1f7064ff6f23bbb7693b24d7da838a9fd6c.png?width=750&format=png&optimize=medium)

*Table with navigation to a separate list report*

<a id="usage-representation-of-child-pages"></a>

#### Representation of Child Pages

In object pages with drilldown navigation, child pages are represented in two ways:

- Breadcrumbs: A breadcrumb is displayed above the object title. Limit the breadcrumb to the drilldown levels within the object page.
- Paging buttons: Up and down arrows in the [layout action area](../page-layouts/dynamic-page-layout.md#usage-header-title) allow the user to navigate between subitems without going back to the original list.

<a id="usage-footer-toolbar"></a>

### Footer Toolbar

Use the footer toolbar for closing and finalizing actions in edit, create, and display modes. It remains sticky and visible, regardless of scroll position.

<a id="usage-in-edit-and-create-modes"></a>

#### In Edit and Create Modes

The footer toolbar supports a natural top-to-bottom flow: The user works through the page content and finalizes the work at the bottom of the page.

Always offer *Create* or *Save*, and *Discard Draft* or *Cancel* (for non-draft applications) to allow users to save or abandon their changes.

For additional finalizing actions that require the object page to be saved first, such as submitting or releasing a document, name the button for **both** the save and the finalizing actions, for example, *Save and Submit* or *Save and Release*.

Offer *Save* in the [secondary button styling](../../ui-elements/button.md) to allow users to save their work without finalizing it. In SAPUI5, you implement this styling with the **type\=”ghost”**.

<a id="usage-in-display-mode"></a>

#### In Display Mode

Place finalizing actions:

- In the footer toolbar only when the user must review all the page content before acting, for example, *Approve* or *Reject* in an approval scenario
- In the header toolbar in all other cases

guideline

**Button Styling and Placement**

- For positive finalizing actions such as *Approve*, use the [positive button styling](../../ui-elements/button.md).
- For negative finalizing actions such as *Reject*, use the [negative button styling](../../ui-elements/button.md).
- Place positive and negative actions leftmost in the toolbar for visual priority, and don't add a [primary or emphasized button](../../ui-elements/button.md).
- Place a [primary or emphasized button](../../ui-elements/button.md) leftmost in the toolbar for the most important action on the page only when there are no positive or negative actions in it.
- For negative actions like *Discard Draft* or *Cancel* use the default style.
- All other actions use the [secondary action styling](../../ui-elements/button.md). In SAPUI5, implement **type\=”ghost”** to achieve this style in the footer toolbar.

<a id="usage-behavior-and-interaction-1"></a>

## Behavior and Interaction

The basic layout of the object page in terms of header, navigation, and content remains the same in all modes (display, edit, create).

<a id="usage-initial-focus"></a>

### Initial Focus

When the object page is loaded, set the initial focus as follows:

- If the object page is in edit mode, set the focus on the first empty mandatory field.
- If there are no mandatory fields, set the focus on the first editable element or first action.

<a id="usage-edit"></a>

### Edit

The object page can contain a mixture of editable and read-only content.

Use the same content layout for both display and edit mode – content should not change location when the user switches between display and edit modes.

For global and local editing guidelines, see [Object Handling (Create, Edit, Delete)](../../foundations/best-practices/global-patterns/object-handling/manage-objects.md#page-top).

There are two ways of editing header content depending on whether you’re implementing Global Edit or Partial Edit, both of which are explained below.

<a id="usage-editing-header-content-in-global-edit-mode"></a>

#### Editing header content in Global Edit mode

Because the header snaps on scroll, there are no editable forms in the header itself, so if you’re dealing with editable header content, a temporary “Header” section is generated above all the other sections of the page where the header content can be edited. The same principle applies if your object page only has one section and there is editable content in the header, except a temporary navigation bar should be generated as well. Any changes made to the header are not reflected until the user saves them.

When there is editable content in the header, the title bar information and all editable fields from the header container move from the header to the temporary “Header” section and non-editable content displays as read-only. You can leave out header content that doesn’t make sense in edit mode (for example, aggregated values that are calculated from several sources, KPIs, or micro charts). If only a few fields in the header are editable, and they match an existing section, they are moved to that section. In this case, no editable header section appears. The header container in edit mode can also contain independent facets that are not included in the header content in display mode which provide information to assist editing.

guideline

The temporary “Header” section for editing header content requires manual implementation for freestyle applications. Consider whether it’s better to place editable content in the object page sections instead of in the header.

hint

The temporary “Header” section described comes out of the box with SAP Fiori elements. With freestyle applications, it needs to be implemented manually.

<a id="usage-editing-header-content-in-partial-edit-mode"></a>

#### Editing header content in Partial Edit mode

The user can edit the header content separately by pressing the *Edit Header* button.

If there are only a few elements to edit, the partial edit triggers a dialog.

If there are too many elements to fit in a dialog, the partial edit triggers a subpage. The subpage contains all editable information from the header. However, it differs from the “Header” section in global edit mode in that it has no action buttons in the toolbar, no navigation, and no breadcrumbs.

<a id="usage-create-and-edit-subobjects"></a>

#### Create and edit subobjects

The following options are available for creating or editing subobjects:

- Navigation to a subobject page
- Inline create or inline edit in a [table](../../ui-elements/responsive-table.md#usage-add-items)
- Dialog containing the fields of the object

To enable users to create subobjects inline, offer an *Add* or *Create* button on the table toolbar. Clicking the button creates a row at the top of the table. Pressing **Ctrl\+Enter** has the same effect.

If the subobject has less than 8 fields, use a dialog or the inline create/edit option (no separate page for the subobject). Exceptions can apply if additional content for the subobject is available but not part of the edit process, or if other apps need to offer deep links to the subobject page.

<a id="usage-edit-actions-in-display-mode-freestyle-apps-only"></a>

#### Edit Actions in Display Mode (freestyle apps only)

The standard flow is to switch to edit mode for edit and delete actions. However, in some cases, it can be helpful to offer certain edit actions in display mode as well.

You can offer edit actions in display mode if:

- Switching to edit mode would inconvenience the user. This is especially true if the change is small and quick, and switching to edit mode would take longer than making the change.
- The change does not impact a critical flow or result in technical inconsistencies.

*Examples:* Adding a comment, uploading a file

Do not offer edit actions in display mode if:

- The change has a critical impact on business data/follow-on processes.
- The change requires a finalizing action.

*Example:* Deleting a sales order item would affect the entire sales order and dependent data.

When offering delete actions in display mode, always show a delete confirmation dialog. For more information, see:

- [Delete Objects – Object Page](../../foundations/best-practices/global-patterns/object-handling/delete-objects.md#page-delete-from-object-page)
- [Delete Objects – Top Tips](../../foundations/best-practices/global-patterns/object-handling/delete-objects.md#page-top-tips)

<a id="usage-unsaved-changes"></a>

#### Unsaved Changes

If [draft handling](../../foundations/best-practices/global-patterns/object-handling/draft-handling.md#page-top) has been implemented, documents are automatically saved as draft versions in the background. An editing icon to the right of the object title indicates that a draft version exists. In other words, either the current user or another user has made changes, but not yet actively saved the document (“unsaved changes”). Do not show the editing icon for unsaved changes if draft handling is not supported.

Selecting the editing icon invokes a popover with more information about the unsaved changes. This normally states:

- Who made the changes
- When the last changes were made

The popover closes when the user clicks outside the popover or clicks the :icon-decline(*Close)* icon.

![Unsaved changes popover](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/floorplans/object-page/media_18183ff011b9e260ef2d89ac5f8ce1b1b5992aa2f.png?width=750&format=png&optimize=medium)

*Unsaved changes popover*

<a id="usage-create"></a>

### Create

Create mode is similar to edit mode, except that the user creates a new object and defines a title for it. Until the new object title is known, display the placeholder text “New ” (for example, *New Purchase Order*). Replace the placeholder text with the actual name or ID of the new object as soon as this has been entered or generated.

Consider using the [wizard floorplan](../../ui-elements/wizard.md#page-top) instead of the object page floorpan if:

- You need to guide the user through a series of steps when a new object is created.
- You need a progressive disclosure approach for the creation process.
- The creation process is not linear, but can have different paths, depending on the information selected.
- The user is not familiar with the creation task.

<a id="usage-loading-behavior"></a>

### Loading Behavior

The object page loads in a “growing” mode. This means that the object page loads section by section to show users some content before the whole page is loaded. Scrolling down the page triggers loading for the sections below. Hidden items in sections are only loaded (and rendered) by clicking the *Show More* button for the section.

If loading takes a long time, a busy indicator is shown on top of the section or item until the content is loaded and visible.

SAP Fiori elements uses a skeleton template with generic placeholders. For more information, see [Placeholder Loading](../../ui-elements/placeholder-loading.md#page-top).

![Busy indicators for sections still loading](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/floorplans/object-page/media_13debb01768880a12f5dcc971c8856c457feb86ad.png?width=750&format=png&optimize=medium)

*Busy indicators for sections still loading*

<a id="usage-message-handling"></a>

## Message Handling

<a id="usage-in-display-mode-1"></a>

### In Display Mode

The following controls can provide messages to users in the object page in display mode:

1. Generic tag
2. Message strip
3. Object status

<a id="usage-generic-tag"></a>

#### Generic Tag

The [generic tag](../../ui-elements/generic-tag.md#page-top) displays KPIs and [situations](../../discover/sap-products/sap-s4hana-only/situation-handling.md#page-top).

![Object page with different messaging options](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/floorplans/object-page/media_18f53c380f4e1d1ca961c217d50168bff2528cc97.png?width=750&format=png&optimize=medium)

*Object page with different messaging options*

<a id="usage-message-strip"></a>

#### Message Strip

You can place a [message strip](../../ui-elements/message-strip.md#page-top) in the header or in a section in the content area:

- **Header**\
  Show the message strip in the header if the information relates to the whole object.

Place the message strip between the object page title and the header content. When the header is collapsed, it remains visible.

- **Content area section**\
  Show the message strip in the content area section if the information relates to a specific section.

Place the message strip at the top of the section above the section title.

Use a single message strip with a single message per area. Do not stack several message strips together.

A message strip can display:

- A call to action, such as a task that the user must perform
- Temporary information that the user needs to know
- An issue that is not related to a form field
- The object status if the object status control is too small to convey the information.
- For a brief status text, use the [object status](../../ui-elements/object-display-elements.md#usage-object-status) control.

If you decide to display both the message strip and the object status control, they should not repeat the same information.

- Brief guidance on how to use or read the page.

If the object page requires multiple hints for the user, consider using [SAP Companion](https://www.sap.com/design-system/fiori-design-web/foundations/writing-and-wording/ux-writing/web-assistant) instead.

<a id="usage-object-status"></a>

#### Object Status

The [object status](../../ui-elements/object-display-elements.md#usage-object-status) displays a brief description of the object status.

![Object page with message strip and collapsed header](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/floorplans/object-page/media_1fed843c1e1414a36fabeef0a04cbe5fcbda817ae.png?width=750&format=png&optimize=medium)

*Object page with message strip and collapsed header*

![Object page with message strip in a section](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/floorplans/object-page/media_11dc2c7837cc955f55f3a7477f75fde598f6ae080.png?width=750&format=png&optimize=medium)

*Object page with message strip in a section*

<a id="usage-in-edit-mode"></a>

### In Edit Mode

In edit mode, use the [message popover](../../ui-elements/message-popover.md#page-top) to help validate forms and tables as a single object.

<a id="usage-responsiveness-2"></a>

## Responsiveness

The object page floorplan is responsive and supports all SAP Fiori screen sizes: small (S), medium (M), large (L), and extra large (XL).

For standard columns provided by the form, see the [Form / Simple Form](../../ui-elements/form.md#usage-responsiveness).

<a id="usage-sap-fiori-elements-extended-columns-feature"></a>

### SAP Fiori Elements: Extended Columns Feature

SAP Fiori elements, by default, provide reduced content density for form content:

- Small: 1 column
- Medium: 3 columns
- Large: 4 columns
- Extra large: 6 columns

<a id="usage-use"></a>

### Use

- For general content or for forms that contain longer text/label value pairs, use the **standard column distribution** provided in [Form / Simple Form.](../../ui-elements/form.md#usage-responsiveness)
- For forms that contain short text/label value pairs in SAP Fiori elements, use the **extended column feature** to improve information density.

<a id="usage-extra-large-screens"></a>

### Extra Large Screens

<a id="usage-responsiveness-of-form-content"></a>

#### Responsiveness of Form Content

For size XL, we recommend using the full 6 columns for forms with a lot of content. This gives you greater flexibility when you organize the form content and the groups

guideline

- **Use the default balanced option** to spread the content of the form group or groups evenly across a maximum of 4 columns.
- **Use the extended column option** to spread the content of your form and group or groups evenly across 6 columns.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/floorplans/object-page/media_19612962b820444e04317e5e0f5e284bcfcd7ccb4.png?width=750&format=png&optimize=medium)

*XL screen extended (up to 6 columns)*

<a id="usage-large-screens"></a>

### Large Screens

<a id="usage-content-density-of-forms-with-large-screens"></a>

#### Content Density of Forms with Large Screens

Forms on an L screen have 3 columns by default. You can increase the number to as many as 4\.

guideline

- **Use the default balanced option** to spread the content of your form group or groups evenly across a maximum of 3 columns.
- **Use the extended option** to spread the content of your forms and group or groups evenly across 4 columns.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/floorplans/object-page/media_1127dd081acc96935fc808533f0658571a38253c3.png?width=750&format=png&optimize=medium)

*Large Screen Extended (4 columns)*

<a id="usage-medium-screens"></a>

### Medium Screens

<a id="usage-content-density-of-forms-with-medium-screens"></a>

#### Content Density of Forms with Medium Screens

Forms on an M screen have 2 columns by default. You can increase the number to 3\.

guideline

- **Use the default balanced option:** to spread the content of your form group or groups equally across 2 columns.
- **Use the extended option:** to spread the content of your forms and group or groups equally across 3 columns.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/floorplans/object-page/media_1c9ed00d429d7e47165d075fc2625ef4dcb7b1099.png?width=750&format=png&optimize=medium)

*Medium screen extended (3 columns)*

<a id="usage-small-screenschain-link"></a>

### Small Screens

Forms on an S screen (smartphone or small desktop screens) have one column by default.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/page-types/floorplans/object-page/media_111a70aa1a7a53bd4fcdccd8837e39cfcaef009c3.png?width=750&format=png&optimize=medium)

*Small screen with form content (1 column default)*

<a id="usage-guidelines"></a>

## Guidelines

<a id="usage-dynamic-page-header"></a>

### Dynamic Page Header

Use the header to set the context. Ensure that it is clearly structured and contains only essential information. Too much information impedes the main purpose of providing clear context.

hint

**How to achieve a small header:**

- The header container is always optional. If there is no important data to be displayed, you can omit it. In this case, only the header title bar is shown.
- Omit the image if it is not necessary. It is generally the tallest element in a header container.
- Use a light theme to reduce the emphasis on the header if it doesn’t contain much information.
- Consider moving information from the header into a general information section.

<a id="usage-actions"></a>

### Actions

Arrange the actions in the header toolbar with care, and consider what matters most to the user:

- Highlight actions that are common or most important.
- Differentiate between secondary and generic actions.
- Use either a text button or an icon for an action, but not both.
- Use icons only for generic actions (such as :icon-action for *Share*). For all business actions, use text buttons.
- Place the most important actions on the left (actions go into the overflow from right to left).
- Establish a coherent visual approach.

For more information, see [Action Placement](../../foundations/best-practices/global-patterns/action-placement.md#page-top).

<a id="usage-image-facet-1"></a>

### Image Facet

If you intend to use images in the object header, consider the following:

- How will the user manage the images?
- How will the system block people without permission from editing images?
- How will these images be reflected in other floorplans if they are part of the object?
- If there are a large number of items, how would a user be able to manage images without having to navigate from page to page?
- Will the organization be able to manage the images?

<a id="usage-tab-navigation-1"></a>

### Tab Navigation

If you have a complex object page, use the tab navigation approach. This can be useful when a complex object page has performance issues in a flat view, or in response to a specific user preference.

<a id="usage-content-area-1"></a>

### Content Area

- Avoid using the object page as a universal container for masses of information. Use the object page in accordance with the SAP Fiori principles: role-based, coherent, simple, and adaptive.
- Give your users quick and easy access to the information they need to complete their task(s). Use a progressive disclosure strategy to keep your interface clean. You can always provide additional information on request.
- Only present your users with information that makes sense for their industry, role, activity, and task.

<a id="usage-dynamic-side-content"></a>

### Dynamic Side Content

You can offer [dynamic side content](../../ui-elements/dynamic-side-content.md#page-top) alongside the object page under the following conditions:

- Use the side panel only for contextual content. Do not place finalizing or global actions in the side panel. This is because opening the side panel occupies the whole right side of the screen. There is no way to show it only below the header and anchor bar.
- Do not place object information in the side panel. This information should always be in the content area of the object page.

<a id="usage-standard-naming-conventions"></a>

### Standard Naming Conventions

For all objects, follow the standard conventions for action buttons, the object name, and the title in the shell bar. For more information, see:

- [Object Handling – Naming Guidelines](../../foundations/best-practices/global-patterns/object-handling/manage-objects.md#page-naming-guidelines)
- [Launchpad Shell Bar – Page Title and Navigation Menu](../../ui-elements/shell-bar.md).

<a id="usage-resources"></a>

## Resources

<a id="usage-elements-and-controls-1"></a>

#### Elements and Controls

- [Dynamic Page – Header](../page-layouts/dynamic-page-layout.md#usage-header-title) (guidelines)
- [Action Placement](../../foundations/best-practices/global-patterns/action-placement.md#page-top) (guidelines)
- [Form / Simple Form](../../ui-elements/form.md#page-top) (guidelines)
- [SAP Fiori Elements – Object Page Header](../../discover/frameworks/sap-fiori-elements/object-page/object-page-header-sap-fiori-elements.md#page-top) (guidelines)
- [SAP Fiori Elements – Object Page Content Area](../../discover/frameworks/sap-fiori-elements/object-page/object-page-content-area-sap-fiori-elements.md#page-top) (guidelines)
- [SAP Fiori Elements – Object Page Footer Bar](../../discover/frameworks/sap-fiori-elements/object-page/object-page-footer-bar-sap-fiori-elements.md#page-top) (guidelines)

<a id="usage-implementation-1"></a>

#### Implementation

- [Object Page Floorplan](https://ui5.sap.com/#/entity/sap.uxap.HeaderFacetPattern) (SAPUI5 samples)
- [List Report and Object Page](https://help.sap.com/viewer/DRAFT/96880755e4e64fcd96c12694f430fece/Internal/en-US/c0eec49db81a441e878f528c8f3d28de.html) (developer guide)
- [Object Page](https://ui5.sap.com/test-resources/sap/fe/core/fpmExplorer/index.html#/topic/floorplanObjectPage/simpleObjectPage) (SAP Fiori development portal)

<!-- SAP Fiori tabs: /design-system/fiori-design-web/v1-154/page-types/floorplans/object-page/usage -->

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/page-types/floorplans/object-page": {"": "page-top", "object-page-floorplan": "page-top", "usage": "tab-usage", "intro": "usage-intro", "when-to-use": "usage-when-to-use", "use-the-object-page-floorplan-if": "usage-use-the-object-page-floorplan-if", "components": "usage-components", "dynamic-page-header-mandatory": "usage-dynamic-page-header-mandatory", "breadcrumbs": "usage-breadcrumbs", "header-content-optional": "usage-header-content-optional", "form-facet-dataset": "usage-form-facet-dataset", "plain-text-facet": "usage-plain-text-facet", "image-facet": "usage-image-facet", "key-value-facet": "usage-key-value-facet", "micro-chart-facet": "usage-micro-chart-facet", "progress-indicator-facet": "usage-progress-indicator-facet", "rating-indicator-facet": "usage-rating-indicator-facet", "single-rating-value": "usage-single-rating-value", "aggregated-rating": "usage-aggregated-rating", "navigation-bar": "usage-navigation-bar", "anchor-bar-navigation": "usage-anchor-bar-navigation", "overflow": "usage-overflow", "responsiveness": "usage-responsiveness", "behavior-and-interaction": "usage-behavior-and-interaction", "tab-navigation": "usage-tab-navigation", "subnavigation": "usage-subnavigation", "content-area": "usage-content-area", "sections": "usage-sections", "subsections": "usage-subsections", "content-area-titles": "usage-content-area-titles", "for-anchor-bar-navigation": "usage-for-anchor-bar-navigation", "responsiveness-1": "usage-responsiveness-1", "forms-within-the-object-page": "usage-forms-within-the-object-page", "blocks": "usage-blocks", "tables": "usage-tables", "representation-of-child-pages": "usage-representation-of-child-pages", "footer-toolbar": "usage-footer-toolbar", "in-edit-and-create-modes": "usage-in-edit-and-create-modes", "in-display-mode": "usage-in-display-mode", "behavior-and-interaction-1": "usage-behavior-and-interaction-1", "initial-focus": "usage-initial-focus", "edit": "usage-edit", "editing-header-content-in-global-edit-mode": "usage-editing-header-content-in-global-edit-mode", "editing-header-content-in-partial-edit-mode": "usage-editing-header-content-in-partial-edit-mode", "create-and-edit-subobjects": "usage-create-and-edit-subobjects", "edit-actions-in-display-mode-freestyle-apps-only": "usage-edit-actions-in-display-mode-freestyle-apps-only", "unsaved-changes": "usage-unsaved-changes", "create": "usage-create", "loading-behavior": "usage-loading-behavior", "message-handling": "usage-message-handling", "in-display-mode-1": "usage-in-display-mode-1", "generic-tag": "usage-generic-tag", "message-strip": "usage-message-strip", "object-status": "usage-object-status", "in-edit-mode": "usage-in-edit-mode", "responsiveness-2": "usage-responsiveness-2", "sap-fiori-elements-extended-columns-feature": "usage-sap-fiori-elements-extended-columns-feature", "use": "usage-use", "extra-large-screens": "usage-extra-large-screens", "responsiveness-of-form-content": "usage-responsiveness-of-form-content", "large-screens": "usage-large-screens", "content-density-of-forms-with-large-screens": "usage-content-density-of-forms-with-large-screens", "medium-screens": "usage-medium-screens", "content-density-of-forms-with-medium-screens": "usage-content-density-of-forms-with-medium-screens", "small-screenschain-link": "usage-small-screenschain-link", "guidelines": "usage-guidelines", "dynamic-page-header": "usage-dynamic-page-header", "actions": "usage-actions", "image-facet-1": "usage-image-facet-1", "tab-navigation-1": "usage-tab-navigation-1", "content-area-1": "usage-content-area-1", "dynamic-side-content": "usage-dynamic-side-content", "standard-naming-conventions": "usage-standard-naming-conventions", "resources": "usage-resources", "elements-and-controls-1": "usage-elements-and-controls-1", "implementation-1": "usage-implementation-1"}, "/design-system/fiori-design-web/v1-154/page-types/floorplans/object-page/usage": {"": "tab-usage", "intro": "usage-intro", "when-to-use": "usage-when-to-use", "use-the-object-page-floorplan-if": "usage-use-the-object-page-floorplan-if", "components": "usage-components", "dynamic-page-header-mandatory": "usage-dynamic-page-header-mandatory", "breadcrumbs": "usage-breadcrumbs", "header-content-optional": "usage-header-content-optional", "form-facet-dataset": "usage-form-facet-dataset", "plain-text-facet": "usage-plain-text-facet", "image-facet": "usage-image-facet", "key-value-facet": "usage-key-value-facet", "micro-chart-facet": "usage-micro-chart-facet", "progress-indicator-facet": "usage-progress-indicator-facet", "rating-indicator-facet": "usage-rating-indicator-facet", "single-rating-value": "usage-single-rating-value", "aggregated-rating": "usage-aggregated-rating", "navigation-bar": "usage-navigation-bar", "anchor-bar-navigation": "usage-anchor-bar-navigation", "overflow": "usage-overflow", "responsiveness": "usage-responsiveness", "behavior-and-interaction": "usage-behavior-and-interaction", "tab-navigation": "usage-tab-navigation", "subnavigation": "usage-subnavigation", "content-area": "usage-content-area", "sections": "usage-sections", "subsections": "usage-subsections", "content-area-titles": "usage-content-area-titles", "for-anchor-bar-navigation": "usage-for-anchor-bar-navigation", "responsiveness-1": "usage-responsiveness-1", "forms-within-the-object-page": "usage-forms-within-the-object-page", "blocks": "usage-blocks", "tables": "usage-tables", "representation-of-child-pages": "usage-representation-of-child-pages", "footer-toolbar": "usage-footer-toolbar", "in-edit-and-create-modes": "usage-in-edit-and-create-modes", "in-display-mode": "usage-in-display-mode", "behavior-and-interaction-1": "usage-behavior-and-interaction-1", "initial-focus": "usage-initial-focus", "edit": "usage-edit", "editing-header-content-in-global-edit-mode": "usage-editing-header-content-in-global-edit-mode", "editing-header-content-in-partial-edit-mode": "usage-editing-header-content-in-partial-edit-mode", "create-and-edit-subobjects": "usage-create-and-edit-subobjects", "edit-actions-in-display-mode-freestyle-apps-only": "usage-edit-actions-in-display-mode-freestyle-apps-only", "unsaved-changes": "usage-unsaved-changes", "create": "usage-create", "loading-behavior": "usage-loading-behavior", "message-handling": "usage-message-handling", "in-display-mode-1": "usage-in-display-mode-1", "generic-tag": "usage-generic-tag", "message-strip": "usage-message-strip", "object-status": "usage-object-status", "in-edit-mode": "usage-in-edit-mode", "responsiveness-2": "usage-responsiveness-2", "sap-fiori-elements-extended-columns-feature": "usage-sap-fiori-elements-extended-columns-feature", "use": "usage-use", "extra-large-screens": "usage-extra-large-screens", "responsiveness-of-form-content": "usage-responsiveness-of-form-content", "large-screens": "usage-large-screens", "content-density-of-forms-with-large-screens": "usage-content-density-of-forms-with-large-screens", "medium-screens": "usage-medium-screens", "content-density-of-forms-with-medium-screens": "usage-content-density-of-forms-with-medium-screens", "small-screenschain-link": "usage-small-screenschain-link", "guidelines": "usage-guidelines", "dynamic-page-header": "usage-dynamic-page-header", "actions": "usage-actions", "image-facet-1": "usage-image-facet-1", "tab-navigation-1": "usage-tab-navigation-1", "content-area-1": "usage-content-area-1", "dynamic-side-content": "usage-dynamic-side-content", "standard-naming-conventions": "usage-standard-naming-conventions", "resources": "usage-resources", "elements-and-controls-1": "usage-elements-and-controls-1", "implementation-1": "usage-implementation-1"}} -->
