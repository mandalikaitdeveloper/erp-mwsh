# Multi-Device Support: Responsive vs. Adaptive

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/discover/sap-design-system/vision-and-mission/responsiveness-adaptiveness)

<a id="page-intro"></a>

## Intro

For our typical users who work on-the-go, the ability to switch between desktop and mobile devices is critical. As users increasingly come to expect consistent performance and a coherent look and feel across their devices, how can we make sure that we deliver a great user experience with our Fiori apps? The answer is through **responsive and adaptive design.**

Responsive and adaptive design allow SAP Fiori apps to run on desktops, tablets, smartphones, and hybrid devices. As users switch across devices, our apps automatically accommodate the resolution, image size, and scripting. This way, our users can work how and where they want, regardless of device.

<a id="page-responsive-design"></a>

## Responsive Design

One of the most compelling factors of SAP Fiori is that our applications need to be developed, configured and maintained only once for all changes to become effective across all devices. This way, the end users gets a consistent experience no matter which device they use. SAPUI5 makes responsive design easy by offering a wide range of UI controls that automatically adjust to different form factors and interaction styles. Additionally, SAPUI5 lets you adjust the size of the controls to match the type of interaction (such as touch device or keyboard/mouse). The advantage of responsive design is that apps can [adjust to different screen sizes](../../../foundations/visual/cozy-compact.md#page-top) without requiring additional coding and maintenance efforts.

<a id="page-responsive-grid"></a>

### Responsive Grid

Responsive design is supported by a responsive grid.

The responsive grid positions UI elements in a 12-column flow layout. It can be configured to display a variable number of columns depending on available screen size. With this control, it is possible to achieve flexible layouts and line breaks for large, medium, and small-sized screens, such as desktop, tablet, and mobile.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/discover/sap-design-system/vision-and-mission/media_1c209bf73248f79e9ab1b9e9de77800d0ff16d8e3.png?width=750&format=png&optimize=medium)

<a id="page-adaptive-design"></a>

## Adaptive Design

There are certain use cases where a responsive approach may not be appropriate. For instance, users would probably prefer to enter large amounts of data on your desktop. At the same time, they may only want to view the data entered or perhaps enter a small subset of data on their tablet or smartphone. In such cases, it makes sense to design for different devices and adapt the complexity of the use case to the specific device. This is what we call adaptive design. This approach requires app developers to manually define specific designs for the different form factors. It means slightly more effort, but also allows for more targeted support of device-specific use cases.

<a id="page-examples-of-responsive-design"></a>

## Examples of Responsive Design

