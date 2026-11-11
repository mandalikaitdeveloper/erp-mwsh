# Gestures

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/interaction/gestures)

<a id="page-intro"></a>

## Intro

Gestures are touch-based interactions that let users navigate, manipulate, and engage with digital interfaces using natural hand movements. They're essential in mobile and touch-enabled environments, where you don't have traditional input methods like a mouse or keyboard. Each gesture – like swipe, tap, double tap, long press, or rotate – conveys a specific intent and triggers context-aware responses from the interface.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/interaction/media_19edbf13926038e2b420deeefaf57eb8e8086a267.png?width=750&format=png&optimize=medium)

*Gestures – examples*

<a id="page-gesture-variants"></a>

## Gesture Variants

<a id="page-navigational-and-action-gestures"></a>

### Navigational and Action Gestures

**Navigational gestures** help users move through a product and complement input methods like buttons. **Action gestures** perform tasks or provide shortcuts, making interactions more efficient. Together, they simplify both navigation and task execution in the user experience.

Gestures in this category include: tap, long tap, swipe and flick, pan, and drag.

<a id="page-transform-gestures"></a>

### Transform Gestures

Transform gestures let users adjust the size, position, or orientation of elements, providing intuitive control for actions like zooming, rotating, or repositioning. They enhance flexibility and precision, making interactions seamless and dynamic.

Gestures in this category include: pinch, stretch, tilt/rotate, and double tap.

<a id="page-usage--navigational-and-action-gestures"></a>

## Usage – Navigational and Action Gestures

<a id="page-tap-press-and-release"></a>

### Tap (press and release)

Users tap to activate commands, select items, or set focus on interactive elements using mouse or touch input. This gesture is essential for navigation, initiating actions, and interacting with UI components across various devices.

<a id="page-common-uses"></a>

#### Common Uses

Activate, select, set focus

<a id="page-best-practices"></a>

#### Best Practices

- Offer visual responses, like state changes, after a tap to confirm the action and boost user confidence.
- Design touch targets large enough to accommodate various devices and user needs, promoting accessibility.
- Ensure a tap produces a predictable result and avoid assigning multiple outcomes to a single tap.
- For critical or destructive actions, like delete, use secondary confirmations to prevent unintended taps.
- Make sure tap interactions work with screen readers and keyboard navigation to support inclusive design.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/interaction/media_1f69016aab8a2b1f69ec749b6cec7cef571dc47d7.gif?width=750&format=gif&optimize=medium)

*Tap (press and release)*

<a id="page-long-tap-press-hold-and-release"></a>

### Long Tap (press, hold, and release)

Users perform a long tap by pressing and holding an element, which reveals additional contextual information, options, or actions. It's commonly used to access context menus or view custom tooltips, allowing quick access to secondary functions without cluttering the interface.

<a id="page-common-uses-1"></a>

#### Common Uses

Context menu, custom tooltip

<a id="page-best-practices-1"></a>

#### Best Practices

- Use long tap only for secondary tasks to ensure essential interactions remain easily accessible with standard tap gestures.
- Detect the long tap within the design system's standard time frame to maintain a consistent user experience.
- Provide alternative ways to access long tap actions for users relying on assistive technologies, like keyboard shortcuts or accessible menus.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/interaction/media_1d5b7ecf9a8c7340fa7bcd9dcd6745f94ee0fc5e8.gif?width=750&format=gif&optimize=medium)

Long tap (press, hold, and release)

<a id="page-drag-tap-and-hold-move-and-release"></a>

### Drag (tap and hold, move, and release)

Users perform a drag gesture by pressing, holding, and then moving an element to a new location. This gesture is commonly used for drag-and-drop actions. It allows easy repositioning of files, images, or UI components, enhancing organization and streamlining the workflow within the interface.

<a id="page-common-uses-2"></a>

#### Common Uses

Drag and drop

<a id="page-best-practices-2"></a>

#### Best Practices

