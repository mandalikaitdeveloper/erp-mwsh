# Network Graph

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/network-graph)

The network graph displays a large amount of data by highlighting the relationships between individual records.

<a id="page-sapsuiteuicommonsnetworkgraphgraph"></a>

#### sap.suite.ui.commons.networkgraph.Graph

<a id="tab-usage"></a>

[Sumber Usage](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/network-graph/usage)

<a id="usage-intro"></a>

## Intro

The network graph displays a large amount of data by highlighting the relationships between individual records. Records are displayed as nodes, and connectors (lines) show the relationships between them. The vivid display of network nodes can highlight non-trivial data discrepancies that would have been previously overlooked.

![Sample implementation of a network graph](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/network-graph/media_18882555808350a74e3dbcc86d32a9d5901ddd3f0.jpg?width=750&format=jpg&optimize=medium)

*Sample implementation of a network graph*

<a id="usage-usage"></a>

## Usage

<a id="usage-use-the-network-graph-if"></a>

### Use the network graph if:

- You need to display a large amount of data and contextual information. Use cases include material management and supply chains, logistics structures, and value chains.
- You want to display complex nonlinear structures, trees, and generic charts (such as organizational charts).
- You want to give the data a spatial context.

<a id="usage-do-not-use-the-network-graph-if"></a>

### Do not use the network graph if:

