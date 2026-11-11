# Form / Simple Form

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/form)

A form is used to present data to the user and to allow users to enter data in a structured way.

<a id="page-sapuilayoutformform--sapuilayoutformsimpleform"></a>

#### sap.ui.layout.form.Form \| sap.ui.layout.form.SimpleForm

<a id="tab-usage"></a>

[Sumber Usage](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/form/usage)

information

This article contains general design guidelines for all forms. The guidelines also apply for smart forms.

For additional hints on smart forms, you can still refer to the existing [Forms / Simple Forms / Smart Forms](form.md#page-top) article for guideline version 1.52. However, please note that this page is no longer updated.

<a id="usage-intro"></a>

## Intro

A form is used to present data to the user and to allow users to enter data in a structured way.

The form acts as a container for other UI elements (such as [labels](label.md#page-top), [input fields](input-field.md#page-top), [checkboxes](checkbox.md#page-top), and [sliders](slider.md#page-top)), while structuring these into a specific layout.

In SAPUI5, forms can be built using two different controls:

- Form – [sap.ui.layout.form.Form](https://sapui5nightly.int.sap.eu2.hana.ondemand.com/#/api/sap.ui.layout.form.Form.html) (API)
- Simple form – [sap.ui.layout.form.SimpleForm](https://sapui5nightly.int.sap.eu2.hana.ondemand.com/#/api/sap.ui.layout.form.SimpleForm.html) (API)

With a **form**, you can easily layout a list of properties and input fields. A form is structured into form containers. Each form container consists of form elements. And each form element consists of a [label](label.md#page-top) and an [input field](input-field.md#page-top).

The **simple form** control gives you the possibility to achieve the same result as with the form control, but in a much easier way. Inside a simple form, a form control is created along with its form containers and form elements:

- The layout and structure are defined by the content that is entered.
- Form containers and form elements are created automatically according to the content type.
- A title ([sap.ui.core.Title](https://sapui5nightly.int.sap.eu2.hana.ondemand.com/#/api/sap.ui.core.Title.html) (API)) automatically starts a new form group (form container), and a label ([sap.m.Label](https://sapui5nightly.int.sap.eu2.hana.ondemand.com/#/api/sap.m.Label.html) (API)) automatically starts a new row (form element).
- All other controls following this label will be assigned to its row (form element).

<a id="usage-types"></a>

## Types

There are three types of forms:

- Display-only: the data is presented only as label-value field pairs without editable fields.
- Editable: the data is presented as label-input field pairs, so users can enter data.
- Mixed: some fields are editable and some are not.

![Form in display-only mode](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/form/media_1d63a4170d01a5c0934425974c4c1e1e0075d3323.png?width=750&format=png&optimize=medium)

*Form in display-only mode*

![Form in edit mode](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/form/media_16842f7b5566922cbe57d31b9d5dc53286d9b1354.png?width=750&format=png&optimize=medium)

*Form in edit mode*

hint

The property **editable** of the **form** and **simple form** only changes the height of labels for vertical alignment to a field (editable \= true) or text (editable \= false). With the form and simple form, it does **not** switch the whole form between editable and read-only mode, thus changing fields into text and vice versa.

information

Please consider, that a read-only state of an input element behaves differently (no border and background of the field) within the **sap.ui.comp.smartform.SmartForm**.

<a id="usage-responsiveness"></a>

## Responsiveness

The default settings of the control are not ideal for all possible use cases. Instead, applications can use one of the [various layouts](form.md#usage-various-layouts) for the S, M, L and XL sizes.

<a id="usage-column-layout"></a>

### Column Layout

The [ColumnLayout](https://sapui5nightly.int.sap.eu2.hana.ondemand.com/#/api/sap.ui.layout.form.ColumnLayout) control renders a form group in a column-based responsive way. Depending on its size, the group is divided into one or more columns.

- XL – max. 6 columns
- L – max. 3 columns
- M – max. 2 columns
- S – 1 column

For size XL, we recommend using the full 6 columns for large forms with a lot of content. This gives you greater flexibility when organizing the content and the form groups.​

To make better use of screen space and give users a better overview without scrolling, you can balance form groups across multiple columns. The group elements are spread out into columns, depending on the number of group elements and their size.

Example:

- 4 columns and 2 groups: each group will use 2 columns.
- 3 columns and 2 groups: the larger one will use 2 columns, the smaller one 1 column.

The size of a group element will be determined by the number of visible elements assigned to it. If there are more groups than columns, every group uses only one column. So the last row of the form control will not be fully used. This will result in white space.

The form elements are spread out to the columns of a group arranged in a newspaper-like order. The position of the labels and fields depends on the size of the used column. If there is enough space, the labels are next to the fields, otherwise above the fields.

If you use the default form settings, each form group is displayed in a separate column. Depending on the size of the form group, this can mean that users need to scroll down to see the full form, even though there is unused space on the right side of the screen.

The examples show how forms with one and two form groups are displayed with and without layout balancing.

![One form group with default arrangement](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/form/media_114e33b850277f4c2c78467169d316364799638ad.png?width=750&format=png&optimize=medium)

*One form group with default arrangement*

![One form group with balanced column layout](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/form/media_1debb5b530519d2af70dd200756e17b72629d008a.png?width=750&format=png&optimize=medium)

*One form group with balanced column layout*

![Two form groups with default arrangement](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/form/media_1545c71d71532db6209d50163f9c965410ad72adb.png?width=750&format=png&optimize=medium)

*Two form groups with default arrangement*

![Two form groups with balanced column layout](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/form/media_18913d6c66ac14ea95aaa0caba951d1dc9d1bf26c.png?width=750&format=png&optimize=medium)

*Two form groups with balanced column layout*

<a id="usage-responsive-grid-layout"></a>

### Responsive Grid Layout

The responsive grid layout is a form using a responsive grid. Depending on the available space, the groups are rendered in one or multiple columns, and the labels are rendered in the same row as the fields or above the fields. This behavior can be influenced by the properties of this layout control.

By using the responsive grid layout, the form offers a responsive layout based on a 12-column grid. There are two breakpoints, which result in three supported sizes: L, M, and S. These breakpoints are not the L, M, and S breakpoints of the page. In contrast to the page breakpoints, which react to the screen width, the breakpoints of the responsive grid layout react to the width of the form.

**Note:** For downward compatibility reasons, the default form layout control for the form and simple form is the column layout, not the responsive grid layout. Therefore, you need to assign the responsive grid layout manually to each form or simple form by using the layout property.

<a id="usage-breakpoints"></a>

### Breakpoints

**Size S** reaches up to 600 px. This means that as soon as the width of the form reaches 601 px, it changes from S to M, because the default value of breakpointM is 600\. The value of breakpointM is the first value of the smaller size.

![Form with breakpointM – Size S](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/form/media_16f7561320935325dcbe16d57aff8ee4734cabcb5.png?width=750&format=png&optimize=medium)

*Form with breakpointM – Size S*

![Form with breakpointM – Size M](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/form/media_1a3e04f3f78b4524e66e3cd6db1a9307ee07a12f1.png?width=750&format=png&optimize=medium)

*Form with breakpointM – Size M*

The property breakpointL between sizes L and M works in the same way: **Size M** reaches from 601 px to 1024 px. This means that as soon as the width of the form reaches 1025 px, it changes from M to L, because the default value of breakpointL is 1024\.

![Form with breakpointL – Size M](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/form/media_14f3eefc14dc65a0b2aed39ec011a1f04ff20992d.png?width=750&format=png&optimize=medium)

*Form with breakpointL – Size M*

![Form with breakpointL – Size L](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/form/media_17b7ab0bd76ce10a513c72d171e5e3c6ce619e775.png?width=750&format=png&optimize=medium)

*Form with breakpointL – Size L*

Also the property breakpointXL between sizes L and XL works in the same way as before: **Size L** reaches from 1025 px to 1440 px. This means that as soon as the width of the form reaches 1441 px, it changes from L to XL, because the default value of breakpointXL is 1440\.

![Form with breakpointXL – Size L](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/form/media_102fb5fabc88946318d2f98a64ba8ede1d989c8c5.png?width=750&format=png&optimize=medium)

*Form with breakpointXL – Size L*

![Form with breakpointXL – Size XL](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/form/media_19e7c38496794a468a7a0f10510247180314bb939.png?width=750&format=png&optimize=medium)

*Form with breakpointXL – Size XL*

In general if the page width changes to a smaller size, the width of the form in the next smaller breakpoint is usually reached **before** the width of the page reaches its breakpoints in that size. For example the width of a form reaches breakpoints M to S before the width of the page reaches the breakpoints from M to S. This happens due to the padding of the container in which the form is placed.

![Padding of a container](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/form/media_118b86b1a695f6f8d2c7d5ddd6445b8084b5d55d6.png?width=750&format=png&optimize=medium)

*Padding of a container*

hint

To set the form’s breakpoints individually and to synchronize it with the breakpoints of the page, you can use the **breakpointS** / **breakpointM** / **breakpointL** / **breakpointXL.** If you are using a simple form, set these properties directly in the simple form control.

<a id="usage-label-field-ratio"></a>

### Label-Field Ratio

For each size, you can define how many grid columns are used for **labels** (labelSpanXL, labelSpanL, labelSpanM, labelSpanS), **fields** (implicitly), and **empty grid columns** (emptySpanXL, emptySpanL, emptySpanM, emptySpanS).

The optional empty grid columns are placed after the input elements. They avoid excessive stretching of the input fields. This ratio is displayed as **x: y :z**, where x is the number of grids used by the **labels**, y stands for the **fields**, and z for **empty columns**.

We highly recommend to change the default of the label-field-ratio according to your app’s needs. For more information, see the recommended layouts in the Layout section.

![Form with a label-field ratio of 3:5:4](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/form/media_118c74d0dc4f71cf57e53661ab2ebefd74874da41.png?width=750&format=png&optimize=medium)

*Form with a label-field ratio of 3:5:4*

hint

To make the properties labelSpanXL, labelSpanL, labelSpanM, and labelSpanS in the responsive grid layout work as expected (e.g. labelSpanL sets the label span in size L) in Forms and SimpleForms, you must change the property **adjustLabelSpan** from its default true to **false**.

Otherwise..

- labelSpanL is used for labels in forms with several form groups arranged in **more than one column**; it applies for both – M and L screen sizes.
- labelSpanM is used for labels in forms arranged in **one column**; it also applies for both M and L screen sizes.
- The default value of the property **adjustLabelSpan** is set to true for reasons of backward compatibility.

Input controls like [input fields](input-field.md#page-top) can be displayed in both – cozy and compact mode (for more information, see [content density (cozy and compact)](../foundations/visual/cozy-compact.md#page-top). To horizontally align a label next to a field, the form has different CSS in cozy mode and compact mode.

<a id="usage-size-s-smartphones-and-dialogs"></a>

### Size S (Smartphones and Dialogs)

The form and simple form use a **single-column layout** within the responsive grid layout in **size S** by default. This means that the form groups are positioned below each other in a single column and the labels are positioned above the fields to avoid truncation of the labels.

The label-field ratio is **12:12:0** by default:

- 12 grid columns of the responsive grid layout are used by the labels.\
  (A label handles the space of a whole row.)
- 12 grid columns of the responsive grid layout are used by the fields.\
  (A field handles the space of a whole row.)
- 0 grid columns of the responsive grid layout are used by empty columns.\
  (There is no empty space on the right of the field.)

![Form in size S (12:12:0)](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/form/media_1bb10aef7cc249d2ca805d45421ca8c46f0a533c8.png?width=750&format=png&optimize=medium)

*Form in size S (12:12:0)*

<a id="usage-size-m"></a>

### Size M

**Size M** of the form and simple form also has a **single-column layout** within the responsive grid layout by default. However, in size M the labels are positioned in the same row as the corresponding input field or value, and form groups are positioned below each other.

The label-field ratio is **2:10:0** by default:

- 2 grid columns of the responsive grid layout are used by the labels.
- 10 grid columns of the responsive grid layout are used by the fields.
- 0 columns of the responsive grid layout are used by empty columns.

**Please change the default 2:10:0 according to your app’s needs** (see the recommended layouts in the Layout section).

![Form in size M (2:10:0)](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/form/media_1a71d2571fb933f2a46244d9a7d990c8a8c26c4da.png?width=750&format=png&optimize=medium)

*Form in size M (2:10:0)*

<a id="usage-size-l"></a>

### Size L

The form and simple form in **size L** use a **two-column layout** within the responsive grid layout by default. That means that the form groups are placed next to each other to have all the information on one screen and to avoid scrolling. In these columns, the labels are positioned in the same row as the corresponding input field or value. So the form groups adopt the Z layout (reading direction in rows, not in columns).

The label-field ratio is **4:8:0** by default:

- 4 grid columns of the responsive grid layout are used by the labels.
- 8 grid columns of the responsive grid layout are used by fields.
- 0 grid columns of the responsive grid layout are used by empty columns.

![Form in size L (4:8:0)](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/form/media_12aec20a22d24d702a4652db7df945f1a4aaca24b.png?width=750&format=png&optimize=medium)

*Form in size L (4:8:0)*

<a id="usage-size-xl"></a>

### Size XL

Like the form and the simple form in **size L**, the **size XL** uses also a **two-column layout** within the responsive grid layout by default. To have all the information on one screen and avoid scrolling, the form groups are placed next to each other. In these columns, the labels are positioned in the same row as the corresponding input field or value. The form groups adopt the Z layout.

The label-field ratio for size XL is **4:8:0** (technically the value is set to -1 and inherits the value of size L, see also the development hint below) by default:

- 4 grid columns of the responsive grid layout are used by labels.
- 8 grid columns of the responsive grid layout are used by fields.
- 0 grid columns of the responsive grid layout are used by empty columns.

![Form in size XL (4:8:0)](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/form/media_109f40e2f74a6970e5660805d877758ce99d2e0ae.png?width=750&format=png&optimize=medium)

*Form in size XL (4:8:0)*

hint

For forms and simple forms, the value of the properties **labelSpanXL**, **emptySpanXL** and **columnsXL** are set to -1 and inherit the value of size L (to enable backward compatibility).

<a id="usage-layout"></a>

## Layout

<a id="usage-one-page-one-form"></a>

### One Page, One Form

If a **form contains only one group**, do not use a group title – instead, use the **form title**.

![Form with only one group (form title)](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/form/media_1e53c793a62eeb342c49d92448ef25785a29d7043.png?width=750&format=png&optimize=medium)

*Form with only one group (form title)*

If the **form is the only element** on the page and if it has more than one group, you can use the **group titles** to capture the groups.

![Form with several groups (no form title)](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/form/media_140f49d6a2f9618e24e2f6f340a914698ec5d53a4.png?width=750&format=png&optimize=medium)

*Form with several groups (no form title)*

If the **form is one of several elements** on the page, such as tables and lists, use the **form title** as its caption.

![A form as one of several elements on a page (form title)](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/form/media_1a5e3e766609e911ba1fe4be4d87baf132c2fd831.png?width=750&format=png&optimize=medium)

*A form as one of several elements on a page (form title)*

<a id="usage-one-page-many-forms"></a>

### One Page, Many Forms

If you want to emphasize that some groups are very distinct, use several forms on a page instead of one form with several groups. Visually this looks more separated than using a single form with several groups. Give each form a meaningful title. If necessary, you can structure each form with groups as well. In this case, also give the groups a title.

![Several forms on a page (emphasized groups)](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/form/media_1271ab1466e32b709a8aa13b7ce39ba53d118aeef.png?width=750&format=png&optimize=medium)

*Several forms on a page (emphasized groups)*

![Forms with several groups](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/form/media_185f3eaa0255b3997ac0ad1ba2d68c0cf1bbe7e66.png?width=750&format=png&optimize=medium)

*Forms with several groups*

<a id="usage-various-layouts"></a>

### Various Layouts

The following sections give guidance on how to configure the form so that it meets the needs of different sizes. Depending on where you place the form, we highly recommend changing the default and using one of the following layouts according to your app’s needs.

<a id="usage-size-s-smartphones-and-dialogs-1"></a>

#### Size S (Smartphones and Dialogs)

Retain the default behavior (single column layout with a label-field ratio **12:12:0**).

![Form in size S (12:12:0)](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/form/media_1bb10aef7cc249d2ca805d45421ca8c46f0a533c8.png?width=750&format=png&optimize=medium)

*Form in size S (12:12:0)*

<a id="usage-size-m-tablet--full-screen"></a>

#### Size M (Tablet) – Full Screen

If you place the form in the details part of a split screen, use a **single-column layout** with the label-field ratio **4:7:1** (4 grid columns used by the labels, 7 grid columns used by the fields, and 1 grid column used by empty columns).

![Form in a split screen – Size M (4:7:1)](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/form/media_1c47ab4bafbb785f67cb3560c3453180296a10a5a.png?width=750&format=png&optimize=medium)

*Form in a split screen – Size M (4:7:1)*

If you place the form in a full-screen app, use a **single-column layout** with the label-field ratio **3:5:4** (3 grid columns used by the labels, 5 grid columns used by the fields, and 4 grid columns used by empty columns).

![Form in full screen – Size M (3:5:4)](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/form/media_1ec54d9fcbbd543ed35a10a087ca8f4dc36156f22.png?width=750&format=png&optimize=medium)

*Form in full screen – Size M (3:5:4)*

As explained already in the section Responsiveness (Breakpoints), Size M goes down to 601 px. In this size, the 3:5:4 approach may not be wide enough for **longer labels and fields**. So if you expect long labels or input values, use the label-field ratio **4:8:0** (4 grid columns used by the labels, 8 grid columns used by the fields, and 0 grid columns used by empty columns).

![Form with long labels and fields – Size M (4:8:0)](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/form/media_1c4bd8b8344c765e984463591a1f1ee070e6fe453.png?width=750&format=png&optimize=medium)

*Form with long labels and fields – Size M (4:8:0)*

If you place the form in a full-screen app and it contains **several form groups**, use a **two-column layout** with its label-field ratio of **12:12:0** (12 grid columns used by the labels, 12 grid columns used by the fields, and 0 grid columns used by empty columns).

![Form with several form groups (two columns) – Size M (12:12:0)](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/form/media_1642eb370e58fb72d56c387eb9a6bca7de0c0bf90.png?width=750&format=png&optimize=medium)

*Form with several form groups (two columns) – Size M (12:12:0)*

hint

Unlike all other XL-L-M-S properties, labelSpanL and labelSpanM up to SAPUI5 version 1.34 did not follow the XL-L-M-S size paradigm. LabelSpanL set the label span in layouts that contain more than one column, and labelSpanM set the label span in layouts that contain only one column. This has been changed since version 1.34. Due to downward compatibility, the new parameter adjustLabelSpan was necessary. Also due to downward compatibility, its default value is ‘true’, which causes the old behavior of the labelSpan properties. To achieve the new, correct behavior of the labelSpan properties, you must set the property adjustLabelSpan to ‘false’.

<a id="usage-size-l-desktop-screens"></a>

#### Size L (Desktop Screens)

If the form contains a **single form group**, use a **single-column layout** with a label-field ratio of **3:5:4** (3 grid columns used by the labels, 5 grid columns used by the fields, and 4 grid columns used by empty columns).

![Form with a single form group (one column) – Size L (3:5:4)](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/form/media_1bd4881995e866bd6d1ba3f1de8a305b09fb3a84e.png?width=750&format=png&optimize=medium)

*Form with a single form group (one column) – Size L (3:5:4)*

If the form contains **multiple form groups**, you can also use a **two-column layout** with a label-field ratio of **12:12:0** (12 grid columns used by the labels, 12 grid columns used by the fields, and 0 grid columns used by empty columns). As explained already in the section Responsiveness (Breakpoints), Size L goes down to 1025 px. In this size, long labels that are put next to the fields might not fit on smaller L-sized screens (especially in split apps). Therefore labels are put above fields.

![Form with several form groups (two columns) – Size L (12:12:0)](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/form/media_176d0c4df7962ad4af08f471074a7db71b1fdcccc.png?width=750&format=png&optimize=medium)

*Form with several form groups (two columns) – Size L (12:12:0)*

hint

Unlike all other XL-L-M-S properties, labelSpanL and labelSpanM up to SAPUI5 version 1.34 did not follow the XL-L-M-S size paradigm. LabelSpanL set the label span in layouts that contain more than one column, and labelSpanM set the label span in layouts that contain only one column. This has been changed since version 1.34. Due to downward compatibility, the new parameter adjustLabelSpan was necessary. Also due to downward compatibility, its default value is ‘true’, which causes the old behavior of the labelSpan properties. To achieve the new, correct behavior of the labelSpan properties, you must set adjustLabelSpan to ‘false’.

<a id="usage-size-xl-desktop-wide-screens"></a>

#### Size XL (Desktop Wide Screens)

If the form contains a **single form group**, use a **single-column layout** with a label-field ratio of **3:5:4** (3 grid columns used by the labels, 5 grid columns used by the fields, and 4 grid columns used by empty columns).

![Form with a single form group (one column) – Size XL (3:5:4)](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/form/media_15a63e2963de4da241fdfe2c6b035419113111b40.png?width=750&format=png&optimize=medium)

*Form with a single form group (one column) – Size XL (3:5:4)*

The responsive grid layout has the new property **singleContainerFullSize**. This property enables you to insert empty columns in your form: You can for example then set the property columnsXL to 2, fill one column with the **single form group** in a label-field ratio of **4:8:0** (4 grid columns used by the labels, 8 grid columns used by the fields, and 0 grid columns used by empty columns), and leave the second column empty. For more information, see also the development hint below.

![Form with an empty column – Size XL (4:8:0)](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/form/media_121f5fdb25684a1d2385998d666b6063412a9b0e6.png?width=750&format=png&optimize=medium)

*Form with an empty column – Size XL (4:8:0)*

If the form is put into a full-screen app, with the property **singleContainerFullSize** you can also set columnsXL to 3, fill one column with the **single form group** in a label-field ratio of **12:12:0** (12 grid columns used by the labels, 12 grid columns used by the fields, and 0 grid columns used by empty columns), and leave the second and third columns empty.

![Form with single group in a column layout \- Size XL \- (12:12:0)](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/form/media_1ce9e3bf1bbeb3194696fb925e8c2c1e5aedb6ba3.png?width=750&format=png&optimize=medium)

*Form with single group in a column layout \- Size XL \- (12:12:0)*

If the form contains **multiple form groups**, you can also use a **two-column layout** with a label-field ratio of **4:8:0** (4 grid columns used by the labels, 8 grid columns used by the fields, and 0 grid columns used by empty columns).

![Form with multiple form groups (two columns) – Size XL (4:8:0)](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/form/media_109f40e2f74a6970e5660805d877758ce99d2e0ae.png?width=750&format=png&optimize=medium)

*Form with multiple form groups (two columns) – Size XL (4:8:0)*

If the form is put into a full-screen app and it contains **multiple form groups**, you can also use a **three-column layout** with a label-field ratio of **12:12:0** (12 grid columns used by the labels, 12 grid columns used by the fields, and 0 grid columns used by empty columns).

![Form with two form groups (three columns) – Size XL (12:12:0)](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/form/media_1afec0030631cdb1308e2968b410a745034c7b7cf.png?width=750&format=png&optimize=medium)

*Form with two form groups (three columns) – Size XL (12:12:0)*

![Form with three form groups (three columns) – Size XL (12:12:0)](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/form/media_12a0101a64b188ebc9cd3d071ad81268e1017fd65.png?width=750&format=png&optimize=medium)

*Form with three form groups (three columns) – Size XL (12:12:0)*

If you use a three-column layout for XL screens, do not use a two-column layout for L and M screens as it could create a lot of white space. In this case, use a single-column layout instead.

![Form with a lot of white space (two columns)](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/form/media_139c8910475966d795b146af4f3671a87d2509d5b.png?width=750&format=png&optimize=medium)

*Form with a lot of white space (two columns)*

![Form with less white space (single-column layout)](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/form/media_1cc09060aecea77db9802fb956503578be2f5dfe2.png?width=750&format=png&optimize=medium)

*Form with less white space (single-column layout)*

hint

Up to SAPUI5 version 1.34, a group in a form with only this single group covered the entire width, irrespective of the value of the properties columnsM/L. Therefore, it was not possible to create an empty column next to the single group. This had to be changed. However, the default value of columnsL has always been 2\. So if single groups no longer cover the entire form, all forms with a single group are automatically changed to two column forms in size L if the default value of the property columnsL has not been changed manually to 1\. Therefore, a new property had to be introduced: **singleContainerFullSize**.If you are using a simple form, set this property directly in the simple form control. Its default value is ‘true’, which reflects the old behavior. A single group covers the entire width of the form, irrespective of the values of the properties columnsM/L/XL. If it is set to ‘false’, the form with a single group has as many columns as the properties columnsM/L/XL are set to. The new behavior with the empty columns now can be achieved.

<a id="usage-components"></a>

## Components

The following UI elements can be placed in the form container:

- [Button](button.md) and [segmented button](button.md)
- [Checkbox](checkbox.md#page-top)
- [File uploader](https://sapui5nightly.int.sap.eu2.hana.ondemand.com/#/sample/sap.ui.unified.sample.FileUploaderBasic/preview)
- [Icon](../foundations/visual/iconography/icons.md#page-top)
- [Image](image.md#page-top)
- Input controls, such as the [combo box](combo-box.md#page-top), [multi-combo box](multi-combobox.md#page-top), [date picker](date-picker.md#page-top), [date/time picker](datetime-picker.md#page-top), [dynamic date](https://www.sap.com/internal/fiori-design-web/dynamic-date-range/), [time picker](time-picker.md#page-top), [input field](input-field.md#page-top), [multi-input field](multiinput.md#page-top), and [mask input](generic-mask-input.md#page-top).
- [Object number](object-display-elements.md#usage-object-number)
- [Object status](object-display-elements.md)
- [Progress indicator](progress-indicator.md#page-top)
- [Radio button](radio-button.md#page-top) and radio button group
- [Rating indicator](rating-indicator.md#page-top)
- [Search field](search.md#page-top)
- [Select](select.md#page-top)
- [Slider](slider.md#page-top)
- [Step input](step-input.md#page-top)
- [Switch](switch.md#page-top)
- [Text](text.md#page-top) and [text area](text-area.md#page-top)

<a id="usage-guidelines"></a>

## Guidelines

- Order the form logically from a user’s perspective. For example, ask for a user’s name before asking them for their address.
- Group related information by using form and group titles.
- Use Column layout instead of Responsive Grid layout, if possible.
- Try to arrange form groups (especially in size L and XL) in a way that the form:

  - Is easy to read and understand.
  - Does not contain too much white space (split groups if necessary).
- If you have combined fields that contain, for example, a postal code and the name of a city, you can provide one combined label (postal code and city) for this group.
- Less is more: try to minimize the number of labels and their corresponding fields as much as possible.
- If an input element is in an error or warning state, provide a meaningful message for the user. There is a corresponding property valueStateText in the sap.m.Input API.

<a id="usage-label"></a>

### Label

To avoid truncation, [labels](label.md#page-top) within forms wrap automatically.

Always aim to keep your labels as concise as possible. Remember that a label is **not** a help text. It must be meaningful, succinct, short, and descriptive. The purpose of the wrapping feature is to make the full label text legible and to help avoid unnecessary use of abbreviations. It is not intended as a fallback for very long labels.

- A label is **not** a help text. Give each field a meaningful label. Make labels succinct, short and descriptive.
- The label of a required field is marked with an asterisk (\*). There is a corresponding property in the API for this. **Do not write the asterisk manually in the label text.** Just use the corresponding property, and the asterisk will be inserted automatically.
- At the end of the label, the form container automatically inserts a colon (:), which is triggered by the style sheet. **Do not write the colon manually in the label text.**
- Use default settings for labels. (For example, labels are **not** supported for manual bold formatting.)

<a id="usage-label-alignment"></a>

### Label Alignment

- We generally recommend placing the label above the field. This is the most usable option, since it best supports the reading flow and avoids unnecessary eye movements.
- If there is enough space on the screen, you can right-align the labels next to the value. Right-aligned labels minimize the gap between the label and field, and give the eye one line to scan along. Only place labels next to the value if there is also enough space to allow for longer labels in other languages.

information

The [object page](../page-types/floorplans/object-page.md#page-top) can show up to four columns if the screen is wide enough. In most cases, the space available per form column is too narrow to display the label next to the field/value. Because of this, forms within the multi-column layout of an object page only support labels **above** the fields values. Label lengths can vary greatly, and placing the labels on top reduces the risk of truncation for both the label and the content.

<a id="usage-empty-state-indicator"></a>

### Empty State Indicator

If the form field doesn’t have a value, show an **empty state indicator** in display mode. This helps the user to better scan the form and perceive the field label and empty content as one unit.

![Empty state indicator](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/form/media_1758cdffb8b550aa72aeb3b9f52275e1b324380ac.png?width=750&format=png&optimize=medium)

*Empty state indicator*

hint

The empty indicator does not show by default. You need to activate it for the respective text (property: emptyIndicatorMode).

<a id="usage-unit-of-measurement"></a>

### Unit of Measurement

You can add the unit of measurement after certain input controls by using the layout options of the form. Examples of supported input controls include [multi-input field](multiinput.md#page-top), [select](select.md#page-top), [combo box](combo-box.md#page-top), [multi combo box](multi-combobox.md#page-top), and [mask input](generic-mask-input.md#page-top).

If you display the unit of measurement after the input control, make sure that it’s properly visualized and doesn’t wrap to the next row.

![Unit of measurement](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/form/media_1c9cd97c31265bde888b1db65a728ffd87c958beb.png?width=750&format=png&optimize=medium)

*Unit of measurement*

<a id="usage-amount-alignment"></a>

### Amount Alignment

When the form is in **edit mode** (label-value field pairs with editable and non-editable fields), **right-align** amounts.

When a form is in **display mode** (label-value field pairs without editable fields), **left-align** amounts to avoid large gaps between the labels and values, and to improve readability.

<a id="usage-data-loss-message"></a>

### Data Loss Message

Provide a data loss message if the user accidentally navigates away from the page (for example, if the user selects a list item in a list-detail layout and then clicks the the *Back* or *Home* button). For details about how the message is delivered and what text you can use, see [Message Handling](../foundations/best-practices/global-patterns/messaging/messaging.md#page-top).

<a id="usage-form-field-validation"></a>

### Form Field Validation

Provide form field validation which describes the validation points and the choreography associated with messaging. For more information, see [form field validation](form-field-validation.md#page-top).

![Field validation and validation report](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/form/media_16bc106e9b9ec9cde6dd2840c9245ec7531f519dc.png?width=750&format=png&optimize=medium)

*Field validation and validation report*

<a id="usage-input-assistance"></a>

### Input Assistance

Intelligent systems can help users by recommending appropriate content or suggesting an action or input the user may “prefer”. The system assists the user by entering data or filtering data. Typical examples might be a search phrase suggestion, an appropriate form template, or a set of suggested default values for certain fields, based on the user input and interaction history.

For more information, see [Designing Intelligent Systems – Input Assistance](../foundations/ai-and-joule-design/guidelines/recommendations.md).

<a id="usage-error-prevention"></a>

### Error Prevention

Help the user to avoid errors by using [input types](input-field.md#usage-types) (sap.m.InputTypes) and [mask input](generic-mask-input.md#page-top) (sap.m.MaskInput). The input fields automatically get a specific format, which helps prevent the user from making invalid entries.

Always start with the least complex control (for example, use select instead of value help if the user needs to select only one item from a short list). Use more intricate controls only if the use case really requires it.

<a id="usage-placeholder"></a>

### Placeholder

Provide a placeholder (or input prompt) as a short hint (a word or short phrase) to help the user with data entry. A hint can be a sample value or a brief description of the expected format.

**Avoid** using the placeholder attribute as an alternative to a label. This is important because the placeholder text is overwritten as soon as the form is filled out. Labels are necessary to indicate the meaning of the form fields when the placeholders are no longer visible.

**Never repeat the label** in the placeholder text. Only offer a placeholder if it provides the user with additional information.

<a id="usage-toolbar"></a>

### Toolbar

The form supports actions on form toolbar level as well as on group header level. Application development teams can add actions such as ‘Edit’, ‘Save’ or ‘Cancel’. If there is an action that only applies to the specific group on group level, it can only be added on the group header level of the specific group.

<a id="usage-expanded-collapsed-form"></a>

### Expanded/ Collapsed Form

The form supports expand / collapse buttons on a per-group level. However, we recommend **avoiding** the usage of expand / collapse behavior on a form.

<a id="usage-resources"></a>

## Resources

<a id="usage-elements-and-controls-1"></a>

#### Elements and Controls

- [Object Handling (Create, Edit, Delete)](../foundations/best-practices/global-patterns/object-handling/manage-objects.md#page-top) (guidelines)
- [Label](label.md#page-top) (guidelines)
- [Text](text.md#page-top) (guidelines)
- [Link](link.md#page-top) (guidelines)
- [Input Field](input-field.md#page-top) (guidelines)
- [Text Area](text-area.md#page-top) (guidelines)
- [Select](select.md#page-top) (guidelines)
- [Combo Box](combo-box.md#page-top) (guidelines)
- [Radio Button](radio-button.md#page-top) (guidelines)
- [Checkbox](checkbox.md#page-top) (guidelines)

<a id="usage-implementation-1"></a>

#### Implementation

- [Form](https://ui5.sap.com/#/entity/sap.ui.layout.form.Form) (SAPUI5 samples)
- [Simple Form](https://ui5.sap.com/#/entity/sap.ui.layout.form.SimpleForm) (SAPUI5 samples)
- [Form](https://ui5.sap.com/#/api/sap.ui.layout.form.Form) (SAPUI5 API reference)
- [Simple Form](https://ui5.sap.com/#/api/sap.ui.layout.form.SimpleForm) (SAPUI5 API reference)
- [Column Layout](https://ui5.sap.com/#/api/sap.ui.layout.form.ColumnLayout) (SAPUI5 API reference)
- [Responsive Grid Layout](https://ui5.sap.com/#/api/sap.ui.layout.form.ResponsiveGridLayout) (SAPUI5 API reference)

<!-- SAP Fiori tabs: /design-system/fiori-design-web/v1-154/ui-elements/form/usage -->

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/ui-elements/form": {"": "page-top", "form--simple-form": "page-top", "sapuilayoutformform--sapuilayoutformsimpleform": "page-sapuilayoutformform--sapuilayoutformsimpleform", "usage": "tab-usage", "intro": "usage-intro", "types": "usage-types", "responsiveness": "usage-responsiveness", "column-layout": "usage-column-layout", "responsive-grid-layout": "usage-responsive-grid-layout", "breakpoints": "usage-breakpoints", "label-field-ratio": "usage-label-field-ratio", "size-s-smartphones-and-dialogs": "usage-size-s-smartphones-and-dialogs", "size-m": "usage-size-m", "size-l": "usage-size-l", "size-xl": "usage-size-xl", "layout": "usage-layout", "one-page-one-form": "usage-one-page-one-form", "one-page-many-forms": "usage-one-page-many-forms", "various-layouts": "usage-various-layouts", "size-s-smartphones-and-dialogs-1": "usage-size-s-smartphones-and-dialogs-1", "size-m-tablet--full-screen": "usage-size-m-tablet--full-screen", "size-l-desktop-screens": "usage-size-l-desktop-screens", "size-xl-desktop-wide-screens": "usage-size-xl-desktop-wide-screens", "components": "usage-components", "guidelines": "usage-guidelines", "label": "usage-label", "label-alignment": "usage-label-alignment", "empty-state-indicator": "usage-empty-state-indicator", "unit-of-measurement": "usage-unit-of-measurement", "amount-alignment": "usage-amount-alignment", "data-loss-message": "usage-data-loss-message", "form-field-validation": "usage-form-field-validation", "input-assistance": "usage-input-assistance", "error-prevention": "usage-error-prevention", "placeholder": "usage-placeholder", "toolbar": "usage-toolbar", "expanded-collapsed-form": "usage-expanded-collapsed-form", "resources": "usage-resources", "elements-and-controls-1": "usage-elements-and-controls-1", "implementation-1": "usage-implementation-1"}, "/design-system/fiori-design-web/v1-154/ui-elements/form/usage": {"": "tab-usage", "intro": "usage-intro", "types": "usage-types", "responsiveness": "usage-responsiveness", "column-layout": "usage-column-layout", "responsive-grid-layout": "usage-responsive-grid-layout", "breakpoints": "usage-breakpoints", "label-field-ratio": "usage-label-field-ratio", "size-s-smartphones-and-dialogs": "usage-size-s-smartphones-and-dialogs", "size-m": "usage-size-m", "size-l": "usage-size-l", "size-xl": "usage-size-xl", "layout": "usage-layout", "one-page-one-form": "usage-one-page-one-form", "one-page-many-forms": "usage-one-page-many-forms", "various-layouts": "usage-various-layouts", "size-s-smartphones-and-dialogs-1": "usage-size-s-smartphones-and-dialogs-1", "size-m-tablet--full-screen": "usage-size-m-tablet--full-screen", "size-l-desktop-screens": "usage-size-l-desktop-screens", "size-xl-desktop-wide-screens": "usage-size-xl-desktop-wide-screens", "components": "usage-components", "guidelines": "usage-guidelines", "label": "usage-label", "label-alignment": "usage-label-alignment", "empty-state-indicator": "usage-empty-state-indicator", "unit-of-measurement": "usage-unit-of-measurement", "amount-alignment": "usage-amount-alignment", "data-loss-message": "usage-data-loss-message", "form-field-validation": "usage-form-field-validation", "input-assistance": "usage-input-assistance", "error-prevention": "usage-error-prevention", "placeholder": "usage-placeholder", "toolbar": "usage-toolbar", "expanded-collapsed-form": "usage-expanded-collapsed-form", "resources": "usage-resources", "elements-and-controls-1": "usage-elements-and-controls-1", "implementation-1": "usage-implementation-1"}} -->
