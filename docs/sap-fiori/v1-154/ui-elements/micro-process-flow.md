# Micro Process Flow

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/micro-process-flow)

The micro process flow control enables you to visualize the state of individual items in a linear workflow.

<a id="page-sapsuiteuicommonsmicroprocessflow"></a>

#### sap.suite.ui.commons.MicroProcessFlow

<a id="tab-usage"></a>

[Sumber Usage](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/micro-process-flow/usage)

<a id="usage-intro"></a>

## Intro

The micro process flow control enables you to visualize the state of individual items in a linear workflow. You can embed it into a list or a table.

![Micro process flows](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/micro-process-flow/media_16ad4ea12ff054ea17f03587aa63bf439f3633207.png?width=750&format=png&optimize=medium)

*Micro process flows*

<a id="usage-usage"></a>

## Usage

<a id="usage-use-the-micro-process-flow-if"></a>

### Use the micro process flow if:

- You need to show the state of each step in a linear, multi-step process.
- Users need to see the progress of multiple items displayed in a list or table at a glance.

<a id="usage-do-not-use-the-micro-process-flow-if"></a>

### Do not use the micro process flow if:

- You only need to show the state of a single-step process. Use the [progress indicator](progress-indicator.md#page-top) or [object status](object-display-elements.md#usage-object-status) instead.
- You want to visualize a complex non-linear workflow. Use the [process flow](process-flow.md#page-top) instead.

<a id="usage-responsiveness"></a>

## Responsiveness

The micro process flow is responsive and adapts to the size of its parent container. If the micro process flow is too long for the parent container’s width, you can choose how it should behave:

- **Simple wrap**: Steps that don’t fit into the width of the parent container wrap to a new line.

![Simple wrap behavior of micro process flow](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/micro-process-flow/media_1b5b7b532cd7259b2170ef7edd25a073c0d411ae6.png?width=750&format=png&optimize=medium)

*Simple wrap behavior of micro process flow*

- **Overflow**: Navigation arrows appear on both sides of the micro process flow, with the number of hidden steps indicated next to each arrow. By clicking the navigation arrows, users can scroll horizontally through all of the steps in the micro process flow.

![Overflow behavior of micro process flow](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/micro-process-flow/media_1799df7beaf4e5cb15efdfe7d15a320e70d5aaa49.png?width=750&format=png&optimize=medium)

*Overflow behavior of micro process flow*

The micro process flow control supports [cozy and compact form factors](../foundations/visual/cozy-compact.md#page-top).

<a id="usage-layout"></a>

## Layout

The micro process flow acts as a generic container in which process steps are laid out linearly along the horizontal axis. The control provides the following layout options:

<a id="usage-default"></a>

### Default

The process steps appear as icons with a circular background. They use semantic colors and provide click events. You can choose from different icons provided by the [SAP icon font](../foundations/visual/iconography/iconography-horizon.md).

guideline

**Always replace the default icons** with icons that fit to your use case.

![Default layout with a circular background](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/micro-process-flow/media_1e3a6c43e282bce0c4f3b7a8189915c5dc9d3b2a1.png?width=750&format=png&optimize=medium)

*Default layout with a circular background*

<a id="usage-custom"></a>

### Custom

The default steps can be replaced by other controls. The following controls are supported:

- [Status indicator](status-indicator.md#page-top)
- [Micro chart](micro-chart.md#page-top)

guideline

Make sure that you replace the default tooltip texts from the original icons or controls with the names of individual steps in the process. For example, *Payment*, *Shipping*, *Delivery*. For more information, see [Using Tooltips](../foundations/best-practices/ui-elements/using-tooltips.md#page-top).

![Custom layout using the 'status indicator' control](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/micro-process-flow/media_1d474ad8c9eb137a41b52d23f0fba0899411e18ae.png?width=750&format=png&optimize=medium)

*Custom layout using the 'status indicator' control*

![Custom layout using the 'micro chart' control](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/micro-process-flow/media_1e470fdb2ad0a3c35629fed55fc0d0ff30bfc44a9.png?width=750&format=png&optimize=medium)

*Custom layout using the 'micro chart' control*

<a id="usage-types"></a>

## Types

There are two micro process flow types: one with dependent steps and one with independent steps.

<a id="usage-dependent-steps-default"></a>

### Dependent Steps (Default)

The dependent steps come with a connector line that appears between the process step and the step that follows it. Use this type when the completion of a step is a precondition for the subsequent step.

guideline

When customizing the width of the connector lines, the minimum width must not be less than the default width, and the maximum width must not exceed the step width or step height (whichever is greater).

![Micro process flow with dependent steps](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/micro-process-flow/media_168e9b17ad52974923e53eee73e6e37b9d7cc8e92.png?width=750&format=png&optimize=medium)

*Micro process flow with dependent steps*

You can also indicate the state of the transition between two steps with a suitable icon.

guideline

The width of the icon must not exceed 60% of the connector line width. The height of the icon must not exceed the size of the step node.

![Micro process flow with transition state](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/micro-process-flow/media_1c1aacab428f7a2631b5d382c4813dbaa4f430d85.png?width=750&format=png&optimize=medium)

*Micro process flow with transition state*

<a id="usage-independent-steps"></a>

### Independent Steps

Independent steps are not connected and can be processed in any order. Use this type when the user doesn’t need to perform the steps in a linear sequence.

![Micro process flow with independent steps](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/micro-process-flow/media_1e17265402344b25d131b31bc12019bd613c6f4ba.png?width=750&format=png&optimize=medium)

*Micro process flow with independent steps*

<a id="usage-guidelines"></a>

## Guidelines

<a id="usage-popover-with-step-details"></a>

### Popover with Step Details

Users often need more information about a step. To provide more details, add an on-click [popover](popover.md#page-top) for **each** step. Also add a click event for each step to invoke the popover.

![Micro process flow with on-click popover](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/micro-process-flow/media_19e84cd469544a614eacd8ae82a842595badb8bec.png?width=750&format=png&optimize=medium)

*Micro process flow with on-click popover*

<a id="usage-exchange-default-icons"></a>

### Exchange Default Icons

Always exchange the default icons and replace them with icons that best fit your use case and line of business.

Do

![Use case-specific icons](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/micro-process-flow/media_1c9da604722d0b3795d095f25958de501bb004a2f.png?width=750&format=png&optimize=medium)

*Use case-specific icons*

Don't

![Former default icons](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/micro-process-flow/media_13e43bb2607990e0528084b177ffaf87511e410eb.png?width=750&format=png&optimize=medium)

*Former default icons*

<a id="usage-resources"></a>

## Resources

<a id="usage-elements-and-controls-1"></a>

#### Elements and Controls

- [Process Flow](process-flow.md#page-top) (guidelines)
- [Popover](popover.md#page-top) (guidelines)
- [Status Indicator](status-indicator.md#page-top) (guidelines)
- [Micro Chart](micro-chart.md#page-top) (guidelines)
- [Object Status](object-display-elements.md#usage-object-status) (guidelines)

<a id="usage-implementation-1"></a>

#### Implementation

- [Micro Process Flow](https://ui5.sap.com/#/entity/sap.suite.ui.commons.MicroProcessFlow) (SAPUI5 samples)
- [Micro Process Flow](https://ui5.sap.com/#/api/sap.suite.ui.commons.MicroProcessFlow) (SAPUI5 API reference)

<!-- SAP Fiori tabs: /design-system/fiori-design-web/v1-154/ui-elements/micro-process-flow/usage -->

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/ui-elements/micro-process-flow": {"": "page-top", "micro-process-flow": "page-top", "sapsuiteuicommonsmicroprocessflow": "page-sapsuiteuicommonsmicroprocessflow", "usage": "tab-usage", "intro": "usage-intro", "use-the-micro-process-flow-if": "usage-use-the-micro-process-flow-if", "do-not-use-the-micro-process-flow-if": "usage-do-not-use-the-micro-process-flow-if", "responsiveness": "usage-responsiveness", "layout": "usage-layout", "default": "usage-default", "custom": "usage-custom", "types": "usage-types", "dependent-steps-default": "usage-dependent-steps-default", "independent-steps": "usage-independent-steps", "guidelines": "usage-guidelines", "popover-with-step-details": "usage-popover-with-step-details", "exchange-default-icons": "usage-exchange-default-icons", "resources": "usage-resources", "elements-and-controls-1": "usage-elements-and-controls-1", "implementation-1": "usage-implementation-1"}, "/design-system/fiori-design-web/v1-154/ui-elements/micro-process-flow/usage": {"": "tab-usage", "intro": "usage-intro", "usage": "usage-usage", "use-the-micro-process-flow-if": "usage-use-the-micro-process-flow-if", "do-not-use-the-micro-process-flow-if": "usage-do-not-use-the-micro-process-flow-if", "responsiveness": "usage-responsiveness", "layout": "usage-layout", "default": "usage-default", "custom": "usage-custom", "types": "usage-types", "dependent-steps-default": "usage-dependent-steps-default", "independent-steps": "usage-independent-steps", "guidelines": "usage-guidelines", "popover-with-step-details": "usage-popover-with-step-details", "exchange-default-icons": "usage-exchange-default-icons", "resources": "usage-resources", "elements-and-controls-1": "usage-elements-and-controls-1", "implementation-1": "usage-implementation-1"}} -->