- You want to visualize a document flow. Use the [Process Flow](process-flow.md#page-top) control instead.
- You want to enable editing of displayed data. Note that the network graph is available in read-only display mode.
- You need to embed the chart into smaller areas or use it as embedded analytics.

<a id="usage-responsiveness"></a>

## Responsiveness

The network graph is not a responsive control. Only the top bar and popovers are fully responsive. The graph content, including all the groups, nodes and connectors, keeps the same proportions regardless of the screen size. The proportions are changed only with zoom.

![Size S](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/network-graph/media_16b71757ca70b6e706cd976f0387f2b10485b14c0.png?width=750&format=png&optimize=medium)

*Size S*

![Size M](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/network-graph/media_105e14878ebf1f5da4d2c3062a69dab34baa36d3d.png?width=750&format=png&optimize=medium)

*Size M*

![Size L](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/network-graph/media_1c17f5803a5a7fb82bb50305aab982fbdb064b099.jpg?width=750&format=jpg&optimize=medium)

*Size L*

<a id="usage-layout"></a>

## Layout

The network graph is split into a header toolbar that contains all the controls, and the chart.

As an extension to this layout, the control can provide a separate column either on the right or left side of the graph. This column contains a chart map to enable users to navigate to a very large structure more easily. The map displays a smaller version of the graph and the corresponding active area. This column can also be extended by other SAP Fiori controls in order to provide users with enhanced application capabilities.

![Schematic visualization of a network graph](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/network-graph/media_1ce8c965b5f1fd6fa90d538903bf4687b4a0db186.png?width=750&format=png&optimize=medium)

*Schematic visualization of a network graph*

![Extension panel on the right](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/network-graph/media_1d803c98ec2d79a3d162dc121da4be7e63cb743c9.png?width=750&format=png&optimize=medium)

*Extension panel on the right*

![Extension panel on the left](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/network-graph/media_133a4711b3550bbfa49ed23b41716d874a9c63e94.png?width=750&format=png&optimize=medium)

*Extension panel on the left*

<a id="usage-types"></a>

## Types

The network graph comes with three different layout algorithms:

- Generic unordered KLay layout
- Column-based layout displayed as either vertical or horizontal swim lanes
- Force layout

Each of the layouts can be visualized as a directed or undirected chart. A bi-directional mode is also supported.

**Undirected:** Data dependency (parent-child) or data flow is not implemented.

**Directed:** Data dependency is implemented, and different chart orientation can be set. By default, the network graph is oriented left-to-right. Other chart orientations include top-down, center-out, or right-to-left.

![Generic unordered KLay](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/network-graph/media_120eff5713a6d1ea91efb36ad0e0215f440891386.jpg?width=750&format=jpg&optimize=medium)

*Generic unordered KLay*

![Column-based layout \- Vertical](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/network-graph/media_18882555808350a74e3dbcc86d32a9d5901ddd3f0.jpg?width=750&format=jpg&optimize=medium)

*Column-based layout \- Vertical*

![Column-based layout \- Horizontal](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/network-graph/media_175db1a233e6c6dd345893b87bc25461481267c44.jpg?width=750&format=jpg&optimize=medium)

*Column-based layout \- Horizontal*

![Force layout](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/network-graph/media_1c17f5803a5a7fb82bb50305aab982fbdb064b099.jpg?width=750&format=jpg&optimize=medium)

*Force layout*

<a id="usage-components"></a>

## Components

By default, the network graph is split into the header toolbar area and the graph content. Within the graph content, groups, nodes, and connectors are displayed. All of these elements are interactive and display action menus or popovers with additional information.

<a id="usage-header-toolbar"></a>

### Header Toolbar

- **A – Title:** Provides a short, meaningful summary of the chart contents.
- **B – Search Field:** Standard [search component](search.md#page-top) with variant suggestions enabled by default.
- **C – Legend:** Toggles the legend on/off.
- **D – Zoom In:** Zoom in with both mouse wheel or by clicking the icon.
- **E – Current Zoom Level:** Zoom level is expressed as a percentage of the original current chart size.
- **F – Zoom Out:** Zoom out with both mouse wheel or clicking the icon.
- **G – Fit to Viewport:** The network graph automatically applies a zoom level to fit the whole chart into your viewport.
- **I – Fullscreen:** Toggles the full-screen view.

<a id="usage-chart-area"></a>

### Chart Area

<a id="usage-node"></a>

#### Node

A node represents a single record in the underlying dataset comprising multiple field values. You can use two different shapes to represent a node: a rounded rectangle or a circle.

You click a node to select it. A menu is then displayed, which enables you to expand or collapse the connecting chart structure, display a details popover, or a links popover.

<a id="usage-connector"></a>

#### Connector

A connector represents the relationship between two records and can be displayed as a straight line or a line with arrows.

You click a connector or the surrounding area to call up the details popover for that specific connector.

<a id="usage-group"></a>

#### Group

A group is a chart element that represents a collection of nodes. A group is envisioned as a slightly larger box containing 1-n nodes. When a group is collapsed it behaves like a node.

![Overview of groups](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/network-graph/media_1b283ac7887348e1aef5d05186469a5e4a506cb8c.png?width=750&format=png&optimize=medium)

*Overview of groups*

![Network graph toolbar](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/network-graph/media_1f1f82a70e631e0d69fc4651fcebe0373ccf903cc.png?width=750&format=png&optimize=medium)

*Network graph toolbar*

![Overview of nodes](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/network-graph/media_1004ec2311c3f449b266984c9937962cea15a320e.png?width=750&format=png&optimize=medium)

*Overview of nodes*

![Overview of connectors](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/network-graph/media_1f5dbd05863d40a258950c1ed0d2ba80d2d24ed2a.png?width=750&format=png&optimize=medium)

*Overview of connectors*

warning

Following features have not yet been integrated into this version and will come in the next release(s):

- Icons for rounded rectangular nodes
- Semantically colored values with different font-weight
- New visuals for Group statuses
- Starting Node visualization

<a id="usage-behavior-and-interaction"></a>

## Behavior and Interaction

<a id="usage-navigation-and-zoom"></a>

### Navigation and Zoom

A user can navigate around the entire network graph by holding down the left mouse button and dragging the mouse. By dragging the graph, the user changes the active area of the available graph map extension. Clicking or dragging the selected area in the graph map extension changes the focus area of the network graph.

To zoom in or out, the user can use the mouse wheel, pinch open or pinch close on the touch devices, or click the respective buttons on the top bar. Each of these actions changes the number label, located between the zoom in and zoom out icon buttons, and indicates the current zoom level.

*Fit to Viewport* automatically adjusts the zoom level to fit the entire network graph into the user’s viewport.

<a id="usage-component-interaction"></a>

### Component Interaction

Clicking a node displays a menu, which provides the users with the option to collapse the following chart structure, display the details popover, or display the links popover.

Clicking a connector or the area surrounding it calls up the connector’s details popover.

For group interactions, clicking the display details icon button nested in the group heading calls up the group’s details popover (it also contains the list of the nodes included in the group).

<a id="usage-collapsed-structure-indication"></a>

#### Collapsed Structure Indication

In more complex structures, many structures may be hidden within the graph. To indicate collapsed structures, we use a visual indication to represent collapsed structures following the node and collapsed structures within a group.

<a id="usage-partially-expanded-indication"></a>

#### Partially Expanded Indication

In a **directed** graph, *Expand/Collapse* applies only to the subtree directly connected to the selected node. Each node supports a three-state action button for expanding or collapsing:

- Fully expanded
- Partially expanded
- Collapsed

When a user clicks the action button in a fully expanded state, the affected node’s subtree is collapsed, and the action button of that node is indicated as collapsed. All other nodes sharing parts of the subtree with this node and will then be indicated as partially expanded.

When a user clicks the action button in a partially expanded state, the affected node’s subtree is collapsed, and the action button of that node is indicated as collapsed. All other nodes affected by this action are indicated as partially expanded.

When a user clicks the action button in a collapsed state, the affected node’s subtree is expanded and the action button of that node is indicated as expanded.

![Node interaction showing 'More' menu and 'Details' popover](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/network-graph/media_109df7603f5e6545c1b9edc2d37040ecf808149d4.png?width=750&format=png&optimize=medium)

*Node interaction showing 'More' menu and 'Details' popover*

![Visual indication of collapsed structure following the node or group](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/network-graph/media_16677c2e8dc763314ef97303f4156251cdc26673b.png?width=750&format=png&optimize=medium)

*Visual indication of collapsed structure following the node or group*

![Indication of collapsed, expanded, and partially expanded structures](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/network-graph/media_12a1a11607cba20fd88d26f481801a644ff9a8004.png?width=750&format=png&optimize=medium)

*Indication of collapsed, expanded, and partially expanded structures*

<a id="usage-styles"></a>

## Styles

Each node can be visualized with a circle or rounded rectangle shape. These two shapes can be combined inside one graph to provide users with deeper semantic meanings: for example, circular nodes represent customers, whereas rounded rectangles represent suppliers.

Semantic meanings can be assigned to line styles for connectors, and semantic colors can be assigned to both nodes and connectors.

<a id="usage-node-types"></a>

### Node Types

As mentioned above, there are two default node shapes: circle or rounded rectangle. In addition, these node shapes have different label and title (icon) positioning.

If needed, the application owner can also define the number of the allowed lines for a node title.

<a id="usage-connector-types"></a>

### Connector Types

You can give connectors semantic meaning by assigning them semantic colors or different line types. You can also use both semantic colors and different line types to provide connectors with a deeper meaning.

![Connector types and their semantics](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/network-graph/media_18a4812ac8a6cd8abf579afbade49d6ec4db95387.png?width=750&format=png&optimize=medium)

*Connector types and their semantics*

<a id="usage-guidelines"></a>

## Guidelines

In applications, embed the network graph only within components that use the whole canvas area, such as the tab container on the object page. Do not embed the network graph in smaller containers, such as panels, headers, tables, forms, and dialogs.

The network graph is not a substitute for a [Process Flow](process-flow.md#page-top). For more details, see the *Usage* section at the top of this article.

Keep the amount of information inside each node to a minimum. You can reveal more information via the details popover.

<a id="usage-resources"></a>

## Resources

<a id="usage-elements-and-controls-1"></a>

#### Elements and Controls

- [Popover](popover.md#page-top) (Guidelines)
- [Toolbar](toolbar-overview.md#page-top) (Guidelines)

<a id="usage-implementation-1"></a>

#### Implementation

- [Network Graph](https://ui5.sap.com/#/entity/sap.suite.ui.commons.networkgraph.Graph) (SAPUI5 samples)
- [Network Graph](https://ui5.sap.com/#/api/sap.suite.ui.commons.networkgraph.Graph) (SAPUI5 API reference)

<!-- SAP Fiori tabs: /design-system/fiori-design-web/v1-154/ui-elements/network-graph/usage -->

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/ui-elements/network-graph": {"": "page-top", "network-graph": "page-top", "sapsuiteuicommonsnetworkgraphgraph": "page-sapsuiteuicommonsnetworkgraphgraph", "usage": "tab-usage", "intro": "usage-intro", "use-the-network-graph-if": "usage-use-the-network-graph-if", "do-not-use-the-network-graph-if": "usage-do-not-use-the-network-graph-if", "responsiveness": "usage-responsiveness", "layout": "usage-layout", "types": "usage-types", "components": "usage-components", "header-toolbar": "usage-header-toolbar", "chart-area": "usage-chart-area", "node": "usage-node", "connector": "usage-connector", "group": "usage-group", "behavior-and-interaction": "usage-behavior-and-interaction", "navigation-and-zoom": "usage-navigation-and-zoom", "component-interaction": "usage-component-interaction", "collapsed-structure-indication": "usage-collapsed-structure-indication", "partially-expanded-indication": "usage-partially-expanded-indication", "styles": "usage-styles", "node-types": "usage-node-types", "connector-types": "usage-connector-types", "guidelines": "usage-guidelines", "resources": "usage-resources", "elements-and-controls-1": "usage-elements-and-controls-1", "implementation-1": "usage-implementation-1"}, "/design-system/fiori-design-web/v1-154/ui-elements/network-graph/usage": {"": "tab-usage", "intro": "usage-intro", "usage": "usage-usage", "use-the-network-graph-if": "usage-use-the-network-graph-if", "do-not-use-the-network-graph-if": "usage-do-not-use-the-network-graph-if", "responsiveness": "usage-responsiveness", "layout": "usage-layout", "types": "usage-types", "components": "usage-components", "header-toolbar": "usage-header-toolbar", "chart-area": "usage-chart-area", "node": "usage-node", "connector": "usage-connector", "group": "usage-group", "behavior-and-interaction": "usage-behavior-and-interaction", "navigation-and-zoom": "usage-navigation-and-zoom", "component-interaction": "usage-component-interaction", "collapsed-structure-indication": "usage-collapsed-structure-indication", "partially-expanded-indication": "usage-partially-expanded-indication", "styles": "usage-styles", "node-types": "usage-node-types", "connector-types": "usage-connector-types", "guidelines": "usage-guidelines", "resources": "usage-resources", "elements-and-controls-1": "usage-elements-and-controls-1", "implementation-1": "usage-implementation-1"}} -->
