# Process Flow

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/process-flow)

The process flow control allows you to show flows of multiple types of objects, such as documents and approvals.

<a id="page-sapsuiteuicommonsprocessflow"></a>

#### sap.suite.ui.commons.ProcessFlow

<a id="tab-usage"></a>

[Sumber Usage](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/process-flow/usage)

<a id="usage-intro"></a>

## Intro

The process flow control allows you to show flows of multiple types of objects, such as documents and approvals. Document flows can split into numerous branches, while approval flows are usually straightforward.

<a id="usage-usage"></a>

## Usage

<a id="usage-use-the-process-flow-if"></a>

### Use the process flow if:

- You need to display document flows.
- You need to display approval flows.
- You need to display other kinds of flows with linear and/or branching paths.

<a id="usage-do-not-use-the-process-flow-if"></a>

### Do not use the process flow if:

- You want to display the process flow header in combination with something other than the flow map. In this case, use the [icon tab bar (style: process)](https://sapui5nightly.int.sap.eu2.hana.ondemand.com/#/sample/sap.m.sample.IconTabBarProcess/preview) instead.

<a id="usage-responsiveness"></a>

## Responsiveness

The process flow reacts to the size of the container it is put into. It has four zoom levels, with level 1 being the largest and level 4 the smallest. In containers wider than 1024 px, level 2 is chosen automatically. For containers from 600 to 1023 px, level 3 is set, and below 600 px, it is level 4\. For more information, see Behavior and Interaction.

![Process flow – Size S](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/process-flow/media_1b3b1b8be78eb186eac11e2b1d70bdf40ae708923.png?width=750&format=png&optimize=medium)

*Process flow – Size S*

![Process flow – Size M](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/process-flow/media_1e1269c630763c1aba9fc519b5715df220afc06a5.png?width=750&format=png&optimize=medium)

*Process flow – Size M*

![Process flow – Size L](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/process-flow/media_1cafc2a5d18e6ee99d71d03554deae890036d7000.png?width=750&format=png&optimize=medium)

*Process flow – Size L*

<a id="usage-layout"></a>

## Layout

The process flow enables different layout forms within the nodes:

- The **default layout** contains fixed sections that can easily be filled with content.
- The **freestyle layout** comprises an empty container that can be filled with different controls.

<a id="usage-default-fixed-layout"></a>

### Default (Fixed) Layout

At the top of the control is a bar, with the zoom buttons on the left and the full screen toggle on the right.

Below the bar is the process flow header, which can also be used on its own if the complex visualization of nodes is not required. The header consists of multiple steps, each of which is visualized by a circled icon. Each icon is surrounded by a circular chart to indicate the distribution of statuses per column.

The flow map lies beneath the header. The elements belonging to a certain step are vertically aligned beneath one another. Arrows point to the next (follow-up) element or multiple elements. Dotted arrows pointing to semi-transparent elements indicate planned or pending elements.

In turn, each element comprises different sections:

1. **Header** (mandatory) – Wraps twice before truncation.
2. **Status** (optional) – With semantic color and icon; can wrap once.
3. **Attribute 1** (optional) – Wraps once before truncation.
4. **Attribute 2** (optional) – Wraps once before truncation.

![Layout – Sections](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/process-flow/media_1f083794ff854a4c961ccf513ac38baec15c80ee0.png?width=750&format=png&optimize=medium)

*Layout – Sections*

Naturally, the header information is mandatory because it is the key identifier of an object. The header should contain a brief but meaningful description and, if necessary, an ID in brackets.

Although the status is optional, an icon appears on an item without a status at the smallest zoom level. When the user zooms out completely, only the status icon remains visible on an item. Without it, the element looks broken and does not provide any information.

There are two options to filter the nodes for certain types or attributes. For simple filtering, you can use a filter button in the toolbar to trigger a filter dialog. For more complex filtering, the [filter bar](filter-bar.md#page-top) control can be placed on top of the process flow.

<a id="usage-freestyle-layout"></a>

### Freestyle Layout

The freestyle layout gives you the most freedom within the borders of each node. Inside this empty container, you can structure your content as your use case requires. Of course, you still need to conform to the guidelines for each control you use in your layout. The next sections show two examples of freestyle layouts with texts and images.

If text is the main focus of a node, we recommend using the “dog ear” visualization (property *FoldedCorners* \= *true,* see [Styles](process-flow.md#usage-styles) section for further details). If an image is the most notable content of a node, we advise against using the “dog ear” visualization.

Regardless of the controls you use inside the nodes, ensure that users can easily identify the item or meaning behind a node without having to click it. Users should only have to click to retrieve additional information or to perform an action, but not to identify an item. An exception to this rule is the lowest zoom level, which only shows the most basic information.

What should be displayed at the lowest zoom (level 4\) depends on the context and use case of your application. If an image is the centerpiece of the node, a down-sampled version of this image can help users to identify each individual node. In other instances, an icon might be more appropriate to show the status of a node or hint at its content. In both cases, it is **mandatory** for applications to supply an icon (such as :icon-process to indicate that the object is in process, or :icon-text-align-left to show that the item contains textual information). You can also use status icons with semantic colors if they support the use case.

You can offer actions on the [popover](popover.md#page-top) or [quick view](quickview.md#page-top) that is triggered to show additional information. If no additional information is required, you can also use the node’s click event to trigger an [action sheet](action-sheet.md#page-top). However, use this latter option with caution; for most use cases, you will need to show additional information, especially at the lowest zoom level.

<a id="usage-freestyle-example-text"></a>

#### Freestyle Example: Text

If you need to display text inside a node, you can use the built-in click event to show a popover with the full text and any additional actions. While zooming out, less and less text is shown until the smallest zoom level is reached. Since text cannot be previewed in such a small container, use the icon :icon-text-align-left to indicate that the item contains textual information.

![Layout – Freestyle – Level 1](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/process-flow/media_1d50f708158b002e563da54d7347c9c52d6d8ca60.png?width=750&format=png&optimize=medium)

*Layout – Freestyle – Level 1*

![Layout – Freestyle – Level 2](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/process-flow/media_12e927bcdad2a3e98b0a019bddac1b187daaed687.png?width=750&format=png&optimize=medium)

*Layout – Freestyle – Level 2*

![Layout – Freestyle – Level 3](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/process-flow/media_1fd8b6def895b01914b63a0c461f8db96ce3ebe3d.png?width=750&format=png&optimize=medium)

*Layout – Freestyle – Level 3*

![Layout – Freestyle – Level 4](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/process-flow/media_1a9fef27f5883cb2fd20b2cb991bd4eda969e9fad.png?width=750&format=png&optimize=medium)

*Layout – Freestyle – Level 4*

<a id="usage-freestyle-example-image"></a>

#### Freestyle Example: Image

The following examples show how images can be displayed inside the process flow nodes – in this case to represent an employee. Additional information, such as the employee’s profile and contact information, can be shown in a quick view. As the node gets smaller with each zoom level, some information needs to be omitted. On the lowest zoom level, only the image is shown.

![Layout – Freestyle Image \- Level 1](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/process-flow/media_1404bb78e16d3871c5cef12b4d1ee8cdb14b54b31.png?width=750&format=png&optimize=medium)

*Layout – Freestyle Image \- Level 1*

![Layout – Freestyle Image \- Level 2](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/process-flow/media_1b32a827d04bb36164125019080e2bb6109fa4bd8.png?width=750&format=png&optimize=medium)

*Layout – Freestyle Image \- Level 2*

![Layout – Freestyle Image \- Level 3](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/process-flow/media_1931163d2f1f5f93bb9b05154564c660ab25ee6ee.png?width=750&format=png&optimize=medium)

*Layout – Freestyle Image \- Level 3*

![LLayout – Freestyle Image \- Level 4](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/process-flow/media_1e074ef0468f6e46a134441a92e2afca95342e340.png?width=750&format=png&optimize=medium)

*LLayout – Freestyle Image \- Level 4*

<a id="usage-components"></a>

## Components

The process flow control consists of the process flow header and the flow map.

For better usability, it is highly recommended to add a toolbar with zooming controls ( :icon-zoom-in :icon-zoom-out).

A full-screen switch is optional and can also be put in the toolbar ( :icon-full-screen).

<a id="usage-behavior-and-interaction"></a>

## Behavior and Interaction

<a id="usage-navigation-and-zoom"></a>

### Navigation and Zoom

User can move the whole flow with the left mouse button held down, just like they would move a street map in a browser.

To zoom in or out, the user can use the mouse wheel or, if implemented, click the respective buttons on the bar on top of the flow line. The zoom is semantic: detailed information is added or removed depending on the zoom level.

If the process flow is wider than the available space, a chevron (*\<* or *\>*) appears on the side where the flow extends beyond the visible area. A number also indicates how many process steps lie outside, such as *\< 2* or *5 \>*.

Level 1

Larger elements provide the most space for\
textual information. However, fewer elements\
fit on the screen.

![Zoom in (node)](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/process-flow/media_105949d7a28455298632dbf04a370bde8d5ea0bb4.png?width=750&format=png&optimize=medium)

*Zoom in (node)*

![Zoom in (process flow)](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/process-flow/media_12e3aa90c9fa03944262945ddefa645271eb4c27f.png?width=750&format=png&optimize=medium)

*Zoom in (process flow)*

Level 2 (automatic preset for screens wider than 1024 px)

The standard size provides the best combination\
of content information and overview.

![Zoom in – Standard size](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/process-flow/media_172fdf2db006f10390f533e73c63e64c5a3c8af3e.png?width=750&format=png&optimize=medium)

*Zoom in – Standard size*

![Zoom in – Standard size](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/process-flow/media_1d66ad2c542adb743fde3d910bb984cbd4356ff5f.png?width=750&format=png&optimize=medium)

*Zoom in – Standard size*

Level 3 (automatic preset for screen widths from 600 px to 1023 px)

Elements are reduced to header and status\
information to provide a better overview for\
large flows.

![Zoom in – Elements are reduced to a header and status information](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/process-flow/media_1979f0a68f008758f209151fa290e83c1a2b3ca0d.png?width=750&format=png&optimize=medium)

*Zoom in – Elements are reduced to a header and status information*

![Zoom in – Elements are reduced to a header and status information](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/process-flow/media_146b8bdef1b7a59d0c2f9f8fedef6cf703de868e6.png?width=750&format=png&optimize=medium)

*Zoom in – Elements are reduced to a header and status information*

Level 4 (automatic preset for screens below 600 px width)

The smallest zoom level provides a maximum\
overview of the flow while the information about\
each element is reduced to a status icon.

![Zoom in – Element is reduced to a status icon](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/process-flow/media_102676101f47c58beaf881c0bd7f662cf5dc8bc8d.png?width=750&format=png&optimize=medium)

*Zoom in – Element is reduced to a status icon*

![Zoom in – Elements are reduced to a status icon](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/process-flow/media_1948d593f0c324135f408a697ba5afce177b49d8d.png?width=750&format=png&optimize=medium)

*Zoom in – Elements are reduced to a status icon*

When a node is clicked, applications should provide a [popover](https://www.sap.com/design-system/fiori-design-web/ui-elements/chart-vizframe/pop-over) with additional details about this element. It should give users a deeper insight into the status or, in the event of an issue, a way to solve the problem. From the quick overview, users should be able to navigate to the element’s fact sheet.

If no additional information needs to be displayed, an [action sheet](action-sheet.md#page-top) can be triggered instead of the popover to allow users to perform actions on the item.

<a id="usage-labels-on-connections"></a>

### Labels on Connections

Some use cases focus on the connections between the nodes as much as on the nodes themselves. For these cases, we provide labels that can be displayed on each connection which, in turn, provide the user with the necessary information.

If multiple paths overlap, applications need to aggregate the respective labels and show the ‘worst’ status.

![Labels](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/process-flow/media_1f5f36d0932ed93775d9dd55d5edcb7e518f0b6d6.png?width=750&format=png&optimize=medium)

*Labels*

![Process flow – Labels (1)](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/process-flow/media_15d12e9bf194b1459ce2df32275a97c76647c1ff6.png?width=750&format=png&optimize=medium)

*Process flow – Labels (1)*

When the user clicks an aggregated label, app developers need to provide a popover showing a list of connection paths for the user to select from.

![Process flow – Labels (2)](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/process-flow/media_1eee55d4a57bb9684b3758d9096ae2e6f86d0813d.png?width=750&format=png&optimize=medium)

*Process flow – Labels (2)*

In the popover, the user should now be able to browse through the paths, while the process flow is updated accordingly.

![Process flow – Labels (3)](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/process-flow/media_1371d734881649b4cf55e007b54289a2cb8672f06.png?width=750&format=png&optimize=medium)

*Process flow – Labels (3)*

To give the user more information, a *Details* button needs to be shown in the footer.

The details must be shown in the same popover, and a back button must be offered that allows the user to return to the path overview.

The footer of the details overview can contain up to two actions.

![Labels \- Process flow](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/process-flow/media_19ee104f282d160fa9aa76bdc6e014173d5db84ec.png?width=750&format=png&optimize=medium)

*Labels \- Process flow*

<a id="usage-highlighted-path"></a>

### Highlighted Path

The “highlighted path” feature allows users to focus on specific nodes and their path through the process flow, for example by highlighting a search or filter result.

**Example:** A user searches for a specific item inside an order. The nodes containing or exclusively representing this item are highlighted, while the rest of the flow is dimmed.

**Attention:** Do **not** combine a highlighted path with a selected path. When you set one path type, make sure that the other is deactivated.

![Highlight path](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/process-flow/media_11bca9d7c27687cee86318484496ea2df1d63194c.png?width=750&format=png&optimize=medium)

*Highlight path*

<a id="usage-business-focus"></a>

### Business Focus

The business focus is a rarely used feature. It allows applications to put a visual focus on a node that is separate from (and not to be confused with) the selection or keyboard focus.

If, for example, the process flow is used next to another control (such as the timeline), the business focus can be used to highlight a node that corresponds to a selection in the other control:

1. The timeline shows an automated post “There is an invoicing problem with Item 0815 from Order 4711.”
2. The user clicks the post (not onto a specific link).
3. The respective node in the lane *Invoice* is highlighted.

If you use the business focus, make sure that only one node is selected at a time.

![Business focus](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/process-flow/media_1cfa90523ddd8da9c673e2526060a7bd6b7ae87fa.png?width=750&format=png&optimize=medium)

*Business focus*

<a id="usage-editing"></a>

### Editing

If users can edit a node’s content, offer an *Edit* button. Place the button on whatever is triggered when the user clicks a node ([action sheet](action-sheet.md#page-top), [popover](popover.md#page-top), [quick view](quickview.md#page-top)). The editing itself can be handled in a small dialog. The information structure depends on the controls used inside the node. Usually, a form and/or text areas will cover most use cases.

<a id="usage-styles"></a>

## Styles

Two visualizations are available for the nodes inside the flow: a specific visualization for documents, and one for general objects (basically everything except documents). App teams can use the *FoldedCorners* property to choose the type of objects that the process flow represents.

*FoldedCorners* \= *true*: This style gives the node a “dog ear”, which makes it very recognizable as a document.

*FoldedCorners* \= *false* (default): This setting has no specific visual style and is therefore suitable for all object types.

The property affects **the entire flow**; in other words, it cannot be applied solely to individual nodes. Therefore, it should only be set to *true* if all the nodes represent documents (or document-like objects). If some or all of the elements are better visualized with the general style, *FoldedCorners* should be set to *false*.

![Styles – FoldedCorners – True](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/process-flow/media_1ead5456bf866999d8c84dba28765e5c7ba9e8f75.png?width=750&format=png&optimize=medium)

*Styles – FoldedCorners – True*

![Styles – FoldedCorners – False](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/process-flow/media_11f51ef1a979b17bcccb5593938736036ec0fc53b.png?width=750&format=png&optimize=medium)

*Styles – FoldedCorners – False*

<a id="usage-aggregation"></a>

### Aggregation

Some flows can be arranged more clearly by using aggregation. Nodes that belong to the same lane (column) can be displayed as a stack by setting the property *Type* to *Aggregated*. This means that nodes that would usually be displayed one below the other are shown as a stack of nodes.

The interaction for these stacks is identical to the regular nodes: the control provides a single click event that app developers can use to show a popover with more detailed information.

The description on these stacks should be helpful to users, for example, by telling them how many nodes are in the stack. Aggregated amounts can also be shown.\
Use the following format to describe the stack and the number of nodes it contains: \<Object Type\> (\<Counter\>). For example, *Invoices (8)* or *Sales Orders (42)*.

The statuses in the stacks can be heterogeneous. However, it is imperative to **show the ‘worst’ status(es) at the top** so that users know whether they have to take action.

In the upper example on the right-hand side, the nodes under *Delivery* and *Invoice* are shown as stacks instead of individual nodes.\
The lower example on the right shows the same stacks when zoomed out (level 4).

![Aggregation](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/process-flow/media_10b2af5de337dc8a6945d8c70f7eb886e2d834bf2.png?width=750&format=png&optimize=medium)

*Aggregation*

![Aggregation (zoom)](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/process-flow/media_166b80b4c4657b54e9c3234c15570f2c2c310d304.png?width=750&format=png&optimize=medium)

*Aggregation (zoom)*

<a id="usage-guidelines"></a>

## Guidelines

The process flow header is **not** a substitution for the [icon tab bar](icontabbar.md#page-top). For more details, see the *Usage* section at the top of this article.

Keep the amount of information inside each node to a minimum. Reveal more information via a popover.

Although technically possible, the node titles should not be turned into links. The *IsTitleClickable* property should be left in its default state (“false”). Titles that the user can click may lead to usability issues. Handle every action or interaction via a popover and/or navigation to a subsequent page.

<a id="usage-ui-texts"></a>

### UI Texts

Use a noun to describe the process phase.\
Example: *Accounting*

If the process and a business object have the same name, add *Processing* to the process name.\
Example: *Order Processing* (in this case, “*Order*” is used for the business object)

<a id="usage-resources"></a>

## Resources

Want to dive deeper? Follow the links below to find out more about related controls, the SAPUI5 implementation, and the visual design.

<a id="usage-elements-and-controls"></a>

#### Elements and Controls

- [Filter Bar](filter-bar.md#page-top) (guidelines)

<a id="usage-implementation"></a>

#### Implementation

- [Process Flow](https://ui5.sap.com/#/entity/sap.suite.ui.commons.ProcessFlow) (SAPUI5 samples)

<a id="usage-visual-design"></a>

#### Visual Design

- [Process Flow](https://wiki.one.int.sap/wiki/pages/viewpage.action?pageId=2698914915) (visual design specification)

<!-- SAP Fiori tabs: /design-system/fiori-design-web/v1-154/ui-elements/process-flow/usage -->

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/ui-elements/process-flow": {"": "page-top", "process-flow": "page-top", "sapsuiteuicommonsprocessflow": "page-sapsuiteuicommonsprocessflow", "usage": "tab-usage", "intro": "usage-intro", "use-the-process-flow-if": "usage-use-the-process-flow-if", "do-not-use-the-process-flow-if": "usage-do-not-use-the-process-flow-if", "responsiveness": "usage-responsiveness", "layout": "usage-layout", "default-fixed-layout": "usage-default-fixed-layout", "freestyle-layout": "usage-freestyle-layout", "freestyle-example-text": "usage-freestyle-example-text", "freestyle-example-image": "usage-freestyle-example-image", "components": "usage-components", "behavior-and-interaction": "usage-behavior-and-interaction", "navigation-and-zoom": "usage-navigation-and-zoom", "labels-on-connections": "usage-labels-on-connections", "highlighted-path": "usage-highlighted-path", "business-focus": "usage-business-focus", "editing": "usage-editing", "styles": "usage-styles", "aggregation": "usage-aggregation", "guidelines": "usage-guidelines", "ui-texts": "usage-ui-texts", "resources": "usage-resources", "elements-and-controls": "usage-elements-and-controls", "implementation": "usage-implementation", "visual-design": "usage-visual-design"}, "/design-system/fiori-design-web/v1-154/ui-elements/process-flow/usage": {"": "tab-usage", "intro": "usage-intro", "usage": "usage-usage", "use-the-process-flow-if": "usage-use-the-process-flow-if", "do-not-use-the-process-flow-if": "usage-do-not-use-the-process-flow-if", "responsiveness": "usage-responsiveness", "layout": "usage-layout", "default-fixed-layout": "usage-default-fixed-layout", "freestyle-layout": "usage-freestyle-layout", "freestyle-example-text": "usage-freestyle-example-text", "freestyle-example-image": "usage-freestyle-example-image", "components": "usage-components", "behavior-and-interaction": "usage-behavior-and-interaction", "navigation-and-zoom": "usage-navigation-and-zoom", "labels-on-connections": "usage-labels-on-connections", "highlighted-path": "usage-highlighted-path", "business-focus": "usage-business-focus", "editing": "usage-editing", "styles": "usage-styles", "aggregation": "usage-aggregation", "guidelines": "usage-guidelines", "ui-texts": "usage-ui-texts", "resources": "usage-resources", "elements-and-controls": "usage-elements-and-controls", "implementation": "usage-implementation", "visual-design": "usage-visual-design"}} -->
