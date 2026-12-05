---
type: reference
---

# Code style

The rules for the layout, the lint and the types of the code, and for code comments, with their reasons. [CONTRIBUTING.md](../CONTRIBUTING.md#code-style) has the summary.

- **Formatting is Prettier's, and not discussed in review.** `.prettierrc.json` is the style the code already had: single quotes, semicolons, two-space indents and trailing commas, with a line width of 120. That width fits 98.6% of the existing code lines and changes about 40% fewer lines than a width of 100 would. It covers `.ts`, `.tsx`, `.js`, `.mjs` and `.mts` (not Markdown, JSON, CSS or the lockfile), and `.prettierignore` leaves out the generated `cimModelsData.ts`. `npm run format` rewrites the files. The commit that applied it to the whole tree is listed in `.git-blame-ignore-revs`, so `git blame` looks through it: run `git config blame.ignoreRevsFile .git-blame-ignore-revs` once to get the same locally (GitHub reads the file by itself).
- **Lint is typescript-eslint's `strictTypeChecked`**, with two rules tuned in `eslint.config.js`, each beside its reason: `no-confusing-void-expression` allows arrow shorthand, and `restrict-template-expressions` allows numbers. A deliberate use of a deprecated browser API, or a guard for something jsdom lacks, gets an inline disable saying so.
- **Size limits:** 100 lines for each function and a cyclomatic complexity of 25. Blank lines and comments do not count, so continue to write the reasons. A function has a maximum of four parameters, and a function that needs more takes one options object, so that each call names its values. Tests do not have the limits of length and complexity, but they keep the limit of four parameters.
- **Do not keep state that changes at module level** (#856). State that changes belongs to the object that owns the operation, and the operation gets it in its context. A module-level `let` is a hidden input to each function that reads it. Two callers in one process share it, and a test cannot give it a different value. Lint refuses a `let` at the top level of a module, except in a test, where a `let` that `beforeEach` sets shares a fixture. Lint does not find a module-level `const` that holds a `Map` or a `Set`, so a reviewer looks for those. State that is one per page or one per process by design (the Monaco setup, a worker client) is not the state of an operation. `eslint.config.js` lets it pass by its name, in `PAGE_SINGLETONS`, with its reason, and the rule stays on for each other `let` in that file.
- **No `!` in shipped code.** `no-non-null-assertion` is on everywhere except tests and their support files (`__tests__`, `*.test.*`, `src/test`, `e2e`), where `result[0]!` follows an assertion that it exists. In `src/` narrow instead: destructure, iterate rather than index, or check for `undefined`.
- **Imports are ordered** (`eslint-plugin-import-x`): Node built-ins, then packages, then the project's own files (parent, sibling and index alike), in that order and no finer. Within a group the order is yours, and side-effect imports (`import '../../test/monacoJsdom'`) are not ordered, so one that must run first can stay first. `npm run lint -- --fix` reorders a file; `src/__tests__/eslintImportOrder.test.ts` holds the rule to the imports it must catch.
- **`noPropertyAccessFromIndexSignature` is on**, with `noImplicitOverride`: a property that comes from an index signature (`process.env`, `dataset`, a `Record<string, T>`) is read as `x['name']`, so it cannot be mistaken for a declared one. `exactOptionalPropertyTypes` is off on purpose; `tsconfig.app.json` says why.
- **When you adopt a rule over existing code**, list the findings of that day in `scripts/lint-allowlist.json`, by file and by rule. `eslint.config.js` turns each listed rule off for its file. CI's `lint-allowlist-check` lints the listed files with the rules on again, and fails when a count differs. New code gets no exceptions. The list only gets shorter. When you fix a listed finding, lower its count in the same change.
- **`npm run typecheck` is the type-check** (`tsc -b`, every project). `npm run build` runs it before the bundle, so a type error also fails the build.

## Code comments

The code tells the reader what it does. A comment tells the reader what the code cannot tell. These rules apply to new code and to the code that you change. They come from the Google style guides, *Clean Code*, *Code Complete*, *A Philosophy of Software Design* and the Stack Overflow guide to code comments (2021).

1. **A comment says why:** the constraint, the rule from a specification, or the failure that the code prevents. Do not repeat what the code does.
2. **Write the comment for the code as it is now.** Do not tell the history of a change ("now", "before", "changed to"). The commit message has the history. If the history explains a decision, link it: `(#123)` or `See docs/adr/NNNN-title.md.`
3. **Each exported function, class, type and constant has a TSDoc comment** (`/** … */`). It says what the export does for the caller, and what it promises. It does not say how.
4. **If a comment is difficult to write, make the code clearer first.** Then write the comment for the part that is still not clear.
5. **Use the same quantity of comments as the file that you change.**
6. **Put the reason next to the code that it explains.** The comment at the top of a file says what the file is for, and what it does not do.
7. **Link the source of a fact:** the section of a specification, the origin of copied code, or the issue of the bug that the code prevents.
8. **Do not keep code in a comment.** Git keeps the old version.
9. **A TODO names its issue:** `TODO(#123): what is not done.`
10. **A shortcut with a known limit says so:** `shortcut: <the limit>, <when to change it>.`
11. **When your change makes a comment false, change the comment in the same commit.**
12. **A comment block has a maximum of 10 lines of text.** Put a longer reason in `docs/` or in an ADR, and end the block with a pointer to it: `See docs/adr/NNNN-title.md.` A blank line, and a line with only `//`, `/**`, `*` or `*/`, is not a line of text. A link in the middle of the block is not a pointer ([repo-template ADR 0009](https://github.com/Bimmiest/repo-template/blob/main/docs/adr/0009-a-comment-block-has-ten-lines-or-ends-with-a-pointer.md)).

`npm run lint` finds the rules 8, 9 and 12: code in a `//` comment, a TODO, FIXME or XXX that has no issue, and a comment block that has more than 10 lines of text (`scripts/eslint-comments.mjs`, from repo-template). A reviewer finds the other rules.