- Apply the drag gesture when the user benefits from moving an object directly, for example, to rearrange items, adjust the layout, or explore spatial relationships in data or content.
- Start dragging only after a short press-and-hold delay or when a dedicated drag handle is used. This approach helps prevent accidental activation during standard scrolling or tapping gestures.
- Display a clear visual indicator (ghost element) that follows the user's finger or pointer during the drag operation.
- Ensure drag functions are accessible via mouse, touch, and keyboard equivalents. Provide clear focus indicators and keyboard controls for users with limited mobility.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/interaction/media_1b77432e645335a221c86213f559d529fff4c1c99.gif?width=750&format=gif&optimize=medium)

Drag (tap and hold, move, and release)

<a id="page-pan-tap-and-hold-move-release"></a>

### Pan (tap and hold, move, release)

Users perform the pan gesture by sliding their fingers across a surface in any direction, like up, down, left, or right. This gesture lets users navigate smoothly through content, such as scrolling through lists or panning across maps. It offers a fluid and intuitive way to interact with touch interfaces.

<a id="page-common-uses-3"></a>

#### Common Uses

Controlled scrolling

<a id="page-best-practices-3"></a>

#### Best Practices

- Ensure that the pan gesture follows the user’s finger with smooth, consistent motion, aligned with the platform’s native scrolling behavior.
- Prevent interference with other gestures, such as swipe or drag, by using gesture prioritization or region-specific handling as needed.
- Avoid assigning critical commands to a pan gesture. Panning should move content or the viewport, not initiate actions.
- Ensure users can navigate the same content with a keyboard (for example, using arrow keys or tab order) and with assistive technologies.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/interaction/media_1dc3b2109c492dd58b6f2b23ef0243ebb0ab53883.gif?width=750&format=gif&optimize=medium)

Pan up/down

![](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/interaction/media_1dd5a2a5c3184c2fc2fef1092aaf9fddb79e0e477.gif?width=750&format=gif&optimize=medium)

Pan left/right

<a id="page-swipe-and-flick-tap-move-release"></a>

### Swipe and Flick (tap, move, release)

The **swipe** gesture lets users slide their fingers horizontally across a touch surface, often revealing item-related actions, like quick actions in lists. It enhances the user experience by providing quick, intuitive access to essential actions. Swiping can have various functions depending on the context. For example, in views, swiping often helps scroll through content vertically, horizontally, or both. In lists, it can trigger quick actions like delete or archive.

The **flick** gesture is similar to swipe but differs in speed and momentum. Flicking involves a quicker motion, causing content to scroll farther. It accelerates to a certain velocity and decelerates gradually. Flicking up or down scrolls content in the direction of the flick and continues for a few pages before slowing down. Unlike swiping, which stops when the finger lifts, flicking up or down continues scrolling in the direction of the flick. The same applies to flicking left or right for horizontal scrolling.

<a id="page-common-uses-4"></a>

#### Common Uses

- Swipe to expose item-related actions
- Fast scrolling in the corresponding direction

<a id="page-best-practices-4"></a>

#### Best Practices

- Assign the swipe action to reversible or secondary functions and avoid binding critical or irreversible actions to swipe alone.
- Display actions progressively as the swipe occurs, with clear icons and labels to indicate outcomes.
- Reserve swiping for clear contexts and ensure it doesn’t interfere with other gestures.
- Ensure swipe actions can also be triggered through menus, keyboard, or assistive technologies.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/interaction/media_1e5cfdac4ba76a6950535ed4f0aa270586278c22c.gif?width=750&format=gif&optimize=medium)

Swipe (tap, move, release)

<a id="page-usage--transform-gestures"></a>

## Usage – Transform Gestures

<a id="page-pinch-touch-with-two-fingers-and-bring-them-closer-together"></a>

### Pinch (touch with two fingers and bring them closer together)

The pinch gesture is performed by touching the screen with two fingers and bringing them closer together to zoom out or scale down content like images, maps, and documents. This intuitive gesture lets users view a broader area or reduce content size, making navigation smoother and more efficient, thereby enhancing the overall user experience in apps and interfaces.

<a id="page-common-uses-5"></a>

#### Common Uses

Zoom out

<a id="page-best-practices-5"></a>

#### Best Practices

