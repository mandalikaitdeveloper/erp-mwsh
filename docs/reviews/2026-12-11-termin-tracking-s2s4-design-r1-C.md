# DESIGN review r1 — slice C — termin-tracking S2–S4

- Reviewed SHA: 1bc58bd0c
- Reviewer: codex (Orca structured worker), model gpt-6-luna, effort high
- Author: claude-opus-5-5
- Spec: /tmp/purchase-termin-tracking-s2s4/spec-design-C-r1.txt

## Reply

```text
Verdict: REVISE
Summary: [Certain] S4 covers the requested recipient rules, transactional fan-out, scope filtering, idempotent reads, and accessible bell labeling. One behavioral conflict remains between a read-only GET available during act-as and the statement that notification actions are refused during act-as.

Findings:
- id: F1
  severity: medium
  rule: S01 / act-as rules
  path: docs/modules/notification/api.md:15-16; docs/modules/notification/README.md:109
  evidence: The API says act-as GET reads return the target account's notifications, while the clarification says under act-as mark read is refused; the UI opens the PO Tracking detail after click. GET polling and list viewing remain active, so 'mark read is refused' needs precision about whether only POST is blocked or the entire bell interaction is unavailable. This also means an act-as operator can inspect the target's inbox even though no notification can be consumed.
  fix: State explicitly that list/count GET remain allowed for the target account while POST is blocked, and specify bell row click behavior in act-as (disable click or navigate without marking read); add an AC for this case.

Coverage: AGENTS.md, CLAUDE.md, .agents/prompt-review.md, docs/product-context.md, backend/frontend rule catalogs, docs/DESIGN.md; all docs/modules/notification/{README,api,data,flow,ui}.md; relevant termin-tracking README rows BR31–BR32, AC37–AC44, AB4/AB6, A14–A20; inspected requested source paths by reference and design citations, with detailed line review on notification docs. No files changed; no tests or gates run.
```

## Dispositions

- F1 accepted. notification/api.md and README: under act-as both GET routes stay allowed (the target's rows), only the POST
  is refused; a row click navigates without a mark read request. New AC45 in the termin-tracking README (route test + FE UI test).