The examples in this section show how a standard [list report floorplan](../../../page-types/floorplans/list-report-floorplan-sap-fiori-element.md#page-top) would translate to different devices in a (semi-)responsive way.

For these examples, the following responsive design concepts apply:

- **Content density:** Compact content density mode is activated on desktop mode. On touch devices, the finger-friendly cozy mode is activated. [Read more about content density.](../../../foundations/visual/cozy-compact.md#page-top)
- **Filters:** On a desktop, the filter fields are fully displayed. On a tablet or phone, the filter bar should be collapsed as default. [Read more about filters.](../../../ui-elements/filter-bar.md#page-top)
- **Responsive controls:** The responsive table moves content into a pop-in area as the available space decreases. [Read more about the responsive table.](../../../ui-elements/responsive-table.md#page-top)

![(1) Example of the list report floor plan on a desktop device. The filter bar is displayed and all the table columns show side by side.](https://www.sap.com/design-system/fiori-design-web/v1-154/discover/sap-design-system/vision-and-mission/media_1f3782ecfec4dd7d8d406d48c07a73475d4869323.png?width=750&format=png&optimize=medium)

*(1) Example of the list report floor plan on a desktop device. The filter bar is displayed and all the table columns show side by side.*

![(2) Example of the list report floor plan on the screen size of a tablet. The size of the controls is increased to allow for interaction by touch. The filter fields are hidden, and some table columns move into the pop-in area.](https://www.sap.com/design-system/fiori-design-web/v1-154/discover/sap-design-system/vision-and-mission/media_1536a84ae2e5f3653d3b979b974ace7776851053d.png?width=750&format=png&optimize=medium)

*(2) Example of the list report floor plan on the screen size of a tablet. The size of the controls is increased to allow for interaction by touch. The filter fields are hidden, and some table columns move into the pop-in area.*

![(3) Example of the list report floorplan on a smartphone. Nearly all table columns move into the pop-in area.](https://www.sap.com/design-system/fiori-design-web/v1-154/discover/sap-design-system/vision-and-mission/media_17024cb8ea838300fc19bb4e3c1841a0c48a0edbc.png?width=750&format=png&optimize=medium)

*(3) Example of the list report floorplan on a smartphone. Nearly all table columns move into the pop-in area.*

<a id="page-example-of-adaptive-design"></a>

## Example of Adaptive Design

Sometimes, less is more. For the same app above, the smartphone version might simply show fewer columns per item by default – enabling the user to see more items at once.

![Fewer default columns on a smartphone](https://www.sap.com/design-system/fiori-design-web/v1-154/discover/sap-design-system/vision-and-mission/media_1f57f322e107b005c09a0e6a23719a3bd48995fb3.png?width=750&format=png&optimize=medium)

*Fewer default columns on a smartphone*

<a id="page-why-are-responsive-and-adaptive-design-so-important"></a>

##

<a id="page-implementation"></a>

## Implementation

**Think “mobile first”:** Starting with mobile design first helps you stay focused. Begin with the core functionality and progressively enhance features for larger devices.

- If you are using desktop controls, replace them with responsive controls for a mobile device. However, we do not recommend using the sap.ui.commons library.
- Analytical table, tree table and grid table are not fully responsive. They are available only for desktops and tablets, so when you use them you will need to take an adaptive approach by offering an additional UI for smartphones.

**Use responsive controls:** Most SAPUI5 controls are based on mobile controls. This means that they work on touch devices, or with a mouse and keyboard.

**Properly configure the controls:** Follow the guidelines to configure the responsive settings for the different controls.

**Use the correct size settings:** Set your apps to “large” on touch devices and to “medium” for devices operated by mouse or keyboard.

**Use responsive layouts:** There are several layout options available, which allow you to adjust to different sizes.

**Use letterboxing:** Many of the worklist apps do not have much content. By letterboxing them (restricting their width to a maximum of 1280 px), you can optimize the layout of the app and achieve a more compact look.

**Too many functions?** If the desktop app has too much functionality and is too complex to be used on a tablet or smartphone, you might have to switch off some functionality on your mobile device:

- Hide editing functionality and focus on display
- Hide functions from toolbar
- Hide alternative columns and views in tables

<a id="page-summary-and-quick-guidelines"></a>

## Summary and Quick Guidelines

- SAP Fiori apps must be able to run on all three major device types: desktop, tablet, and smartphone.
- If app functionality and information can be offered equally on all device types, responsive methods should be used to automatically adjust the app.
- If app functionality and/or information cannot be offered unaltered on different device types (due to the use case, the available screen real estate, or the device capabilities), the app should be adjusted manually according to device-specific requirements.
- Adaptive and responsive methods can be mixed.

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/discover/sap-design-system/vision-and-mission/responsiveness-adaptiveness": {"": "page-top", "multi-device-support-responsive-vs-adaptive": "page-top", "intro": "page-intro", "responsive-design": "page-responsive-design", "responsive-grid": "page-responsive-grid", "adaptive-design": "page-adaptive-design", "examples-of-responsive-design": "page-examples-of-responsive-design", "example-of-adaptive-design": "page-example-of-adaptive-design", "why-are-responsive-and-adaptive-design-so-important": "page-why-are-responsive-and-adaptive-design-so-important", "implementation": "page-implementation", "summary-and-quick-guidelines": "page-summary-and-quick-guidelines"}} -->
