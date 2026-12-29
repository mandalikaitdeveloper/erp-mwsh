# L683 — Keep notices within the card below header actions

Date: 2026-12-28 · Area: frontend · Source: user · Status: active
Keywords: card, alert, overflow, button, grid, spacing

## Symptom

The draft message extended 16 pixels outside the RM card. The desktop submission button covered four pixels of the message.

## Cause

Outer margins added width to a full-width Alert. The absolute action reserved no space above the message.

## Rule

Use parent padding for full-width notices and reserve a layout row for header actions.

## Guard

Follow [DS-L07](../DESIGN.md). Test the card edges independently of the page width. Check long text at narrow and desktop sizes.

## Evidence

The test `the submit action reserves a header cell above the draft message` failed before the layout fix.
Local Chrome measured a 12-pixel gap on desktop and no card overflow on either layout.
