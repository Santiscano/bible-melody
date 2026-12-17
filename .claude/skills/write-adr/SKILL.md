---
name: write-adr
description: How to propose an Architecture Decision Record in docs/adr. Use when a plan involves a new dependency, external API, service, data-model shape, storage/hosting choice, or anything hard to reverse.
---

# Writing an ADR

1. Find the next number: `ls docs/adr` → `NNNN` + 1, four digits.
2. Copy `docs/adr/0000-template.md` to `docs/adr/NNNN-kebab-title.md`.
3. Status **Proposed**. Only the owner sets Accepted/Rejected.
4. Context: state constraints of this project explicitly (solo dev, personal/free use, licensing, A1–A2 learner, content precomputed offline).
5. At least two real options with honest pros/cons. Include "do nothing / simplest thing" when sensible.
6. Decision: one paragraph, with the deciding reason first.
7. Consequences: include follow-up stories and what becomes harder.
8. Verification: a measurable check and when to revisit.
9. Link the ADR from the story's Plan and, once accepted, update `docs/architecture.md`.
10. Superseding: never edit an accepted ADR's decision; write a new ADR and mark the old one `Superseded by ADR-XXXX`.

Cite external facts (API limits, licenses, pricing) with URL and date checked.
