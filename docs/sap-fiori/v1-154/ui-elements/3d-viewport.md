# 3D Viewport

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/3d-viewport)

The 3D viewport control can display simple and complex 3D objects in SAP Fiori, and offers basic user interaction with the 3D environment and its objects.

<a id="page-sapuivkviewport"></a>

#### sap.ui.vk.Viewport

<a id="tab-usage"></a>

[Sumber Usage](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/3d-viewport/usage)

<a id="usage-intro"></a>

## Intro

You can use the 3D viewport control to enable 3D viewing in your SAP Fiori application. This control is available in the Visual Interaction toolkit library. The 3D viewport control can display simple and complex 3D objects in SAP Fiori, and offers basic user interaction with the 3D environment and its objects.

![3D objects in the 3D viewport control](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/3d-viewport/media_16e4e5051e90a6974a92578231d985aabd9d90d74.png?width=750&format=png&optimize=medium)

*3D objects in the 3D viewport control*

You can use the 3D viewer in various locations in the app, such as the [object page](../page-types/floorplans/object-page.md#page-top), the [dynamic side content](dynamic-side-content.md#page-top) control, dialogs, or popovers.

<a id="usage-usage"></a>

## Usage

<a id="usage-use-the-3d-viewport-control-if"></a>

### Use the 3D viewport control if:

- You want to show 3D models in an SAP Fiori environment.
- You want to let users view 3D files in the browser without downloading any browser plugins.
- You want to enable users to interact with 3D models stored locally or remotely.
- You want to load multiple 3D models at the same time.

<a id="usage-do-not-use-the-3d-viewport-if"></a>

### Do not use the 3D viewport if:

- There is not enough space for users to interact with 3D content (in other words, the 3D viewport is too small to interact with 3D models).
- You require simple visual representations of objects or functions. In this case, use [sap.m.Image](image.md#page-top) instead.

hint

The 3D viewport control was designed to help developers load and display 3D content quickly and easily. It does not require knowledge of 3D space or the programming techniques needed for correct data visualization.

If you need more control over the elements in the 3D viewport, or if you require extended functionality, you can use an API within the Visual Interaction toolkit to manipulate or interrogate 3D content.

The 3D viewport control uses the SAPUI5 logging mechanism to log various messages, which may include information, warnings or errors. For more information, see the SAPUI5 log page: [https://sapui5.hana.ondemand.com/sdk/#/api/jQuery.sap.log](https://sapui5.hana.ondemand.com/sdk/#/api/jQuery.sap.log)

<a id="usage-responsiveness"></a>

## Responsiveness

If you use the 3D viewport in conjunction with SAP Fiori page layouts or floorplans **,** responsiveness is determined by the respective layout or floorplan, such as the [dynamic page layout](../page-types/page-layouts/dynamic-page-layout.md#page-top) or [flexible column layout](../page-types/page-layouts/flexible-column-layout.md#page-top).

The 3D viewport adjusts its size to fit within the available space.

![Example: 3D viewport within an object page \- Sizes XL/L, M, and S](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/3d-viewport/media_1dab729837b6c5c7bd4be6d6740e3d01987c57b33.png?width=750&format=png&optimize=medium)

*Example: 3D viewport within an object page \- Sizes XL/L, M, and S*

<a id="usage-behavior-and-interaction"></a>

## Behavior and Interaction

The 3D viewport supports a range of specific mouse and touch gestures by default. The available gestures are determined by the viewport component with which you interact.

When a 3D model is loaded into the 3D viewport, you can pan, zoom, rotate, and click or tap the model with the following actions:

\<div\> \<div\>\<strong\>Action\</strong\>\</div\> \<div\>\<strong\>Touch Gesture\</strong\>\</div\> \<div\>\<strong\>Mouse Gesture\</strong\>\</div\> \<div\>\<strong\>Keyboard Shortcut\</strong\>\</div\> \</div\> \<div\> \<div\>\<strong\>Select or deselect an object in the scene\</strong\>\</div\> \<div\>Tap\</div\> \<div\>Left click\</div\> \<div\>N/A\</div\> \</div\> \<div\> \<div\>\<strong\>Zoom onto and visually focus on an object in the scene\</strong\>\</div\> \<div\>Double tap\</div\> \<div\>Double click\</div\> \<div\>N/A\</div\> \</div\> \<div\> \<div\>\<strong\>Rotate the scene\</strong\>\</div\> \<div\>Tap and drag\</div\> \<div\>Left click \+ drag\</div\> \<div\>Cursor keys\</div\> \</div\> \<div\> \<div\>\<strong\>Pan the scene\</strong\>\</div\> \<div\>Two-finger tap and drag\</div\> \<div\> \<p\>Hold mouse middle button and drag\</p\> \<p\>or\</p\> \<p\>Hold both left and right buttons and drag\</p\> \</div\> \<div\>Shift \+ cursor keys\</div\> \</div\> \<div\> \<div\>\<strong\>Zoom out of the model\</strong\>\</div\> \<div\>Pinch\</div\> \<div\> \<p\>Mouse wheel scroll forward\</p\> \<p\>or\</p\> \<p\>Right click \+ move mouse up\</p\> \</div\> \<div\>Minus key (-)\</div\> \</div\> \<div\> \<div\>\<strong\>Zoom into the model\</strong\>\</div\> \<div\>Stretch\</div\> \<div\> \<p\>Mouse wheel scroll backwards\</p\> \<p\>or\</p\> \<p\>Right click \+ move mouse down\</p\> \</div\> \<div\>Plus key (\+)\</div\> \</div\>

The recommended selection behavior is known as “sticky” selection (default):

- When a user clicks on an object, it is marked as selected.
- Clicking another object selects that object, along with all previously selected objects.
- Clicking a selected object deselects it.
- Clicking empty space deselects all objects.

information

There are no keyboard shortcuts for object selection. As a scene can have thousands of objects, direct interaction with the Viewport using a pointing device is required to select objects.

<a id="usage-resources"></a>

## Resources

<a id="usage-elements-and-controls"></a>

#### Elements and Controls

No links.

<a id="usage-implementation"></a>

#### Implementation

- [3D Viewport](https://ui5.sap.com/#/api/sap.ui.vk.Viewport) (API Reference)
- [3D Viewport Control](https://ui5.sap.com/#/entity/sap.ui.vk.tutorial.VIT/sample/sap.ui.vk.tutorial.VIT.03) (SAPUI5 samples)
- [3D Viewport Control](https://help.sap.com/viewer/0ce0b8c56fa74dd897fffda8407e8272/LATEST/en-US/112d7b417e914a5a951abc6411d6f6c4.html) (SAPUI5 documentation)

<!-- SAP Fiori tabs: /design-system/fiori-design-web/v1-154/ui-elements/3d-viewport/usage -->

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/ui-elements/3d-viewport": {"": "page-top", "3d-viewport": "page-top", "sapuivkviewport": "page-sapuivkviewport", "usage": "tab-usage", "intro": "usage-intro", "use-the-3d-viewport-control-if": "usage-use-the-3d-viewport-control-if", "do-not-use-the-3d-viewport-if": "usage-do-not-use-the-3d-viewport-if", "responsiveness": "usage-responsiveness", "behavior-and-interaction": "usage-behavior-and-interaction", "resources": "usage-resources", "elements-and-controls": "usage-elements-and-controls", "implementation": "usage-implementation"}, "/design-system/fiori-design-web/v1-154/ui-elements/3d-viewport/usage": {"": "tab-usage", "intro": "usage-intro", "usage": "usage-usage", "use-the-3d-viewport-control-if": "usage-use-the-3d-viewport-control-if", "do-not-use-the-3d-viewport-if": "usage-do-not-use-the-3d-viewport-if", "responsiveness": "usage-responsiveness", "behavior-and-interaction": "usage-behavior-and-interaction", "resources": "usage-resources", "elements-and-controls": "usage-elements-and-controls", "implementation": "usage-implementation"}} -->
