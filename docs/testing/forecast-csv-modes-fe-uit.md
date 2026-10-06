# Forecast CSV modes verification

Business definition: Pure is gross demand before stock allocation/Need Produce.
MODEL retains ratios/manual corrections; PERCENTAGE retains distribution/Growth.

Automated regression covers mode selection, query mapping, filenames, pending
state, duplicate actions, failure/retry, and selected FG report columns.
Browser visual verification was not run; existing Forecast browser opt-out applies.
Manual Excel macOS opening was not run.

Manual checks before merge:

- FG and Others: CSV menu opens by keyboard and pointer; both choices accessible.
- Select identical filters and periods; export Pure and Display.
- MODEL base 500, adjusted final 600, stock 300: Pure 600, Display 300.
- PERCENTAGE gross 550, stock 300: Pure 550, Display 250.
- Pure omits Need Produce; Display keeps it. Safety/current stock are context.
- FG exports preserve selected column order; Others keeps monthly rows.
- Pending export disables CSV; failed export shows error and permits retry.
- Filenames contain `pure`/`display`; files open correctly in Excel macOS.

- All numeric columns (including percentages and MAPE) are integers, with no
  decimal/thousands separators; product text containing commas remains valid CSV.


Percentage history regression (automated; browser not run):

- Unfinalized anchor: show Master percentages even when snapshot columns are empty.
- Finalized anchor: show its captured percentages after Master edits or engine changes.
- Switch start-month filter: select that period's status and parameter source.
- Finalized legacy anchor without snapshots: table/report show unavailable history.
