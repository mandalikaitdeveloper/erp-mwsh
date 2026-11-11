# Timing

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/interaction/timing)

![](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/interaction/media_160b1b3a19586472ca52b4b5d7581edaf71b2c1ed.png?width=750&format=png&optimize=medium)

<a id="page-intro"></a>

## Intro

Timing refers to how long a component appears or disappears on screen, as well as any intentional delay between user input and the system response. The speed should be slow enough for users to notice changes, but fast enough to avoid unnecessary waiting.

<a id="page-general-principles"></a>

## General Principles

Generally, timing correlates with component size. The following sections explain how durations differ for small and large components.

<a id="page-small-components"></a>

### Small Components

Small components usually contain less content and carry less visual weight, so users can process updates and changes quickly. Shorter transition times work well here—quick transitions help keep interactions brisk, reduce disruption, and let users stay focused on the main content.

<a id="page-large-components"></a>

### Large Components

Large components often present more information, have greater visual prominence, and can cause more noticeable changes to the layout. Use longer transitions for these components. This gives users time to notice and understand the change, support cognitive processing, and integrate new information smoothly without feeling rushed or disrupted.

<a id="page-what-to-consider"></a>

### What to Consider

- **Complexity and detail:** More complex or detailed components may need more time for users to absorb information.
- **Visibility and noticeability:** More visually dominant components attract attention, so longer durations can help users understand the change and its purpose.
- **Impact on the overall interface:** Large components have a greater potential to disrupt flow, so longer transitions help maintain a smooth experience.
- **User focus and engagement:** Transition timing can help direct user attention and ensure important information isn’t missed.

<a id="page-user-intent"></a>

## User Intent

Timing is directly related to the user’s intent and expectations. Well-timed transitions guide focus and provide feedback from the system to the user.

<a id="page-enter-and-exit"></a>

### Enter and Exit

When a component enters (appears on the screen), a slightly slower transition helps users notice the change, understand the context, and prepare for interaction. By contrast, components often exit more quickly to reduce the delay and maintain a responsive feel.

- **User attention and orientation:** Longer entry transitions give users time to notice and get used to new elements, which aids comprehension. Quick exits remove clutter efficiently and let users focus on what comes next.
- **Cognitive load:** Slower entries give users time to process new information, reducing cognitive load. Fast exits minimize cognitive load by clearing unnecessary elements quickly.
- **Expectations and feedback**: Longer entry transitions signal new content, aligning with user expectations. Fast exits provide immediate feedback and confirm task completion.
- **Emotional and aesthetic appeal**: Smooth transitions improve aesthetics and contribute to a more positive user experience. Quick exits create a dynamic, responsive feel.

<a id="page-reveal-hidden-content"></a>

### Reveal Hidden Content

When a user hovers over an item for 300 to 500 milliseconds, this often shows intent to open the item or display hidden content. Revealing hidden content too quickly can cause accidental activations and confuse users, especially during casual cursor movement. On the other hand, waiting too long can make the interface feel unresponsive and interrupt the user’s workflow.

<a id="page-timing-groups"></a>

## Timing Groups

You can group components by how long they take to appear on screen or respond to user input:

- **Fast**: Up to 100 milliseconds
- **Normal**: 100 to 1,000 milliseconds
- **Slow**: 1 to 3 seconds
- **Very slow**: More than 3 seconds

Note: 1 second \= 1,000 milliseconds.

<a id="page-fast-up-to-100-milliseconds"></a>

### Fast (up to 100 milliseconds)

Interactions with components should feel immediate and seamless for users. This creates a sense of direct manipulation and responsiveness.

- **Response time**: Immediate or near-instantaneous (less than 100 milliseconds)
- **Feedback**: Immediate visual feedback
- **State updates**: Update immediately with no noticeable delay
- **Examples**: Changes to the button state, checkboxes and radio buttons, dialogs

![](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/interaction/media_1c34e22cf4f87d01232616cb42feb182740bacc37.png?width=750&format=png&optimize=medium)

*Change in the button state on hover – example of a fast interaction (up to 100 milliseconds display time)*

An example of fast interaction timing is how a button responds on hover:

**A. Entry:** When the user moves the mouse pointer over the button, the interaction state changes from regular to hover, giving a visual indication that the component is interactive.\
**B. Exit:** When the user moves the mouse away from the button area, the state returns to regular.\
**C. Display time:** Each change in state should happen within 100 milliseconds.

<a id="page-normal-100-to-1000-milliseconds"></a>

### Normal (100 to 1,000 milliseconds)

Components in this group handle slightly more complex operations.

- **Response time**: Expect 100 to 1,000 milliseconds
- **Feedback:** Perceived as fluid and responsive, acceptable for most interactions
- **State updates:** There may be a brief delay due to more complex data processing or content changes
- **Examples:** Tooltips, popovers, delay after the last keystroke to optimize search performance

