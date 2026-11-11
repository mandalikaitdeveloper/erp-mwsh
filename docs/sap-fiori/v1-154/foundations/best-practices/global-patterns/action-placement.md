# Action Placement

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/global-patterns/action-placement)

<a id="page-intro"></a>

## Intro

Actions trigger functions, such as saving or deleting a business object. They can also trigger navigation to a different screen, where the action can be executed, detailed out, or further reviewed. Actions are displayed as [buttons](../../../ui-elements/button.md#page-top).

Place actions **close to the information** they act upon. For example, actions related to a business object go to the top of the page, next to the title that identifies the object. Actions related to the task workflow go to the bottom of the page and can be carried out after working through the page content.

To make actions easier to organize and find, they are often placed in **toolbars**. Depending on the content affected by the action, different [toolbars](action-placement.md#page-components) are available. Within toolbars, some actions are usually more important than others. By [ordering](action-placement.md#page-action-order-in-header-toolbar) the actions and applying different [styles](action-placement.md#page-style), you can set the right focus.

You can also place actions inline as part of the content. For example, an action can be positioned next to a field within a form, or within a table row.

Actions must be clearly differentiated from pure navigation. Navigation functions are usually located on the left side, such as *Home* or breadcrumbs, whereas actions in toolbars are right-aligned.

<a id="page-components"></a>

## Components

The following toolbars are available:

![Toolbars](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/global-patterns/media_128002c0e7ad9fddbc4088324de29e7aeaa10fc07.png?width=750&format=png&optimize=medium)

*Toolbars*

1. **[Shell-level toolbar](../../../ui-elements/shell-bar.md#page-top):** Contains actions that affect all applications or the entire user environment.
2. **Page-level toolbars:** Contain actions that affect the entire page or that are related to the entity represented by the page, such as a business object, report, or process. Page-level toolbars remain constant and do not depend on selections or interactions within the page. Toolbars at page level are optional. If no actions are available, they are not shown. If toolbars are available, they are always visible and maintain their position when the user scrolls. The following page-level toolbars are available:\
   a) [Header toolbar](action-placement.md#page-header-toolbar)\
   b) [Footer toolbar](action-placement.md#page-footer-toolbar)
3. **[Content-level toolbars](action-placement.md#page-content-level-toolbars)**: Contain local actions that affect the content in a section of the screen, specifically table and chart toolbars.

Actions can also be placed in table rows and next to fields in forms. See [Actions in Table Rows and Forms](action-placement.md).

<a id="page-header-toolbar"></a>

### Header Toolbar

The header toolbar contains global actions that apply to the entity shown on the page. Examples of global actions are *Edit* or *Delete*. The header toolbar can also include global actions that relate to the page as an interface element. These can include actions for switching a page view, maximizing or minimizing the page, bookmarking the page, or leaving a comment.

The actions in the header toolbar must always be visible, independent of the scrolling position on the screen (“sticky” behavior). If there is not enough space to show all actions, they are successively moved to an [overflow menu](../../../ui-elements/toolbar-overview.md#usage-overflow-generic), depending on their priority.

\<div\> \<div\> \<h4 id\="design-rationale"\>Design Rationale\</h4\> \</div\> \</div\> \<div\> \<div\>Placing the header toolbar in line with the title establishes a clear connection between the entity represented in the page and the action relating to that entity. Positioning actions next to the title indicates that they are both on the same hierarchy level. This also supports the overall SAP Fiori design paradigm of showing content on the left side of the screen and actions on the right.\</div\> \</div\>

![Header toolbar](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/global-patterns/media_11d1e6b31c94c0d4c6542e14fc3b26fb9055ca990.png?width=750&format=png&optimize=medium)

*Header toolbar*

<a id="page-guidelines-for-the-header-toolbar"></a>

#### Guidelines for the Header Toolbar

guideline

- Right-align actions.
- Group actions with a common purpose and arrange these [action groups](https://www.sap.com/design-system/fiori-design-web/v1-145/foundations/best-practices/global-patterns/action-placement#action-groups) in the following order, from left to right:\
  1\. Business actions (such as *Edit*, *Delete*)\
  2\. Manage content (such as *Filter*)\
  3\. Manage layout (such as full screen switch)\
  4\. Generic actions (such as *Share*)\
  Arrange actions within a group according to their importance, from left to right.
- Emphasize the most important action ([primary action](https://www.sap.com/design-system/fiori-design-web/v1-145/foundations/best-practices/global-patterns/action-placement#primary)). Show only one primary action for the entire page (across both header and footer toolbars). Place the primary action on the very left, even if the action belongs to a group further to the right. If both header and footer toolbars are available, the footer is usually more in focus than the header and shows the primary action.
- In general, always place workflow actions (such as *Save* or *Post*) in the [footer toolbar](https://www.sap.com/design-system/fiori-design-web/v1-145/foundations/best-practices/global-patterns/action-placement#footer-toolbar). Do **not** place them in header toolbar. Only place workflow actions in the header in exceptional cases, and only if very few actions are needed. In this case, place them first.

<a id="page-header-toolbar--example"></a>

#### Header Toolbar – Example

![Header toolbar in an object page](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/global-patterns/media_1a2086e711859784411b6d7512aa1d747ddb48d64.png?width=750&format=png&optimize=medium)

*Header toolbar in an object page*

<a id="page-header-toolbar--examples-of-action-placement"></a>

#### Header Toolbar – Examples of Action Placement

![Examples of header toolbar actions](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/global-patterns/media_11ad257e7ca39155a4764c9b9b4c3819467794cf0.png?width=750&format=png&optimize=medium)

*Examples of header toolbar actions*

<a id="page-footer-toolbar"></a>

### Footer Toolbar

The footer toolbar contains actions related to the user’s task workflow. These actions represent steps in a process. This can be something the user wants to accomplish (such as *Save* a form), or actions to finalize a business process (such as *Post* a goods receipt or *Accept*/*Decline* a leave request).

The footer toolbar can also include alternative paths (such as *Return* goods) and actions that allow the user to back out of the workflow without saving (such as *Cancel*).

We call these actions “workflow actions” or “finalizing actions”.

<a id="page-design-rationale"></a>

#### Design Rationale

Placing the footer toolbar at the end of the page supports the logical interaction flow. The user first reviews the contents or fills in the information required, and then finalizes processing for the screen. Locating the actions within the footer toolbar to the right of the page ensures that all actions are clearly separated from the content and can be found by scanning the right-hand side of the page.

![Footer toolbar](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/global-patterns/media_1c5ed7e8f2e55de087d167ed7020bc9228871a4ef.png?width=750&format=png&optimize=medium)

*Footer toolbar*

<a id="page-guidelines-for-the-footer-toolbar"></a>

#### Guidelines for the Footer Toolbar

guideline

- Right-align actions.
- Place actions in the following order, from left to right:\
  1\. Forward path (such as *Post*). You can also use semantic actions to express positive and negative alternatives (such as *Accept* and *Reject*).\
  2\. Alternative path (optional). These actions appear as secondary actions.\
  3\. Negative path. These are actions that navigate away from the current page without triggering any changes (such as *Cancel* or *Close*).
- Emphasize the most important action ([primary action](action-placement.md)). In the footer toolbar, this is usually the forward path action. Show only one primary action for the entire page (across both header and footer toolbars). If both toolbars are available, the footer is usually more in focus than the header and shows the primary action.

<a id="page-footer-toolbar--examples-of-action-placement"></a>

#### Footer Toolbar – Examples of Action Placement

![Examples of actions in the footer toolbar (including primary, secondary and negative path actions)](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/global-patterns/media_13ce321e496672af7b10e4c30a407d2460b03d5a6.png?width=750&format=png&optimize=medium)

Examples of actions in the footer toolbar (including primary, secondary and negative path actions)

<a id="page-content-level-toolbars"></a>

### Content-Level Toolbars

Content toolbars contain actions related to a specific section of the screen. They are used in tables and charts.

<a id="page-table-toolbar"></a>

#### Table Toolbar

Use the table toolbar for local actions, such as:

- Adding a new item to a table
- Editing or deleting selected items in a table
- Switching the table to edit mode
- Controlling the table settings, such as filtering or sorting

For more information, see [Table Toolbar](../../../ui-elements/table-bar.md#page-top).

<a id="page-chart-toolbar"></a>

#### Chart Toolbar

Use the chart toolbar for local actions such as:

- Switching the chart perspective
- Switching between chart and table views, or between different chart types
- Standard actions such as legend toggle, the personalization menu, and full screen mode
- App-specific business actions

For more information and examples, see [Chart Toolbar](../../../ui-elements/chart-toolbar.md#usage-components).

![Actions in a table toolbar](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/global-patterns/media_150b34ee624cffb24687db128e5b2f3cec34526ce.png?width=750&format=png&optimize=medium)

*Actions in a table toolbar*

<a id="page-actions-in-forms-and-table-rows"></a>

### Actions in Forms and Table Rows

Actions can also be placed inline as part of the content, either next to a field within a form or within a table row.

<a id="page-actions-in-forms"></a>

#### Actions in Forms

If an action affects a single field within a form, place the action next to the field.

<a id="page-actions-in-table-rows"></a>

#### Actions in Table Rows

If an action affects only a single line or single field of a table, place the action in the table row.

Some row actions can be set using **table properties.** These actions include:

- Navigating to a detailed view of an item
- Deleting an item
- Editing an item

All the above actions are shown as icons, and are positioned on the right-hand side of the table.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/global-patterns/media_1f51c69c676442a08044641d55e0d8ffa154820a8.png?width=750&format=png&optimize=medium)

*Table row with navigation and 'Delete' actions*

If you want to add your own **freely defined actions**, apply the following guidelines:

- Only place an action in the table row if there is a substantial use case.
- Offer only one action per row (the most important).
- Place the action close to the data it affects.

For more information about actions in table rows, see:

- [Responsive Table – Actions](../../../ui-elements/responsive-table.md#usage-actions)
- [Grid Table](../../../ui-elements/grid-table.md)
- [Tree Table](../../../ui-elements/tree-table.md#usage-line-item)
- [Analytical Table](../../../ui-elements/analytical-table-alv.md)

![Table row with freely-defined action](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/global-patterns/media_1d4c79d62fb925b2388182e19b2d4e7697dcd13ed.png?width=750&format=png&optimize=medium)

*Table row with freely-defined action*

<a id="page-action-types"></a>

## Action Types

Actions can be classified by their importance in a given business context. To reflect the importance, the visual styles differ.

<a id="page-page-level-toolbars"></a>

### Page-Level Toolbars

The following action types are defined for header and footer toolbars:

\<p\>\<div\> \<div\>\<strong\>Type\</strong\>\</div\> \<div\>\<strong\>What you need to know\</strong\>\</div\> \<div\>\<strong\>Examples\</strong\>\</div\> \<div\>\<strong\>Style\</strong\>\</div\> \</div\> \<div\> \<div\>Primary\</div\> \<div\> \<ul\> \<li\>Most important action\</li\> \<li\>Needs to stand out on the page\</li\> \<li\>Needed to move the workflow forward\</li\> \</ul\> \</div\> \<div\>\<em\>Edit\</em\>\<br\>\<em\>Save\</em\>\<br\>\<em\>Submit\</em\>\</div\> \<div\> \<picture\> \<source type\="image/webp" srcset\="/content/dam/sapcom/design-system/fiori-design-web/v1-136/foundations/best-practices/global-patterns/media1\_17a5cd51d805b6686556b8569c86fedc48571a559.png?width\=2000\&format\=webply\&optimize\=medium" media\="(min-width: 600px)"\> \<source type\="image/webp" srcset\="./media\_17a5cd51d805b6686556b8569c86fedc48571a559.png?width\=750\&format\=webply\&optimize\=medium"\> \<source type\="image/png" srcset\="./media\_17a5cd51d805b6686556b8569c86fedc48571a559.png?width\=2000\&format\=png\&optimize\=medium" media\="(min-width: 600px)"\> \<img loading\="lazy" alt\="" src\="\<a href\="https://www.sap.com/design-system/fiori-design-web/v1-136/foundations/best-practices/global-patterns/media%5C\_17a5cd51d805b6686556b8569c86fedc48571a559.png?width\=750%5C\&format\=png%5C\&optimize\=medium"\>https://www.sap.com/design-system/fiori-design-web/v1-136/foundations/best-practices/global-patterns/media\_17a5cd51d805b6686556b8569c86fedc48571a559.png?width\=750\&format\=png\&optimize\=medium\</a\>" width\="257" height\="68"\> \</picture\> \</div\> \</div\> \<div\> \<div\>Semantic\</div\> \<div\> \<ul\> \<li\>Alternative to a primary action\</li\> \<li\>Usually come in pairs with a positive and a negative value\</li\> \<li\>Exception: If a single primary action has a strong semantic meaning (such as \<em\>Delete\</em\>), this might be emphasized using the semantic action.\</li\> \</ul\> \</div\> \<div\> \<p\>\<em\>Approve\</em\> and \<em\>Reject\</em\>\</p\> \<p\>\<em\>Accept\</em\> and \<em\>Decline\</em\>\</p\> \</div\> \<div\> \<p\> \<picture\> \<source type\="image/webp" srcset\="/content/dam/sapcom/design-system/fiori-design-web/v1-136/foundations/best-practices/global-patterns/media1\_1bf3d0a6bb366c2e1a3f219e0531ed674a378d737.png?width\=2000\&format\=webply\&optimize\=medium" media\="(min-width: 600px)"\> \<source type\="image/webp" srcset\="./media\_1bf3d0a6bb366c2e1a3f219e0531ed674a378d737.png?width\=750\&format\=webply\&optimize\=medium"\> \<source type\="image/png" srcset\="./media\_1bf3d0a6bb366c2e1a3f219e0531ed674a378d737.png?width\=2000\&format\=png\&optimize\=medium" media\="(min-width: 600px)"\> \<img loading\="lazy" alt\="Picture" src\="\<a href\="https://www.sap.com/design-system/fiori-design-web/v1-136/foundations/best-practices/global-patterns/media%5C\_1bf3d0a6bb366c2e1a3f219e0531ed674a378d737.png?width\=750%5C\&format\=png%5C\&optimize\=medium"\>https://www.sap.com/design-system/fiori-design-web/v1-136/foundations/best-practices/global-patterns/media\_1bf3d0a6bb366c2e1a3f219e0531ed674a378d737.png?width\=750\&format\=png\&optimize\=medium\</a\>" width\="203" height\="79"\> \</picture\> \</p\>\</div\> \</div\> \<div\> \<div\>Secondary\</div\> \<div\> \<ul\> \<li\>All actions that are not primary or negative path actions\</li\> \<li\>Do not stand out on the page\</li\> \<li\>Might be collapsed in menus\</li\> \</ul\> \</div\> \<div\>\<em\>Copy\</em\>\</div\> \<div\> \<picture\> \<source type\="image/webp" srcset\="/content/dam/sapcom/design-system/fiori-design-web/v1-136/foundations/best-practices/global-patterns/media1\_11401ba21a9db9b3478889db940ba57da8d667653.png?width\=2000\&format\=webply\&optimize\=medium" media\="(min-width: 600px)"\> \<source type\="image/webp" srcset\="./media\_11401ba21a9db9b3478889db940ba57da8d667653.png?width\=750\&format\=webply\&optimize\=medium"\> \<source type\="image/png" srcset\="./media\_11401ba21a9db9b3478889db940ba57da8d667653.png?width\=2000\&format\=png\&optimize\=medium" media\="(min-width: 600px)"\> \<img loading\="lazy" alt\="Picture" src\="\<a href\="https://www.sap.com/design-system/fiori-design-web/v1-136/foundations/best-practices/global-patterns/media%5C\_11401ba21a9db9b3478889db940ba57da8d667653.png?width\=750%5C\&format\=png%5C\&optimize\=medium"\>https://www.sap.com/design-system/fiori-design-web/v1-136/foundations/best-practices/global-patterns/media\_11401ba21a9db9b3478889db940ba57da8d667653.png?width\=750\&format\=png\&optimize\=medium\</a\>" width\="188" height\="68"\> \</picture\> \</div\> \</div\> \<div\> \<div\>Negative Path\</div\> \<div\> \<ul\> \<li\>Navigates away from the current page without executing an action\</li\> \<li\>Usually one negative path action only\</li\> \</ul\> \</div\> \<div\> \<p\>\<em\>Cancel\</em\>\</p\> \<p\>\<em\>Close\</em\> (for modal dialogs)\</p\> \</div\> \<div\> \<picture\> \<source type\="image/webp" srcset\="/content/dam/sapcom/design-system/fiori-design-web/v1-136/foundations/best-practices/global-patterns/media1\_1dab4b33d126bca67d651c1ebefbcf7beaa57d3f1.png?width\=2000\&format\=webply\&optimize\=medium" media\="(min-width: 600px)"\> \<source type\="image/webp" srcset\="./media\_1dab4b33d126bca67d651c1ebefbcf7beaa57d3f1.png?width\=750\&format\=webply\&optimize\=medium"\> \<source type\="image/png" srcset\="./media\_1dab4b33d126bca67d651c1ebefbcf7beaa57d3f1.png?width\=2000\&format\=png\&optimize\=medium" media\="(min-width: 600px)"\> \<img loading\="lazy" alt\="Picture" src\="\<a href\="https://www.sap.com/design-system/fiori-design-web/v1-136/foundations/best-practices/global-patterns/media%5C\_1dab4b33d126bca67d651c1ebefbcf7beaa57d3f1.png?width\=750%5C\&format\=png%5C\&optimize\=medium"\>https://www.sap.com/design-system/fiori-design-web/v1-136/foundations/best-practices/global-patterns/media\_1dab4b33d126bca67d651c1ebefbcf7beaa57d3f1.png?width\=750\&format\=png\&optimize\=medium\</a\>" width\="207" height\="38"\> \</picture\> \</div\> \</div\>\</p\>

Note that the example actions above don’t automatically belong to a specific type. The use case and context of the page determines whether an action is most important or less important to the user.

See also: [Button – Header and Footer Toolbars](../../../ui-elements/button.md)

<a id="page-content-level-toolbars-1"></a>

### Content-Level Toolbars

The following action types are defined for content toolbars:

\&#x3C;p\&#x3E;\&#x3C;div\&#x3E; \&#x3C;div\&#x3E;\&#x3C;strong\&#x3E;Type\&#x3C;/strong\&#x3E;\&#x3C;/div\&#x3E; \&#x3C;div\&#x3E;\&#x3C;strong\&#x3E;What you need to know\&#x3C;/strong\&#x3E;\&#x3C;/div\&#x3E; \&#x3C;div\&#x3E;\&#x3C;strong\&#x3E;Examples\&#x3C;/strong\&#x3E;\&#x3C;/div\&#x3E; \&#x3C;div\&#x3E;\&#x3C;strong\&#x3E;Style\&#x3C;/strong\&#x3E;\&#x3C;/div\&#x3E; \&#x3C;/div\&#x3E; \&#x3C;div\&#x3E; \&#x3C;div\&#x3E;Primary\&#x3C;/div\&#x3E; \&#x3C;div\&#x3E; \&#x3C;ul\&#x3E; \&#x3C;li\&#x3E;Most important action\&#x3C;/li\&#x3E; \&#x3C;li\&#x3E;\&#x3C;strong\&#x3E;Caution\&#x3C;/strong\&#x3E;: Usually, the primary action is positioned in the header or footer toolbar.\&#x3C;/li\&#x3E; \&#x3C;li\&#x3E;If a page already has a primary action in the header or footer toolbar, but you\&#x3C;br\&#x3E;also need to highlight the most important action in a content toolbar, use the ghost styling for this action.\&#x3C;/li\&#x3E; \&#x3C;/ul\&#x3E; \&#x3C;/div\&#x3E; \&#x3C;div\&#x3E;\&#x3C;em\&#x3E;Edit\&#x3C;/em\&#x3E;\&#x3C;/div\&#x3E; \&#x3C;div\&#x3E; \&#x3C;picture\&#x3E; \&#x3C;source type\=\&#x22;image/webp\&#x22; srcset\=\&#x22;/content/dam/sapcom/design-system/fiori-design-web/v1-136/foundations/best-practices/global-patterns/media1\_17a5cd51d805b6686556b8569c86fedc48571a559.png?width\=2000\&#x26;format\=webply\&#x26;optimize\=medium\&#x22; media\=\&#x22;(min-width: 600px)\&#x22;\&#x3E; \&#x3C;source type\=\&#x22;image/webp\&#x22; srcset\=\&#x22;./media\_17a5cd51d805b6686556b8569c86fedc48571a559.png?width\=750\&#x26;format\=webply\&#x26;optimize\=medium\&#x22;\&#x3E; \&#x3C;source type\=\&#x22;image/png\&#x22; srcset\=\&#x22;./media\_17a5cd51d805b6686556b8569c86fedc48571a559.png?width\=2000\&#x26;format\=png\&#x26;optimize\=medium\&#x22; media\=\&#x22;(min-width: 600px)\&#x22;\&#x3E; \&#x3C;img loading\=\&#x22;lazy\&#x22; alt\=\&#x22;\&#x22; src\=\&#x22;\&#x3C;a href\=\&#x22;https://www.sap.com/design-system/fiori-design-web/v1-136/foundations/best-practices/global-patterns/media%5C\_17a5cd51d805b6686556b8569c86fedc48571a559.png?width\=750%5C\&#x26;format\=png%5C\&#x26;optimize\=medium\&#x22;\&#x3E;https://www.sap.com/design-system/fiori-design-web/v1-136/foundations/best-practices/global-patterns/media\_17a5cd51d805b6686556b8569c86fedc48571a559.png?width\=750\&#x26;format\=png\&#x26;optimize\=medium\&#x3C;/a\&#x3E;\&#x22; width\=\&#x22;257\&#x22; height\=\&#x22;68\&#x22;\&#x3E; \&#x3C;/picture\&#x3E; \&#x3C;/div\&#x3E; \&#x3C;/div\&#x3E; \&#x3C;div\&#x3E; \&#x3C;div\&#x3E;Secondary\&#x3C;/div\&#x3E; \&#x3C;div\&#x3E; \&#x3C;ul\&#x3E; \&#x3C;li\&#x3E;All other actions\&#x3C;/li\&#x3E; \&#x3C;li\&#x3E;Might be collapsed in menus\&#x3C;/li\&#x3E; \&#x3C;/ul\&#x3E; \&#x3C;/div\&#x3E; \&#x3C;div\&#x3E;\&#x3C;em\&#x3E;Copy\&#x3C;/em\&#x3E;\&#x3C;/div\&#x3E; \&#x3C;div\&#x3E; \&#x3C;picture\&#x3E; \&#x3C;source type\=\&#x22;image/webp\&#x22; srcset\=\&#x22;/content/dam/sapcom/design-system/fiori-design-web/v1-136/foundations/best-practices/global-patterns/media1\_1dab4b33d126bca67d651c1ebefbcf7beaa57d3f1.png?width\=2000\&#x26;format\=webply\&#x26;optimize\=medium\&#x22; media\=\&#x22;(min-width: 600px)\&#x22;\&#x3E; \&#x3C;source type\=\&#x22;image/webp\&#x22; srcset\=\&#x22;./media\_1dab4b33d126bca67d651c1ebefbcf7beaa57d3f1.png?width\=750\&#x26;format\=webply\&#x26;optimize\=medium\&#x22;\&#x3E; \&#x3C;source type\=\&#x22;image/png\&#x22; srcset\=\&#x22;./media\_1dab4b33d126bca67d651c1ebefbcf7beaa57d3f1.png?width\=2000\&#x26;format\=png\&#x26;optimize\=medium\&#x22; media\=\&#x22;(min-width: 600px)\&#x22;\&#x3E; \&#x3C;img loading\=\&#x22;lazy\&#x22; alt\=\&#x22;\&#x22; src\=\&#x22;\&#x3C;a href\=\&#x22;https://www.sap.com/design-system/fiori-design-web/v1-136/foundations/best-practices/global-patterns/media%5C\_1dab4b33d126bca67d651c1ebefbcf7beaa57d3f1.png?width\=750%5C\&#x26;format\=png%5C\&#x26;optimize\=medium\&#x22;\&#x3E;https://www.sap.com/design-system/fiori-design-web/v1-136/foundations/best-practices/global-patterns/media\_1dab4b33d126bca67d651c1ebefbcf7beaa57d3f1.png?width\=750\&#x26;format\=png\&#x26;optimize\=medium\&#x3C;/a\&#x3E;\&#x22; width\=\&#x22;207\&#x22; height\=\&#x22;38\&#x22;\&#x3E; \&#x3C;/picture\&#x3E; \&#x3C;/div\&#x3E; \&#x3C;/div\&#x3E; \&#x3C;div\&#x3E; \&#x3C;div\&#x3E;Negative Path\&#x3C;/div\&#x3E; \&#x3C;div\&#x3E; \&#x3C;ul\&#x3E; \&#x3C;li\&#x3E;Used in edit mode\&#x3C;/li\&#x3E; \&#x3C;li\&#x3E;Usually one negative path action only\&#x3C;/li\&#x3E; \&#x3C;/ul\&#x3E; \&#x3C;/div\&#x3E; \&#x3C;div\&#x3E;\&#x3C;em\&#x3E;Cancel\&#x3C;/em\&#x3E;\&#x3C;/div\&#x3E; \&#x3C;div\&#x3E; \&#x3C;picture\&#x3E; \&#x3C;source type\=\&#x22;image/webp\&#x22; srcset\=\&#x22;./media\_1dab4b33d126bca67d651c1ebefbcf7beaa57d3f1.png?width\=2000\&#x26;format\=webply\&#x26;optimize\=medium\&#x22; media\=\&#x22;(min-width: 600px)\&#x22;\&#x3E; \&#x3C;source type\=\&#x22;image/webp\&#x22; srcset\=\&#x22;./media\_1dab4b33d126bca67d651c1ebefbcf7beaa57d3f1.png?width\=750\&#x26;format\=webply\&#x26;optimize\=medium\&#x22;\&#x3E; \&#x3C;source type\=\&#x22;image/png\&#x22; srcset\=\&#x22;./media\_1dab4b33d126bca67d651c1ebefbcf7beaa57d3f1.png?width\=2000\&#x26;format\=png\&#x26;optimize\=medium\&#x22; media\=\&#x22;(min-width: 600px)\&#x22;\&#x3E; \&#x3C;img loading\=\&#x22;lazy\&#x22; alt\=\&#x22;\&#x22; src\=\&#x22;\&#x3C;a href\=\&#x22;https://www.sap.com/design-system/fiori-design-web/v1-136/foundations/best-practices/global-patterns/media%5C\_1dab4b33d126bca67d651c1ebefbcf7beaa57d3f1.png?width\=750%5C\&#x26;format\=png%5C\&#x26;optimize\=medium\&#x22;\&#x3E;https://www.sap.com/design-system/fiori-design-web/v1-136/foundations/best-practices/global-patterns/media\_1dab4b33d126bca67d651c1ebefbcf7beaa57d3f1.png?width\=750\&#x26;format\=png\&#x26;optimize\=medium\&#x3C;/a\&#x3E;\&#x22; width\=\&#x22;207\&#x22; height\=\&#x22;38\&#x22;\&#x3E; \&#x3C;/picture\&#x3E; \&#x3C;/div\&#x3E; \&#x3C;/div\&#x3E;\&#x3C;/p\&#x3E;

See also: [Button – Content Toolbars](../../../ui-elements/button.md)

<a id="page-action-groups"></a>

## Action Groups

In the header and footer toolbar, actions are grouped as follows, based on their purpose in the business context:

\<div\> \<div\>Action Group\</div\> \<div\>What you need to know\</div\> \<div\>Examples\</div\> \</div\> \<div\> \<div\> \<p\>Workflow\</p\> \<p\>(also known as “finalizing actions”)\</p\> \</div\> \<div\> \<ul\> \<li\>Are related to the user’s task workflow (such as editing a form or a wizard)\</li\> \<li\>Represent steps in a process\</li\> \<li\>May include positive, negative or alternative paths that allow users to back out without changes or move forward with their changes saved\</li\> \<li\>The positive action is usually the primary action\</li\> \<li\>Typically trigger a page transition (for example, switching the mode from edit to display, or navigating away from the page)\</li\> \</ul\> \</div\> \<div\>Positive path:\<br\>\<em\>Save, Submit, Accept\</em\> and \<em\>Reject\</em\> Alternative path:\<br\>\<em\>Forward, Return\</em\> Negative (escape) path:\<br\>\<em\>Cancel, Close\</em\>\</div\> \</div\> \<div\> \<div\>Business\</div\> \<div\> \<ul\> \<li\>Trigger a task related to the object being viewed\</li\> \<li\>May be specific to the app, or more general tasks\</li\> \</ul\> \</div\> \<div\> \<p\>Specific:\</p\> \<p\>\<em\>Add, Copy\</em\>\</p\> \<p\>General: \<em\>Edit, Delete\</em\>\</p\> \</div\> \</div\> \<div\> \<div\>Manage Content\</div\> \<div\> \<ul\> \<li\>Affect what information is displayed in the content\</li\> \<li\>Do not affect the overall UI layout\</li\> \</ul\> \</div\> \<div\>\<em\>Filter\</em\>\</div\> \</div\> \<div\> \<div\>Manage Layout\</div\> \<div\> \<ul\> \<li\>Change how the overall page is displayed\</li\> \</ul\> \</div\> \<div\> \<p\>View panel in full page\</p\> \<p\>Close panel (not used on standalone pages)\</p\> \</div\> \</div\> \<div\> \<div\>Generic\</div\> \<div\> \<ul\> \<li\>Are part of a general framework rather than a specific workflow\</li\> \</ul\> \</div\> \<div\>\<em\>Share\</em\>\</div\> \</div\>

<a id="page-examples"></a>

## Examples

![List report with header toolbar and table toolbar](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/global-patterns/media_173bb1ea449965ba698931a78c73ab276b000cc5b.png?width=750&format=png&optimize=medium)

*List report with header toolbar and table toolbar*

![Object page with header toolbar and table section with table toolbar](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/global-patterns/media_1068c32d3e989d44eeccd27b9541377710f534c2f.png?width=750&format=png&optimize=medium)

*Object page with header toolbar and table section with table toolbar*

![Analytical list page with header toolbar, chart toolbar, and table toolbar](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/global-patterns/media_100242be137cd2209e94d9ad3109134494d30fc61.png?width=750&format=png&optimize=medium)

*Analytical list page with header toolbar, chart toolbar, and table toolbar*

![Wizard floorplan with inline action 'Next Step'](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/global-patterns/media_12fa74cf44582c7a09bd23cafe1868b9fca4fe730.png?width=750&format=png&optimize=medium)

*Wizard floorplan with inline action 'Next Step'*

<a id="page-top-tips"></a>

## Top Tips

<a id="page-general"></a>

### General

- Place actions as close as possible to the content they affect – usually in a toolbar or, if needed, directly in a form or table row.
- In toolbars, always **right-align**.

<a id="page-action-order-in-header-toolbar"></a>

### Action Order in Header Toolbar

Use the following order:

1. Business actions (such as *Edit*, *Delete*)
2. Manage content (such as *Filter*)
3. Manage layout (such as viewing a panel in full screen mode)
4. Generic (such as *Share*)

Recommended: Always place the action that is **most important** for your business context **on the very left**, even if the action belongs to a group further to the right.

<a id="page-action-order-in-footer-toolbar"></a>

### Action Order in Footer Toolbar

Use the following order:

1. Primary workflow/finalizing action leftmost (such as *Post*)
2. Secondary actions (such as *Return*)
3. Negative path actions (such as *Cancel*)

<a id="page-primary-action-emphasized"></a>

### Primary Action (Emphasized)

- Use only **one** primary action per page.
- Show a primary action **or** a semantic action, but never both.

<a id="page-style"></a>

### Style

- To help the user quickly identify primary, secondary, and negative path actions, apply the correct visual styles.\
  For more information, see [Action Types](action-placement.md#page-action-types).

<a id="page-related-links"></a>

## Related Links

Enable / disable / hide actions: [UI Element States](../ui-elements/ui-element-states.md#page-top)

Buttons:

- When to use text buttons or icon buttons: [Button – Components](../../../ui-elements/button.md)
- Guidelines for text and icon buttons: [Button – Guidelines](../../../ui-elements/button.md)
- Word choice for action names [UI Text Guidelines for SAP Fiori](../../writing-and-wording/ux-writing/ui-text-guidelines-for-sap-fiori.md#page-word-choice)

Toolbars:

- [Toolbar Overview](../../../ui-elements/toolbar-overview.md#page-top)
- [Footer Toolbar](../../../ui-elements/footer-toolbar.md#page-top)
- [Table Toolbar](../../../ui-elements/table-bar.md#page-top)
- [Chart Toolbar](../../../ui-elements/chart.md#page-top)
- [Header Toolbar](../../../ui-elements/header-toolbar.md#page-top)

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/foundations/best-practices/global-patterns/action-placement": {"": "page-top", "action-placement": "page-top", "intro": "page-intro", "components": "page-components", "header-toolbar": "page-header-toolbar", "guidelines-for-the-header-toolbar": "page-guidelines-for-the-header-toolbar", "header-toolbar--example": "page-header-toolbar--example", "header-toolbar--examples-of-action-placement": "page-header-toolbar--examples-of-action-placement", "footer-toolbar": "page-footer-toolbar", "design-rationale": "page-design-rationale", "guidelines-for-the-footer-toolbar": "page-guidelines-for-the-footer-toolbar", "footer-toolbar--examples-of-action-placement": "page-footer-toolbar--examples-of-action-placement", "content-level-toolbars": "page-content-level-toolbars", "table-toolbar": "page-table-toolbar", "chart-toolbar": "page-chart-toolbar", "actions-in-forms-and-table-rows": "page-actions-in-forms-and-table-rows", "actions-in-forms": "page-actions-in-forms", "actions-in-table-rows": "page-actions-in-table-rows", "action-types": "page-action-types", "page-level-toolbars": "page-page-level-toolbars", "content-level-toolbars-1": "page-content-level-toolbars-1", "action-groups": "page-action-groups", "examples": "page-examples", "top-tips": "page-top-tips", "general": "page-general", "action-order-in-header-toolbar": "page-action-order-in-header-toolbar", "action-order-in-footer-toolbar": "page-action-order-in-footer-toolbar", "primary-action-emphasized": "page-primary-action-emphasized", "style": "page-style", "related-links": "page-related-links"}} -->
