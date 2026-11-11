# Chart Color Palettes – Values and Names

<a id="page-top"></a>

[Sumber SAP](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/values-and-names)

This page provides all the color token names that are intended for use in all SAP chart palettes.

<a id="tab-usage"></a>

[Sumber Usage](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/values-and-names/usage)

<a id="usage-intro"></a>

## Intro

This page provides all the color token names that are intended for use in all SAP chart palettes.

![Extended chart colors](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/values-and-names/media_1d59fa6cde6977dc554a7009bb6106a11a999c66a.png?width=750&format=png&optimize=medium)

*Extended chart colors*

<a id="usage-use-of-tokens"></a>

### Use of Tokens

Do

Use **token/variable names**.

Don't

**Don’t use HEX values!**

To support cross-technology chart implementation and theming capabilities, styles are defined by token names. Tokens ensure that values can be implemented centrally for multiple usages. This is explained in detail in the design token guidelines.

**The associated HEX values shown on this page are for the Morning Horizon theme and should not be implemented directly in any implementation!**

Values for the theming tokens for all themes are available within the directories of the open-sourced [SAP Base Theming Content](https://github.com/SAP/theming-base-content/tree/master/content/Base/baseLib) repository. Also check out the guidelines for [design tokens](../../../visual/design-tokens.md#page-top) and [theming](../../../visual/theming.md#page-top).

<a id="usage-qualitative-palette"></a>

## Qualitative Palette

<a id="usage-qualitative-palette-with-base-chart-color-tokens"></a>

### Qualitative Palette with Base Chart Color Tokens

The base chart colors are intended to be used across all of the SAP technologies. The value of **sapChart\_OrderedColor\_1** (and the corresponding **sapChart\_Sequence\_1**) is used as the default color across chart libraries. All of the ordered tokens are used as base values for all chart palettes. The technical ordering of the chart colors may vary between chart libraries depending on the context. However, it’s important to use the correct theming tokens to ensure consistency.

\<div\> \<div\>Token Name\</div\> \<div\>Morning\<br\>Horizon\</div\> \</div\> \<div\> \<div\>sapChart\_OrderedColor\_1\</div\> \<div\>#168eff\</div\> \</div\> \<div\> \<div\>sapChart\_OrderedColor\_2\</div\> \<div\>#c87b00\</div\> \</div\> \<div\> \<div\>sapChart\_OrderedColor\_3\</div\> \<div\>#75980b\</div\> \</div\> \<div\> \<div\>sapChart\_OrderedColor\_4\</div\> \<div\>#df1278\</div\> \</div\> \<div\> \<div\>sapChart\_OrderedColor\_5\</div\> \<div\>#8b47d7\</div\> \</div\> \<div\> \<div\>sapChart\_OrderedColor\_6\</div\> \<div\>#049f9a\</div\> \</div\> \<div\> \<div\>sapChart\_OrderedColor\_7\</div\> \<div\>#0070f2\</div\> \</div\> \<div\> \<div\>sapChart\_OrderedColor\_8\</div\> \<div\>#cc00dc\</div\> \</div\> \<div\> \<div\>sapChart\_OrderedColor\_9\</div\> \<div\>#798c77\</div\> \</div\> \<div\> \<div\>sapChart\_OrderedColor\_10\</div\> \<div\>#da6c6c\</div\> \</div\> \<div\> \<div\>sapChart\_OrderedColor\_11\</div\> \<div\>#5d36ff\</div\> \</div\> \<div\> \<div\>sapChart\_OrderedColor\_12\</div\> \<div\>#a68a5b\</div\> \</div\>

<a id="usage-sequential-palette"></a>

## Sequential Palette

<a id="usage-chart-sequence-colors"></a>

### Chart Sequence Colors

Chart sequence colors are connected to the main chart ordered colors. For example, **sapChart\_OrderedColor\_1** is used as the value for **sapChart\_Sequence\_1**. The other sequence colors are then calculated to be either lighter (**plus**) or darker (**minus**) versions of **sapChart\_Sequence\_1**. This simple color relationship logic makes colors easy to modify for themeability, allowing SAP to update any token centrally and also provide future-friendly theme compatibility across all SAP technologies.

<a id="usage-chart-sequence-color-1"></a>

### Chart Sequence Color 1

\<div\> \<div\>Color Name\</div\> \<div\>Morning Horizon\</div\> \</div\> \<div\> \<div\>sapChart\_Sequence\_1\_Plus3\</div\> \<div\>#8BC7FF\</div\> \</div\> \<div\> \<div\>sapChart\_Sequence\_1\_Plus3\_TextColor\</div\> \<div\>#000000\</div\> \</div\> \<div\> \<div\>sapChart\_Sequence\_1\_Plus2\</div\> \<div\>#62B3FF\</div\> \</div\> \<div\> \<div\>sapChart\_Sequence\_1\_Plus2\_TextColor\</div\> \<div\>#000000\</div\> \</div\> \<div\> \<div\>sapChart\_Sequence\_1\_Plus1\</div\> \<div\>#3FA2FF\</div\> \</div\> \<div\> \<div\>sapChart\_Sequence\_1\_Plus1\_TextColor\</div\> \<div\>#000000\</div\> \</div\> \<div\> \<div\>\<strong\>sapChart\_Sequence\_1\</strong\>\</div\> \<div\>#168EFF\</div\> \</div\> \<div\> \<div\>sapChart\_Sequence\_1\_TextColor\</div\> \<div\>#000000\</div\> \</div\> \<div\> \<div\>sapChart\_Sequence\_1\_Minus1\</div\> \<div\>#0074E2\</div\> \</div\> \<div\> \<div\>sapChart\_Sequence\_1\_Minus1\_TextColor\</div\> \<div\>#ffffff\</div\> \</div\> \<div\> \<div\>sapChart\_Sequence\_1\_Minus2\</div\> \<div\>#0065C3\</div\> \</div\> \<div\> \<div\>sapChart\_Sequence\_1\_Minus2\_TextColor\</div\> \<div\>#ffffff\</div\> \</div\> \<div\> \<div\>sapChart\_Sequence\_1\_Minus3\</div\> \<div\>#0055A5\</div\> \</div\> \<div\> \<div\>sapChart\_Sequence\_1\_Minus3\_TextColor\</div\> \<div\>#ffffff\</div\> \</div\> \<div\> \<div\>sapChart\_Sequence\_1\_Minus4\</div\> \<div\>#003B72\</div\> \</div\> \<div\> \<div\>sapChart\_Sequence\_1\_Minus4\_TextColor\</div\> \<div\>#ffffff\</div\> \</div\> \<div\> \<div\>sapChart\_Sequence\_1\_Minus5\</div\> \<div\>#00305D\</div\> \</div\> \<div\> \<div\>sapChart\_Sequence\_1\_Minus5\_TextColor\</div\> \<div\>#ffffff\</div\> \</div\>

<a id="usage-chart-sequence-color-2"></a>

### Chart Sequence Color 2

\<div\> \<div\>Color Name\</div\> \<div\>Morning Horizon\</div\> \</div\> \<div\> \<div\>sapChart\_Sequence\_2\_Plus3\</div\> \<div\>#efbf72\</div\> \</div\> \<div\> \<div\>sapChart\_Sequence\_2\_Plus3\_TextColor\</div\> \<div\>#000000\</div\> \</div\> \<div\> \<div\>sapChart\_Sequence\_2\_Plus2\</div\> \<div\>#eaaa44\</div\> \</div\> \<div\> \<div\>sapChart\_Sequence\_2\_Plus2\_TextColor\</div\> \<div\>#000000\</div\> \</div\> \<div\> \<div\>sapChart\_Sequence\_2\_Plus1\</div\> \<div\>#e29419\</div\> \</div\> \<div\> \<div\>sapChart\_Sequence\_2\_Plus1\_TextColor\</div\> \<div\>#000000\</div\> \</div\> \<div\> \<div\>\<strong\>sapChart\_Sequence\_2\</strong\>\</div\> \<div\>#c87b00\</div\> \</div\> \<div\> \<div\>sapChart\_Sequence\_2\_TextColor\</div\> \<div\>#000000\</div\> \</div\> \<div\> \<div\>sapChart\_Sequence\_2\_Minus1\</div\> \<div\>#9f6200\</div\> \</div\> \<div\> \<div\>sapChart\_Sequence\_2\_Minus1\_TextColor\</div\> \<div\>#ffffff\</div\> \</div\> \<div\> \<div\>sapChart\_Sequence\_2\_Minus2\</div\> \<div\>#7c4c00\</div\> \</div\> \<div\> \<div\>sapChart\_Sequence\_2\_Minus2\_TextColor\</div\> \<div\>#ffffff\</div\> \</div\> \<div\> \<div\>sapChart\_Sequence\_2\_Minus3\</div\> \<div\>#623c00\</div\> \</div\> \<div\> \<div\>sapChart\_Sequence\_2\_Minus3\_TextColor\</div\> \<div\>#ffffff\</div\> \</div\> \<div\> \<div\>sapChart\_Sequence\_2\_Minus4\</div\> \<div\>#492D00\</div\> \</div\> \<div\> \<div\>sapChart\_Sequence\_2\_Minus4\_TextColor\</div\> \<div\>#ffffff\</div\> \</div\> \<div\> \<div\>sapChart\_Sequence\_2\_Minus5\</div\> \<div\>#2f1d00\</div\> \</div\> \<div\> \<div\>sapChart\_Sequence\_2\_Minus5\_TextColor\</div\> \<div\>#ffffff\</div\> \</div\>

<a id="usage-chart-sequence-color-3"></a>

### Chart Sequence Color 3

\<div\> \<div\>Color Name\</div\> \<div\>Morning Horizon\</div\> \</div\> \<div\> \<div\>sapChart\_Sequence\_3\_Plus3\</div\> \<div\>#b9d369\</div\> \</div\> \<div\> \<div\>sapChart\_Sequence\_3\_Plus3\_TextColor\</div\> \<div\>#000000\</div\> \</div\> \<div\> \<div\>sapChart\_Sequence\_3\_Plus2\</div\> \<div\>#a6c742\</div\> \</div\> \<div\> \<div\>sapChart\_Sequence\_3\_Plus2\_TextColor\</div\> \<div\>#000000\</div\> \</div\> \<div\> \<div\>sapChart\_Sequence\_3\_Plus1\</div\> \<div\>#8fad33\</div\> \</div\> \<div\> \<div\>sapChart\_Sequence\_3\_Plus1\_TextColor\</div\> \<div\>#000000\</div\> \</div\> \<div\> \<div\>\<strong\>sapChart\_Sequence\_3\</strong\>\</div\> \<div\>#75980b\</div\> \</div\> \<div\> \<div\>sapChart\_Sequence\_3\_TextColor\</div\> \<div\>#000000\</div\> \</div\> \<div\> \<div\>sapChart\_Sequence\_3\_Minus1\</div\> \<div\>#587208\</div\> \</div\> \<div\> \<div\>sapChart\_Sequence\_3\_Minus1\_TextColor\</div\> \<div\>#ffffff\</div\> \</div\> \<div\> \<div\>sapChart\_Sequence\_3\_Minus2\</div\> \<div\>#3e5106\</div\> \</div\> \<div\> \<div\>sapChart\_Sequence\_3\_Minus2\_TextColor\</div\> \<div\>#ffffff\</div\> \</div\> \<div\> \<div\>sapChart\_Sequence\_3\_Minus3\</div\> \<div\>#2c3904\</div\> \</div\> \<div\> \<div\>sapChart\_Sequence\_3\_Minus3\_TextColor\</div\> \<div\>#ffffff\</div\> \</div\> \<div\> \<div\>sapChart\_Sequence\_3\_Minus4\</div\> \<div\>#212b03\</div\> \</div\> \<div\> \<div\>sapChart\_Sequence\_3\_Minus4\_TextColor\</div\> \<div\>#ffffff\</div\> \</div\> \<div\> \<div\>sapChart\_Sequence\_3\_Minus5\</div\> \<div\>#161c02\</div\> \</div\> \<div\> \<div\>sapChart\_Sequence\_3\_Minus5\_TextColor\</div\> \<div\>#ffffff\</div\> \</div\>

<a id="usage-chart-sequence-color-4"></a>

### Chart Sequence Color 4

\<div\> \<div\>Color Name\</div\> \<div\>Morning Horizon\</div\> \</div\> \<div\> \<div\>sapChart\_Sequence\_4\_Plus3\</div\> \<div\>#f473b3\</div\> \</div\> \<div\> \<div\>sapChart\_Sequence\_4\_Plus3\_TextColor\</div\> \<div\>#000000\</div\> \</div\> \<div\> \<div\>sapChart\_Sequence\_4\_Plus2\</div\> \<div\>#f14d9e\</div\> \</div\> \<div\> \<div\>sapChart\_Sequence\_4\_Plus2\_TextColor\</div\> \<div\>#000000\</div\> \</div\> \<div\> \<div\>sapChart\_Sequence\_4\_Plus1\</div\> \<div\>#ee278a\</div\> \</div\> \<div\> \<div\>sapChart\_Sequence\_4\_Plus1\_TextColor\</div\> \<div\>#000000\</div\> \</div\> \<div\> \<div\>\<strong\>sapChart\_Sequence\_4\</strong\>\</div\> \<div\>#df1278\</div\> \</div\> \<div\> \<div\>sapChart\_Sequence\_4\_TextColor\</div\> \<div\>#ffffff\</div\> \</div\> \<div\> \<div\>sapChart\_Sequence\_4\_Minus1\</div\> \<div\>#b90f64\</div\> \</div\> \<div\> \<div\>sapChart\_Sequence\_4\_Minus1\_TextColor\</div\> \<div\>#ffffff\</div\> \</div\> \<div\> \<div\>sapChart\_Sequence\_4\_Minus2\</div\> \<div\>#930c4f\</div\> \</div\> \<div\> \<div\>sapChart\_Sequence\_4\_Minus2\_TextColor\</div\> \<div\>#ffffff\</div\> \</div\> \<div\> \<div\>sapChart\_Sequence\_4\_Minus3\</div\> \<div\>#770a40\</div\> \</div\> \<div\> \<div\>sapChart\_Sequence\_4\_Minus3\_TextColor\</div\> \<div\>#ffffff\</div\> \</div\> \<div\> \<div\>sapChart\_Sequence\_4\_Minus4\</div\> \<div\>#51072c\</div\> \</div\> \<div\> \<div\>sapChart\_Sequence\_4\_Minus4\_TextColor\</div\> \<div\>#ffffff\</div\> \</div\> \<div\> \<div\>sapChart\_Sequence\_4\_Minus5\</div\> \<div\>#3a051f\</div\> \</div\> \<div\> \<div\>sapChart\_Sequence\_4\_Minus5\_TextColor\</div\> \<div\>#ffffff\</div\> \</div\>

<a id="usage-chart-sequence-color-5"></a>

### Chart Sequence Color 5

\<div\> \<div\>Color Name\</div\> \<div\>Morning Horizon\</div\> \</div\> \<div\> \<div\>sapChart\_Sequence\_5\_Plus3\</div\> \<div\>#d5bcf0\</div\> \</div\> \<div\> \<div\>sapChart\_Sequence\_5\_Plus3\_TextColor\</div\> \<div\>#000000\</div\> \</div\> \<div\> \<div\>sapChart\_Sequence\_5\_Plus2\</div\> \<div\>#b994e0\</div\> \</div\> \<div\> \<div\>sapChart\_Sequence\_5\_Plus2\_TextColor\</div\> \<div\>#000000\</div\> \</div\> \<div\> \<div\>sapChart\_Sequence\_5\_Plus1\</div\> \<div\>#a679d8\</div\> \</div\> \<div\> \<div\>sapChart\_Sequence\_5\_Plus1\_TextColor\</div\> \<div\>#000000\</div\> \</div\> \<div\> \<div\>\<strong\>sapChart\_Sequence\_5\</strong\>\</div\> \<div\>#8b47d7\</div\> \</div\> \<div\> \<div\>sapChart\_Sequence\_5\_TextColor\</div\> \<div\>#ffffff\</div\> \</div\> \<div\> \<div\>sapChart\_Sequence\_5\_Minus1\</div\> \<div\>#7236b5\</div\> \</div\> \<div\> \<div\>sapChart\_Sequence\_5\_Minus1\_TextColor\</div\> \<div\>#ffffff\</div\> \</div\> \<div\> \<div\>sapChart\_Sequence\_5\_Minus2\</div\> \<div\>#5e2c96\</div\> \</div\> \<div\> \<div\>sapChart\_Sequence\_5\_Minus2\_TextColor\</div\> \<div\>#ffffff\</div\> \</div\> \<div\> \<div\>sapChart\_Sequence\_5\_Minus3\</div\> \<div\>#522782\</div\> \</div\> \<div\> \<div\>sapChart\_Sequence\_5\_Minus3\_TextColor\</div\> \<div\>#ffffff\</div\> \</div\> \<div\> \<div\>sapChart\_Sequence\_5\_Minus4\</div\> \<div\>#45216E\</div\> \</div\> \<div\> \<div\>sapChart\_Sequence\_5\_Minus4\_TextColor\</div\> \<div\>#ffffff\</div\> \</div\> \<div\> \<div\>sapChart\_Sequence\_5\_Minus5\</div\> \<div\>#341358\</div\> \</div\> \<div\> \<div\>sapChart\_Sequence\_5\_Minus5\_TextColor\</div\> \<div\>#ffffff\</div\> \</div\>

<a id="usage-chart-sequence-color-6"></a>

### Chart Sequence Color 6

\<div\> \<div\>Color Name\</div\> \<div\>Morning Horizon\</div\> \</div\> \<div\> \<div\>sapChart\_Sequence\_6\_Plus3\</div\> \<div\>#64ede9\</div\> \</div\> \<div\> \<div\>sapChart\_Sequence\_6\_Plus3\_TextColor\</div\> \<div\>#000000\</div\> \</div\> \<div\> \<div\>sapChart\_Sequence\_6\_Plus2\</div\> \<div\>#2ee0da\</div\> \</div\> \<div\> \<div\>sapChart\_Sequence\_6\_Plus2\_TextColor\</div\> \<div\>#000000\</div\> \</div\> \<div\> \<div\>sapChart\_Sequence\_6\_Plus1\</div\> \<div\>#05c7c1\</div\> \</div\> \<div\> \<div\>sapChart\_Sequence\_6\_Plus1\_TextColor\</div\> \<div\>#000000\</div\> \</div\> \<div\> \<div\>\<strong\>sapChart\_Sequence\_6\</strong\>\</div\> \<div\>#049f9a\</div\> \</div\> \<div\> \<div\>sapChart\_Sequence\_6\_TextColor\</div\> \<div\>#000000\</div\> \</div\> \<div\> \<div\>sapChart\_Sequence\_6\_Minus1\</div\> \<div\>#02837f\</div\> \</div\> \<div\> \<div\>sapChart\_Sequence\_6\_Minus1\_TextColor\</div\> \<div\>#ffffff\</div\> \</div\> \<div\> \<div\>sapChart\_Sequence\_6\_Minus2\</div\> \<div\>#006663\</div\> \</div\> \<div\> \<div\>sapChart\_Sequence\_6\_Minus2\_TextColor\</div\> \<div\>#ffffff\</div\> \</div\> \<div\> \<div\>sapChart\_Sequence\_6\_Minus3\</div\> \<div\>#00514f\</div\> \</div\> \<div\> \<div\>sapChart\_Sequence\_6\_Minus3\_TextColor\</div\> \<div\>#ffffff\</div\> \</div\> \<div\> \<div\>sapChart\_Sequence\_6\_Minus4\</div\> \<div\>#003d3b\</div\> \</div\> \<div\> \<div\>sapChart\_Sequence\_6\_Minus4\_TextColor\</div\> \<div\>#ffffff\</div\> \</div\> \<div\> \<div\>sapChart\_Sequence\_6\_Minus5\</div\> \<div\>#002322\</div\> \</div\> \<div\> \<div\>sapChart\_Sequence\_6\_Minus5\_TextColor\</div\> \<div\>#ffffff\</div\> \</div\>

<a id="usage-chart-sequence-color-7"></a>

### Chart Sequence Color 7

\<div\> \<div\>Color Name\</div\> \<div\>Morning Horizon\</div\> \</div\> \<div\> \<div\>sapChart\_Sequence\_7\_Plus3\</div\> \<div\>#68aeff\</div\> \</div\> \<div\> \<div\>sapChart\_Sequence\_7\_Plus3\_TextColor\</div\> \<div\>#000000\</div\> \</div\> \<div\> \<div\>sapChart\_Sequence\_7\_Plus2\</div\> \<div\>#4098ff\</div\> \</div\> \<div\> \<div\>sapChart\_Sequence\_7\_Plus2\_TextColor\</div\> \<div\>#000000\</div\> \</div\> \<div\> \<div\>sapChart\_Sequence\_7\_Plus1\</div\> \<div\>#1c85ff\</div\> \</div\> \<div\> \<div\>sapChart\_Sequence\_7\_Plus1\_TextColor\</div\> \<div\>#000000\</div\> \</div\> \<div\> \<div\>\<strong\>sapChart\_Sequence\_7\</strong\>\</div\> \<div\>#0070f2\</div\> \</div\> \<div\> \<div\>sapChart\_Sequence\_7\_TextColor\</div\> \<div\>#ffffff\</div\> \</div\> \<div\> \<div\>sapChart\_Sequence\_7\_Minus1\</div\> \<div\>#0062d3\</div\> \</div\> \<div\> \<div\>sapChart\_Sequence\_7\_Minus1\_TextColor\</div\> \<div\>#ffffff\</div\> \</div\> \<div\> \<div\>sapChart\_Sequence\_7\_Minus2\</div\> \<div\>#0054b5\</div\> \</div\> \<div\> \<div\>sapChart\_Sequence\_7\_Minus2\_TextColor\</div\> \<div\>#ffffff\</div\> \</div\> \<div\> \<div\>sapChart\_Sequence\_7\_Minus3\</div\> \<div\>#00418c\</div\> \</div\> \<div\> \<div\>sapChart\_Sequence\_7\_Minus3\_TextColor\</div\> \<div\>#ffffff\</div\> \</div\> \<div\> \<div\>sapChart\_Sequence\_7\_Minus4\</div\> \<div\>#00244f\</div\> \</div\> \<div\> \<div\>sapChart\_Sequence\_7\_Minus4\_TextColor\</div\> \<div\>#ffffff\</div\> \</div\> \<div\> \<div\>sapChart\_Sequence\_7\_Minus5\</div\> \<div\>#001b3a\</div\> \</div\> \<div\> \<div\>sapChart\_Sequence\_7\_Minus5\_TextColor\</div\> \<div\>#ffffff\</div\> \</div\>

<a id="usage-chart-sequence-color-8"></a>

### Chart Sequence Color 8

\<div\> \<div\>Color Name\</div\> \<div\>Morning Horizon\</div\> \</div\> \<div\> \<div\>sapChart\_Sequence\_8\_Plus3\</div\> \<div\>#f462ff\</div\> \</div\> \<div\> \<div\>sapChart\_Sequence\_8\_Plus3\_TextColor\</div\> \<div\>#000000\</div\> \</div\> \<div\> \<div\>sapChart\_Sequence\_8\_Plus2\</div\> \<div\>#f034ff\</div\> \</div\> \<div\> \<div\>sapChart\_Sequence\_8\_Plus2\_TextColor\</div\> \<div\>#000000\</div\> \</div\> \<div\> \<div\>sapChart\_Sequence\_8\_Plus1\</div\> \<div\>#ed0bff\</div\> \</div\> \<div\> \<div\>sapChart\_Sequence\_8\_Plus1\_TextColor\</div\> \<div\>#000000\</div\> \</div\> \<div\> \<div\>\<strong\>sapChart\_Sequence\_8\</strong\>\</div\> \<div\>#cc00dc\</div\> \</div\> \<div\> \<div\>sapChart\_Sequence\_8\_TextColor\</div\> \<div\>#ffffff\</div\> \</div\> \<div\> \<div\>sapChart\_Sequence\_8\_Minus1\</div\> \<div\>#a600b3\</div\> \</div\> \<div\> \<div\>sapChart\_Sequence\_8\_Minus1\_TextColor\</div\> \<div\>#ffffff\</div\> \</div\> \<div\> \<div\>sapChart\_Sequence\_8\_Minus2\</div\> \<div\>#80008a\</div\> \</div\> \<div\> \<div\>sapChart\_Sequence\_8\_Minus2\_TextColor\</div\> \<div\>#ffffff\</div\> \</div\> \<div\> \<div\>sapChart\_Sequence\_8\_Minus3\</div\> \<div\>#6d0076\</div\> \</div\> \<div\> \<div\>sapChart\_Sequence\_8\_Minus3\_TextColor\</div\> \<div\>#ffffff\</div\> \</div\> \<div\> \<div\>sapChart\_Sequence\_8\_Minus4\</div\> \<div\>#56005d\</div\> \</div\> \<div\> \<div\>sapChart\_Sequence\_8\_Minus4\_TextColor\</div\> \<div\>#ffffff\</div\> \</div\> \<div\> \<div\>sapChart\_Sequence\_8\_Minus5\</div\> \<div\>#350039\</div\> \</div\> \<div\> \<div\>sapChart\_Sequence\_8\_Minus5\_TextColor\</div\> \<div\>#ffffff\</div\> \</div\>

<a id="usage-chart-sequence-color-9"></a>

### Chart Sequence Color 9

\<div\> \<div\>Color Name\</div\> \<div\>Morning Horizon\</div\> \</div\> \<div\> \<div\>sapChart\_Sequence\_9\_Plus3\</div\> \<div\>#bdc6bc\</div\> \</div\> \<div\> \<div\>sapChart\_Sequence\_9\_Plus3\_TextColor\</div\> \<div\>#000000\</div\> \</div\> \<div\> \<div\>sapChart\_Sequence\_9\_Plus2\</div\> \<div\>#b5bfb4\</div\> \</div\> \<div\> \<div\>sapChart\_Sequence\_9\_Plus2\_TextColor\</div\> \<div\>#000000\</div\> \</div\> \<div\> \<div\>sapChart\_Sequence\_9\_Plus1\</div\> \<div\>#97a695\</div\> \</div\> \<div\> \<div\>sapChart\_Sequence\_9\_Plus1\_TextColor\</div\> \<div\>#000000\</div\> \</div\> \<div\> \<div\>\<strong\>sapChart\_Sequence\_9\</strong\>\</div\> \<div\>#798c77\</div\> \</div\> \<div\> \<div\>sapChart\_Sequence\_9\_TextColor\</div\> \<div\>#000000\</div\> \</div\> \<div\> \<div\>sapChart\_Sequence\_9\_Minus1\</div\> \<div\>#667664\</div\> \</div\> \<div\> \<div\>sapChart\_Sequence\_9\_Minus1\_TextColor\</div\> \<div\>#ffffff\</div\> \</div\> \<div\> \<div\>sapChart\_Sequence\_9\_Minus2\</div\> \<div\>#536051\</div\> \</div\> \<div\> \<div\>sapChart\_Sequence\_9\_Minus2\_TextColor\</div\> \<div\>#ffffff\</div\> \</div\> \<div\> \<div\>sapChart\_Sequence\_9\_Minus3\</div\> \<div\>#404a3f\</div\> \</div\> \<div\> \<div\>sapChart\_Sequence\_9\_Minus3\_TextColor\</div\> \<div\>#ffffff\</div\> \</div\> \<div\> \<div\>sapChart\_Sequence\_9\_Minus4\</div\> \<div\>#2d342c\</div\> \</div\> \<div\> \<div\>sapChart\_Sequence\_9\_Minus4\_TextColor\</div\> \<div\>#ffffff\</div\> \</div\> \<div\> \<div\>sapChart\_Sequence\_9\_Minus5\</div\> \<div\>#1e231e\</div\> \</div\> \<div\> \<div\>sapChart\_Sequence\_9\_Minus5\_TextColor\</div\> \<div\>#ffffff\</div\> \</div\>

<a id="usage-chart-sequence-color-10"></a>

### Chart Sequence Color 10

\<div\> \<div\>Color Name\</div\> \<div\>Morning Horizon\</div\> \</div\> \<div\> \<div\>sapChart\_Sequence\_10\_Plus3\</div\> \<div\>#f1c6c6\</div\> \</div\> \<div\> \<div\>sapChart\_Sequence\_10\_Plus3\_TextColor\</div\> \<div\>#000000\</div\> \</div\> \<div\> \<div\>sapChart\_Sequence\_10\_Plus2\</div\> \<div\>#eaadad\</div\> \</div\> \<div\> \<div\>sapChart\_Sequence\_10\_Plus2\_TextColor\</div\> \<div\>#000000\</div\> \</div\> \<div\> \<div\>sapChart\_Sequence\_10\_Plus1\</div\> \<div\>#e28d8d\</div\> \</div\> \<div\> \<div\>sapChart\_Sequence\_10\_Plus1\_TextColor\</div\> \<div\>#000000\</div\> \</div\> \<div\> \<div\>\<strong\>sapChart\_Sequence\_10\</strong\>\</div\> \<div\>#da6c6c\</div\> \</div\> \<div\> \<div\>sapChart\_Sequence\_10\_TextColor\</div\> \<div\>#000000\</div\> \</div\> \<div\> \<div\>sapChart\_Sequence\_10\_Minus1\</div\> \<div\>#b75757\</div\> \</div\> \<div\> \<div\>sapChart\_Sequence\_10\_Minus1\_TextColor\</div\> \<div\>#000000\</div\> \</div\> \<div\> \<div\>sapChart\_Sequence\_10\_Minus2\</div\> \<div\>#9d4343\</div\> \</div\> \<div\> \<div\>sapChart\_Sequence\_10\_Minus2\_TextColor\</div\> \<div\>#ffffff\</div\> \</div\> \<div\> \<div\>sapChart\_Sequence\_10\_Minus3\</div\> \<div\>#803737\</div\> \</div\> \<div\> \<div\>sapChart\_Sequence\_10\_Minus3\_TextColor\</div\> \<div\>#ffffff\</div\> \</div\> \<div\> \<div\>sapChart\_Sequence\_10\_Minus4\</div\> \<div\>#672c2c\</div\> \</div\> \<div\> \<div\>sapChart\_Sequence\_10\_Minus4\_TextColor\</div\> \<div\>#ffffff\</div\> \</div\> \<div\> \<div\>sapChart\_Sequence\_10\_Minus5\</div\> \<div\>#562424\</div\> \</div\> \<div\> \<div\>sapChart\_Sequence\_10\_Minus5\_TextColor\</div\> \<div\>#ffffff\</div\> \</div\>

<a id="usage-chart-sequence-color-11"></a>

### Chart Sequence Color 11

\<div\> \<div\>Color Name\</div\> \<div\>Morning Horizon\</div\> \</div\> \<div\> \<div\>sapChart\_Sequence\_11\_Plus3\</div\> \<div\>#c0b0ff\</div\> \</div\> \<div\> \<div\>sapChart\_Sequence\_11\_Plus3\_TextColor\</div\> \<div\>#000000\</div\> \</div\> \<div\> \<div\>sapChart\_Sequence\_11\_Plus2\</div\> \<div\>#9b83ff\</div\> \</div\> \<div\> \<div\>sapChart\_Sequence\_11\_Plus2\_TextColor\</div\> \<div\>#000000\</div\> \</div\> \<div\> \<div\>sapChart\_Sequence\_11\_Plus1\</div\> \<div\>#8669ff\</div\> \</div\> \<div\> \<div\>sapChart\_Sequence\_11\_Plus1\_TextColor\</div\> \<div\>#000000\</div\> \</div\> \<div\> \<div\>sapChart\_Sequence\_11\</div\> \<div\>#5d36ff\</div\> \</div\> \<div\> \<div\>sapChart\_Sequence\_11\_TextColor\</div\> \<div\>#ffffff\</div\> \</div\> \<div\> \<div\>sapChart\_Sequence\_11\_Minus1\</div\> \<div\>#4b25e7\</div\> \</div\> \<div\> \<div\>sapChart\_Sequence\_11\_Minus1\_TextColor\</div\> \<div\>#ffffff\</div\> \</div\> \<div\> \<div\>sapChart\_Sequence\_11\_Minus2\</div\> \<div\>#3a17cd\</div\> \</div\> \<div\> \<div\>sapChart\_Sequence\_11\_Minus2\_TextColor\</div\> \<div\>#ffffff\</div\> \</div\> \<div\> \<div\>sapChart\_Sequence\_11\_Minus3\</div\> \<div\>#2f13a8\</div\> \</div\> \<div\> \<div\>sapChart\_Sequence\_11\_Minus3\_TextColor\</div\> \<div\>#ffffff\</div\> \</div\> \<div\> \<div\>sapChart\_Sequence\_11\_Minus4\</div\> \<div\>#250f83\</div\> \</div\> \<div\> \<div\>sapChart\_Sequence\_11\_Minus4\_TextColor\</div\> \<div\>#ffffff\</div\> \</div\> \<div\> \<div\>sapChart\_Sequence\_11\_Minus5\</div\> \<div\>#180955\</div\> \</div\> \<div\> \<div\>sapChart\_Sequence\_11\_Minus5\_TextColor\</div\> \<div\>#ffffff\</div\> \</div\>

<a id="usage-chart-sequence-color-12"></a>

### Chart Sequence Color 12

\<div\> \<div\>Color Name\</div\> \<div\>Morning Horizon\</div\> \</div\> \<div\> \<div\>sapChart\_Sequence\_12\_Plus3\</div\> \<div\>#e4ddcf\</div\> \</div\> \<div\> \<div\>sapChart\_Sequence\_12\_Plus3\_TextColor\</div\> \<div\>#000000\</div\> \</div\> \<div\> \<div\>sapChart\_Sequence\_12\_Plus2\</div\> \<div\>#dacebb\</div\> \</div\> \<div\> \<div\>sapChart\_Sequence\_12\_Plus2\_TextColor\</div\> \<div\>#000000\</div\> \</div\> \<div\> \<div\>sapChart\_Sequence\_12\_Plus1\</div\> \<div\>#c4b293\</div\> \</div\> \<div\> \<div\>sapChart\_Sequence\_12\_Plus1\_TextColor\</div\> \<div\>#000000\</div\> \</div\> \<div\> \<div\>\<strong\>sapChart\_Sequence\_12\</strong\>\</div\> \<div\>#a68a5b\</div\> \</div\> \<div\> \<div\>sapChart\_Sequence\_12\_TextColor\</div\> \<div\>#000000\</div\> \</div\> \<div\> \<div\>sapChart\_Sequence\_12\_Minus1\</div\> \<div\>#8c744c\</div\> \</div\> \<div\> \<div\>sapChart\_Sequence\_12\_Minus1\_TextColor\</div\> \<div\>#ffffff\</div\> \</div\> \<div\> \<div\>sapChart\_Sequence\_12\_Minus2\</div\> \<div\>#786441\</div\> \</div\> \<div\> \<div\>sapChart\_Sequence\_12\_Minus2\_TextColor\</div\> \<div\>#ffffff\</div\> \</div\> \<div\> \<div\>sapChart\_Sequence\_12\_Minus3\</div\> \<div\>#5e4e33\</div\> \</div\> \<div\> \<div\>sapChart\_Sequence\_12\_Minus3\_TextColor\</div\> \<div\>#ffffff\</div\> \</div\> \<div\> \<div\>sapChart\_Sequence\_12\_Minus4\</div\> \<div\>#433825\</div\> \</div\> \<div\> \<div\>sapChart\_Sequence\_12\_Minus4\_TextColor\</div\> \<div\>#ffffff\</div\> \</div\> \<div\> \<div\>sapChart\_Sequence\_12\_Minus5\</div\> \<div\>#30271a\</div\> \</div\> \<div\> \<div\>sapChart\_Sequence\_12\_Minus5\_TextColor\</div\> \<div\>#ffffff\</div\> \</div\>

<a id="usage-semantic-palette"></a>

## Semantic Palette

<a id="usage-semantic-token-naming"></a>

### Semantic Token Naming

The naming of the semantic tokens is generic and may not reflect usage within the charts. Application teams determine the contextual usage of chart colors.

\<div\> \<div\>\</div\> \<div\>Morning\<br\>Horizon\</div\> \</div\> \<div\> \<div\>sapChart\_Bad\</div\> \<div\>#f53232\</div\> \</div\> \<div\> \<div\>sapChart\_Critical\</div\> \<div\>#e26300\</div\> \</div\> \<div\> \<div\>sapChart\_Good\</div\> \<div\>#30914c\</div\> \</div\> \<div\> \<div\>sapChart\_Neutral\</div\> \<div\>#758ca4\</div\> \</div\>

<a id="usage-semantic-sequence-palette"></a>

## Semantic Sequence Palette

<a id="usage-semantic-sequence-colors-for-charts"></a>

### Semantic Sequence Colors for Charts

Semantic sequence colors for charts are connected to the main semantic colors. For example, **sapChart\_Critical** is used as the value for **sapChart\_Sequence\_Critical**. The other sequence colors are then calculated to be either lighter (**plus**) or darker (**minus**) versions of **sapChart\_Sequence\_Critical**. This simple color relationship logic makes colors easy to modify for themeability, allowing SAP to update any token centrally and also provide future-friendly theme compatibility across all SAP technologies.

The naming of semantic tokens is generic and may not reflect usage within the charts. Application teams determine the contextual usage of chart colors.

<a id="usage-chart-sequence-bad"></a>

### Chart Sequence Bad

Context examples: a bad or error value state context; heat; lifecycle contexts like negative, minus, overdue, or stopped

\<div\> \<div\>\</div\> \<div\>Morning\<br\>Horizon\</div\> \</div\> \<div\> \<div\>sapChart\_Sequence\_Bad\_Plus3\</div\> \<div\>#fdcece\</div\> \</div\> \<div\> \<div\>sapChart\_Sequence\_Bad\_Plus3\_TextColor\</div\> \<div\>#000000\</div\> \</div\> \<div\> \<div\>sapChart\_Sequence\_Bad\_Plus2\</div\> \<div\>#fa9d9d\</div\> \</div\> \<div\> \<div\>sapChart\_Sequence\_Bad\_Plus2\_TextColor\</div\> \<div\>#000000\</div\> \</div\> \<div\> \<div\>sapChart\_Sequence\_Bad\_Plus1\</div\> \<div\>#f86c6c\</div\> \</div\> \<div\> \<div\>sapChart\_Sequence\_Bad\_Plus1\_TextColor\</div\> \<div\>#000000\</div\> \</div\> \<div\> \<div\>\<strong\>sapChart\_Sequence\_Bad\</strong\>\</div\> \<div\>#f53232\</div\> \</div\> \<div\> \<div\>sapChart\_Sequence\_Bad\_TextColor\</div\> \<div\>#000000\</div\> \</div\> \<div\> \<div\>sapChart\_Sequence\_Bad\_Minus1\</div\> \<div\>#d00a0a\</div\> \</div\> \<div\> \<div\>sapChart\_Sequence\_Bad\_Minus1\_TextColor\</div\> \<div\>#ffffff\</div\> \</div\> \<div\> \<div\>sapChart\_Sequence\_Bad\_Minus2\</div\> \<div\>#a90808\</div\> \</div\> \<div\> \<div\>sapChart\_Sequence\_Bad\_Minus2\_TextColor\</div\> \<div\>#ffffff\</div\> \</div\> \<div\> \<div\>sapChart\_Sequence\_Bad\_Minus3\</div\> \<div\>#830606\</div\> \</div\> \<div\> \<div\>sapChart\_Sequence\_Bad\_Minus3\_TextColor\</div\> \<div\>#ffffff\</div\> \</div\> \<div\> \<div\>sapChart\_Sequence\_Bad\_Minus4\</div\> \<div\>#570404\</div\> \</div\> \<div\> \<div\>sapChart\_Sequence\_Bad\_Minus4\_TextColor\</div\> \<div\>#ffffff\</div\> \</div\> \<div\> \<div\>sapChart\_Sequence\_Bad\_Minus5\</div\> \<div\>#320000\</div\> \</div\> \<div\> \<div\>sapChart\_Sequence\_Bad\_Minus5\_TextColor\</div\> \<div\>#ffffff\</div\> \</div\>

<a id="usage-chart-sequence-critical"></a>

### Chart Sequence Critical

Context examples: a warning value state; lifecycle contexts like critical, reduced, borderline, or low stock levels

\<div\> \<div\>\</div\> \<div\>Morning\<br\>Horizon\</div\> \</div\> \<div\> \<div\>sapChart\_Sequence\_Critical\_Plus3\</div\> \<div\>#ffb881\</div\> \</div\> \<div\> \<div\>sapChart\_Sequence\_Critical\_Plus3\_TextColor\</div\> \<div\>#000000\</div\> \</div\> \<div\> \<div\>sapChart\_Sequence\_Critical\_Plus2\</div\> \<div\>#ff933f\</div\> \</div\> \<div\> \<div\>sapChart\_Sequence\_Critical\_Plus2\_TextColor\</div\> \<div\>#000000\</div\> \</div\> \<div\> \<div\>sapChart\_Sequence\_Critical\_Plus1\</div\> \<div\>#ff760c\</div\> \</div\> \<div\> \<div\>sapChart\_Sequence\_Critical\_Plus1\_TextColor\</div\> \<div\>#000000\</div\> \</div\> \<div\> \<div\>\<strong\>sapChart\_Sequence\_Critical\</strong\>\</div\> \<div\>#e26300\</div\> \</div\> \<div\> \<div\>sapChart\_Sequence\_Critical\_TextColor\</div\> \<div\>#000000\</div\> \</div\> \<div\> \<div\>sapChart\_Sequence\_Critical\_Minus1\</div\> \<div\>#c35600\</div\> \</div\> \<div\> \<div\>sapChart\_Sequence\_Critical\_Minus1\_TextColor\</div\> \<div\>#ffffff\</div\> \</div\> \<div\> \<div\>sapChart\_Sequence\_Critical\_Minus2\</div\> \<div\>#aa4a00\</div\> \</div\> \<div\> \<div\>sapChart\_Sequence\_Critical\_Minus2\_TextColor\</div\> \<div\>#ffffff\</div\> \</div\> \<div\> \<div\>sapChart\_Sequence\_Critical\_Minus3\</div\> \<div\>#903f00\</div\> \</div\> \<div\> \<div\>sapChart\_Sequence\_Critical\_Minus3\_TextColor\</div\> \<div\>#ffffff\</div\> \</div\> \<div\> \<div\>sapChart\_Sequence\_Critical\_Minus4\</div\> \<div\>#6d3000\</div\> \</div\> \<div\> \<div\>sapChart\_Sequence\_Critical\_Minus4\_TextColor\</div\> \<div\>#ffffff\</div\> \</div\> \<div\> \<div\>sapChart\_Sequence\_Critical\_Minus5\</div\> \<div\>#492000\</div\> \</div\> \<div\> \<div\>sapChart\_Sequence\_Critical\_Minus5\_TextColor\</div\> \<div\>#ffffff\</div\> \</div\>

<a id="usage-chart-sequence-good"></a>

### Chart Sequence Good

Context examples: a successful or good value state; lifecycle contexts like positive, enhanced, healthy, or full stock levels

\<div\> \<div\>\</div\> \<div\>Morning\<br\>Horizon\</div\> \</div\> \<div\> \<div\>sapChart\_Sequence\_Good\_Plus3\</div\> \<div\>#88d79f\</div\> \</div\> \<div\> \<div\>sapChart\_Sequence\_Good\_Plus3\_TextColor\</div\> \<div\>#000000\</div\> \</div\> \<div\> \<div\>sapChart\_Sequence\_Good\_Plus2\</div\> \<div\>#56c776\</div\> \</div\> \<div\> \<div\>sapChart\_Sequence\_Good\_Plus2\_TextColor\</div\> \<div\>#000000\</div\> \</div\> \<div\> \<div\>sapChart\_Sequence\_Good\_Plus1\</div\> \<div\>#3ab05c\</div\> \</div\> \<div\> \<div\>sapChart\_Sequence\_Good\_Plus1\_TextColor\</div\> \<div\>#000000\</div\> \</div\> \<div\> \<div\>\<strong\>sapChart\_Sequence\_Good\</strong\>\</div\> \<div\>#30914c\</div\> \</div\> \<div\> \<div\>sapChart\_Sequence\_Good\_TextColor\</div\> \<div\>#000000\</div\> \</div\> \<div\> \<div\>sapChart\_Sequence\_Good\_Minus1\</div\> \<div\>#287a40\</div\> \</div\> \<div\> \<div\>sapChart\_Sequence\_Good\_Minus1\_TextColor\</div\> \<div\>#ffffff\</div\> \</div\> \<div\> \<div\>sapChart\_Sequence\_Good\_Minus2\</div\> \<div\>#226736\</div\> \</div\> \<div\> \<div\>sapChart\_Sequence\_Good\_Minus2\_TextColor\</div\> \<div\>#ffffff\</div\> \</div\> \<div\> \<div\>sapChart\_Sequence\_Good\_Minus3\</div\> \<div\>#1c542c\</div\> \</div\> \<div\> \<div\>sapChart\_Sequence\_Good\_Minus3\_TextColor\</div\> \<div\>#ffffff\</div\> \</div\> \<div\> \<div\>sapChart\_Sequence\_Good\_Minus4\</div\> \<div\>#13391e\</div\> \</div\> \<div\> \<div\>sapChart\_Sequence\_Good\_Minus4\_TextColor\</div\> \<div\>#ffffff\</div\> \</div\> \<div\> \<div\>sapChart\_Sequence\_Good\_Minus5\</div\> \<div\>#0a1e10\</div\> \</div\> \<div\> \<div\>sapChart\_Sequence\_Good\_Minus5\_TextColor\</div\> \<div\>#ffffff\</div\> \</div\>

<a id="usage-chart-sequence-neutral"></a>

### Chart Sequence Neutral

Context examples: a null value state; lifecycle contexts like neutral, normal, regular, or medium stock levels.

\<div\> \<div\>\</div\> \<div\>Morning\<br\>Horizon\</div\> \</div\> \<div\> \<div\>sapChart\_Sequence\_Neutral\_Plus3\</div\> \<div\>#edf0f3\</div\> \</div\> \<div\> \<div\>sapChart\_Sequence\_Neutral\_Plus3\_TextColor\</div\> \<div\>#000000\</div\> \</div\> \<div\> \<div\>sapChart\_Sequence\_Neutral\_Plus2\</div\> \<div\>#c2ccd7\</div\> \</div\> \<div\> \<div\>sapChart\_Sequence\_Neutral\_Plus2\_TextColor\</div\> \<div\>#000000\</div\> \</div\> \<div\> \<div\>sapChart\_Sequence\_Neutral\_Plus1\</div\> \<div\>#9aabbc\</div\> \</div\> \<div\> \<div\>sapChart\_Sequence\_Neutral\_Plus1\_TextColor\</div\> \<div\>#000000\</div\> \</div\> \<div\> \<div\>sapChart\_Sequence\_Neutral\</div\> \<div\>#758ca4\</div\> \</div\> \<div\> \<div\>sapChart\_Sequence\_Neutral\_TextColor\</div\> \<div\>#000000\</div\> \</div\> \<div\> \<div\>sapChart\_Sequence\_Neutral\_Minus1\</div\> \<div\>#5b728b\</div\> \</div\> \<div\> \<div\>sapChart\_Sequence\_Neutral\_Minus1\_TextColor\</div\> \<div\>#ffffff\</div\> \</div\> \<div\> \<div\>sapChart\_Sequence\_Neutral\_Minus2\</div\> \<div\>#495e74\</div\> \</div\> \<div\> \<div\>sapChart\_Sequence\_Neutral\_Minus2\_TextColor\</div\> \<div\>#ffffff\</div\> \</div\> \<div\> \<div\>sapChart\_Sequence\_Neutral\_Minus3\</div\> \<div\>#364a5f\</div\> \</div\> \<div\> \<div\>sapChart\_Sequence\_Neutral\_Minus3\_TextColor\</div\> \<div\>#ffffff\</div\> \</div\> \<div\> \<div\>sapChart\_Sequence\_Neutral\_Minus4\</div\> \<div\>#233549\</div\> \</div\> \<div\> \<div\>sapChart\_Sequence\_Neutral\_Minus4\_TextColor\</div\> \<div\>#ffffff\</div\> \</div\> \<div\> \<div\>sapChart\_Sequence\_Neutral\_Minus5\</div\> \<div\>#1a2633\</div\> \</div\> \<div\> \<div\>sapChart\_Sequence\_Neutral\_Minus5\_TextColor\</div\> \<div\>#ffffff\</div\> \</div\>

<a id="usage-visual-accessibility"></a>

## Visual Accessibility

<a id="usage-enhancing-perceivable-contrast-in-charts"></a>

### Enhancing Perceivable Contrast in Charts

The base set of chart colors has been tested for several color blindness types but can not cover all color blindness types.

Each color is defined with theming variables (tokens), which allow you to customize the color values using theming tools.

The extended chart sequence colors each have a corresponding text color and also a text shadow (halo) style that ensures sufficient text-to-background contrast. Additionally, built-in logic allows you to customize the chart tokens using theming tools. These provide an automatic switch between light and dark text and text shadow colors to enhance legibility.

**All of the text shadow styles for each set of sequence text colors are provided as part of the [SAP Theming Base Content](https://github.com/SAP/theming-base-content) repository.**

guideline

- Where possible, use a reduced set of chart color values to avoid information overload.
- We strongly recommend providing additional means of interpreting chart values visually, such as labeling, tooltips, and patterns.

<a id="usage-example"></a>

#### Example:

Chart Sequence Neutral color token:\
**sapChart\_Sequence\_Neutral**: #758ca4\
Non-text contrast to UI background (**sapBackgroundColor**): 3:1;

Text color token:\
**sapChart\_Sequence\_Neutral\_TextColor**: #000000;\
Text contrast to neutral chart color (**sapChart\_Sequence\_Neutral)** color: 3:1;

Text shadow style token:\
**sapChart\_Sequence\_Neutral\_TextShadow**: 0 0 .125rem #fff;\
A text shadow (halo) may be used to enhance text legibility.

<a id="usage-non-text-contrast-using-borders"></a>

### Non-Text Contrast using Borders

Each set of sequence colors also has one border color that will ensure the correct contrast.

**Border styles for each set of sequence colors are provided as part of the [SAP Theming Base Content](https://github.com/SAP/theming-base-content) repository.**

guideline

- To ensure sufficient perceivable contrast for non-text elements, we recommend applying borders to any chart sequential values that fall below a 3:1 contrast measurement against the chart or user interface background.
- The border must also have a 3:1 contrast against any chart interaction or highlight border colors.
- It is also recommended that interaction borders differ in size as well as contrast.

<a id="usage-example-1"></a>

#### Example:

Chart Sequence 1 border color token:\
**sapChart\_Sequence\_1\_BorderColor**: #3278BE\
Non-text contrast to UI background (sapBackgroundColor): 4.2:1;\
Non-text contrast to chart Interaction color (sapChart\_Data\_InteractiveColor): 4.5:1;

![Chart color contrast measurements](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/values-and-names/media_1e54404d69caeb55c8d2ea5a9a089fc8c32c41c2b.png?width=750&format=png&optimize=medium)

*Chart color contrast measurements*

1. Regular
2. Interactive
3. Chart border to UI/chart background: More than 3:1
4. Chart border color (Sequence\_1) to interactive border color: More than 3:1

![Text shadow (halo) measurement](https://www.sap.com/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/values-and-names/media_18e950d5a4efe25cd401e3ff855604aac62dfa767.png?width=750&format=png&optimize=medium)

*Text shadow (halo) measurement*

1. Dark text measured against light halo
2. Light text measured against dark halo

The dark and light values for the text shadow ensure that text is always legible and never blurry.

<a id="usage-related-links"></a>

## Related Links

<a id="usage-elements-and-controls-1"></a>

#### Elements and Controls

- [Chart](https://www.sap.com/design-system/fiori-design-web/v1-145/ui-elements/chart) (guidelines)
- [Chart – Color Palettes](color-palettes.md#page-top) (guidelines)
- [Design Tokens](https://www.sap.com/design-system/fiori-design-web/v1-145/foundations/visual/design-tokens) (guidelines)
- [Theming](https://www.sap.com/design-system/fiori-design-web/v1-145/foundations/visual/theming) (guidelines)

<a id="usage-implementation-1"></a>

#### Implementation

[SAP Theming Base Content](https://github.com/SAP/theming-base-content)\
GitHub repository of SAP themes.

<!-- SAP Fiori tabs: /design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/values-and-names/usage -->

<!-- SAP Fiori anchors: {"/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/values-and-names": {"": "page-top", "chart-color-palettes--values-and-names": "page-top", "usage": "tab-usage", "intro": "usage-intro", "use-of-tokens": "usage-use-of-tokens", "qualitative-palette": "usage-qualitative-palette", "qualitative-palette-with-base-chart-color-tokens": "usage-qualitative-palette-with-base-chart-color-tokens", "sequential-palette": "usage-sequential-palette", "chart-sequence-colors": "usage-chart-sequence-colors", "chart-sequence-color-1": "usage-chart-sequence-color-1", "chart-sequence-color-2": "usage-chart-sequence-color-2", "chart-sequence-color-3": "usage-chart-sequence-color-3", "chart-sequence-color-4": "usage-chart-sequence-color-4", "chart-sequence-color-5": "usage-chart-sequence-color-5", "chart-sequence-color-6": "usage-chart-sequence-color-6", "chart-sequence-color-7": "usage-chart-sequence-color-7", "chart-sequence-color-8": "usage-chart-sequence-color-8", "chart-sequence-color-9": "usage-chart-sequence-color-9", "chart-sequence-color-10": "usage-chart-sequence-color-10", "chart-sequence-color-11": "usage-chart-sequence-color-11", "chart-sequence-color-12": "usage-chart-sequence-color-12", "semantic-palette": "usage-semantic-palette", "semantic-token-naming": "usage-semantic-token-naming", "semantic-sequence-palette": "usage-semantic-sequence-palette", "semantic-sequence-colors-for-charts": "usage-semantic-sequence-colors-for-charts", "chart-sequence-bad": "usage-chart-sequence-bad", "chart-sequence-critical": "usage-chart-sequence-critical", "chart-sequence-good": "usage-chart-sequence-good", "chart-sequence-neutral": "usage-chart-sequence-neutral", "visual-accessibility": "usage-visual-accessibility", "enhancing-perceivable-contrast-in-charts": "usage-enhancing-perceivable-contrast-in-charts", "example": "usage-example", "non-text-contrast-using-borders": "usage-non-text-contrast-using-borders", "example-1": "usage-example-1", "related-links": "usage-related-links", "elements-and-controls-1": "usage-elements-and-controls-1", "implementation-1": "usage-implementation-1"}, "/design-system/fiori-design-web/v1-154/foundations/best-practices/ui-elements/charts-vizframe/values-and-names/usage": {"": "tab-usage", "intro": "usage-intro", "use-of-tokens": "usage-use-of-tokens", "qualitative-palette": "usage-qualitative-palette", "qualitative-palette-with-base-chart-color-tokens": "usage-qualitative-palette-with-base-chart-color-tokens", "sequential-palette": "usage-sequential-palette", "chart-sequence-colors": "usage-chart-sequence-colors", "chart-sequence-color-1": "usage-chart-sequence-color-1", "chart-sequence-color-2": "usage-chart-sequence-color-2", "chart-sequence-color-3": "usage-chart-sequence-color-3", "chart-sequence-color-4": "usage-chart-sequence-color-4", "chart-sequence-color-5": "usage-chart-sequence-color-5", "chart-sequence-color-6": "usage-chart-sequence-color-6", "chart-sequence-color-7": "usage-chart-sequence-color-7", "chart-sequence-color-8": "usage-chart-sequence-color-8", "chart-sequence-color-9": "usage-chart-sequence-color-9", "chart-sequence-color-10": "usage-chart-sequence-color-10", "chart-sequence-color-11": "usage-chart-sequence-color-11", "chart-sequence-color-12": "usage-chart-sequence-color-12", "semantic-palette": "usage-semantic-palette", "semantic-token-naming": "usage-semantic-token-naming", "semantic-sequence-palette": "usage-semantic-sequence-palette", "semantic-sequence-colors-for-charts": "usage-semantic-sequence-colors-for-charts", "chart-sequence-bad": "usage-chart-sequence-bad", "chart-sequence-critical": "usage-chart-sequence-critical", "chart-sequence-good": "usage-chart-sequence-good", "chart-sequence-neutral": "usage-chart-sequence-neutral", "visual-accessibility": "usage-visual-accessibility", "enhancing-perceivable-contrast-in-charts": "usage-enhancing-perceivable-contrast-in-charts", "example": "usage-example", "non-text-contrast-using-borders": "usage-non-text-contrast-using-borders", "example-1": "usage-example-1", "related-links": "usage-related-links", "elements-and-controls-1": "usage-elements-and-controls-1", "implementation-1": "usage-implementation-1"}} -->
