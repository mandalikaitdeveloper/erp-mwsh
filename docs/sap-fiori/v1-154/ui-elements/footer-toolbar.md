# Footer Toolbar

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/footer-toolbar)

The footer toolbar always appears as floating footer at the bottom of the screen.

<a id="page-sapmtoolbar"></a>

#### sap.m.Toolbar

<a id="tab-usage"></a>

[Sumber Usage](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/footer-toolbar/usage)

<a id="usage-intro"></a>

## Intro

The footer toolbar always appears as floating footer at the bottom of the screen. The floating footer property creates some padding between screen and toolbar, improving visibility.

The control is used for closing or finalizing actions that impact the whole page. It is only visible when actions appear, when message handling is visible, or when the draft indicator is displayed. One main advantage of the footer bar is that this bar is always visible and will not scroll away.

Our general guideline is to use only icon buttons **or** text buttons. Icon and text should not be combined into one button. Buttons are always right-aligned.

Buttons are sorted from frequently-used to seldom-used. This ensures that the most important buttons will go into the overflow last.

<a id="usage-usage"></a>

## Usage

<a id="usage-use-the-footer-toolbar"></a>

### Use the footer toolbar:

- If you have closing or finalizing actions on your page that apply to the whole page.

<a id="usage-do-not-use-the-footer-toolbar"></a>

### Do not use the footer toolbar:

- If you have different containers on your page (such as charts, tables, and forms) and the action influences only certain items. In this case, place the action as close to the corresponding item(s) as possible.
- If you have global actions (such as *Edit* or *Delete*) that are not finalizing or closing actions. In this case, use the [header toolbar](header-toolbar.md#page-top) instead.

<a id="usage-responsiveness"></a>

## Responsiveness

To enable responsiveness, use the OverflowToolbar control. For more information, please refer to the corresponding section in the [toolbar overview](toolbar-overview.md#page-top) article.

The height of the toolbar changes on desktops (compact mode), tablets, and smartphones (cozy mode). For more information about cozy and compact modes, see [content density.](../foundations/visual/cozy-compact.md#page-top)

![Footer toolbar \- Size S](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/footer-toolbar/media_12a3f22e888af82d7f02d0156be07146fe923ea87.png?width=750&format=png&optimize=medium)

*Footer toolbar \- Size S*

![Footer toolbar \- Size M](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/footer-toolbar/media_1c0c95ad12366deea39103cbf7665f163acc68314.png?width=750&format=png&optimize=medium)

*Footer toolbar \- Size M*

![Footer toolbar \- Size XL](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/footer-toolbar/media_16bff02e9308ca1f3d0bd817c80de19ab5f8c5e5d.png?width=750&format=png&optimize=medium)

*Footer toolbar \- Size XL*

<a id="usage-components"></a>

## Components

The footer toolbar can contain the following components:

- Message indicator
- Draft indicator
- Finalizing/closing actions

![Examples of possible components](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/footer-toolbar/media_1370011556b6785c989c924ab3a00a62c6eb0fd6c.png?width=750&format=png&optimize=medium)

*Examples of possible components*

All closing or finalizing actions are placed on the right side of the toolbar.

The footer toolbar can also include a message and draft indicator. For more information, see [draft handling](../foundations/best-practices/global-patterns/object-handling/draft-handling.md#page-top) and [messaging](../foundations/best-practices/global-patterns/messaging/messaging.md#page-top).

<a id="usage-behavior-and-interaction"></a>

## Behavior and Interaction

Our general guideline is to use only icon buttons **or** text buttons. Icon and text should not be combined into one button. Buttons are always right-aligned.

The buttons are sorted from frequently-used to seldom-used. This ensures that the most important buttons go into the overflow last.

<a id="usage-app-specific-actions"></a>

### App-Specific Actions

If needed, you can define your own action for the app. Use text-only [buttons](button.md#page-top) with a short, unambiguous text for the action the button performs. A [button text](../foundations/writing-and-wording/ux-writing/ui-text-guidelines-for-sap-fiori.md#page-top) is usually a single-word verb (for example, *Save*). Note that text strings can be longer in other languages.

<a id="usage-text-vs-icon-buttons"></a>

#### Text vs. Icon Buttons

Use text-only buttons for all finalizing/closing actions (such as *Save*).

<a id="usage-styles"></a>

## Styles

- Use button styles only if they help the user, and not for decoration.
- Use the emphasized button for primary actions, such as *Save*.
- Use the ghost button style for secondary actions, such as *Return*, and the transparent button for negative path actions, such as *Cancel*.
- Use the semantic button for positive/negative actions (property: type \= accept or reject).
- Use only one emphasized button per toolbar and never mix emphasized and semantic buttons.\
  Exception: Additional messaging button for the [message popover](message-popover.md#page-top).

For more information, see [Button](button.md#page-top) and [Action Placement](../foundations/best-practices/global-patterns/action-placement.md#page-top).

<a id="usage-guidelines"></a>

## Guidelines

See the [guidelines for the toolbar overview](toolbar-overview.md#usage-guidelines).

<a id="usage-resources"></a>

## Resources

<a id="usage-elements-and-controls-1"></a>

#### Elements and Controls

- [Menu Button](button.md) (guidelines)

<a id="usage-implementation-1"></a>

#### Implementation

- [Overflow Toolbar](https://ui5.sap.com/#/sample/sap.m.sample.OverflowToolbarSimple) (SAPUI5 samples)
- [Footer Toolbar](https://ui5.sap.com/#/api/sap.m.Toolbar) (SAPUI5 API reference)
- [Action Sheet](https://ui5.sap.com/#/api/sap.m.ActionSheet) (SAPUI5 API reference)

<!-- SAP Fiori tabs: /design-system/fiori-design-web/v1-154/ui-elements/footer-toolbar/usage -->

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/ui-elements/footer-toolbar": {"": "page-top", "footer-toolbar": "page-top", "sapmtoolbar": "page-sapmtoolbar", "usage": "tab-usage", "intro": "usage-intro", "use-the-footer-toolbar": "usage-use-the-footer-toolbar", "do-not-use-the-footer-toolbar": "usage-do-not-use-the-footer-toolbar", "responsiveness": "usage-responsiveness", "components": "usage-components", "behavior-and-interaction": "usage-behavior-and-interaction", "app-specific-actions": "usage-app-specific-actions", "text-vs-icon-buttons": "usage-text-vs-icon-buttons", "styles": "usage-styles", "guidelines": "usage-guidelines", "resources": "usage-resources", "elements-and-controls-1": "usage-elements-and-controls-1", "implementation-1": "usage-implementation-1"}, "/design-system/fiori-design-web/v1-154/ui-elements/footer-toolbar/usage": {"": "tab-usage", "intro": "usage-intro", "usage": "usage-usage", "use-the-footer-toolbar": "usage-use-the-footer-toolbar", "do-not-use-the-footer-toolbar": "usage-do-not-use-the-footer-toolbar", "responsiveness": "usage-responsiveness", "components": "usage-components", "behavior-and-interaction": "usage-behavior-and-interaction", "app-specific-actions": "usage-app-specific-actions", "text-vs-icon-buttons": "usage-text-vs-icon-buttons", "styles": "usage-styles", "guidelines": "usage-guidelines", "resources": "usage-resources", "elements-and-controls-1": "usage-elements-and-controls-1", "implementation-1": "usage-implementation-1"}} -->
