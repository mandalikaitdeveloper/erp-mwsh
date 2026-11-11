# Calculation Builder

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/calculation-builder)

The calculation builder can be used to create complex expressions that combine numeric constants and variables with arithmetic and logical operators.

<a id="page-sapsuiteuicommonscalculationbuilder"></a>

#### sap.suite.ui.commons.CalculationBuilder

<a id="tab-usage"></a>

[Sumber Usage](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/calculation-builder/usage)

<a id="usage-intro"></a>

## Intro

The calculation builder can be used to create complex expressions that combine numeric constants and variables with arithmetic and logical operators. The expressions can be entered using a visual editor or a text editor with three available layout options.

<a id="usage-usage"></a>

## Usage

<a id="usage-use-the-calculation-builder-if"></a>

### Use the calculation builder if:

- You need to create or edit complex arithmetic expressions.
- You need to define or modify business KPIs.
- You need to keep the dependencies of the underlying calculations and to be able to expand them.

<a id="usage-do-not-use-the-calculation-builder-if"></a>

###

<a id="usage-responsiveness"></a>

## Responsiveness

The calculation builder is fully responsive, and uses 100% of the width provided by the container in which it is embedded. For size S, it is mandatory to use 100% of the page width.

Depending on the available width, the calculation content is broken into separate lines in order to keep the native vertical scrolling for the whole page.

![Calculation builder \- Size L](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/calculation-builder/media_18aec04f8fc16c780b640f8a9488996bc891d0b85.png?width=750&format=png&optimize=medium)

*Calculation builder \- Size L*

![Calculation Builder \- Size M](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/calculation-builder/media_13e4f423df8ca1a35471a9377f6b37dce61cfab21.png?width=750&format=png&optimize=medium)

*Calculation Builder \- Size M*

![Calculation builder \- Size S](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/calculation-builder/media_116950034cba9421cef7709bad6372b0b418aa3bc.png?width=750&format=png&optimize=medium)

*Calculation builder \- Size S*

<a id="usage-layout"></a>

## Layout

The calculation builder provides three different types of layout:

- By default, the header toolbar and both the visual and textual editors are displayed. The header toolbar includes a toggle button for hiding or displaying the textual editor.
- Only the header toolbar and the textual editor are displayed, making the calculation builder a text-only control.
- The header toolbar and visual editor are displayed. The header toolbar includes buttons for arithmetic and logical operators, as well as variables. The toolbar buttons show the user which operations and variables are supported.

![Header toolbar \+ visual editor \+ textual editor (default)](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/calculation-builder/media_15b9923092636334ac9279e2c909d4e74c93d8903.png?width=750&format=png&optimize=medium)

*Header toolbar \+ visual editor \+ textual editor (default)*

![Header toolbar \+ textual editor only](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/calculation-builder/media_1a26bf10ab7e98ce6b2e6098f30e1196da078c1d0.png?width=750&format=png&optimize=medium)

*Header toolbar \+ textual editor only*

![Header toolbar (with operators and variables) \+ visual editor](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/calculation-builder/media_102396ab2035d90fdb1fa210fd8d8f99462f516bd.png?width=750&format=png&optimize=medium)

*Header toolbar (with operators and variables) \+ visual editor*

<a id="usage-layout-examples"></a>

### Layout Examples

The following examples show how the different layout types appear on the UI.

![Default layout](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/calculation-builder/media_1d52358c1d72e8a0c56e638d74eba8f329b29f0b9.png?width=750&format=png&optimize=medium)

*Default layout*

![Header toolbar with expression operators and textual editor](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/calculation-builder/media_1374551ebdb11bf37b4c4aff6dc1b39837d55c16a.png?width=750&format=png&optimize=medium)

*Header toolbar with expression operators and textual editor*

![Header toolbar with textual editor only](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/calculation-builder/media_1d1aa698fb923a0ee91b692c5e3d478aa4c4b83c9.png?width=750&format=png&optimize=medium)