![](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/interaction/media_1102f6c4abc9607d88e9df687f90f4eb35f4f19d5.png?width=750&format=png&optimize=medium)

*Tooltip display – example of a normal interaction (100 to 1,000 milliseconds display time)*

An example of normal interaction timing is tooltip behavior:

**A. Entry:** The standard time to display a tooltip with a mouse is 500 milliseconds. This prevents flickering or accidental activation when users move the cursor quickly. The same delay applies when showing a tooltip via keyboard. For touch interactions, tooltips appear instantly with no delay.\
**B. Exit:** When triggered by hovering, a tooltip disappears 500 milliseconds after the cursor leaves the element. The same 500 millisecond delay applies when dismissed via keyboard. Tooltips aren’t focusable. On touch devices, the tooltip disappears immediately after the user taps outside the element.

Note: When displaying tooltips in sequence, use a 200 millisecond delay between tooltips. This means the previous tooltip disappears and the new one appears after the delay.

<a id="page-slow-1-3-seconds"></a>

### Slow (1-3 seconds)

Components in this category are typically larger or more resource intensive. They include complex data visualizations, transitions that involve multiple components, or major layout changes that need more processing. Some components are designed to stay visible longer, not because they’re slow to respond, but because they provide important information. For example, message toasts use a longer display time on purpose, so users have enough time to read and process the message without interrupting their workflow.

- **Response time**: 1 to 3 seconds (1,000 to 3,000 milliseconds)
- **Feedback**: Clear feedback or transition effects to keep users engaged
- **State updates**: Clearly noticeable delay
- **Examples**: Message toast (minimum display time), busy indicator, card loading, [placeholder loading](../../ui-elements/placeholder-loading.md#page-top)

![](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/interaction/media_1d923627c7b203317770a3559572ec6e8df072794.png?width=750&format=png&optimize=medium)

*Message toast – example of a slow interaction (3,000 milliseconds default display time)*

An example of slow interaction timing is message toast behavior:

- **Entry:** The message toast should appear quickly after the triggering action to provide clear feedback.
- **Minimum display time**: By default, the toast stays visible for 3,000 milliseconds before the close animation starts. For longer messages, you can extend the display time.
- **Exit:** By default, the close animation takes 1,000 milliseconds to complete. If no animation is needed, you can set this to zero.

<a id="page-very-slow-more-than-3-seconds"></a>

### Very Slow (more than 3 seconds)

Response delays over 3 seconds can disrupt user flow and may lead to frustration or abandonment if you don’t handle them well. If delays can’t be avoided, provide visual feedback to reassure users. Use elements like content placeholders or progress indicators.

In some cases, time-related components – like message toasts – are meant to remain visible for long periods by design. This helps ensure users have enough time to read and process important information. Longer display times are acceptable when providing informative feedback without interrupting the user workflow.

- **Response time:** More than 3 seconds (over 3,000 milliseconds)
- **Feedback:** Clearly show users that the interaction may take a while
- **State updates:** May involve large operations or loading significant amounts of data
- **Examples:** Repetitive placeholders, busy indicators, progress indicators, AI-generated content, authentication processes

![](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/interaction/media_112cce5ace62d3a8a5015e5922e2d535ef6d975a9.png?width=750&format=png&optimize=medium)

*Busy indicator – example of a slow or very slow interaction (1-3 seconds display time)*

<a id="page-minimum-and-maximum-display-times"></a>

#### Minimum and Maximum Display Times

The recommended minimum display time is 500 milliseconds. This helps prevent flickering. Adjust this duration as needed to fit your specific use case.

If a process takes more than 10 seconds, show a more detailed progress animation, such as a placeholder animation.

An example of very slow interaction timing is the busy indicator:

- **Entry**: Only use a busy indicator for system operations that take 1,000 milliseconds or more. For faster operations, don’t show a busy indicator. If you need the busy indicator to appear instantly, set the delay time to 0 milliseconds.
- **Minimum display time**: Set a minimum display time of 500 milliseconds to prevent flickering. Adjust this duration if your use case requires it.
- **Maximum display time**: If a process takes more than 10 seconds, show more detailed progress, such as a placeholder animation.

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/foundations/interaction/timing": {"": "page-top", "timing": "page-top", "intro": "page-intro", "general-principles": "page-general-principles", "small-components": "page-small-components", "large-components": "page-large-components", "what-to-consider": "page-what-to-consider", "user-intent": "page-user-intent", "enter-and-exit": "page-enter-and-exit", "reveal-hidden-content": "page-reveal-hidden-content", "timing-groups": "page-timing-groups", "fast-up-to-100-milliseconds": "page-fast-up-to-100-milliseconds", "normal-100-to-1000-milliseconds": "page-normal-100-to-1000-milliseconds", "slow-1-3-seconds": "page-slow-1-3-seconds", "very-slow-more-than-3-seconds": "page-very-slow-more-than-3-seconds", "minimum-and-maximum-display-times": "page-minimum-and-maximum-display-times"}} -->