- Apply pinch where zooming out enhances comprehension, such as detailed graphics, spatial layouts, or dense visual data.
- Reflect scale changes in real time as the fingers move, using fluid transitions to reinforce user control and orientation.
- Don't bind navigation or destructive operations to pinch gestures, which should be reserved for visual scaling only.
- Ensure zoom functions are available through buttons, menus, or keyboard shortcuts for users who might not be able to use multi-touch gestures.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/interaction/media_1f7fab086fc567654313bf6912f5864f1be653f82.gif?width=750&format=gif&optimize=medium)

Pinch (touch with two fingers and bring them closer together)

<a id="page-stretch-touch-with-two-fingers-and-move-them-apart"></a>

### Stretch (touch with two fingers and move them apart)

Users perform a stretch gesture by touching the screen with two fingers and moving them apart, which zooms in on content. This gesture is commonly used to enlarge images, maps, or documents. It lets users focus on specific details and interact with content closely, enhancing precision and improving navigation within the interface.

<a id="page-common-uses-6"></a>

#### Common Uses

Zoom in

<a id="page-best-practices-6"></a>

#### Best practices:

- Apply stretch in interfaces that benefit from closer inspection, such as media viewers, charts, or spatial layouts.
- Reflect zoom changes immediately as the fingers move apart, using smooth and responsive transitions to maintain user orientation.
- Define maximum zoom levels to prevent pixelation, distortion, or usability issues.
- Don't use stretch to trigger navigational or critical interface changes; it should remain a visual scaling gesture only.
- Ensure zoom-in functionality is accessible through buttons, sliders, or keyboard commands to support all user groups.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/interaction/media_1493456473206bf0c8e55369106eed3430b87d26b.gif?width=750&format=gif&optimize=medium)

Stretch (touch with two fingers and move them apart)

<a id="page-tilt--rotate"></a>

### Tilt / Rotate

The tilt/rotate gesture lets users rotate objects on a screen using a two-finger gesture. To perform it, users place two fingers on the screen and change the angle between them, either by moving both fingers together or keeping one fixed while the other moves. This intuitive gesture makes it easy to adjust the orientation of objects, enhancing control and interactivity within an application.

<a id="page-common-uses-7"></a>

#### Common Uses

Rotate (left, right)

<a id="page-best-practices-7"></a>

#### Best Practices

- Apply the rotate gesture only where rotating objects enhances usability, such as in media viewers, editing tools, or spatial interfaces.
- Objects should rotate continuously with the gesture. Ensure the movement feels precise and immediate to maintain a sense of control.
- Constrain rotation to fixed angles or ranges where appropriate to avoid disorientation or alignment issues.
- Rotation should enhance visual interaction, not replace core navigation or primary functions.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/interaction/media_1895730d1650c7f25e357771c240dcf1b610f8853.gif?width=750&format=gif&optimize=medium)

Tilt / rotate

<a id="page-double-tap-rapidly-tap-twice"></a>

### Double Tap (rapidly tap twice)

<a id="page-double-tap-for-selecting-text-or-activating-the-default-action-of-an-item"></a>

#### Double tap for selecting text or activating the default action of an item

The double tap gesture, performed by rapidly tapping twice on an element, is commonly used to select a word of text or activate the default action for an item. This intuitive gesture lets users quickly interact with content, like highlighting text for editing or activating a button or link. By streamlining interaction with frequently used elements, the double tap gesture enhances efficiency and responsiveness in the user experience.

<a id="page-common-uses-8"></a>

#### Common Uses

- Select a word of text
- Activate the default action for an item

<a id="page-best-practices-8"></a>

#### Best Practices

- Ensure that double tap doesn't interfere with single tap actions or other gestures. Clearly define gesture priorities to prevent unintended behaviors.
- Upon detecting a double tap, offer visual cues, such as highlighting the selected item or transitioning to a new view, to confirm the action to the user.
- Make sure all actions accessible via double tap are also available through alternative input methods, like keyboard navigation, to accommodate users with diverse needs.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/interaction/media_12cf4fe04429e8c81a4b1212347ee260841a12440.gif?width=750&format=gif&optimize=medium)

Double tap to highlight a word

<a id="page-double-tap-for-images"></a>

#### Double Tap for Images

The double tap gesture on images, performed by rapidly tapping twice, is commonly used to zoom in to a specific level, even 100%. This lets users quickly view an image in greater detail without manually adjusting the zoom level.

