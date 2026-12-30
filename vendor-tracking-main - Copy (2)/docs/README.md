# docs/ – everything Claude Code needs to know

This folder is the single source of truth for the Vendor Tracking App. It replaces the
chat history and the Figma file for anyone (human or agent) who works on the code.

## Reading order

1. **prompt.md** – the task: what to build, how to work (step by step, with approval).
2. **requirements.md** – what the app does, every decision so far, rules, open questions.
3. **changes-since-starter.md** – what in the existing starter code (10 Dec) is outdated and must change.
4. **design.md** – design system, every screen with its content, states and navigation, demo data story.
5. **screens/** – PNG export of every Figma screen (the visual reference). Names match the screen IDs.
6. **data-interface.md** – the contract between frontend and database: types, functions, rules, error codes,
   plus the Supabase mapping for the database side.
7. **plan.md** – the phases, what "done" means for each, tests, and the approval points.
8. **github-setup.md** – Phase 0: put everything into a private GitHub repo; commit/push rules for the whole project.
9. **company_excel_format.xlsx** – the company's tracking Excel: exactly the format of the C4 export and the expected import.

## Source of truth when things disagree

`requirements.md` and `data-interface.md` win over the PNGs. The PNGs win over the
existing starter code. If something is still unclear: ask, don't guess.

## Figma (if a Figma connection is available)

Wireframes: https://www.figma.com/design/kN6TCuJwZUIdgGu0l4wKbr
The PNGs in `screens/` are an export of that file as of 22 Dec 2026. The Figma file also has
a "Notes" frame with the decision log and a color legend (same content as in these docs).

## Demo date

All Figma screens show the demo day **Tuesday, 08 Dec 2026**. The app's demo data must be
created **relative to today**, using the same offsets (see design.md → Demo data story), so the
demo always looks current.
