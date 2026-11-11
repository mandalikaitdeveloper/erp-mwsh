# Busy State

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/busy-state)

You can set a busy state for each SAPUI5 control. This function adapts to the space available on the UI

<a id="page-sapuicorecontrol"></a>

#### sap.ui.core.Control

<a id="tab-usage"></a>

[Sumber Usage](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/busy-state/usage)

<a id="usage-intro"></a>

## Intro

You can set a busy state for each SAPUI5 control. This function adapts to the space available on the UI.

<a id="usage-when-to-use"></a>

## When to Use

<a id="usage-use-the-busy-state-of-the-control-if"></a>

### Use the busy state of the control if:

- The operation takes more than one second (busy state set at control level)
- You want to indicate that data is loading on a table or on a list after performing a search or filtering (set the busy state at table or list level).

<a id="usage-do-not-use-the-busy-state-if"></a>

### Do not use the busy state if:

- The operation lasts less than one second.
- You expect several busy states at once. In this case, consider setting the busy state at a higher level or container.
- You’re loading an app from the launchpad or navigating from an app to another. Use [placeholder loading](placeholder-loading.md#page-top) instead (when available in your framework).

<a id="usage-examples"></a>

## Examples

![Busy page](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/busy-state/media_16e30becd2841a8bbdbde30b01be18525b9b85a84.png?width=750&format=png&optimize=medium)

*Busy page*

![Busy buttons](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/busy-state/media_1c113d3c8b6adfed48b573174ee0738c9581e4c82.png?width=750&format=png&optimize=medium)

*Busy buttons*

<a id="usage-guidelines"></a>

## Guidelines

Avoid showing multiple busy states at once. If you expect multiple busy states on various controls, you can set the busy state on a control or container above.

In some cases, however, it makes sense to allow multiple busy states. For example, a page could contain a form and several tables that load asynchronously. In this case, it does not make sense to set the busy state at page level until all the data is loaded as the user can start filling out the form which is already available. Response times may vary due to table data retrieval from different services.

Try to enable as much as possible on one screen, so the user can start working while the rest of the data is being loaded in the background. Set the busy state for those UI elements that will require some time to load.

<a id="usage-related-links"></a>

## Related Links

<a id="usage-elements-and-controls"></a>

#### Elements and Controls

- [Busy Dialog](busydialog.md#page-top) (guidelines)
- [Busy Indicator](busy-indicator.md#page-top) (guidelines)
- [Table](../foundations/best-practices/ui-elements/tables/table-overview.md#page-top) (guidelines)
- [Placeholder Loading](placeholder-loading.md#page-top) (guidelines)

<a id="usage-implementation"></a>

#### Implementation

- [Busy State](https://ui5.sap.com/#/entity/sap.ui.core.Control) (SAPUI5 samples)
- [Control](https://ui5.sap.com/#/api/sap.ui.core.Control) (SAPUI5 API reference)

<!-- SAP Fiori tabs: /design-system/fiori-design-web/v1-154/ui-elements/busy-state/usage -->

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/ui-elements/busy-state": {"": "page-top", "busy-state": "page-top", "sapuicorecontrol": "page-sapuicorecontrol", "usage": "tab-usage", "intro": "usage-intro", "when-to-use": "usage-when-to-use", "use-the-busy-state-of-the-control-if": "usage-use-the-busy-state-of-the-control-if", "do-not-use-the-busy-state-if": "usage-do-not-use-the-busy-state-if", "examples": "usage-examples", "guidelines": "usage-guidelines", "related-links": "usage-related-links", "elements-and-controls": "usage-elements-and-controls", "implementation": "usage-implementation"}, "/design-system/fiori-design-web/v1-154/ui-elements/busy-state/usage": {"": "tab-usage", "intro": "usage-intro", "when-to-use": "usage-when-to-use", "use-the-busy-state-of-the-control-if": "usage-use-the-busy-state-of-the-control-if", "do-not-use-the-busy-state-if": "usage-do-not-use-the-busy-state-if", "examples": "usage-examples", "guidelines": "usage-guidelines", "related-links": "usage-related-links", "elements-and-controls": "usage-elements-and-controls", "implementation": "usage-implementation"}} -->