<a id="page-common-uses-9"></a>

#### Common Uses

- Zoom in to a specific zoom level
- Zoom to 100%

<a id="page-best-practices-9"></a>

#### Best Practices

- Apply the gesture to images where users benefit from quick access to detailed views, such as product photos, diagrams, or technical illustrations.
- Zoom to a consistent, predefined scale (such as 100%) to avoid confusion and support repeatable interactions.
- Ensure that double tap doesn't trigger unintended single-tap actions. Manage gesture priorities based on context.
- Visually transition into the zoomed state smoothly and clearly, maintaining user orientation and control.
- Offer additional zoom controls or keyboard shortcuts to support users who don't use gestures or require assistive input.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/interaction/media_12d44d1b478c63e65c03d28285accd874090e6361.gif?width=750&format=gif&optimize=medium)

Double tap to zoom in

<a id="page-related-links"></a>

## Related Links

<a id="page-elements-and-controls-1"></a>

#### Elements and Controls

- [Button](../../ui-elements/button-web-component.md#page-top)
- [List](../../ui-elements/list-web-component.md#page-top)
- [Card](../../ui-elements/card-web-component.md#page-top)
- [Slider](../../ui-elements/slider-web-component.md#page-top)

<a id="page-implementation-1"></a>

#### Implementation

- [Button](https://sap.github.io/ui5-webcomponents/components/main/Button/)
- [List](https://sap.github.io/ui5-webcomponents/components/List/)
- [Card](https://sap.github.io/ui5-webcomponents/components/Card/)
- [Slider](https://sap.github.io/ui5-webcomponents/components/Slider/)

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/foundations/interaction/gestures": {"": "page-top", "gestures": "page-top", "intro": "page-intro", "gesture-variants": "page-gesture-variants", "navigational-and-action-gestures": "page-navigational-and-action-gestures", "transform-gestures": "page-transform-gestures", "usage--navigational-and-action-gestures": "page-usage--navigational-and-action-gestures", "tap-press-and-release": "page-tap-press-and-release", "common-uses": "page-common-uses", "best-practices": "page-best-practices", "long-tap-press-hold-and-release": "page-long-tap-press-hold-and-release", "common-uses-1": "page-common-uses-1", "best-practices-1": "page-best-practices-1", "drag-tap-and-hold-move-and-release": "page-drag-tap-and-hold-move-and-release", "common-uses-2": "page-common-uses-2", "best-practices-2": "page-best-practices-2", "pan-tap-and-hold-move-release": "page-pan-tap-and-hold-move-release", "common-uses-3": "page-common-uses-3", "best-practices-3": "page-best-practices-3", "swipe-and-flick-tap-move-release": "page-swipe-and-flick-tap-move-release", "common-uses-4": "page-common-uses-4", "best-practices-4": "page-best-practices-4", "usage--transform-gestures": "page-usage--transform-gestures", "pinch-touch-with-two-fingers-and-bring-them-closer-together": "page-pinch-touch-with-two-fingers-and-bring-them-closer-together", "common-uses-5": "page-common-uses-5", "best-practices-5": "page-best-practices-5", "stretch-touch-with-two-fingers-and-move-them-apart": "page-stretch-touch-with-two-fingers-and-move-them-apart", "common-uses-6": "page-common-uses-6", "best-practices-6": "page-best-practices-6", "tilt--rotate": "page-tilt--rotate", "common-uses-7": "page-common-uses-7", "best-practices-7": "page-best-practices-7", "double-tap-rapidly-tap-twice": "page-double-tap-rapidly-tap-twice", "double-tap-for-selecting-text-or-activating-the-default-action-of-an-item": "page-double-tap-for-selecting-text-or-activating-the-default-action-of-an-item", "common-uses-8": "page-common-uses-8", "best-practices-8": "page-best-practices-8", "double-tap-for-images": "page-double-tap-for-images", "common-uses-9": "page-common-uses-9", "best-practices-9": "page-best-practices-9", "related-links": "page-related-links", "elements-and-controls-1": "page-elements-and-controls-1", "implementation-1": "page-implementation-1"}} -->
