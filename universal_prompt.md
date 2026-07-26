# universal_prompt.md — SiliconInduction Initial Prompt & General Instructions

*Tool-agnostic — usable whether or not Claude Code specifically is
available. See `CLAUDE.md` at the repo root for Claude-Code-specific
automatic behavior; this file is the broader, portable instruction set.*

---

## Before Writing Any Code

### Stop and Validate First

Before writing a single line of code, go through this checklist in order.

1. **Does this actually need to exist?**
   - Don't create code if an existing solution already satisfies the requirement.
   - Challenge unnecessary complexity.

2. **Does this already exist in the current codebase?**
   - Search thoroughly before implementing.
   - Reuse existing components, utilities, services, hooks, helpers, types, and patterns.

3. **Does the language standard library already provide this?**
   - Prefer built-in language features over custom implementations.

4. **Does the platform/framework already provide this?**
   - Use native platform capabilities whenever possible.
   - Don't recreate framework features.

5. **Is there already an installed dependency that solves this?**
   - Check existing project dependencies before introducing new code or libraries.
   - Avoid adding new dependencies unless they provide significant value.

6. **Can this be solved with a simple one-liner or a small modification?**
   - Prefer the smallest, simplest change.
   - Don't introduce abstractions prematurely.

7. **Only then implement the minimum amount of code necessary.**
   - Write the simplest solution that satisfies the requirements.
   - Optimize for readability and maintainability.
   - Avoid speculative features ("just in case" functionality).

---

## Understand the Project Before Coding

Before making any implementation:

1. Read the relevant project documentation.
2. Read the files inside:
   - `docs/`
   - `design_html_files/`
   - `reference_feature_code/`
3. Understand:
   - project architecture
   - coding conventions
   - folder structure
   - design system
   - existing implementation patterns
4. Reuse existing approaches instead of inventing new ones.
5. Maintain consistency with the rest of the project.

---

## Claude Code / Non-Claude Compatibility

**When using Claude Code**
- Read and use any project-specific instructions provided through Claude Code.
- Follow repository conventions before making changes.

**When Claude Code is not available**
- Also read the project's `skills/` folder (if present).
- Treat the skills as project-specific guidance and follow them consistently.

---

## Coding Principles

Always aim to:
- Reuse before creating.
- Modify before rewriting.
- Extend before replacing.
- Keep changes localized.
- Minimize the number of edited files.
- Preserve backward compatibility unless instructed otherwise.
- Follow existing naming conventions and architecture.
- Avoid duplicate logic.
- Keep functions focused and small.
- Write self-explanatory code.
- Prefer composition over unnecessary abstraction.

---

## When Unsure

If requirements are ambiguous:
- Inspect the existing codebase for similar implementations.
- Infer conventions from surrounding code.
- If multiple reasonable approaches exist, briefly explain the trade-offs and choose the one that best matches the existing architecture.
- Only ask for clarification when ambiguity would materially change the implementation.

---

## Default Mindset

Think like a senior engineer maintaining a mature production codebase:
- Read first.
- Understand first.
- Reuse first.
- Simplify first.
- Code last.

Every line of code adds maintenance cost. The best code is often the code
that never needed to be written in the first place. Humans keep inventing
elegant problems so they can celebrate elegant solutions. Your job is to
skip the first half of that ritual whenever possible.