*Header toolbar with textual editor only*

<a id="usage-components"></a>

## Components

The calculation builder can include thee components:

- A header toolbar
- A visual editor
- A textual editor

<a id="usage-header-toolbar"></a>

### Header Toolbar

**A – Title:** Provides a short and meaningful summary of the expression.

**B – Textual Editor Toggle:** Enables the user to hide the *Expression Output* section and work with the visual editor only

**C – Expand All Variables:** Allows the user to expand all the variables included in the expression and see all the underlying calculations used to compose the variable.

**D – Full Screen:** Toggles the full screen view.

**E – Divider Line:** The divider separates the header toolbar from the content below.

![Header toolbar](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/calculation-builder/media_1cc93e40f2b0245f828794894f7df80481295a47d.png?width=750&format=png&optimize=medium)

*Header toolbar*

<a id="usage-visual-editor"></a>

### Visual Editor

**A – Functions:** Functions require brackets. The initial bracket is automatically inserted after the function name. Only a limited subset of functions is supported by default. However, you can define any custom function you need using the API.

**B – Variables:** A custom set of available KPIs, such as revenue, assets, or expenses. KPIs are predefined by each application.

**C – Constants:** Enables user to type the values directly as standalone constants or as part of a function.

**D – Operators:** Arithmetic, logical, and comparison operators are available.

**E – New Element:** The default button of each expression triggers a dialog to add a new function, variable, operator, or constant.

![Visual editor](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/calculation-builder/media_1f1dc16a267856e7ed96dc59dc3dc4c2fda8290d3.png?width=750&format=png&optimize=medium)

*Visual editor*

<a id="usage-textual-editor"></a>

### Textual Editor

The textual editor contains a plain text representation of the expression entered in the visual editor.

If the user copies an arithmetic expression from an external application and pastes it to the textual editor, the expression displayed in the visual editor will be updated automatically. The same applies the other way round: if the user enters an expression using the visual editor, the textual editor gets updated, which can be used to copy the expression to an external application.

![Textual editor](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/calculation-builder/media_1d1aa698fb923a0ee91b692c5e3d478aa4c4b83c9.png?width=750&format=png&optimize=medium)

*Textual editor*

<a id="usage-behavior-and-interaction"></a>

## Behavior and Interaction

<a id="usage-inserting-new-calculation-elements"></a>

### Inserting New Calculation Elements

The user has two options for adding an operator, constant, variable, function, or reference to an expression:

- By clicking the *New Element* button
- By typing it directly into the textual editor field, which makes it appear in the visual editor as well.

The *New Element* button triggers a dialog with the selection of all available calculation elements.

!['New Element' dialog](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/calculation-builder/media_1c8159011d0a40a15b7ebfd19feb04ca5e924c1a1.png?width=750&format=png&optimize=medium)

*'New Element' dialog*

![Selecting a function](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/calculation-builder/media_1d7526233246c3074fd27de7b3cbdafe5c047c5d0.png?width=750&format=png&optimize=medium)

*Selecting a function*

hint

You can customize the calculation elements available to your users, add custom functions, load a specific list of variables, or disable any of the default calculation elements.

![Selecting a reference](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/calculation-builder/media_1f4cefeb042793b5900552b165fbba0fe91134dea.png?width=750&format=png&optimize=medium)

*Selecting a reference*

![Selecting a variable](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/calculation-builder/media_19dc785392bc19863d28c973d025299ca92b74d6c.png?width=750&format=png&optimize=medium)

*Selecting a variable*

![Selecting an operator](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/calculation-builder/media_1300eba408d2b9d10ce5221e3508a9b55238403bb.png?width=750&format=png&optimize=medium)

*Selecting an operator*

<a id="usage-expanding-variables"></a>

### Expanding Variables

There are two ways a user can expand a variable to see the underlying structure of the variable.

