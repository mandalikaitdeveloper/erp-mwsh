# Tab Bar

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/tab-bar-web-component)

The tab bar comprises a series of tabs that each link to a different content area or view.

<a id="page-ui5-tabcontainer"></a>

#### ui5-tabcontainer

## Usage

<a id="tab-usage"></a>

[Sumber Usage](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/tab-bar-web-component/usage)

<a id="usage-intro"></a>

### Intro

The tab bar comprises a series of tabs that each link to a different content area or view. You can use the tab bar to navigate between subpages for an object, as a filter, or to visualize process steps.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/tab-bar-web-component/media_1c2cdf8b858b40dbdf35043a1cefb22346c1291d2.png?width=750&format=png&optimize=medium)

*Tab bar*

<a id="usage-when-to-use"></a>

### When to Use

Do

Use the tab bar:

- To display multiple subpages for a business object on one page.
- To let users switch easily between subpages.
- To visualize clear-cut process steps.
- To offer prominent, one-click visual filters above a set of items.

Don't

Don’t use the tab bar:

- To show only a single tab.

<a id="usage-anatomy"></a>

### Anatomy

<a id="usage-tab-bar"></a>

#### Tab Bar

1. **Main bar:** Contains two types of element:\
   a. **Tab:** The clickable item inside the tab container.\
   b. **Tab separator:** Visual indicator used to separate the tabs.
2. **Overflow menu:** Contains any remaining tabs that can’t be displayed in the available space.
3. **Content area:** Contains the content for the selected tab.

![Anatomy of the tab bar](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/tab-bar-web-component/media_1abcad79ffc9b69c12849bc8e44a5bc7b684c4045.png?width=750&format=png&optimize=medium)

*Anatomy of the tab bar*

<a id="usage-tab"></a>

#### Tab

