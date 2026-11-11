# Wizard Floorplan

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/wizard)

The wizard floorplan allows users to complete a long or unfamiliar task by dividing it into sections and guiding the user through it.

<a id="tab-usage"></a>

[Sumber Usage](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/wizard/usage)

<a id="usage-intro"></a>

## Intro

The wizard floorplan allows users to complete a long or unfamiliar task by dividing it into sections and guiding the user through it. The wizard consists of the walkthrough screen, where the form sections are revealed in sequence after each one is completed, and the summary page, where the form is displayed in read-only mode for assessment and final submission. In general, you can use the wizard both in [full screen mode](../page-types/page-layouts/dynamic-page-layout.md#page-top) and in a [modal dialog](dialog.md#page-top). Beyond that, the wizard in full screen mode can also be used in a [flexible column layout](../page-types/page-layouts/flexible-column-layout.md#page-top).

![Wizard in full screen mode \- Steps](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/wizard/media_1dbf1c997b206d1453cc9a04b32c515252d4439a4.png?width=750&format=png&optimize=medium)

*Wizard in full screen mode \- Steps*

![Wizard in a modal dialog \- Steps](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/wizard/media_114d0173b9aeaa081bd65d536db14cf24b37fdf15.png?width=750&format=png&optimize=medium)

*Wizard in a modal dialog \- Steps*

<a id="usage-usage"></a>

## Usage

<a id="usage-wizard-in-full-screen-mode"></a>

### Wizard in Full Screen Mode

<a id="usage-when-to-use-the-wizard-floorplan"></a>

#### When to Use the Wizard Floorplan

The wizard aims to help users by dividing large or complex tasks into segments. Use the wizard if the user has to accomplish a long task (such as filling out a long questionnaire) or a task that is unfamiliar to the user. The flow should consist of a minimum of 3 and a maximum of 8 steps.

You can use the wizard for both create and edit scenarios. For edit scenarios, you can either offer a wizard or let users edit the object page directly, depending on your use case.

<a id="usage-when-not-to-use-the-wizard-floorplan"></a>

#### When Not to Use the Wizard Floorplan

If you have a task with only 2 steps or a format that the user is familiar with (for example, it is part of their daily routine), do not use the wizard as it only adds unnecessary clicks to the process. If your process needs more than 8 steps, the wizard will not support those steps, as the process is too long and can be confusing for the user. In this case, consider restructuring the task.

Consider whether the classic edit screens ([edit flow](../foundations/best-practices/global-patterns/object-handling/manage-objects.md#page-top) or [object page](../page-types/floorplans/object-page.md#page-top)) are more suitable for your use case.

<a id="usage-wizard-in-a-modal-dialog"></a>

### Wizard in a Modal Dialog

<a id="usage-when-to-use-the-wizard-in-a-modal-dialog"></a>

#### When to Use the Wizard in a Modal Dialog

We recommend using the wizard in a modal dialog if:

- The wizard is closely connected to the triggering page, and the user needs to return to that page quickly.
- Users need to be able to open the wizard from any part of the product/page.
- The size of the wizard needs to be flexible.

<a id="usage-when-not-to-use-the-wizard-in-a-modal-dialog"></a>

#### When Not to Use the Wizard in a Modal Dialog

Don’t use the wizard in a modal dialog if the app you are using is a standalone application that has no relation to the page it has been triggered from. Instead, use it in a [dynamic page layout](../page-types/page-layouts/dynamic-page-layout.md#page-top).

<a id="usage-structure"></a>

## Structure

The wizard has two screens: the **walkthrough screen**, where users complete a segmented task, and the **summary screen**, where they can check the data they are about to submit. Wizard content is not restricted to forms; you can also use other elements, such as a [value help dialog](value-help-dialog.md#page-top).

<a id="usage-walkthrough-screen"></a>

### Walkthrough Screen

After triggering the wizard from a floorplan, the user is taken to the main walkthrough screen, which shows only the first section of the form. Users can also trigger the wizard app from another application, from the [launchpad](../foundations/integration-and-services/sap-fiori-launchpad/launchpad.md#page-top), or from a notification. The wizard always starts at the initial walkthrough page and ends after the user has clicked the main action (such as *Create* or *Submit*) on the summary screen.

The wizard comes with two different behaviors, which have different navigation patterns. Their usage depends on the use case.

<a id="usage-anchor-bar--one-page-behavior"></a>

#### Anchor Bar / One-Page Behavior

The [anchor bar](https://wiki.one.int.sap/wiki/pages/viewpage.action#anchor-bar-navigation1) behaves in the same way as the [anchor bar in an object page](../page-types/floorplans/object-page.md#usage-anchor-bar-navigation). It consists of a series of links (steps) that are arranged horizontally at the top of the page. Clicking a link navigates to the respective step on the page.

The *Next Step* button is only used on the walkthrough page. Once the user has filled out all the necessary fields, a *Next Step* button appears below the content, which allows the user to continue with the next section of the form. If the user needs to navigate to the previous section of the form, it is possible either to scroll up the page or to navigate back by using the progress bar. When the user has completed the last section of the wizard, the button label changes to *Review,* and the user is taken to the summary screen. On the summary screen, the user can use either the *Edit* button in the footer or the *Back* arrow to return to the wizard and edit any of the fields. The wizard footer is used to display the *Cancel* button, which exits the wizard. If the user has modified any fields, a data loss warning appears. If the form is long, and the user may have to save it before finishing, you can offer a *Save as Draft* option in the footer.

![Walkthrough screen in full screen layout used with an anchor bar](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/wizard/media_1d99f128721bac5d45fbdc456bdf17f4bcb1250b5.png?width=750&format=png&optimize=medium)

*Walkthrough screen in full screen layout used with an anchor bar*

1. Header toolbar with title
2. Progress bar
3. Completed step
4. Current step
5. Upcoming step
6. Step title (for example: 3 *. Payment*)
7. Action for the next step

<a id="usage-tab-bar"></a>

#### Tab Bar

As an alternative to the [anchor bar](../page-types/floorplans/object-page.md#usage-anchor-bar-navigation), you can also use the tab mode (property: rendermode, value: Page). It is visualized in the same way, but shows a series of tabs (steps). These are arranged horizontally at the top of the page and each represents a subpage. Clicking a tab displays the respective subpage.

Unlike the anchor bar, the tab bar comprises not only a *Next Step* button but also a *Previous Step* button. Place the *Next Step* button in the footer toolbar, as in the summary screen. As soon as users move to the following step, show an additional *Previous Step* button on the left. This follows the guidance for [action placement](../foundations/best-practices/global-patterns/action-placement.md#page-top): if the primary action (such as *Next Step*) is a forward path, it needs to appear to the right of the secondary action. In the case of the wizard, the secondary action is *Previous Step*. The negative path action *Cancel* remains unchanged.

After filling out all the necessary fields for a step, the user can navigate to the next step by clicking the *Next Step* button. To navigate back to the previous step, the user can either click the *Previous Step* button or use the progress bar at the top of the wizard. If you use tabs, each tab is a single wizard step.

When the user has completed the last wizard step of the walkthrough screen, the *Next Step* button changes to *Review*, and the user is taken to the summary screen. Since the tab bar is also used for the summary screen, the user can either use the *Previous Step* button to return to the prior wizard step or use the *Next Step* button, which changes to the *Create/Submit* button to finalize the wizard application.

To go back and edit entries for single wizard steps, the user can either use the *Edit* buttons on the summary screen or select the step in the progress bar. Beneath the *Next Step/Previous Step* buttons for processing the wizard, the wizard footer toolbar is also used to display the *Cancel* button, which exits the wizard.

If the user has modified any fields and navigates away, a data loss warning appears. If the form is long, and the user may have to save it before finishing, you can offer a *Save as Draft* option in the footer.

![Walkthrough screen in full screen layout used with a tab bar](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/wizard/media_18afc3012d67b37d3275856c0edd1042e1db38700.png?width=750&format=png&optimize=medium)

*Walkthrough screen in full screen layout used with a tab bar*

1. Dynamic page header with title
2. Progress bar
3. Completed step
4. Current step
5. Upcoming step
6. Dynamic page footer toolbar
7. Previous step button
8. Next step/finalizing button
9. Cancel button to exit wizard

The title in the header toolbar above the wizard remains unchanged during all the wizard steps. Align this title left, and make it clear to users where they are and what they are doing (for example, *New Sales Order* or *Sales Order 4815162342)*. Especially in edit scenarios, it is vital to give users a unique identifier for the object they are changing.

The progress bar below the header highlights the completed steps and the current step. It also allows the user to navigate between steps by clicking any of the circles. If there are multiple steps, and the screen width is reduced, the steps on the progress bar are grouped. This behavior is the same on smartphone, tablet, and desktop screens.

![Wizard tooltip – Grouped steps](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/wizard/media_1af62225ef657d9052d24d944d1fa753cc482cac4.png?width=750&format=png&optimize=medium)

*Wizard tooltip – Grouped steps*

In certain use cases, the steps in the wizard depend on the choices the user makes along the way. The user’s entries for one step determine the follow-on steps (“branching”). In these cases, a dotted line shows that more steps will follow.

![Wizard branching](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/wizard/media_1896f6011b2947ded5aa74099f0ede9e24bd97cba.png?width=750&format=png&optimize=medium)

*Wizard branching*

Since the wizard is a lightweight way to create or edit objects, applications can use a [quick confirmation popover](../foundations/best-practices/global-patterns/messaging/messaging.md#page-quick-confirmation-popover) instead of the heavier data loss message when the user selects *Cancel*.

If the wizard is used to **create** an object, the text in the popover should read *Discard this \<object\>?’* . If the wizard is used to **edit** an object, use the text **Discard changes?** In both cases, use *Discard* as the action on the popover.

![Structure – Quick confirmation](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/wizard/media_1025734a4f74b61cf1853e8e63e545625f68ff577.png?width=750&format=png&optimize=medium)

*Structure – Quick confirmation*

**Modifying dependent steps:** If there are steps that depend on each other (for example, a selection in step 2 triggers an additional step), and the user modifies the parent step, the dependent step is changed or deleted. Beforehand, the user is warned that data will be lost.

<a id="usage-summary-screen"></a>

### Summary Screen

On the summary screen, users can check all their entries before the object is actually created or changed. Depending on the use case, and whether the wizard is used with an anchor bar or a tab bar, the structure of the summary screen differs.

- If the wizard is used with an **anchor bar**, the summary screen has no progress bar or anchor navigation, and shows the form sections for all the steps in read-only mode.
- If the wizard is used with a **tab bar**, the summary screen is included as a step in the progress bar, and therefore the progress bar and the tab bar are still visible. It shows the form sections for all the steps.

To allow the user to go back and edit entries, provide an *Edit* button in each form section. Alternatively, users can click the *Previous Step* button or scroll up to go to the previous step/section.

On the summary page, show the finalizing action, such as *Create* or *Save*.

![Wizard summary page example](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/wizard/media_16693003653e96932a55a23162859b3bbf161f940.png?width=750&format=png&optimize=medium)

*Wizard summary page example*

<a id="usage-layout"></a>

## Layout

The wizard floorplan can be used in both the [dynamic page layout](../page-types/page-layouts/dynamic-page-layout.md#page-top) and in a modal dialog. It’s also possible to use the [flexible column layout](../page-types/page-layouts/flexible-column-layout.md#page-top). Since there are no subsequent pages after the wizard, it always occupies the rightmost column – there is no navigation from the wizard to a subsequent page. After completing (or canceling) the wizard, the user is always returned to the triggering page.

![Wizard in full screen layout used with tab bar](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/wizard/media_1da1007ffae74551229a9de855f790b928b6ae57c.png?width=750&format=png&optimize=medium)

*Wizard in full screen layout used with tab bar*

![Wizard in a modal dialog used with tab bar](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/wizard/media_17fac0f3d759eeab3e92d29be68f356bf25e32136.png?width=750&format=png&optimize=medium)

*Wizard in a modal dialog used with tab bar*

![Wizard in full screen layout used with anchor bar](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/wizard/media_1121d280f7656118e849f9e86e71496ed79bb39df.png?width=750&format=png&optimize=medium)

*Wizard in full screen layout used with anchor bar*

![Wizard in flexible column layout (2/3)](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/wizard/media_156a29cb382169a3ef8c54c19cb1d839e65c0a510.png?width=750&format=png&optimize=medium)

*Wizard in flexible column layout (2/3)*

![Wizard in flexible column layout (1/3)](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/wizard/media_1a164e1588ea7d6b3181a6dc6394715f6c197f28f.png?width=750&format=png&optimize=medium)

*Wizard in flexible column layout (1/3)*

<a id="usage-types"></a>

## Types

There are two types of wizard – “standard” and “branching” – which differ in terms of the functions they offer.

Use the [standard](https://ui5.sap.com/#/sample/sap.m.sample.Wizard/preview) type if:

- The total number of steps is known in advance.
- The number of steps does **not** change during usage.
- There is linear progression from one step to the next.

Use the [branching](https://ui5.sap.com/#/sample/sap.m.sample.WizardBranching/preview) type if:

- The total number of steps is not known.
- The number of steps **may** change during usage.
- There is non-linear progression. In other words, the user’s choice during one step determines which step comes next.

In both types of wizard you can let users skip steps. Label these steps as “[Optional](https://ui5.sap.com/#/sample/sap.m.sample.WizardCurrentStep/preview)”.

<a id="usage-styles"></a>

## Styles

In addition to the functional types, there are also different visual styles.

<a id="usage-numbers-and-icons"></a>

### Numbers and Icons

By default, both versions use a number inside a circle to represent each step. You can also use icons instead of numbers to help users identify the steps. If you plan to use icons, be sure to assign icons to *all* the steps (not just to some). Always choose unique, clearly distinguishable icons for each step.

![Steps represented by numbers](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/wizard/media_10d1195db44f4e3fbe883fb97be2607dc3d2e43f1.png?width=750&format=png&optimize=medium)

*Steps represented by numbers*

![Steps represented by icons](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/wizard/media_18b361c0b97aae8c5f582a1c1bf0a7ff8c0ebe0e7.png?width=750&format=png&optimize=medium)

*Steps represented by icons*

<a id="usage-labels"></a>

### Labels

To help users identify the individual steps even more easily, app developers can assign labels. As with icons, labels must be applied to all or none of the steps.

If there is enough horizontal space, all labels are shown.

![All labels are visible](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/wizard/media_1168f8ede6ef0fe14546454492953dc5fb4c415f1.png?width=750&format=png&optimize=medium)

*All labels are visible*

As the width is reduced, the label is only shown for the currently selected step.

![Labels \- reduced width](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/wizard/media_1f28199b59adfcaec4d8f36d55c2eccfc1b75a947.png?width=750&format=png&optimize=medium)

*Labels \- reduced width*

The unselected and outermost steps are stacked on top of each other to further accommodate the reduced space.

![Stacked labels](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/wizard/media_121c8b468a7814235c9396de9c1abb4843ebb981f.png?width=750&format=png&optimize=medium)

*Stacked labels*

To access steps inside a stack, users click can open a list of hidden steps.

![Labels \- stacked popover](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/wizard/media_12ece9651b632b18b957b6d62d9ff17e9da10dde4.png?width=750&format=png&optimize=medium)

*Labels \- stacked popover*

<a id="usage-optional-steps"></a>

#### Optional Steps

For optional steps, add an *(Optional)* label. Place the *(Optional)* label **below** the content label for the step.

Do

![Correct: '(Optional)' label below the content label for the step](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/wizard/media_14151160fb7930b4fe11a72894620899157d4fc94.png?width=750&format=png&optimize=medium)

*Correct: '(Optional)' label below the content label for the step*

<a id="usage-explanatory-texts"></a>

### Explanatory Texts

Ideally, the headlines and field labels for each step should provide enough information for users to complete their tasks. However, if additional explanations are needed, applications can put a simple text underneath a step headline – either via the [sap.m.Text](https://ui5.sap.com/#/entity/sap.m.Text/samples) or the [sap.m.FormattedText](https://ui5.sap.com/#/entity/sap.m.FormattedText/samples) control.

<a id="usage-responsiveness-and-adaptiveness"></a>

## Responsiveness and Adaptiveness

The wizard floorplan is available in the sizes: S, M, L and XL. This is also applicable to the wizard in a modal dialog.

As the size being used highly orientates on the content and the space that is needed for it, there aren’t any fixed sizes available. For a wizard with a lot of content, in modal dialog it is recommended to use width of 80% and height of 70%. For less content, the size of the modal dialog should match the content.

![Wizard \- Size L](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/wizard/media_1e7fa7abb23967f7eab0e71bb9bf137d05b6e6970.png?width=750&format=png&optimize=medium)

*Wizard \- Size L*

![Wizard \- Size M](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/wizard/media_162015b61761fe8046470db3e14384db7b7d46c7c.png?width=750&format=png&optimize=medium)

*Wizard \- Size M*

![Wizard \- Size S](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/wizard/media_19eb075e9f7b84be873291c0ffe1bd582294744c6.png?width=750&format=png&optimize=medium)

*Wizard \- Size S*

![Wizard modal dialog \- Size L](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/wizard/media_1e476f3e059c0217a487c1a43bba1e98ad6818bb7.png?width=750&format=png&optimize=medium)

*Wizard modal dialog \- Size L*

![Wizard modal dialog \- Size M](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/wizard/media_1f047a0dace3c16a2279db67ad5b3af070fc8294c.png?width=750&format=png&optimize=medium)

*Wizard modal dialog \- Size M*

![Wizard modal dialog \- Size S](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/wizard/media_1233111848e8a9877b8e07bab051aea9312076d7a.png?width=750&format=png&optimize=medium)

*Wizard modal dialog \- Size S*

If there is not much content available with a lot of whitespace around it, the wizard in a modal dialog could look like this:

![Micro wizard \- Size M (1)](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/wizard/media_1540df0f77ce9d2913050d68e4d542c64fcd07757.png?width=750&format=png&optimize=medium)

*Micro wizard \- Size M (1)*

![Micro wizard \- Size M (2)](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/wizard/media_191def524c863034cc9e9ed38ee44a0302f1f6108.png?width=750&format=png&optimize=medium)

*Micro wizard \- Size M (2)*

![Micro wizard \- Size S](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/wizard/media_13387fc9ace9e96d4b1c3688b11a0c1e9387f2ead.png?width=750&format=png&optimize=medium)

*Micro wizard \- Size S*

The wizard in full screen layout as well as in the modal dialog supports all common screen sizes and is available in [cozy and compact modes](../foundations/visual/cozy-compact.md#page-top), as well as high-contrast black (HCB).

On small screen if the space needed for the action buttons located in the footer toolbar (Previous/Next step) is not enough an overflow appears on the right side, containing the cancel button.

![Wizard modal dialog overflow behavior \- Size S](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/wizard/media_1ede5c18d7085bf29641bf4c1f00dbb52d9592171.png?width=750&format=png&optimize=medium)

*Wizard modal dialog overflow behavior \- Size S*

<a id="usage-behavior-and-interaction"></a>

## Behavior and Interaction

<a id="usage-initial-focus"></a>

### Initial Focus

When the wizard is first loaded, focus on the first editable control in the first step.

Exceptions:

- The user opens a page using a link that jumps directly to a specific step. In this case, focus on the first editable control in this step.
- The user opens the wizard using one of the *Edit* actions from the review screen. In this case, focus on the first editable control in the selected editing step.

<a id="usage-error-and-draft-handling"></a>

### Error and Draft Handling

<a id="usage-error-handling"></a>

#### Error Handling

Error handling is done via [message popovers](message-popover.md#page-top). When the user clicks the button for the next step, the form sections and fields are validated. When the user clicks the *Create* button on the summary page, the entire form is validated. If there are any errors, the message popover is displayed, and clicking any of the error items scrolls the page to the relevant field, which is also highlighted in red.

Section validation differs from validation of the entire form:

- Section validation: Validates the entries in the form fields.
- Form validation: Checks the entire form for back-end system errors (such as duplicated data entry).

<a id="usage-draft-handling"></a>

#### Draft Handling

If a draft already exists when a user enters the wizard, show a dialog to inform the user. For more information, see [Draft Handling](../foundations/best-practices/global-patterns/object-handling/draft-handling.md#page-top).

<a id="usage-expand-to-full-screen"></a>

### Expand to Full Screen

If the wizard is displayed in a modal dialog, the user can switch between the standard size and a near [full screen](https://sapui5nightly.int.sap.eu2.hana.ondemand.com/) size. This is done by clicking the *Enter Full Screen* icon :icon-full-screen on the top-right corner.

![Wizard modal dialog \- Expand to near full screen size](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/wizard/media_1dc388f38cd4942c2e4904024e1d39d50de9a7a43.png?width=750&format=png&optimize=medium)

*Wizard modal dialog \- Expand to near full screen size*

<a id="usage-resizing--dragging"></a>

### Resizing \& Dragging

<a id="usage-resizing"></a>

#### Resizing

If the wizard is in a [dialog](dialog.md#page-top), we advise against allowing users to resize the dialog freely. This distracts users and prevents them from solving their tasks quickly.

<a id="usage-dragging"></a>

#### Dragging

If the wizard is in a [dialog](dialog.md#page-top), you can allow users to drag and drop the dialog to a different position on the page by clicking on the top of the dialog window. This can be helpful if the user needs information from the underlying page.

<a id="usage-busy-states"></a>

### Busy States

You can also use [busy states](busy-state.md#page-top). Currently, there are two different types of busy states available. One for initiating the wizard from a floorplan, and another for loading the single content parts of a wizard step.

<a id="usage-initiating-the-wizard-from-a-floorplan"></a>

#### Initiating the Wizard from a Floorplan

If initiating the wizard from a floorplan takes longer than one second, the control shows a [busy state](busy-state.md#page-top). As soon as the wizard is available, the busy state is removed, and the single parts of the wizard step are loaded.

![Busy state \- Initiating wizard from a floorplan (example)](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/wizard/media_1e1a68a3f41ca0f28dd1d9b94db6b208d6ef833ca.png?width=750&format=png&optimize=medium)

*Busy state \- Initiating wizard from a floorplan (example)*

<a id="usage-loading-the-single-parts-of-a-wizard-step"></a>

#### Loading the Single Parts of a Wizard Step

If loading the single parts of a wizard step takes longer than one second, set the control to the [busy state](busy-state.md#page-top). If loading was successful, the busy indicator is removed and the content is shown. If loading wasn’t successful, the busy indicator is removed, an error [message strip](message-strip.md#page-top) appears, and the content isn’t shown.

![Busy state \- Loading the single parts of a wizard step (successful)](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/wizard/media_1f91515c6caccd3afc54c76375840fcacbf24d474.png?width=750&format=png&optimize=medium)

*Busy state \- Loading the single parts of a wizard step (successful)*

![Busy state \- Loading the single parts of a wizard step (not successful)](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/wizard/media_1a78067f19c40613829a3c9281f6566fbda5c9bcf.png?width=750&format=png&optimize=medium)

*Busy state \- Loading the single parts of a wizard step (not successful)*

<a id="usage-dynamic-page"></a>

### Dynamic Page

<a id="usage-header"></a>

#### Header

Even though the wizard floorplan consumes the [dynamic page](../page-types/page-layouts/dynamic-page-layout.md#page-top), the wizard header does not allow snapping. The wizard floorplan comes with its own step-based header that already saves space.

<a id="usage-footer-toolbar"></a>

#### Footer Toolbar

The footer toolbar of the wizard floorplan conforms to the standard dynamic page layout and uses the sap.m.bar control.

hint

If you use the wizard in a dynamic page layout, set the height of the wizard to “auto” instead of “100%”. Otherwise, a scrollbar issue may occur.

<a id="usage-resources"></a>

## Resources

<a id="usage-elements-and-controls-1"></a>

#### Elements and Controls

- [Dynamic Page](../page-types/page-layouts/dynamic-page-layout.md#page-top) (guidelines)
- [Form](form.md#page-top) (guidelines)

<a id="usage-implementation-1"></a>

#### Implementation

- [Form](https://ui5.sap.com/#/entity/sap.ui.layout.form.Form) (SAPUI5 samples)
- [Wizard](https://ui5.sap.com/#/entity/sap.m.Wizard) (SAPUI5 samples)
- [Form](https://ui5.sap.com/#/api/sap.ui.layout.form.Form) (SAPUI5 API reference)
- [Wizard](https://ui5.sap.com/#/api/sap.m.Wizard) (SAPUI5 API reference)

<!-- SAP Fiori tabs: /design-system/fiori-design-web/v1-154/ui-elements/wizard/usage -->

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/ui-elements/wizard": {"": "page-top", "wizard-floorplan": "page-top", "usage": "tab-usage", "intro": "usage-intro", "wizard-in-full-screen-mode": "usage-wizard-in-full-screen-mode", "when-to-use-the-wizard-floorplan": "usage-when-to-use-the-wizard-floorplan", "when-not-to-use-the-wizard-floorplan": "usage-when-not-to-use-the-wizard-floorplan", "wizard-in-a-modal-dialog": "usage-wizard-in-a-modal-dialog", "when-to-use-the-wizard-in-a-modal-dialog": "usage-when-to-use-the-wizard-in-a-modal-dialog", "when-not-to-use-the-wizard-in-a-modal-dialog": "usage-when-not-to-use-the-wizard-in-a-modal-dialog", "structure": "usage-structure", "walkthrough-screen": "usage-walkthrough-screen", "anchor-bar--one-page-behavior": "usage-anchor-bar--one-page-behavior", "tab-bar": "usage-tab-bar", "summary-screen": "usage-summary-screen", "layout": "usage-layout", "types": "usage-types", "styles": "usage-styles", "numbers-and-icons": "usage-numbers-and-icons", "labels": "usage-labels", "optional-steps": "usage-optional-steps", "explanatory-texts": "usage-explanatory-texts", "responsiveness-and-adaptiveness": "usage-responsiveness-and-adaptiveness", "behavior-and-interaction": "usage-behavior-and-interaction", "initial-focus": "usage-initial-focus", "error-and-draft-handling": "usage-error-and-draft-handling", "error-handling": "usage-error-handling", "draft-handling": "usage-draft-handling", "expand-to-full-screen": "usage-expand-to-full-screen", "resizing--dragging": "usage-resizing--dragging", "resizing": "usage-resizing", "dragging": "usage-dragging", "busy-states": "usage-busy-states", "initiating-the-wizard-from-a-floorplan": "usage-initiating-the-wizard-from-a-floorplan", "loading-the-single-parts-of-a-wizard-step": "usage-loading-the-single-parts-of-a-wizard-step", "dynamic-page": "usage-dynamic-page", "header": "usage-header", "footer-toolbar": "usage-footer-toolbar", "resources": "usage-resources", "elements-and-controls-1": "usage-elements-and-controls-1", "implementation-1": "usage-implementation-1"}, "/design-system/fiori-design-web/v1-154/ui-elements/wizard/usage": {"": "tab-usage", "intro": "usage-intro", "usage": "usage-usage", "wizard-in-full-screen-mode": "usage-wizard-in-full-screen-mode", "when-to-use-the-wizard-floorplan": "usage-when-to-use-the-wizard-floorplan", "when-not-to-use-the-wizard-floorplan": "usage-when-not-to-use-the-wizard-floorplan", "wizard-in-a-modal-dialog": "usage-wizard-in-a-modal-dialog", "when-to-use-the-wizard-in-a-modal-dialog": "usage-when-to-use-the-wizard-in-a-modal-dialog", "when-not-to-use-the-wizard-in-a-modal-dialog": "usage-when-not-to-use-the-wizard-in-a-modal-dialog", "structure": "usage-structure", "walkthrough-screen": "usage-walkthrough-screen", "anchor-bar--one-page-behavior": "usage-anchor-bar--one-page-behavior", "tab-bar": "usage-tab-bar", "summary-screen": "usage-summary-screen", "layout": "usage-layout", "types": "usage-types", "styles": "usage-styles", "numbers-and-icons": "usage-numbers-and-icons", "labels": "usage-labels", "optional-steps": "usage-optional-steps", "explanatory-texts": "usage-explanatory-texts", "responsiveness-and-adaptiveness": "usage-responsiveness-and-adaptiveness", "behavior-and-interaction": "usage-behavior-and-interaction", "initial-focus": "usage-initial-focus", "error-and-draft-handling": "usage-error-and-draft-handling", "error-handling": "usage-error-handling", "draft-handling": "usage-draft-handling", "expand-to-full-screen": "usage-expand-to-full-screen", "resizing--dragging": "usage-resizing--dragging", "resizing": "usage-resizing", "dragging": "usage-dragging", "busy-states": "usage-busy-states", "initiating-the-wizard-from-a-floorplan": "usage-initiating-the-wizard-from-a-floorplan", "loading-the-single-parts-of-a-wizard-step": "usage-loading-the-single-parts-of-a-wizard-step", "dynamic-page": "usage-dynamic-page", "header": "usage-header", "footer-toolbar": "usage-footer-toolbar", "resources": "usage-resources", "elements-and-controls-1": "usage-elements-and-controls-1", "implementation-1": "usage-implementation-1"}} -->
