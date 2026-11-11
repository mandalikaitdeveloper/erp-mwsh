# UI Text Guidelines for SAP Fiori Apps

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/writing-and-wording/ux-writing/ui-text-guidelines-for-sap-fiori)

<a id="page-intro"></a>

## Intro

This page contains **product-specific UI text guidelines for SAP Fiori**. It is split into two parts:

- [General guidelines](ui-text-guidelines-for-sap-fiori.md#page-general-guidelines) that affect multiple floorplans or UI elements
- [Guidelines for specific floorplans or UI elements](ui-text-guidelines-for-sap-fiori.md#page-guidelines-for-specific-floorplans-or-ui-elements)

<a id="page-about-this-guideline"></a>

### About this guideline

The SAP Fiori UI text guidelines are **not exhaustive**. They build on other writing guidelines at SAP and cover only specific conventions for SAP Fiori applications. The guidelines have evolved on an as-needed basis to clarify questions that have arisen during SAP Fiori app development, or to reiterate points that recur in SAP Fiori app design reviews.

The guidelines are based on US English, the primary source language at SAP. There are no specific SAP Fiori text guidelines for other languages.

<a id="page-finding-your-way"></a>

### Finding your way

See the content overview at the beginning of each section to navigate.

<a id="page-general-guidelines"></a>

## General Guidelines

<a id="page-content-overview"></a>

### Content Overview

- [Abbreviations](ui-text-guidelines-for-sap-fiori.md)
- [Application names](ui-text-guidelines-for-sap-fiori.md#page-application-names)
- [Formatting](ui-text-guidelines-for-sap-fiori.md#page-formatting)
- [Hyphenation](ui-text-guidelines-for-sap-fiori.md#page-hyphenation)
- [Punctuation](ui-text-guidelines-for-sap-fiori.md#page-punctuation)
- [Word choice](ui-text-guidelines-for-sap-fiori.md#page-word-choice)

<a id="page-abbreviations"></a>

### Abbreviations

Using abbreviations

**Limit the use of abbreviations** as much as possible to avoid unnecessary abbreviations appearing on the desktop, where space is often sufficient.

**Test your screens** on all three device types (smartphone, tablet, and desktop) to ensure that you see the labels live in each case. Optimize as required and as far as space allows.

Abbreviating “Quantity”

Do **not** use the abbreviated form *Qty*. Abbreviations in other languages do not work. If there is enough space on the screen, write out the full word.

<a id="page-application-names"></a>

### Application names

General rules

Ensure that the title of the app (initial screen) matches the title on the tile.

Do **not** use the tile subtitle for explanations. Use the subtitle only for differentiating information.

Background: Explanations are often redundant and will typically be truncated in some target languages.

Do

![You can use tile subtitles to differentiate between similar apps](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/writing-and-wording/ux-writing/media_18fcfcbc6be57e98137ab8258b2d3a9eb90b8a202.png?width=750&format=png&optimize=medium)

*You can use tile subtitles to differentiate between similar apps*

Don't

![Don't use the tile subtitles for hints or explanations](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/writing-and-wording/ux-writing/media_16ec2bcb0736d8fb2baa915547e549fe31d036d95.png?width=750&format=png&optimize=medium)

*Don't use the tile subtitles for hints or explanations*

Transactional or hybrid apps

If the user can make changes to the data on the database, **start the app name with a verb**.

Exceptions:

- For employee self-service apps, start the name with ***My***.
- If the key focus of the app is to process items assigned to the user, start the name with ***My***.

Choose a verb that best fits the main purpose of the app:

- For approval apps, start the name with ***Approve***.
- If the app is used primarily for CRUD actions (create, update, delete), start the name with ***Manage***.
- If the focus of the app is on processing documents, start the name with ***Process***.

Use the **plural** for the business object, as the user can generally process more than one object within the app.

Examples:\
:icon-accept *Create Billing Documents*\
:icon-accept *My Timesheet*\
:icon-accept *My Open Worklists*\
:icon-accept *Approve Supplier Invoices*\
:icon-accept *Manage Purchase Orders*\
:icon-accept *Process Sales Orders*

Analytical apps

Use a **noun-based name** and **avoid the word “analysis”** (to avoid unnecessary repetition across all analytical apps).

Exception: If your app offers analytical data that is specific to the current user, you may start the name with ***My***.

Use the **plural** for the business object where it makes sense.

Examples:\
:icon-accept *Journal Entries*\
:icon-accept *Liquidity Forecast*\
:icon-accept *Cash Flow*\
:icon-decline *Cash Flow Analysis*

If your app also allows users to take action after analyzing the data (hybrid app), use the naming guidelines for transactional/hybrid apps.

Overview page

Use a **noun-based name**.

Do **not** use the term “Overview Page”. This is just the name of the floorplan. However, it’s fine to use “Overview” on its own.

Examples:\
:icon-accept *Quality Engineer Overview*\
:icon-accept *My Sales Overview*\
:icon-decline *Quality Technician Overview Page*

<a id="page-formatting"></a>

### Formatting

Currencies

Use the three-letter currency code instead of the currency symbol. This prevents ambiguity when multiple currencies share the same symbol.

Examples:\
:icon-accept *EUR*\
:icon-accept *USD*\
:icon-decline *€*\
:icon-decline *$*

Case

Unless otherwise specified for individual UI elements, use **title case** for all SAP Fiori user interface short texts (labels, headings, value help texts, and so on), and **sentence case** for all messages and explanations.

Exceptions:\
Use sentence case for:

- Relative times
- Values and statuses that start with a number

Examples:\
:icon-accept *4 days ago*\
:icon-accept *4 items left*

Consider using sentence case if a text is very long, making it difficult to read in title case.

For example, you might have a long [status text](../../../ui-elements/object-display-elements.md), or long subtitles in the cards on an [overview page](../../../page-types/floorplans/overview-page.md#page-top).

Examples:\
:icon-accept *Material damaged in transit* (status)\
:icon-accept *Sorted by turnover and region* (card subtitle)

![Status texts in a table column](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/writing-and-wording/ux-writing/media_1095a1811056ab41ee727cca401efdd4d50d8701b.png?width=750&format=png&optimize=medium)

*Status texts in a table column*

If you opt to use sentence case for a certain text type, **use it consistently in your context** (for example, all subtitles for the cards on an overview page, or all the labels for a set of radio buttons or checkboxes).

<a id="page-hyphenation"></a>

### Hyphenation

Email

Do **not** use a hyphen for email.

OData service

Hyphenate OData service in German.

Example:\
:icon-accept DE: *OData-Service*

Text wrap

Do **not** add manual hyphens to wrap texts (for example, on tiles or in column headings).

Background: The point at which a text wraps is determined automatically.

<a id="page-punctuation"></a>

### Punctuation

Colon

Colons must always be exposed as translatable strings. Other languages may use a different symbol (for example, Chinese), or require different spacing (such as French, which requires a space before the colon).

Where possible, include the colon at the end of the corresponding natural language string.

<a id="page-colons-after-field-labels"></a>

#### Colons after field labels

Place a colon after the field label if the field label and value are visually separate and do not form a running phrase or sentence.

Examples:\
:icon-accept *Description: Laser Jet Printer*\
:icon-accept *Valid From: 09/13/2013*\
:icon-accept *Forwarded by Joe Bloggs*

For form fields, the colon is added automatically by the UI control. For other field labels, the colon must be added manually by the app development team.

Do not add a colon after titles (for example, in an [object page header](../../../page-types/floorplans/object-page.md#usage-dynamic-page-header-mandatory)).

<a id="page-colon-as-a-separator"></a>

#### Colon as a separator

Use a colon to separate concatenated texts that would otherwise be hard to translate.\
Note: If possible, avoid concatenated texts in the first place.

Example:\
:icon-accept *Search In: Sales Orders*

This format ensures that the verb comes at the beginning in all languages and is never truncated.

Ellipsis (…)

Use the ellipsis (…) if a menu item leads to a set of further menu options.

Do **not** use the ellipsis:

- In placeholders (input prompts) in entry fields.\
  These are texts that show for empty field values, but disappear as soon as the user starts typing or selects a value.
- In menu buttons.\
  Here, the dropdown arrow already indicates that there are multiple selection options.
- In labels for actions that open a follow-on dialog or screen. Exception : Consider using an ellipsis if it’s standard practice to do so (for example, *Browse…* to select files).
- To indicate a busy state. SAP Fiori normally uses a graphical [busy state](../../best-practices/ui-elements/busy-handling.md#page-top) rather than text. If a text is used, check with your UX designer. Exception : If a text is required, add an ellipsis at the end to indicate that the user must wait (for example, *Loading…*).

Don't

![Don't use the ellipsis in placeholder texts](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/writing-and-wording/ux-writing/media_1287bba1a64f4f8abfee6f2e0411f4a2e29c51aaa.png?width=750&format=png&optimize=medium)

*Don't use the ellipsis in placeholder texts*

Don't

![Don't use the ellipsis for menu buttons](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/writing-and-wording/ux-writing/media_1997737dfe9d4e9f088b03a8b2f21b927d7ef1167.png?width=750&format=png&optimize=medium)

*Don't use the ellipsis for menu buttons*

Period

Many SAP Fiori apps use texts from back-end systems that were written without an ending period, based on the ABAP guidelines. To avoid changing (and retranslating) many legacy texts, we have adopted the following approach for SAP Fiori:

Use periods at the end of **complete** sentences:

- If your sentence is **written out in full** with all its grammatical components, use a period.\
  Rule of thumb: Add a period if your text is obviously incorrect without one.\
  Examples:\
  :icon-accept You don’t have authorization to view this page.\
  :icon-accept To start, enter your filter settings.

- If your sentence is **incomplete**, written in **short form** (implicit sentence), or **very short**, leave out the period.\
  Rule of thumb: The text does not look “wrong” without a period.\
  Examples:\
  :icon-accept *Leave request created*\
  :icon-accept *No matching items found*

Exceptions:

- **Placeholders**: Do not use a period for placeholders (input prompt texts).\
  Reason: This avoids a mixture of prompt texts with and without periods on one page.\
  Examples:\
  :icon-accept *Enter an alphanumeric key*\
  :icon-decline *Enter a 3-digit code.*

- **Illustrated messages**: Never use an ending period in the headline for an illustrated message, even if it’s a complete sentence.\
  \
  For more information, see [Illustrated Message – Headline](../../../ui-elements/illustrated-message.md#page-top).

Do

![Illustrated message headline without a period](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/writing-and-wording/ux-writing/media_1526f911fe9c510ce30757888c4546238cdc156ec.png?width=750&format=png&optimize=medium)

*Illustrated message headline without a period*

Don't

![Don't use an ending period in the illustrated message headline](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/writing-and-wording/ux-writing/media_1389ef1ae6b73a040956977557d46092219b17501.png?width=750&format=png&optimize=medium)

*Don't use an ending period in the illustrated message headline*

Punctuation in buttons and labels

Avoid using hyphens, colons, or parentheses in button texts. Use a preposition instead.

Examples:\
:icon-accept *Material Number for Receipt*\
:icon-decline *Material Number – Receipt*

Quotation marks

If you need to set off a text in quotes, use double quotation marks.

In the system, always use straight quotes ("…"). Typographical (smart) quotes can lead to errors.

<a id="page-messages--descriptions"></a>

#### Messages / Descriptions

Use quotation marks if:

- Your message or description quotes a label or text on the UI.\
  Example:\
  :icon-accept *To start, set the relevant filters and choose "Go".*

- The string contains a **dynamic text variable** for a **customer text**, such as a product name.\
  Without quotes, text variables can result in incorrect grammar and make the text difficult to read.\
  Examples:\
  :icon-accept *Material "Soft copper pipe 10 mm" is out of stock.*\
  :icon-accept *Staffing requirements have changed for project "Quartz".*

- The string cites **a value selected or entered by the user**. This can be a text string, date, or number.\
  Quotes help to highlight the user’s entry.\
  Examples:\
  :icon-accept *"December 25, 2020" is not a working day.*\
  *:icon-accept "2026" is not in the current planning cycle.*

- Your string contains any other variable that may cause grammatical or legibility issues without quotes.

Do not use quotation marks if:

- The string contains a variable for a **system-generated object ID**.\
  IDs are typically numeric or alphanumeric and do not affect the grammar of the text.\
  Example:\
  :icon-accept *Purchase order 12345678 was deleted.*

- The string contains a variable for an **absolute date** that is provided by the system.\
  Example:\
  :icon-accept *Your license is due to expire on May 2, 2021\.*

- Your string contains a variable that can be inserted without compromising the grammar or legibility of the text in any language.

Other considerations:

- If your string contains multiple variables that all need to be set off with quotes, texts can become difficult to read. Consider alternative formats, such as listing the variables in parentheses or below the main text.
- Do **not** use text variables for system parameters, such as object types or categories. Use a generic term or write separate messages for each case.

<a id="page-titles"></a>

#### Titles

Avoid using quotation marks for concatenated title texts with text variables. Use a colon instead. If in doubt, check with your translation team.\
Note: If possible, avoid concatenated texts in the first place.

Example:\
:icon-accept *Select: Products*\
:icon-decline *Select "Products"*

Slash

Apply the following spacing rules for slashes.

<a id="page-distinct-concepts"></a>

#### Distinct Concepts

If you are using a slash **to separate terms for distinct concepts**, include a space before and after the slash. In this case, all the text before the slash belongs to one concept, and all the text after the slash belongs to another.

Use cases in SAP Fiori include:

- Two adjacent field labels in a form.
- Two labels in a table column header.
- Slashes to separate items in a breadcrumb.\
  Note: This is an exception. Normally, SAP Fiori uses commas to separate listed items.

Examples:\
:icon-accept *Insurance Type / Tax Rate*\
:icon-accept *Amount in Local Currency / Due Date*\
:icon-decline *Amount in Local Currency/Due Date*

![Adjacent field labels in a form ('Postal Code' and 'City')](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/writing-and-wording/ux-writing/media_189e8e232d3a02e7872088f9d611261296b2c82ee.png?width=750&format=png&optimize=medium)

*Labels for adjacent fields in a form ('Postal Code' and 'City')*

![Two values in one column ('Division' and 'Plant')](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/writing-and-wording/ux-writing/media_112690277dda2ca4ab8b1250e8ab3d68495fc8f3c.png?width=750&format=png&optimize=medium)

*Two values in one column ('Division' and 'Plant')*

![Items in a breadcrumb](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/writing-and-wording/ux-writing/media_165d7f18e235cb5ec64de6de285d5f4061c85d20b.png?width=750&format=png&optimize=medium)

*Items a breadcrumb*

<a id="page-qualifying-terms"></a>

#### Qualifying Terms

If all the texts separated by a slash (or slashes) qualify a term that precedes or follows, do not include a space before and after the slash.

Examples:\
:icon-accept *Plan/Actual Costs* (both *Plan* and *Actual* relate to costs)\
:icon-accept *Configure Rules and Approved List of Suppliers/Manufacturers* (list contains both suppliers and manufacturers)\
:icon-decline *Configure Rules and Approved List of Suppliers / Manufacturers* (*Manufacturers* is not a standalone concept here)

Note: Even if you can use a slash to avoid redundancy (as in *First/Last Name*), we still recommend writing out both labels in full in forms and column headers if you have the space (*First Name / Last Name*).

In tile subtitles, space is very limited. You may need to leave out spaces before and after a slash even if the concepts are distinct.

However, you should be sure that the text can’t be misunderstood, especially if you are using compound terms.

Also bear in mind that if space is already tight in English, there may still not be space for the translated text.

Symbols

Do not use ampersands (\&) in SAP Fiori apps or app names.

Exception:\
The use of an ampersand or other symbol is a widely-accepted standard in your business domain. For example, the short form S\&OP is commonly used for sales and operations planning.

You can use other common symbols, such as %, but avoid more technical or mathematical symbols, such as ∑, \<, \>, \=.

Avoid using symbols that can have multiple meanings (for example \# can be a number, a metadata tag, or a phone extension number).

Bear in mind that symbols can be difficult to translate.

Examples:\
:icon-accept *% Confirmed*\
:icon-accept *Due in less than 5 days*\
:icon-accept *SWIFT Code: DEUTDE8L875*\
:icon-decline *Due in \< 5 days*\
:icon-decline *SWIFT \# DEUTDE8L875*

<a id="page-singular-and-plural"></a>

### Singular and Plural

Messages, descriptions

If messages or descriptions contain a number variable, differentiate between singular and plural cases, depending on the value.

Don’t use parentheses “(s)” to express the plural. This won’t work in all languages.

Examples:\
:icon-accept *Your subscription is due to expire in 1 day.*\
:icon-accept *Your subscription is due to expire in 3 days.*\
:icon-decline *Your subscription is due to expire in 1 day(s).*

Labels for number values (count)

If a label describes a number value (count), write the label as follows:

Where appropriate, indicate the type of value in the label text.

Examples:\
:icon-accept *Number of Purchase Orders*\
:icon-accept *Order Quantity*

If space is limited, and the label contains only the name of the object or item, use the plural to cover all possible values (0, 1, or more).

Do

![Table title with count / column heading for count](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/writing-and-wording/ux-writing/media_126f02f4d9fff4a4dc9527f73b45bdd8251e348d2.png?width=750&format=png&optimize=medium)

*Table title with count / column heading for count*

Do

![Tab labels with count](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/writing-and-wording/ux-writing/media_155dc43c35c308a5a5cb6a5b1ed68e9dbcca0cf60.png?width=750&format=png&optimize=medium)

*Tab labels with count*

<a id="page-word-choice"></a>

### Word Choice

<a id="page-actions-for-requests"></a>

#### Actions for requests

\<div\> \<div\>Action\</div\> \<div\>Description\</div\> \</div\> \<div\> \<div\>Approve\</div\> \<div\>Grant permission (for example for budget or vacation).\</div\> \</div\> \<div\> \<div\>Reject\</div\> \<div\>Refuse permission.\</div\> \</div\> \<div\> \<div\>Accept\</div\> \<div\>Accept invitation.\</div\> \</div\> \<div\> \<div\>Decline\</div\> \<div\>Decline invitation.\</div\> \</div\> \<div\> \<div\>Forward\</div\> \<div\>Forward a request to a manager or decision-maker.\</div\> \</div\>

<a id="page-completing-an-action"></a>

#### Completing an action

\<div\> \<div\>Action\</div\> \<div\>Description\</div\> \</div\> \<div\> \<div\>Create\</div\> \<div\>Save a \<strong\>new\</strong\> object to the database. It doesn’t matter how the object was created (from scratch, or by adapting a copy of an existing object). \<em\>Create\</em\> is used in both cases.\</div\> \</div\> \<div\> \<div\>OK\</div\> \<div\> \<p\>Confirm settings that may or may not have been changed (for example, filter settings for a table).\</p\> \<p\>Note: A specific verb is preferable (such as \<em\>Save\</em\>).\</p\> \</div\> \</div\> \<div\> \<div\>Save\</div\> \<div\>Standard action for saving changes to \<strong\>existing\</strong\> objects when no workflow is being triggered.\</div\> \</div\> \<div\> \<div\>Save and Next \<Qualifier\>\</div\> \<div\> \<p\>Continue to the next screen or object.\</p\> \<p\>We recommend adding a qualifier. While “Next” works as a standalone label in English, other languages may require a qualifier.\</p\> \<p\>If you don’t add a qualifier in the English source text, add a note for translators to provide the context.\</p\> \<p\>\<u\>Examples\</u\>:\<br\>\<span class\="icon icon-accept"\>\</span\>\<em\>Save and Next Page\</em\>\<br\>\<span class\="icon icon-accept"\>\</span\>\<em\>Save and Next Item\</em\>\<br\>\<span class\="icon icon-accept"\>\</span\>\<em\>Save and Next Customer\</em\>\<br\>\<span class\="icon icon-decline"\>\</span\>\<em\>Forward\</em\>\</p\> \</div\> \</div\> \<div\> \<div\>Submit\</div\> \<div\>Submit to a workflow (for example, for manager approval).\</div\> \</div\> \<div\> \<div\>Send\</div\> \<div\>Send a request to another person, especially in employee apps (for example, a vacation request).\</div\> \</div\> \<div\> \<div\>Next \<Qualifier\>\</div\> \<div\> \<p\>Continue to the next screen or object.\</p\> \<p\>We recommend adding a qualifier. While “Next” works as a standalone label in English, other languages may require a qualifier.\</p\> \<p\>If you don’t add a qualifier in the English source text, add a note for translators to provide the context.\</p\> \<p\>\<u\>Examples\</u\>:\<br\>\<span class\="icon icon-accept"\>\</span\>\<em\>Next Page\</em\>\<br\>\<span class\="icon icon-accept"\>\</span\>\<em\>Next Item\</em\>\<br\>\<span class\="icon icon-accept"\>\</span\>\<em\>Next Customer\</em\>\<br\>\<span class\="icon icon-decline"\>\</span\>\<em\>Forward\</em\>\</p\> \</div\> \</div\> \<div\> \<div\>Finish\</div\> \<div\> \<p\>Trigger the completion of a workflow or process.\</p\> \<p\>\<u\>Examples\</u\>:\<br\>\<span class\="icon icon-accept"\>\</span\>\<em\>Finish\</em\>\<br\>\<span class\="icon icon-decline"\>\</span\>\<em\>Done\</em\>\</p\> \</div\> \</div\>

<a id="page-stopping-or-interrupting-an-action"></a>

#### Stopping or interrupting an action

\<div\> \<div\>Action\</div\> \<div\>Description\</div\> \</div\> \<div\> \<div\>Cancel\</div\> \<div\>User action to stop a system function before it has been completed.\</div\> \</div\>

<a id="page-cancel-as-a-business-action"></a>

#### "Cancel” as a business action

\<div\> \<div\>Action\</div\> \<div\>Description\</div\> \</div\> \<div\> \<div\>Cancel \&amp;lt;Object\&amp;gt;\</div\> \<div\> \<p\>If “cancel” is being used as a business term, include the object type.\</p\> \<p\>\<u\>Examples\</u\>:\<br\>\<span class\="icon icon-accept"\>\</span\>\<em\>Cancel Job\</em\>\<br\>\<span class\="icon icon-accept"\>\</span\>\<em\>Cancel Purchase Order\</em\>\<br\>\<span class\="icon icon-decline"\>\</span\>\<em\>Abort\</em\>\</p\> \</div\> \</div\> \<div\> \<div\>Don’t Cancel\</div\> \<div\> \<p\>In confirmation dialogs, as negative path action for “Cancel \&amp;lt;Object\&amp;gt;”.\</p\> \<p\>\<u\>Example\</u\>:\<br\>Confirmation message: Cancel invoicing job JOB\_12345678?\<br\>Primary action: \<em\>Cancel Job\</em\>\<br\>Negative action: \<em\>Don’t Cancel\</em\>\</p\> \</div\> \</div\>

<a id="page-navigation-actions"></a>

#### Navigation actions

\<div\> \<div\>Action\</div\> \<div\>Description\</div\> \</div\> \<div\> \<div\>Back\</div\> \<div\>Go back to the previous screen.\</div\> \</div\> \<div\> \<div\>Next \<Qualifier\>\</div\> \<div\> \<p\>Continue to the next screen or object (for example, in a workflow with a sequence of activities, or when navigating to the next image in a \<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fui-elements%2Fcarousel%2F"\>carousel\</a\>).\</p\> \<p\>We recommend adding a qualifier. While “Next” works as a standalone label in English, other languages may require a qualifier.\</p\> \<p\>If you don’t add a qualifier in the English source text, add a note for translators to provide the context.\</p\> \<p\>\<u\>Examples\</u\>:\<br\>\<span class\="icon icon-accept"\>\</span\>\<em\>Next Page\</em\>\<br\>\<span class\="icon icon-accept"\>\</span\>\<em\>Next Item\</em\>\<br\>\<span class\="icon icon-accept"\>\</span\>\<em\>Next Customer\</em\>\<br\>\<span class\="icon icon-decline"\>\</span\>\<em\>Forward\</em\>\</p\> \</div\> \</div\> \<div\> \<div\>Previous \<Qualifier\>\</div\> \<div\> \<p\>Navigate back to the last object or image (for example, the previous image in a \<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fui-elements%2Fcarousel%2F"\>carousel\</a\>).\</p\> \<p\>We recommend adding a qualifier. While “Previous” works as a standalone label in English, other languages may require a qualifier.\</p\> \<p\>If you don’t add a qualifier in the English source text, add a note for translators to provide the context.\</p\> \<p\>\<u\>Examples\</u\>:\<br\>\<span class\="icon icon-accept"\>\</span\>\<em\>Previous Image\</em\>\<br\>\<span class\="icon icon-accept"\>\</span\>\<em\>Previous Product\</em\>\<br\>\<span class\="icon icon-accept"\>\</span\>\<em\>Previous Item\</em\>\</p\> \</div\> \</div\>

<a id="page-contact-details"></a>

#### Contact details

\<div\> \<div\>Label\</div\> \<div\>Description\</div\> \</div\> \<div\> \<div\>Phone\</div\> \<div\>Landline phone\</div\> \</div\> \<div\> \<div\>Mobile\</div\> \<div\>Cell phone\</div\> \</div\> \<div\> \<div\>Email\</div\> \<div\>Email address\</div\> \</div\>

<a id="page-creating-an-object-or-item"></a>

#### Creating an object or item

\<div\> \<div\>Action\</div\> \<div\>Description\</div\> \</div\> \<div\> \<div\>Add\</div\> \<div\> \<p\>Add an existing item to a list.\</p\> \<p\>\<u\>Example\</u\>:\<br\>\<span class\="icon icon-accept"\>\</span\>\<em\>Add Contact\</em\> (for example, add a contact from the global address book to a list of my contacts)\</p\> \</div\> \</div\> \<div\> \<div\>Create\</div\> \<div\> \<p\>Create a new object (either from scratch, or by adapting a copy of an existing object).\</p\> \<p\>\<u\>Example\</u\>:\<br\>\<span class\="icon icon-accept"\>\</span\>\<em\>Create Purchase Order\</em\>\<br\>\<span class\="icon icon-decline"\>\</span\>\<em\>Create New Purchase Order\</em\>\</p\> \</div\> \</div\> \<div\> \<div\>Create and New \<Qualifier\>\</div\> \<div\> \<p\>Create an object from scratch and return to the create screen to add another new object.\</p\> \<p\>We recommend adding a qualifier. While “Create and New” works as a standalone label in English, other languages may require a qualifier.\</p\> \<p\>If you don’t add a qualifier in the English source text, add a note for translators to provide the context.\</p\> \</div\> \</div\> \<div\> \<div\>New \&amp;lt;Object\&amp;gt;\</div\> \<div\> \<p\>Title of an object until the name has been defined (for example, on an object page or “create” dialog).\</p\> \<p\>\<u\>Example\</u\>:\<br\>\<span class\="icon icon-accept"\>\</span\>\<em\>New Purchase Order\</em\>\</p\> \</div\> \</div\> \<div\> \<div\>Copy\<br\>\</div\> \<div\> \<p\>Replicate data from one place to another.\</p\> \<p\>Use case 1: Copy and Paste\</p\> \<p\>Use case 2: Create a new object or item based on an existing one. In this case, the user adapts the core data copied from an existing object.\</p\> \<p\>Do \<strong\>not\</strong\> use \<em\>Duplicate\</em\>.\</p\> \</div\> \</div\> \<div\> \<div\>Copy of \&amp;lt;Object\&amp;gt;\</div\> \<div\> \<p\>Title of a new object until the name has been defined.\</p\> \<p\>\<u\>Example\</u\>:\<br\>\<span class\="icon icon-accept"\>\</span\>\<em\>Copy of Purchase Order 12345678\</em\>\</p\> \</div\> \</div\>

<a id="page-use-of-country"></a>

#### Use of “Country”

\<div\> \<div\>Label\</div\> \<div\>Description\</div\> \</div\> \<div\> \<div\>Country/Region\</div\> \<div\> \<p\>Do not use the label \<em\>Country\</em\> for politically controversial territories or special regions.\</p\> \<p\>This affects all values or selection lists that may contain such territories.\</p\> \<p\>An alternative label might be \<em\>Country/Region\</em\>, depending on your context.\</p\> \<p\>\</p\> \</div\> \</div\>

<a id="page-exporting-content"></a>

#### Exporting content

Use the following standard labels for download icons in a toolbar.

\<div\> \<div\>Action\</div\> \<div\>Description\</div\> \</div\> \<div\> \<div\>Export to Spreadsheet\</div\> \<div\> \<p\>Export to a spreadsheet application.\</p\> \<p\>Don’t refer to specific products.\</p\> \<p\>\<u\>Example\</u\>:\<br\>\<span class\="icon icon-decline"\>\</span\>\<em\>Export to Excel\</em\>\</p\> \</div\> \</div\> \<div\> \<div\>Export to PDF\</div\> \<div\>Export as a PDF file.\</div\> \</div\>

<a id="page-global-actions"></a>

#### Global actions

Use the following standard labels for the global actions toolbar.

\<div\> \<div\>Action\</div\> \<div\>Description\</div\> \</div\> \<div\> \<div\>Copy\</div\> \<div\>Copy the current object to create a new object.\</div\> \</div\> \<div\> \<div\>Edit\</div\> \<div\>Make changes to an existing object.\</div\> \</div\> \<div\> \<div\>Delete\</div\> \<div\>Delete the current object.\</div\> \</div\> \<div\> \<div\>Share\</div\> \<div\>Tooltip for the \<span class\="icon icon-action"\>\</span\>\<em\>Share\</em\> icon.\</div\> \</div\>

<a id="page-local-actions--table-toolbar"></a>

#### Local actions – table toolbar

Use the following labels for standard actions in the table toolbar.

\<div\> \<div\>Action\</div\> \<div\>Description\</div\> \</div\> \<div\> \<div\>Add\</div\> \<div\>Add an existing object or item to a list.\</div\> \</div\> \<div\> \<div\>Copy\</div\> \<div\>Copy the selected object to create a new object.\</div\> \</div\> \<div\> \<div\>Create\</div\> \<div\>Create a new object or item.\</div\> \</div\> \<div\> \<div\>Edit\</div\> \<div\>Make changes to the selected object.\</div\> \</div\> \<div\> \<div\>Delete\</div\> \<div\>Delete the selected object.\</div\> \</div\> \<div\> \<div\>Sort\</div\> \<div\>Tooltip text for the \<span class\="icon icon-sort"\>\</span\>\<em\>Sort\</em\> icon.\</div\> \</div\> \<div\> \<div\>Filter\</div\> \<div\>Tooltip text for the \<span class\="icon icon-filter"\>\</span\>\<em\>Filter\</em\> icon.\</div\> \</div\> \<div\> \<div\>Group\</div\> \<div\>Tooltip text for the \<span class\="icon icon-group-2"\>\</span\>\<em\>Group\</em\> icon.\</div\> \</div\>

<a id="page-navigation"></a>

#### Navigation

\<div\> \<div\>Action\</div\> \<div\>Description\</div\> \</div\> \<div\> \<div\>Back\</div\> \<div\>Go back to the previous screen.\</div\> \</div\> \<div\> \<div\>Open \[app\]\</div\> \<div\>Open an SAP Fiori app.\<br\>Note: In the SAP Fiori environment, use the term “open” rather than “launch”.\</div\> \</div\> \<div\> \<div\>Open in \<App Name\>\</div\> \<div\>Open the current item in another app.\</div\> \</div\> \<div\> \<div\>Open In…\</div\> \<div\>Show a list of apps in which the current item can be opened.\</div\> \</div\>

<a id="page-no-data-texts"></a>

#### “No Data” texts

\<div\> \<div\>Use case\</div\> \<div\>Guideline\</div\> \</div\> \<div\> \<div\>No data is available\</div\> \<div\> \<p\>When no data is available for the selection or filter criteria entered by the user, SAPUI5 displays a “No data” text by default. \<strong\>Replace the “No data” text with a more specific text\</strong\>:\</p\> \<ul\> \<li\>Where appropriate, refer to the business object handled by your app.\</li\> \<li\>If the user needs to change a setting to see data, offer a hint.\</li\> \</ul\> \<p\>\<u\>Examples\</u\>:\</p\> \<p\>\<span class\="icon icon-accept"\>\</span\>\<em\>No matching products found\</em\> (for example, in the list of a list-detail app)\</p\> \<p\>\<span class\="icon icon-accept"\>\</span\>\<em\>No products found. Try adjusting your search and filter settings.\</em\> (for example, when no items are found for the selected filter criteria in a \<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fpage-types%2Ffloorplans%2Flist-report-floorplan-sap-fiori-element%2F%23table"\>list report table\</a\>)\</p\> \</div\> \</div\>

<a id="page-object-administration"></a>

#### Object administration

Standard labels

For object admin data, use the following standard labels:

- ***Created By***
- ***Created On***
- ***Changed By***
- ***Changed On***

- If your app family has consistently used different labels (such as *Last Changed By* or *Last Changed On*), consider using the existing labels for new apps to avoid inconsistencies.
- If you are showing a relative date (such as *Today* or *Yesterday*), or a mixture of relative and absolute dates, use the labels *Created* and *Changed* instead of *Created On* and *Changed On*.

Translation

To ensure translatability, the label and value placeholder must be in **a single text string**.

Example:\
:icon-accept *“Created By: \<variable for name\>”*

Combined date/time fields

In many apps, the date is the main reference point, even if both the date and time are shown. In this case, use the field labels *Created On* and *Changed On.*

If the time is an important reference point for users, include both elements in the label:\
*Created On / Created At* (or shorten to *Created On/At*)\
*Changed On / Changed At* (or shorten to *Changed On/At*)

Do not use *Created At* and *Changed At* as labels for joint fields where the date comes first.

If users need to scan the exact times, consider using a separate field for the time to make scanning easier:\
*Created At*\
*Changed At*

SAP S/4HANA: Do **not** use separate fields for the date and time. Always use the combined date/time stamp for the relevant time zone.

*Operation Start: 06.02.2022, 19:47:25 America/Chicago*

<a id="page-please"></a>

#### Please

\<div\> \<div\>Use case\</div\> \<div\>Guideline\</div\> \</div\> \<div\> \<div\>Standard interaction and processes\</div\> \<div\> \<p\>Use “please” judiciously.\</p\> \<p\>Do not use “please” unless you would also use it naturally in a spoken conversation. Base your decision on your target group and language.\</p\> \</div\> \</div\> \<div\> \<div\>System constraint or error\</div\> \<div\>Consider using “please” if you are inconveniencing the user.\</div\> \</div\>

<a id="page-removing-and-deleting-items"></a>

#### Removing and deleting items

\<div\> \<div\>Action\</div\> \<div\>Description\</div\> \</div\> \<div\> \<div\>Delete\</div\> \<div\> \<p\>Delete the \<strong\>object or item itself\</strong\>. Use \<em\>Delete\</em\> if the object or item has already been \<strong\>actively\</strong\> saved.\</p\> \<p\>\<u\>Example\</u\>:\<br\>Delete an order from the database.\</p\> \</div\> \</div\> \<div\> \<div\>Discard\</div\> \<div\> \<p\>Discard a draft for a new object, or draft changes to an existing object. Use \<em\>Discard\</em\> if the object or item has \<strong\>not yet been actively saved\</strong\> by the user.\</p\> \<p\>\<u\>Example\</u\>:\<br\>Discard the changes you started making to the measurements for product A.\</p\> \</div\> \</div\> \<div\> \<div\>Remove\</div\> \<div\> \<p\>Remove the \<strong\>reference to an item\</strong\>.\</p\> \<p\>\<u\>Example\</u\>:\<br\>Remove contacts from a distribution list.\</p\> \</div\> \</div\>

<a id="page-setting-favorites"></a>

#### Setting favorites

The tooltip label for the :icon-favorite*Favorite* icon depends on how the app handles favorites:

\<div\> \<div\>Action\</div\> \<div\>Description\</div\> \</div\> \<div\> \<div\>Mark as Favorite\</div\> \<div\>Flag an item as a favorite without adding it to a list of favorites.\</div\> \</div\> \<div\> \<div\>Add to Favorites\</div\> \<div\>Flag an item as a favorite and add it to a list of favorites that the user can call up independently.\</div\> \</div\>

For more information, see [Flag and Favorite](../../../ui-elements/flag-and-favorite.md#page-top) and [Object Marker](../../../ui-elements/object-display-elements.md#page-top).

<a id="page-showing-more-information"></a>

#### Showing more information

\<div\> \<div\>Action\</div\> \<div\>Description\</div\> \</div\> \<div\> \<div\>Show Details\</div\> \<div\>Show more information within the same page or dialog (for example, a message long text within a message dialog).\</div\> \</div\> \<div\> \<div\>View Details (Charts)\</div\> \<div\>Display additional information about a chart.\</div\> \</div\> \<div\> \<div\>Show More\</div\> \<div\>Expand a list or screen area.\</div\> \</div\> \<div\> \<div\>Show Less\</div\> \<div\>Collapse a list or screen area.\</div\> \</div\> \<div\> \<div\>Show All\</div\> \<div\>Show all the items in a list.\</div\> \</div\>

<a id="page-signing-in-and-out"></a>

#### Signing in and out

\<div\> \<div\>Action\</div\> \<div\>Description\</div\> \</div\> \<div\> \<div\>Sign In\</div\> \<div\> \<p\>Standard label for logging into SAP applications. \</p\> \<p\>\<span class\="icon icon-accept"\>\</span\>\<em\>Sign In\</em\>\<br\>\<span class\="icon icon-decline"\>\</span\>\<em\>Log In\</em\>\<br\>\<span class\="icon icon-decline"\>\</span\>\<em\>Log On\</em\>\</p\> \</div\> \</div\> \<div\> \<div\>Sign Out\</div\> \<div\> \<p\>Standard label for logging out of SAP applications. \</p\> \<p\>\<span class\="icon icon-accept"\>\</span\>\<em\>Sign Out\</em\>\<br\>\<span class\="icon icon-decline"\>\</span\>\<em\>Log Out\</em\>\<br\>\<span class\="icon icon-decline"\>\</span\>\<em\>Log Off\</em\>\</p\> \</div\> \</div\>

<a id="page-validity-period"></a>

#### Validity period

\<div\> \<div\>Label\</div\> \<div\>Guideline\</div\> \</div\> \<div\> \<div\> \<p\>\<em\>Valid From\</em\>\</p\> \<p\>\<em\>Valid To\</em\>\</p\> \</div\> \<div\> \<p\>For a validity period, use the labels \<strong\>\<em\>Valid From\</em\>\</strong\> and \<strong\>\<em\>Valid To\</em\>\</strong\>.\</p\> \<p\>If you have only one label for both values, use the label \<strong\>\<em\>Valid From/To\</em\>\</strong\>.\</p\> \</div\> \</div\>

<a id="page-guidelines-for-specific-floorplans-or-ui-elements"></a>

## Guidelines for Specific Floorplans or UI Elements



<a id="page-content-overview-1"></a>

#### Content Overview

- [Action](ui-text-guidelines-for-sap-fiori.md#page-action)
- [Display elements](ui-text-guidelines-for-sap-fiori.md#page-display-elements)
- [Messages](ui-text-guidelines-for-sap-fiori.md#page-messages)
- [Object page](ui-text-guidelines-for-sap-fiori.md#page-object-page)
- [Tables](ui-text-guidelines-for-sap-fiori.md#page-tables)
- [User input](ui-text-guidelines-for-sap-fiori.md#page-user-input)
- [Wizard floorplan](ui-text-guidelines-for-sap-fiori.md)

<a id="page-action"></a>

### Action

Button

Formulate button texts as actions, starting with a verb, and keep them as short as possible.

Examples:\
:icon-accept *Approve Order*\
:icon-accept *Simulate Payment Run*\
:icon-decline *Payment Run*

<a id="page-display-elements"></a>

### Display Elements

Tooltip

Note: Tooltips appear only on desktop devices, and not on mobile/touchscreen devices.

Use tooltips only to show the labels for elements that have no text, such as icons.

Use title case.

**Icon buttons**

If the icon represents an action, formulate the tooltip as an action, starting with a verb.\
Exception: Standard labels used across the IT industry, such as *Settings*.

Describe the action that will be triggered by pressing the button. For example, :icon-slim-arrow-down *Expand Header*, :icon-slim-arrow-up *Collapse Header*.

If the icon button is a [toggle button](../../../ui-elements/button.md) that merely changes its state (same icon button, “on” or “off” state), always use the positive action for the label. For example, :icon-pushpin-off *Pin Header* for both pinned and unpinned states.

**Don't use tooltips if:**

- A text label already exists. Do not create (redundant) tooltips for field labels that are written out in full and visible on the desktop.
- You want to abbreviate a text label. Instead, write the label out in full and ask development/UX to allow enough space for texts in all languages to avoid truncation. Always aim for a responsive solution that will allow users to view the full text on all devices.
- You want to provide an explanation. For embedded help, use the [SAP Companion](https://www.sap.com/design-system/fiori-design-web/foundations/writing-and-wording/ux-writing/web-assistant) instead.

Examples:

:icon-accept :icon-action *Share*\
:icon-accept :icon-excel-attachment *Export to Spreadsheet*\
:icon-accept :icon-full-screen *Maximize*\
:icon-accept :icon-exitfullscreen *Minimize*\
:icon-decline Displays the orders you have already processed (additional tooltip for “Completed” label)

For more information, see [Using Tooltips](../../best-practices/ui-elements/using-tooltips.md#page-top).

<a id="page-messages"></a>

### Messages

SAP Fiori uses a variety of [messaging elements](../../best-practices/global-patterns/messaging/messaging.md#page-top) for different purposes. This section covers general guidelines for SAP Fiori messages, as well as text guidelines for specific message types.

<a id="page-general-message-guidelines"></a>

#### General Message Guidelines

\<div\> \<div\>Topic\</div\> \<div\>Guideline\</div\> \</div\> \<div\> \<div\>“Please”\</div\> \<div\> \<p\>Avoid overusing “\<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Ffoundations%2Fwriting-and-wording%2Fux-writing%2Fui-text-guidelines-for-sap-fiori%23please"\>please\</a\>” in message texts. For example, it’s often not necessary when asking users to correct their entries.\</p\> \<p\>\<u\>Examples\</u\>:\<br\>\<span class\="icon icon-accept"\>\</span\>\<em\>The system is currently unavailable. Please try again later.\</em\>\<br\>\<span class\="icon icon-accept"\>\</span\>\<em\>Include at least one symbol in your password.\</em\>\</p\> \</div\> \</div\> \<div\> \<div\>Singular/plural\</div\> \<div\>Use separate strings for \<a href\="http%3A%2F%2Fsingularplural-form%2F"\>singular and plural cases\</a\>. Do not use “(s)”.\</div\> \</div\> \<div\> \<div\>Semicolons\</div\> \<div\> \<p\>Don’t use semicolons to separate phrases in a message text. Instead, use two separate sentences ending with periods.\</p\> \<p\>Although semicolons are not incorrect, you are unlikely to see semicolons in modern mobile app interfaces.\</p\> \</div\> \</div\> \<div\> \<div\>Variables\</div\> \<div\> \<p\>Use a single string for messages, including variables. This is necessary to enable translators to change the word order for other languages.\</p\> \<p\>If you need to set off text variables in messages, use double \<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Ffoundations%2Fwriting-and-wording%2Fux-writing%2Fui-text-guidelines-for-sap-fiori%23quotation-marks"\>quotation marks\</a\>. Do not use text variables. This can lead to grammatical errors in other languages.\</p\> \<p\>Examples:\<br\>\<span class\="icon icon-accept"\>\</span\>\<em\>“\<processed items\> of \<total items\> items were processed.”\</em\>\<br\>\<span class\="icon icon-accept"\>\</span\>\<em\>“This item was closed on \<date\> by \<name\>.”\</em\>\<br\>\<span class\="icon icon-decline"\>\</span\>\<em\>“The item was deleted by” \+ “\<name\>”\</em\> (two concatenated strings)\<br\>\<span class\="icon icon-decline"\>\</span\>\<em\>“The \<business object\> \<business object number\> was deleted.”\</em\> (the article for an unknown business object name cannot be translated correctly)\</p\> \<p\>Before using variables, consider using distinct error messages for each use case. This often allows you to write a friendlier text that is easier to read and translate than a text designed for reuse.\</p\> \</div\> \</div\>

<a id="page-form-field-validation"></a>

#### Form Field Validation

Instruct the user what to do to correct the error. Avoid generic error messages.

Examples:\
:icon-accept *Select a supplier*\
:icon-decline *Invalid entry*\
:icon-decline *Enter a valid value*

If a value for a **required field** is missing, use the standard formulation:

\<Field Label\> is a required field (\*).

Example:\
:icon-accept *Email is a required field (\*).*

For more information, see [Form Field Validation](../../../ui-elements/form-field-validation.md#page-top).

<a id="page-message-box"></a>

#### Message Box

\<div\> \<div\>Topic\</div\> \<div\>Guideline\</div\> \</div\> \<div\> \<div\>Heading\</div\> \<div\> \<p\>For \<strong\>message\</strong\> dialogs, use only the standard headings: \<strong\>\<em\>Error\</em\>\</strong\>, \<strong\>\<em\>Warning\</em\>\</strong\>, \<strong\>\<em\>Information\</em\>\</strong\>, \<em\>\<strong\>Success\</strong\>.\</em\>\</p\> \<p\>For \<strong\>confirmation\</strong\> dialogs, use the imperative of the \<strong\>action being confirmed.\</strong\> If the context is clear, only use the verb.\</p\> \<p\>\<u\>Examples\</u\>:\<br\>\<span class\="icon icon-accept"\>\</span\>\<em\>Delete\</em\>\<br\>\<span class\="icon icon-accept"\>\</span\>\<em\>Approve\</em\>\</p\> \<p\>If the verb alone would be ambiguous, add a qualifier.\</p\> \<p\>\<u\>Example\</u\>:\<br\>\<span class\="icon icon-accept"\>\</span\>\<em\>Delete History\</em\>\</p\> \<p\>\<strong\>Special Case: Confirming Deletion\</strong\>\<br\>Delete confirmations use a warning message box with \<strong\>\<em\>Delete\</em\>\</strong\> as the heading and button. See \<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fui-elements%2Fmessage-box%2F%23Messaging-FormFieldValidation7"\>Delete Message\</a\>.\</p\> \</div\> \</div\> \<div\> \<div\>Message text\</div\> \<div\> \<p\>Avoid showing system or configuration details in a message short text. Move technical information to the long text.\</p\> \<p\>Do not repeat the short text in the long text. Otherwise, the text shows twice when the long text is expanded.\</p\> \<p\>\<strong\>Confirmation prompts\</strong\>: If your target user is likely to see the message frequently, use a short form that’s easy to scan.\</p\> \<p\>Examples:\<br\>\<span class\="icon icon-accept"\>\</span\>\<em\>Approve order 12345?\</em\>\<br\>\<span class\="icon icon-decline"\>\</span\>\<em\>Do you really want to approve order 12345?\</em\>\</p\> \<p\>\<strong\>Confirmation prompts\</strong\>: If the confirmation dialog allows the user to enter a note, use sentence style for the input prompt.\</p\> \<p\>\<strong\>Success messages\</strong\>: Do not use “successfully.”\</p\> \</div\> \</div\> \<div\> \<div\>Buttons\</div\> \<div\> \<p\>Use \<strong\>action verbs\</strong\> for buttons in all dialogs that involve a \<strong\>decision with a specific action\</strong\>.\</p\> \<p\>\<u\>Exception\</u\>: If naming the action takes up too much space, formulate the message as a statement, and use the \<strong\>\<em\>OK\</em\>\</strong\>/\<strong\>\<em\>Cancel\</em\>\</strong\> buttons. Also consider translation. If the mobile use case is critical for your application, always test on a mobile device.\</p\> \<p\>\<strong\>Error messages\</strong\>: Use \<strong\>\<em\>Close\</em\>\</strong\> instead of \<em\>OK\</em\> as the button text for closing an error message. Use \<strong\>\<em\>OK\</em\>\</strong\> if the user is just acknowledging a piece of information or a group of settings.\</p\> \<p\>Do not combine questions with \<em\>OK\</em\>/\<em\>Cancel\</em\> buttons. Avoid \<em\>Yes/No\</em\> buttons.\<br\>Reason: Like \<em\>OK\</em\>/\<em\>Cancel\</em\> buttons,\<em\>Yes\</em\>/\<em\>No\</em\> buttons force the user to read the whole message text.\</p\> \</div\> \</div\>

For more information, see [Message Box](../../../ui-elements/message-box.md#page-top).

<a id="page-object-page"></a>

### Object Page

<a id="page-headings"></a>

#### Headings

Use title case for the headings in anchors or tabs.

Avoid repeating the section/anchor heading in a subsection heading.

Exception: If you need explicit subsection headers, and the only meaningful term for a subsection is the same as the overall section name, use the same term. Do not use different terms for exactly the same concept. Instead, think about framing your content differently so that the concept for an overall section doesn’t overlap too much with the concept for an individual subsection.

If different apps in your app family group data in similar ways, consider aligning the section headings.

<a id="page-tables"></a>

### Tables

<a id="page-column-headings"></a>

#### Column Headings

\<div\> \<div\>Topic\</div\> \<div\>Guideline\</div\> \</div\> \<div\> \<div\>Column headings with multiple labels\</div\> \<div\> \<p\>If a table column contains multiple values, use a slash to separate the labels in the column heading. Include a space before and after the slash.\</p\> \<p\>\<u\>Examples\</u\>:\<br\>\<span class\="icon icon-accept"\>\</span\>\<em\>Price / Local Currency\</em\>\<br\>\<span class\="icon icon-decline"\>\</span\>\<em\>Price/Local Currency\</em\>\</p\> \</div\> \</div\> \<div\> \<div\>Singular vs. plural\</div\> \<div\> \<p\>Use the singular in the column heading if there is only one entry per table row.\</p\> \<p\>\<u\>Examples\</u\>:\<br\>\<span class\="icon icon-accept"\>\</span\>\<em\>Product\</em\> (each row contains one product)\<br\>\<span class\="icon icon-accept"\>\</span\>\<em\>Contacts\</em\> (each row can contain more than one contact)\</p\> \</div\> \</div\>

<a id="page-table-content"></a>

#### Table Content

\<div\> \<div\>Topic\</div\> \<div\>Guideline\</div\> \</div\> \<div\> \<div\>Blank/empty fields\</div\> \<div\> \<p\>Leave fields without a value blank.\</p\> \<p\>Examples:\<br\>\<span class\="icon icon-accept"\>\</span\>\<em\>” “\</em\> (blank)\<br\>\<span class\="icon icon-decline"\>\</span\>\<em\>–\</em\> (hyphen)\<br\>\<span class\="icon icon-decline"\>\</span\>\<em\>N/A\</em\>\</p\> \</div\> \</div\> \<div\> \<div\>Table fields with “null” values\</div\> \<div\> \<p\>If the back end returns a “null” value for a table field, also leave the field blank. In most use cases, it will not be critical for end users to know exactly why a field is not filled (“null” value that is never supplied by the back-end system, or “empty” value that might be filled later).\</p\> \<p\>\<strong\>In exceptional cases only\</strong\>: If it is critical for your use case to distinguish between “null” and “empty” values, you can consider showing a text for either “null” values or “empty” values.\</p\> \<ul\> \<li\>If you have one or two fields where a value is not available yet, but expected or possible later, a text such as “Pending” or “Not yet available” could give the user a hint.\</li\> \<li\>If you have just one or two fields with “null” values, a standard text “Unknown” could serve as a differentiator. In this case, however, you should ensure that “Unknown” is not a possible value in your dataset.\</li\> \</ul\> \<p\>If you are likely to have several “empty” and “null” value fields in your table, we strongly recommend leaving all the fields blank. This makes the table much easier to scan and helps users recognize fields that are actually populated.\</p\> \</div\> \</div\>

<a id="page-user-input"></a>

### User Input

<a id="page-input-field"></a>

#### Input Field

\<div\> \<div\>Topic\</div\> \<div\>Guideline\</div\> \</div\> \<div\> \<div\>Placeholder\</div\> \<div\> \<p\>Only offer placeholder text (input prompt) if you need to provide an additional hint. Do \<strong\>not\</strong\> repeat the label in the placeholder text.\</p\> \<p\>Never use placeholders instead of labels.\</p\> \<p\>Use sentence case.\<br\>\<u\>Exception\</u\>: The input prompt describes a format with specific capitalization (for example, lower case for a URL).\</p\> \<p\>Do not use a period or ellipsis at the end of the text.\<br\>\<u\>Exception\</u\>: The input prompt describes a format containing a period.\</p\> \<p\>Use a consistent style for all input prompts on one page (the style may vary, depending on your use case).\</p\> \<p\>For URL or email address placeholders, use the domain \<strong\>\<em\>example.com\</em\>\</strong\>.\</p\> \<p\>\<u\>Examples\</u\>:\<br\>\<span class\="icon icon-accept"\>\</span\>\<em\>Select a building by location\</em\>\<br\>\<span class\="icon icon-accept"\>\</span\>\<em\>www.example.com\</em\>\<br\>\<span class\="icon icon-accept"\>\</span\>\<em\>\<a href\="mailto%3Ausername%40example.com"\>[username@example.com](mailto:username@example.com)\</a\>\</em\>\<br\>\<span class\="icon icon-decline"\>\</span\>\<em\>Select a product category\</em\> (when the label is \<em\>Product Category\</em\>)\</p\> \</div\> \</div\> \<div\> \<div\>Showing a previous value\</div\> \<div\> \<p\>If you need to indicate the previous value for a field, add the following text after the field value:\</p\> \<p\>\<strong\>\<em\>Previously: \<Old Value\>\</em\>\</strong\>\</p\> \<p\>Note: This is not a standard feature for forms, but may be required for some use cases.\</p\> \<p\>\<u\>Example\</u\>:\<br\>\<span class\="icon icon-accept"\>\</span\>\<em\>Supplier: DelBont Industries Previously: Company ABC\</em\>\</p\> \</div\> \</div\>

<a id="page-selection-list-options"></a>

#### Selection List Options

\<div\> \<div\>Topic\</div\> \<div\>Guideline\</div\> \</div\> \<div\> \<div\>No options selected\</div\> \<div\> \<p\>Relevant for: \<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fui-elements%2Fselect%2F"\>Select\</a\>, \<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fui-elements%2Fselect-dialog%2F"\>Select Dialog\</a\>, \<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fui-elements%2Ftable-select-dialog%2F"\>Table Select Dialog\</a\>, \<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fui-elements%2Fradio-button%2F"\>Radio Button\</a\>\</p\> \<p\>If you need to indicate that none of the options in a list are selected, provide a corresponding text. Show the text at the beginning of the list and place it in parentheses to distinguish it from the other values. Do not leave the entry blank.\</p\> \<p\>Use a text that best fits your use case and the content of your list, such as \<em\>(Not Selected), (Not Assigned),\</em\> or an app-specific text such as \<em\>(No Supplier Selected)\</em\>.\</p\> \<p\>Do not use \<em\>(None)\</em\>. Although “None” works in English, it is difficult to translate correctly into languages with gendered nouns.\</p\> \<p\>\<u\>Examples\</u\>:\<br\>\<span class\="icon icon-accept"\>\</span\>\<em\>(Not Selected)\</em\>\<br\>\<span class\="icon icon-accept"\>\</span\>\<em\>(Not Assigned)\</em\>\<br\>\<span class\="icon icon-accept"\>\</span\>\<em\>(No Product Selected)\</em\>\<br\>\<span class\="icon icon-decline"\>\</span\>\<em\>(None)\</em\>\</p\> \</div\> \</div\> \<div\> \<div\>All options selected\</div\> \<div\> \<p\>If a list is used for filtering, and you need to indicate that all values are included, offer an \<em\>All\</em\> option it at the beginning of the list.\</p\> \<p\>\<u\>Examples\</u\>:\<br\>\<em\>All\</em\>\<br\>\<em\>France\</em\>\<br\>\<em\>Germany\</em\>\<br\>\<em\>Italy\</em\>\<br\>\<em\>Spain\</em\>\</p\> \<p\>Here, \<em\>All\</em\> indicates that no filters have been set. France, Germany, Italy, and Spain are all included.\</p\> \<p\>Relevant for: \<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fui-elements%2Fselect%2F"\>Select\</a\>, \<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fui-elements%2Fselect-dialog%2F"\>Select Dialog\</a\>, \<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fui-elements%2Ftable-select-dialog%2F"\>Table Select Dialog\</a\>, \<a href\="https%3A%2F%2Fwww.sap.com%2Fdesign-system%2Ffiori-design-web%2Fui-elements%2Fradio-button%2F"\>Radio Button\</a\>\</p\> \</div\> \</div\>

<a id="page-wizard-floorplan"></a>

### Wizard Floorplan

<a id="page-wizard-steps"></a>

#### Wizard Steps

If you are using the [wizard floorplan](../../../ui-elements/wizard.md#page-top), formulate the texts for each step as follows:

Use a **noun** for the name of the step (for example, *Customer*). This text appears in 3 places:

- The header of the walkthrough screen (showing all steps)
- The heading for each step on the walkthrough screen
- The heading for each section on the summary screen

Offer an **explanatory text for each step** in the walkthrough screen (sap.m.text). Phrase this text as an instruction (for example, *Enter the payment details*.)\
Note: This explanatory text does not show in the wizard summary.

<a id="page-change-history"></a>

##

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/foundations/writing-and-wording/ux-writing/ui-text-guidelines-for-sap-fiori": {"": "page-top", "ui-text-guidelines-for-sap-fiori-apps": "page-top", "intro": "page-intro", "about-this-guideline": "page-about-this-guideline", "finding-your-way": "page-finding-your-way", "general-guidelines": "page-general-guidelines", "content-overview": "page-content-overview", "abbreviations": "page-abbreviations", "application-names": "page-application-names", "formatting": "page-formatting", "hyphenation": "page-hyphenation", "punctuation": "page-punctuation", "colons-after-field-labels": "page-colons-after-field-labels", "colon-as-a-separator": "page-colon-as-a-separator", "messages--descriptions": "page-messages--descriptions", "titles": "page-titles", "distinct-concepts": "page-distinct-concepts", "qualifying-terms": "page-qualifying-terms", "singular-and-plural": "page-singular-and-plural", "word-choice": "page-word-choice", "actions-for-requests": "page-actions-for-requests", "completing-an-action": "page-completing-an-action", "stopping-or-interrupting-an-action": "page-stopping-or-interrupting-an-action", "cancel-as-a-business-action": "page-cancel-as-a-business-action", "navigation-actions": "page-navigation-actions", "contact-details": "page-contact-details", "creating-an-object-or-item": "page-creating-an-object-or-item", "use-of-country": "page-use-of-country", "exporting-content": "page-exporting-content", "global-actions": "page-global-actions", "local-actions--table-toolbar": "page-local-actions--table-toolbar", "navigation": "page-navigation", "no-data-texts": "page-no-data-texts", "object-administration": "page-object-administration", "please": "page-please", "removing-and-deleting-items": "page-removing-and-deleting-items", "setting-favorites": "page-setting-favorites", "showing-more-information": "page-showing-more-information", "signing-in-and-out": "page-signing-in-and-out", "validity-period": "page-validity-period", "guidelines-for-specific-floorplans-or-ui-elements": "page-guidelines-for-specific-floorplans-or-ui-elements", "content-overview-1": "page-content-overview-1", "action": "page-action", "display-elements": "page-display-elements", "messages": "page-messages", "general-message-guidelines": "page-general-message-guidelines", "form-field-validation": "page-form-field-validation", "message-box": "page-message-box", "object-page": "page-object-page", "headings": "page-headings", "tables": "page-tables", "column-headings": "page-column-headings", "table-content": "page-table-content", "user-input": "page-user-input", "input-field": "page-input-field", "selection-list-options": "page-selection-list-options", "wizard-floorplan": "page-wizard-floorplan", "wizard-steps": "page-wizard-steps", "change-history": "page-change-history"}} -->