1. **Icon:** Icon for the tab.
2. **Text:** Text for the tab.
3. **Additional text:** Supplementary text for a tab, such as a count.
4. **Subtabs:** A tab can contain subtabs. For details, see [Hierarchies](tab-bar-web-component.md#usage-hierarchies).

The visual representation of the tab adapts automatically, depending on the elements it contains.

![Anatomy of a tab](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/tab-bar-web-component/media_1ec18e9107e2cd5f3b02f6751635ea27696c45c42.png?width=750&format=png&optimize=medium)

*Anatomy of a tab*

<a id="usage-tab-bar-types"></a>

### Tab Bar Types

You can use different tab bar types, depending on your use case:

- [Text tabs](tab-bar-web-component.md#usage-text-tabs)
- [Icon tabs](tab-bar-web-component.md#usage-icon-tabs)
- [Filter tabs](tab-bar-web-component.md#usage-filter-tabs)
- [Process tabs](tab-bar-web-component.md#usage-process-tabs)
- [Semantic tabs](tab-bar-web-component.md#usage-semantic-tabs)

<a id="usage-text-tabs"></a>

#### Text Tabs

Text tabs allow longer labels, which are not truncated. They can also display a count after the text to indicate number of items on the tab page.

[https://www.sap.com/design-system/live-examples/Tab\_Bar/TabBar\_LE\_TextTabs.html](https://www.sap.com/design-system/live-examples/Tab_Bar/TabBar_LE_TextTabs.html)

*Tab bar with text tabs – live example*

<a id="usage-icon-tabs"></a>

#### Icon Tabs

These round tabs can be populated with any icon. Labels are optional. If you decide to use labels, use them for all tabs. You can use additional text as needed.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/tab-bar-web-component/media_194620005c8b489cf0ae54e59c3d2d7b66991a2b1.png?width=750&format=png&optimize=medium)

*Tab bar with icon tabs*

<a id="usage-filter-tabs"></a>

#### Filter Tabs

When used as a filter, the tab bar can contain a tab for displaying all items (optional), in addition to the individual tabs for each filter attribute. We strongly recommend showing the count as an additional text for every tab.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/tab-bar-web-component/media_1328f95be55f8aa868c6d72e68dee6a175e60048d.png?width=750&format=png&optimize=medium)

*Tab bar with filter tabs*

<a id="usage-process-tabs"></a>

#### Process Tabs

You can also use the tab bar to depict a process. In this case, each tab stands for one step.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/tab-bar-web-component/media_12167b992f3786c3789cde313661c75a7fd1f651d.png?width=750&format=png&optimize=medium)

*Tab bar with process tabs*

<a id="usage-semantic-tabs"></a>

#### Semantic Tabs

For all types of tab bar mentioned above, you can apply semantic colors to the tabs. Semantic tabs help attract the user’s attention and offer additional orientation. The semantic color can be positive, critical, or negative.

guideline

- Only use semantic colors if it is important for users to know that they need to take action (for example, to indicate errors or critical situations requiring action). Otherwise, use the neutral default colors.
- To comply with the 2-senses accessibility principle, display a semantic icon on all semantic tabs. In addition, use a tab text that reflects the semantic meaning.

Examples

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/tab-bar-web-component/media_194e578f996ea9fa3bd87d3c9af1a4b09d9081306.png?width=750&format=png&optimize=medium)

Semantic tabs

<a id="usage-behavior-and-interaction"></a>

### Behavior and Interaction

<a id="usage-selection"></a>

#### Selection

Only one tab can be selected at a time. Selecting a new tab deselects the tab that was displayed previously.

[https://www.sap.com/design-system/live-examples/Tab\_Bar/TabBar\_LE\_Selection.html](https://www.sap.com/design-system/live-examples/Tab_Bar/TabBar_LE_Selection.html)

*Tab selection – live example*

<a id="usage-hierarchies"></a>

#### Hierarchies

The tab bar supports hierarchies, allowing you to group multiple tabs under a main tab. The label of the main tab then serves as the heading for the group. An arrow indicates that a tab has subtabs.

If the **parent tab has its own content**, it is separated into two interactive areas, like a [split button](split-button-web-component.md#page-top):

- Clicking the left area (text) displays the content for the parent tab.
- Clicking the right area (arrow) opens a [menu](menu-web-component.md#page-top) with the subtabs.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/tab-bar-web-component/media_1cfa5d13997624f97d594b81042f132b9f52308fc.png?width=750&format=png&optimize=medium)

*Parent tabs with own content*

If the **parent tab doesn’t have its own content**, it has only one interactive area. Clicking the main tab opens the [menu](menu-web-component.md#page-top) with the available subtabs.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/tab-bar-web-component/media_18d77b50ca129e2af17f6f9e6f30cf10f338e1bd2.png?width=750&format=png&optimize=medium)

*Parent tabs without own content*

<a id="usage-responsive-behavior"></a>

### Responsive Behavior

<a id="usage-overflow"></a>

#### Overflow

If there isn’t enough space to show all the tabs on the main bar, an overflow menu appears automatically, containing all the remaining tabs.

You can set the overflow mode, depending on your use case:

- **End (default)**: The overflow only appears at the end of the tab bar. Use this mode if the order of the tabs isn’t relevant.
- **Start and End**: The overflow menu can appear dynamically either on one or on both sides of the tab bar. Where the overflow appears depends on which tab is activated. Use this mode if the tabs need to stay in the same order.

You can also replace the buttons for the overflow menus with custom buttons.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/tab-bar-web-component/media_17597c34b331118ae7b4c8917b84cafc49e6d7f71.png?width=750&format=png&optimize=medium)

*Overflow mode ‘End’*

![](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/tab-bar-web-component/media_109f719126bd116f5a3949a13e7f8aec11055f8cd.png?width=750&format=png&optimize=medium)

*Overflow mode ‘Start and End’*

<a id="usage-related-links"></a>

### Related Links

<a id="usage-components-1"></a>

##### Components

- [Button](button-web-component.md#page-top)
- [Split Button](split-button-web-component.md#page-top)
- [Segmented Button](segmented-button-web-component.md#page-top)
- [Menu](menu-web-component.md#page-top)

<a id="usage-implementation-1"></a>

##### Implementation

- [Tab Container](https://sap.github.io/ui5-webcomponents/components/TabContainer/)\
  (UI5 Web Components documentation)

## Style

<a id="tab-style"></a>

[Sumber Style](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/tab-bar-web-component/style)

<a id="style-accessing-the-component-in-the-sap-web-ui-kit"></a>

### Accessing the component in the SAP Web UI Kit

The SAP Web UI Kit represents the visual appearance of the component. Design characteristics such as color, metrics and general states can be directly inspected. All the variants of the component can be turned on and off when used in a design file via the property list on the right side of the canvas.

[https://www.figma.com/proto/sJJYBiIu2FVY2MFYmvM1Gx/%CD%8F?page-id\=149%3A8829\&node-id\=149-8830\&viewport\=685%2C462%2C0.39\&t\=H2c7OD8DB4lpbcfo-1\&scaling\=scale-down-width](https://www.figma.com/proto/sJJYBiIu2FVY2MFYmvM1Gx/%CD%8F?page-id=149%3A8829&node-id=149-8830&viewport=685%2C462%2C0.39&t=H2c7OD8DB4lpbcfo-1&scaling=scale-down-width)

<a id="style-related-links"></a>

### Related Links

[Design Language Basics](../foundations/visual/look-feel-and-wording.md#page-top)

Check the Visual Foundations section for design language essentials.

<!-- SAP Fiori tabs: /design-system/fiori-design-web/v1-154/ui-elements/tab-bar-web-component/usage /design-system/fiori-design-web/v1-154/ui-elements/tab-bar-web-component/style -->

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/ui-elements/tab-bar-web-component": {"": "page-top", "tab-bar": "page-top", "ui5-tabcontainer": "page-ui5-tabcontainer", "usage": "tab-usage", "intro": "usage-intro", "when-to-use": "usage-when-to-use", "anatomy": "usage-anatomy", "tab": "usage-tab", "tab-bar-types": "usage-tab-bar-types", "text-tabs": "usage-text-tabs", "icon-tabs": "usage-icon-tabs", "filter-tabs": "usage-filter-tabs", "process-tabs": "usage-process-tabs", "semantic-tabs": "usage-semantic-tabs", "behavior-and-interaction": "usage-behavior-and-interaction", "selection": "usage-selection", "hierarchies": "usage-hierarchies", "responsive-behavior": "usage-responsive-behavior", "overflow": "usage-overflow", "related-links": "usage-related-links", "components-1": "usage-components-1", "implementation-1": "usage-implementation-1", "style": "tab-style", "accessing-the-component-in-the-sap-web-ui-kit": "style-accessing-the-component-in-the-sap-web-ui-kit"}, "/design-system/fiori-design-web/v1-154/ui-elements/tab-bar-web-component/usage": {"": "tab-usage", "intro": "usage-intro", "when-to-use": "usage-when-to-use", "anatomy": "usage-anatomy", "tab-bar": "usage-tab-bar", "tab": "usage-tab", "tab-bar-types": "usage-tab-bar-types", "text-tabs": "usage-text-tabs", "icon-tabs": "usage-icon-tabs", "filter-tabs": "usage-filter-tabs", "process-tabs": "usage-process-tabs", "semantic-tabs": "usage-semantic-tabs", "behavior-and-interaction": "usage-behavior-and-interaction", "selection": "usage-selection", "hierarchies": "usage-hierarchies", "responsive-behavior": "usage-responsive-behavior", "overflow": "usage-overflow", "related-links": "usage-related-links", "components-1": "usage-components-1", "implementation-1": "usage-implementation-1"}, "/design-system/fiori-design-web/v1-154/ui-elements/tab-bar-web-component/style": {"": "tab-style", "accessing-the-component-in-the-sap-web-ui-kit": "style-accessing-the-component-in-the-sap-web-ui-kit", "related-links": "style-related-links"}} -->
