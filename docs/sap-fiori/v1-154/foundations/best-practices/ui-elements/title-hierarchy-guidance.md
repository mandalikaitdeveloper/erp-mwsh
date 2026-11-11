# Title Hierarchy Guidance

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/title-hierarchy-guidance)

<a id="page-intro"></a>

## Intro

When designing and building web apps, organizing and managing headings is very important. A clear and consistent heading hierarchy, expressed visually through title styles and structurally through semantic heading levels, helps users scan and understand pages quickly while also supporting efficient navigation for assistive technologies. By establishing clear guidelines for using title styles alongside appropriate semantic heading levels, teams can create layouts that are intuitive, adaptable to different interactions and states, and easy to navigate.

These guidelines focus on content structure and heading hierarchy, not on implementation specifics. They cover the visual use of title styles and the semantic heading levels that determine how titles are announced by screen readers.

This illustrates the hierarchical arrangement of heading levels and the styling of titles on the object page as an example.

![](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/media_1691b6c1c1983b270ac1dc7abf0ef4fab7caab475.png?width=750&format=png&optimize=medium)

<a id="page-usage"></a>

## Usage

Do

Consider the following best practices for usage:

- **Assign semantic tags.** Use semantic tags based on the content’s importance and structure.
- **Adapt visual styles.** Allow visual styling to change based on branding and design needs while maintaining semantic integrity, making sure the app remains accessible.
- **Follow accessibility guidelines.** Use ARIA levels consistently to help screen readers understand the hierarchy of content.
- **Use heading sizes appropriately.** Align heading size choices with their defined usage purposes (for example, use Header 6 for small, nested group headers).
- **Sequential order.** Follow sequential heading orders without skipping levels to ensure content structure remains clear.

Don't

Avoid the following improper usage practices:

- **Don’t confuse visual and semantic hierarchy.** Avoid letting visual styling dictate the semantic structure of headings, as they serve different purposes.
- **Don’t promote small headings outside their context.** Keep smaller headings (for example, Header 6\) within their intended contexts and don’t elevate them above parent sections.
- **Don’t duplicate top-level headers.** Use only one \<h1\> tag per page to provide the highest emphasis and maintain clear top-level representation.
- **Don’t overuse larger header sizes.** Apply Header 1 and Header 2 sparingly, as they are meant for large headers and should be used with consideration for overall page design principles.
- **Don’t use inconsistent ARIA levels.** Ensure ARIA levels match the semantic HTML tags used, without causing confusion for screen readers.

<a id="page-layout-and-structure--general-guidance"></a>

## Layout and Structure – General Guidance

This outlines the structure of the components, specifying areas, sections with typography, iconography in context, and other details.

<a id="page-ensuring-logical-flow"></a>

## Ensuring Logical Flow

- **Hierarchy update:** When you add more content, adjust the headings to maintain a clear order, ensuring that the visible headings reflect the importance of the content.

- **Consistency in updates:** Ensure that changes align with the original heading order and integrate smoothly into the user's experience.

<a id="page-visual-style-and-semantic-hierarchy"></a>

## Visual Style and Semantic Hierarchy

It's important to understand the difference between the visual appearance of titles and their role in organizing content. Tags help establish content order for accessibility and screen readers, while titles can be styled differently to fit branding and design preferences. Separating these aspects allows developers to use tags based on content importance, while design adapts to achieve their goals. This ensures that apps remain easy to use and visually appealing, following good design principles while maintaining flexibility.

Additional Examples:

- Custom Object Page:

![](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/media_1679501ebb56d54bd685658b507593d2c1e3d5475.gif?width=750&format=gif&optimize=medium)

- Flexible Column Layout:

![](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/media_17fbc49cf5d77f6ab2a05b93ee4a830be539ee3bf.gif?width=750&format=gif&optimize=medium)

- Dialog in Combination with Panel:

![](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/media_17c22f5bc6dfae6da34822372c6d3e11f814461a4.gif?width=750&format=gif&optimize=medium)

<a id="page-related-links"></a>

## Related Links

<a id="page-guidelines-1"></a>

#### Guidelines

**Components**\
[Object Page](../../../page-types/floorplans/object-page.md#page-top)\
[Flexible Column Layout](../../../page-types/page-layouts/flexible-column-layout.md#page-top)\
[Dialog](../../../ui-elements/dialog.md#page-top)\
[Panel](../../../ui-elements/panel.md#page-top)

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/title-hierarchy-guidance": {"": "page-top", "title-hierarchy-guidance": "page-top", "intro": "page-intro", "usage": "page-usage", "layout-and-structure--general-guidance": "page-layout-and-structure--general-guidance", "ensuring-logical-flow": "page-ensuring-logical-flow", "visual-style-and-semantic-hierarchy": "page-visual-style-and-semantic-hierarchy", "related-links": "page-related-links", "guidelines-1": "page-guidelines-1"}} -->
