# Analysis Path Framework

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/discover/frameworks/analytical-frameworks/analysis-path-framework)

<a id="page-intro"></a>

## Intro

Analysis Path Framework (APF) is a framework for creating interactive, chart-oriented analytical drilldown apps by configuration. APF-based apps enable the user to view and analyze the data of several key performance indicators (KPIs) from different data sources. Users can interactively explore data step by step from different perspectives to analyze and investigate root causes. In each analysis step, you can investigate KPIs/measures and select relevant data to filter the information provided in subsequent steps. By combining different analysis steps and applying filters, you interactively create your own flexible analysis path.

![Analysis Path Framework-based app](https://www.sap.com/design-system/fiori-design-web/v1-154/discover/frameworks/analytical-frameworks/media_13c0a32cf660ff94271312170ee2634f9f375c3b4.png?width=750&format=png&optimize=medium)

*Analysis Path Framework-based app*

APF can consume OData services that are based on the following data sources:

- Calculation views
- ABAP CDS views
- BW OData queries

APF is integrated into [SAP Smart Business](smart-business-drilldown-app.md#page-top) as an advanced KPI drilldown option.

<a id="page-responsiveness"></a>

## Responsiveness

APF-based apps are responsive and ensure a consistent user experience for desktop or tablet devices.

![APF-based app on desktop](https://www.sap.com/design-system/fiori-design-web/v1-154/discover/frameworks/analytical-frameworks/media_1210165551e9a34a55bc52493e7f599adb3a32311.png?width=750&format=png&optimize=medium)

*APF-based app on desktop*

![APF-based app on iPad](https://www.sap.com/design-system/fiori-design-web/v1-154/discover/frameworks/analytical-frameworks/media_179b4d9c28966a58f27c3e2541076ff4723a1ef6b.png?width=750&format=png&optimize=medium)

*APF-based app on iPad*

<a id="page-layout"></a>

## Layout

The page consists of the following:

- A header area
- An overview area (the analysis path display), where all analysis steps that have been added can be viewed at a glance
- A details area (the analysis step display), where charts or tables can be analyzed
- The footer toolbar

<a id="page-behavior-and-interaction"></a>

## Behavior and Interaction

The **header area** contains the app title as well as global filters. Selections made in global filters are applied to all analysis steps of an analysis.

When designing, you can either configure each filter individually or use the [filter bar](../../../ui-elements/filter-bar.md#page-top).

![Header area with global filters](https://www.sap.com/design-system/fiori-design-web/v1-154/discover/frameworks/analytical-frameworks/media_18eb174295eed8bf7da7b6b9cc477fc6ebf24c897.png?width=750&format=png&optimize=medium)

*Header area with global filters*

The **analysis path display** is the UI area where thumbnails of all analysis steps of the current analysis path are displayed. It allows you to work flexibly with your analysis path. You can add, delete, and rearrange analysis steps. To add analysis steps, click the *Add Analysis Step* button at the bottom of the analysis path. This opens the “analysis step gallery”, where you can choose the analysis step you want to add to your analysis.

<a id="page-add-new-stepanalysis-step-gallery"></a>

#### Add New Step/Analysis Step Gallery

![](https://www.sap.com/design-system/fiori-design-web/v1-154/discover/frameworks/analytical-frameworks/media_1942300590ac966664eaf86e7762b64dda8822626.png?width=750&format=png&optimize=medium)

![](https://www.sap.com/design-system/fiori-design-web/v1-154/discover/frameworks/analytical-frameworks/media_17d1089fc1c2bbdc4b9d51fe150a527f51eafd54b.png?width=750&format=png&optimize=medium)

![](https://www.sap.com/design-system/fiori-design-web/v1-154/discover/frameworks/analytical-frameworks/media_175cbfd22bd11a34444c58bc49c5255fd4038afb0.png?width=750&format=png&optimize=medium)

![](https://www.sap.com/design-system/fiori-design-web/v1-154/discover/frameworks/analytical-frameworks/media_13a7afcbc8296679274760cd3e57cf156cad3aeab.png?width=750&format=png&optimize=medium)

![](https://www.sap.com/design-system/fiori-design-web/v1-154/discover/frameworks/analytical-frameworks/media_1403704b3ff6a1a76a84fa58d71d28af9fa971ea4.png?width=750&format=png&optimize=medium)

You can also capture the analysis findings by saving the analysis path, open saved analysis paths to revisit your findings at a later point in time, and you can print the analysis path. To do so, click the icon next to the analysis path name. This opens the actions menu with the options to *Open*, *Save*, and *Print* analysis paths.

![Actions menu](https://www.sap.com/design-system/fiori-design-web/v1-154/discover/frameworks/analytical-frameworks/media_1a3e6b1f5f22dd9cfd98a48c216f69233dd0407a5.png?width=750&format=png&optimize=medium)

*Actions menu*

When you choose a thumbnail in the analysis path display, the details of this step are shown in the **analysis step display**.

For further analysis, you can select and filter relevant data directly in the chart or in the table. You can also view and select hierarchical data in a [tree table](../../../ui-elements/tree-table.md#page-top), where data is structured in rows and columns and grouped into nodes.\
Furthermore, the [chart toolbar](../../../ui-elements/chart-toolbar.md#page-top) provides standard interactions. For example, you can switch to different chart types and a table view, and you can filter and sort tabular data. You can also enlarge the chart to full-screen size.

![Chart with selected values](https://www.sap.com/design-system/fiori-design-web/v1-154/discover/frameworks/analytical-frameworks/media_1de2985cac230d16b25c17ba5c49ded3685fa49a5.png?width=750&format=png&optimize=medium)

*Chart with selected values*

You can change the order of the analysis steps in an analysis path by clicking the arrows in the **footer toolbar** to move up or down a step. To navigate to other apps, click the *Open In…* button.

![Footer toolbar](https://www.sap.com/design-system/fiori-design-web/v1-154/discover/frameworks/analytical-frameworks/media_19dad43532fab1641c7c38e539d123182d2c648cb.png?width=750&format=png&optimize=medium)

*Footer toolbar*

<a id="page-configuration"></a>

## Configuration

Creating APF-based apps is simple. The APF Configuration Modeler app allows you to define and edit APF-based apps without programming.

<a id="page-configuring-apf-based-apps"></a>

#### Configuring APF-based apps

![](https://www.sap.com/design-system/fiori-design-web/v1-154/discover/frameworks/analytical-frameworks/media_1339fcab04bc402eeb10e5b6efc4c807e6899d8ad.png?width=750&format=png&optimize=medium)

![](https://www.sap.com/design-system/fiori-design-web/v1-154/discover/frameworks/analytical-frameworks/media_1210f0badb945011f350071a15508ca0ffe2e1d92.png?width=750&format=png&optimize=medium)

![](https://www.sap.com/design-system/fiori-design-web/v1-154/discover/frameworks/analytical-frameworks/media_1937d0f86da7a7032cbc776e0a08329a1e7409a34.png?width=750&format=png&optimize=medium)

The context-sensitive user assistance enables the user to get help when needed and to find all relevant information easily and directly within the application.

<a id="page-resources"></a>

## Resources

<a id="page-implementation"></a>

#### Implementation

- [Developing Apps with the Analysis Path Framework](https://help.sap.com/docs/ABAP_PLATFORM_NEW/468a97775123488ab3345a0c48cadd8f/1c457c53595a6655e10000000a423f68.html?q=Analysis+Path+Framework) (SAP Help Portal)
- [APF Demo Application](https://ui5.sap.com/test-resources/sap/apf/newDemokit/runtime/index.html?sap-ui-theme=sap_horizon) (SAPUI5 Demo Apps)
- [APF Configuration Modeler](https://ui5.sap.com/test-resources/sap/apf/newDemokit/modeler/index.html?sap-ui-theme=sap_horizon) (SAPUI5 Demo Apps)

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/discover/frameworks/analytical-frameworks/analysis-path-framework": {"": "page-top", "analysis-path-framework": "page-top", "intro": "page-intro", "responsiveness": "page-responsiveness", "layout": "page-layout", "behavior-and-interaction": "page-behavior-and-interaction", "add-new-stepanalysis-step-gallery": "page-add-new-stepanalysis-step-gallery", "configuration": "page-configuration", "configuring-apf-based-apps": "page-configuring-apf-based-apps", "resources": "page-resources", "implementation": "page-implementation"}} -->
