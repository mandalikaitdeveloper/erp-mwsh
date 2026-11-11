# Interaction Design Foundations - Overview

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/interaction/overview)

<a id="page-intro"></a>

## Intro

The interaction design foundations define how the user interface should behave when users interact with it to complete specific tasks and achieve their goals. Interaction occurs through input devices such as a mouse, keyboard, gestures, or voice commands, and output devices like screens or screen readers.

These foundations are standardized across the SAP Design System and cannot be modified by individual teams. They should serve as a baseline when designing components, patterns, and floorplans, where applicable.

We will continue to build out the foundation guidelines on an ongoing basis.

**Foundations**

The following guidelines are currently available:

- [Cursors](cursors.md#page-top)
- [Drag and Drop](drag-and-drop-overview.md#page-top)
- [Gestures](gestures.md#page-top)
- [Motion Design](motion-design-overview.md#page-top)
- [States](interaction-design-foundations-states.md#page-top)
- [Timing](https://www.sap.com/design-system/fiori-design-web/foundations/interaction/interaction-design-foundations-timing)
- [Wrapping and Truncation](wrapping-and-truncation.md#page-top)

Read on for a short summary of each one.

<a id="page-cursors"></a>

## Cursors

![](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/interaction/media_1da1f012a47734798bbe6df63618b4509f66b5d83.png?width=750&format=png&optimize=medium)

Cursors are graphical elements that show the current position in the software interface. The cursor’s visual representation changes, depending on where it is placed. This indicates which mouse interactions are available in the context.

For more information, see [Cursors](cursors.md#page-top).

<a id="page-drag-and-drop"></a>

## Drag and Drop

![](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/interaction/media_148c8697b41e2a0f7340ebab34a6bb4794ece7322.png?width=750&format=png&optimize=medium)

Drag and drop is an interaction that lets users reorder, resize, move elements, and transfer data with clear real-time feedback.

We categorize drag and drop into four main use cases:

- **Reorder:** Change the order of items within components, like list items.
- **Resize**: Adjust component sizes, such as dialog boxes or table columns.
- **Move**: Shift components to new positions, including dialogs or slider values.
- **Data Transfer**: Move data between components or applications, like dragging items between lists or uploading files.

For more information, see:

- [Drag and Drop Overview](drag-and-drop-overview.md#page-top)
- [Reorder](drag-and-drop/reorder.md#page-top)
- [Resize](drag-and-drop/resize.md#page-top)
- [Move](drag-and-drop/move.md#page-top)
- [Data Transfer](drag-and-drop/data-transfer.md#page-top)

<a id="page-gestures"></a>

## Gestures

![](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/interaction/media_1d3e59ff99eb05234668f232e0cc489ea506519fd.png?width=750&format=png&optimize=medium)

Gestures are touch-based interactions that use natural hand movements to let users navigate, manipulate, and engage with digital interfaces.

Each gesture – such as swipe, tap, double tap, long press, or rotate – expresses specific intentions. Gestures assist with navigation and tasks, or enable users to adjust the size, position, or orientation of elements on the screen.

For more information, see [Gestures](gestures.md#page-top).

<a id="page-keyboard-support"></a>

##

<a id="page-motion-design"></a>

## Motion Design

![](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/interaction/media_1c01b2af56b35dd3b7e184e3053965714557450bd.png?width=750&format=png&optimize=medium)

Motion design brings interfaces to life through the use of animated visual elements, helping users navigate SAP applications more intuitively and efficiently.

By providing clear feedback and highlighting changes with subtle animations, motion design enhances user focus, simplifies complex tasks, and creates a polished, modern experience that encourages user adoption.

For more information, see [Motion Design](https://www.sap.com/design-system/fiori-design-web/foundations/interaction/motion-deisgn-overview).

<a id="page-screen-reader"></a>

##

<a id="page-states"></a>

## States

![](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/interaction/media_1b4a65ad4ee6c77d4a810491b846246ceec8d2e3f.png?width=750&format=png&optimize=medium)

States define the appearance and behavior of a UI element based on user interactions or system status. They influence aspects such as interactivity, visibility, and the semantic meaning of a component. Applying the correct state – or combination of states – helps users identify available options and understand where their input is needed.

UI elements can have different types of states, which may appear individually or combined:

- [Component State](states/interaction-foundations-component-states.md#page-top)
- [Focus State](states/interaction-foundations-focus-states.md#page-top)
- [Interaction State](states/interaction-foundations-interaction-states.md#page-top)
- [Selection State](states/interaction-foundations-selection-states.md#page-top)
- [Value State](states/interaction-foundations-value-states.md#page-top)

For more information, see [States Overview](interaction-design-foundations-states.md#page-top) and [State Combinations](states/interaction-foundations-state-combinations.md#page-top).

<a id="page-timing"></a>

## Timing

![](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/interaction/media_1a15cb3a300c3c98c6829befd6760c6c7e8a9526b.png?width=750&format=png&optimize=medium)

Timing in interaction design shapes how users experience transitions, feedback, and system responsiveness. The right timing helps users notice changes without unnecessary delays, balancing clarity with efficiency. Factors like component size, complexity, and user intent all influence how long a component should appear, disappear, or respond.

We distinguish between four timing groups – fast, normal, slow, and very slow. Each group has distinct response times, feedback, and states, and applies to different types of components.

For more information, see [Timing](timing.md#page-top).

<a id="page-wrapping-and-truncation"></a>

## Wrapping and Truncation

![](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/interaction/media_1ae3a3387f4a2856d88cdbf9ac3dcd1c72edac7a7.png?width=750&format=png&optimize=medium)

Wrapping and truncation determine how text behaves when its length exceeds the available space. This responsive behavior is consistent across all devices and form factors. Various controls utilize wrapping and/or truncation to manage text display.

For more information, see [Wrapping and Truncation](wrapping-and-truncation.md#page-top).

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/foundations/interaction/overview": {"": "page-top", "interaction-design-foundations---overview": "page-top", "intro": "page-intro", "cursors": "page-cursors", "drag-and-drop": "page-drag-and-drop", "gestures": "page-gestures", "keyboard-support": "page-keyboard-support", "motion-design": "page-motion-design", "screen-reader": "page-screen-reader", "states": "page-states", "timing": "page-timing", "wrapping-and-truncation": "page-wrapping-and-truncation"}} -->