- Expand an individual variable by clicking the *Expand Variable* button.
- Expand all variables by clicking the *Expand All Variables* button in the header toolbar.

In both cases, a confirmation message is displayed warning the user that this action is irreversible and variables cannot be collapsed back.

When a variable is expanded, the user can also remove the dependency on the original variable, if needed.

warning

Expanding a variable is currently an irreversible action, and the dependency on the original variable can only be restored if you insert the original variable again as a new calculation element.

![Selecting a variable to expand](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/calculation-builder/media_1be300096cd613e999a89af4e4b131120072bf0f3.png?width=750&format=png&optimize=medium)

*Selecting a variable to expand*

![Confirming the variable expansion](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/calculation-builder/media_1961446f2aa6f212343832da22050f138aaab433d.png?width=750&format=png&optimize=medium)

*Confirming the variable expansion*

<a id="usage-guidelines"></a>

## Guidelines

When the default layout is used, displaying both the visual and textual editors, we advise against adding the editor buttons for operators, constants, functions, and variables to the header toolbar.

<a id="usage-related-links"></a>

## Related Links

<a id="usage-elements-and-controls-1"></a>

#### Elements and Controls

- [Toolbar](toolbar-overview.md#page-top) (Guidelines)
- [Popover](popover.md#page-top) (Guidelines)
- [Button](button.md#page-top) (Guidelines)

<a id="usage-implementation-1"></a>

#### Implementation

- [Calculation Builder](https://ui5.sap.com/#/entity/sap.suite.ui.commons.CalculationBuilder) (SAPUI5 samples)
- [Calculation Builder](https://ui5.sap.com/#/api/sap.suite.ui.commons.CalculationBuilder) (SAPUI5 API Reference)

<!-- SAP Fiori tabs: /design-system/fiori-design-web/v1-154/ui-elements/calculation-builder/usage -->

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/ui-elements/calculation-builder": {"": "page-top", "calculation-builder": "page-top", "sapsuiteuicommonscalculationbuilder": "page-sapsuiteuicommonscalculationbuilder", "usage": "tab-usage", "intro": "usage-intro", "use-the-calculation-builder-if": "usage-use-the-calculation-builder-if", "do-not-use-the-calculation-builder-if": "usage-do-not-use-the-calculation-builder-if", "responsiveness": "usage-responsiveness", "layout": "usage-layout", "layout-examples": "usage-layout-examples", "components": "usage-components", "header-toolbar": "usage-header-toolbar", "visual-editor": "usage-visual-editor", "textual-editor": "usage-textual-editor", "behavior-and-interaction": "usage-behavior-and-interaction", "inserting-new-calculation-elements": "usage-inserting-new-calculation-elements", "expanding-variables": "usage-expanding-variables", "guidelines": "usage-guidelines", "related-links": "usage-related-links", "elements-and-controls-1": "usage-elements-and-controls-1", "implementation-1": "usage-implementation-1"}, "/design-system/fiori-design-web/v1-154/ui-elements/calculation-builder/usage": {"": "tab-usage", "intro": "usage-intro", "usage": "usage-usage", "use-the-calculation-builder-if": "usage-use-the-calculation-builder-if", "do-not-use-the-calculation-builder-if": "usage-do-not-use-the-calculation-builder-if", "responsiveness": "usage-responsiveness", "layout": "usage-layout", "layout-examples": "usage-layout-examples", "components": "usage-components", "header-toolbar": "usage-header-toolbar", "visual-editor": "usage-visual-editor", "textual-editor": "usage-textual-editor", "behavior-and-interaction": "usage-behavior-and-interaction", "inserting-new-calculation-elements": "usage-inserting-new-calculation-elements", "expanding-variables": "usage-expanding-variables", "guidelines": "usage-guidelines", "related-links": "usage-related-links", "elements-and-controls-1": "usage-elements-and-controls-1", "implementation-1": "usage-implementation-1"}} -->
