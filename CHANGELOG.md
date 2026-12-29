# Changelog

All notable changes to Propslab are documented here, newest first. Entries say what changed for a user; the reasoning behind larger design choices is in [`docs/adr/`](docs/adr/README.md).

---

## Unreleased

### Added

- **The MCP server installs from a GitHub Release** ([#1000](https://github.com/Bimmiest/propslab/issues/1000), [ADR 0024](docs/adr/0024-the-mcp-server-is-released-as-a-tarball-on-a-github-release.md)). A release of the server is a tarball that holds the built server and its dependencies, so `npx -y <the URL of the tarball>` starts it with no clone and no build. Each release gives the command, with the SHA-256 of the tarball, an SBOM and a build provenance attestation. The server is not on npm.
- **The MCP server runs on Node 22.13 and later** ([#1000](https://github.com/Bimmiest/propslab/issues/1000)). Before, its `engines` asked for Node 26. CI runs the tests of the server on Node 22.13.0. To build the server from a clone, you still need the Node version in `.nvmrc`.
- **The Schemas tab checks the fields against OCSF** ([#892](https://github.com/Bimmiest/propslab/issues/892)). The CIM Models tab is now the Schemas tab, with a **CIM | OCSF** selector. The OCSF view checks the extracted fields against the 57 event classes of OCSF 1.9.0. It shows the required, recommended and optional attributes of each class, and opens an object such as `src_endpoint` one level down. A class that a `class_uid` field in the events names comes first. The view checks only that an attribute is present, and leaves out profiles and extensions. Right-click a missing attribute to make a `FIELDALIAS` for its full path, or an `EVAL` for `class_uid` and `category_uid`. The OCSF data loads only when you select OCSF.
- **The About dialog links the third-party notices** ([#892](https://github.com/Bimmiest/propslab/issues/892)). The site serves `NOTICE.txt`, with the licences of OCSF and PCRE2 beside it, because the bundle carries their data and code.
- **The About dialog and the build label name the engine** ([#940](https://github.com/Bimmiest/propslab/issues/940)). The dialog shows the version of `propslab-engine` and the engine commit that Propslab installs, with a link to that commit. It links the source code and the changelog of the engine, and the form for a fidelity question in the engine repository, for a simulation result that is not the same as the result of Splunk. The label for a bug report names both builds, for example `Propslab 1.3.0, build a3fa8a3; engine 0.4.0, build 34c37e0`. The **Copy** button and the tooltip of the version in the status bar use this label.
- **The MCP server gives each diagnostic a `code`** ([#946](https://github.com/Bimmiest/propslab/issues/946)). `validate` and `simulate` return a `code` beside each `message`, from the engine's list (for example `regex-invalid` or `transform-not-found`), so that an agent can act on the kind of a problem without reading the message. The output schema lists every code.
- **The Architecture tab lists where each directive of the config runs** ([#901](https://github.com/Bimmiest/propslab/issues/901)). The universal forwarder, heavy forwarder, indexer and search head boxes each list the props.conf directives that run on that tier, by stanza. A box that the config uses is marked **Used**, and the other boxes are grey. Select a directive to move the props.conf cursor to its line. The tier comes from the phase of the directive in the registry, and from what the registry says about the forwarder and input-layer directives. A directive whose tier Propslab cannot find goes under **Tier not known**, with the reason. Before, the tab showed four boxes with fixed text, the same for each config.

- **The Timestamp tab shows what automatic recognition did when props.conf sets no `TIME_FORMAT`** ([#898](https://github.com/Bimmiest/propslab/issues/898)). The tab names the format that it found for most events, and counts the events that it read and the events that got their `_time` from a fallback. Other formats are listed with their counts. Each event that it read has the text of its timestamp underlined, with the `_time`. Each event that it did not read is marked, with the reason and the source of its `_time`: the previous event or the time of indexing. **Write this as TIME_FORMAT** adds `TIME_FORMAT`, and the `TIME_PREFIX` and `MAX_TIMESTAMP_LOOKAHEAD` that the Scaffold calculates, to the stanza of the run. The legend shows only the marks that are on screen. Before, the tab said "No TIME_FORMAT configured" below a legend for three marks that it did not show. In the trace that the MCP server returns, the timestamp step has `timeFormat` when the event text gave the `_time`, and `timeFallback` (`not-found` or `out-of-bounds`) when it did not. The Scaffold no longer suggests a `TIME_PREFIX` that occurs earlier in the line than the timestamp.
- **The event pager goes to the first page, the last page or a page that you type** ([#881](https://github.com/Bimmiest/propslab/issues/881)). Before, it had only Previous and Next, and the last of 25,000 events was 499 clicks away. A screen reader announces the page that you go to, and each control is 24 px or larger.
- **The MCP server has a workflow prompt and a directive resource** ([#813](https://github.com/Bimmiest/propslab/issues/813)). The prompt `draft_simulate_fix` gives the agent the complete workflow in one step: draft the config, validate it, simulate it on the sample, fix it from the processing trace, and report each directive that the simulation does not honour. The resource `propslab://directives` holds the directive registry, with the support level of each directive, so a client can load it one time instead of one tool call for each directive. `lookup_directive` stays for clients that do not read resources.
- **The MCP server reports progress, and tells the agent the order of work** ([#885](https://github.com/Bimmiest/propslab/issues/885)). A client that sends a `progressToken` gets a progress notification when a call waits for a sandbox slot, when its worker starts, and once a second while it runs. The message tells where the call is, for example the queue or the pipeline stage. Before, a call that waited behind other calls sent nothing, and a client could stop it at its own timeout with no reason. The server also sends instructions: `lookup_directive`, then `validate`, then `simulate`. Each tool description lists the error codes that its result can have.
- **More actions in the editors' context menu** ([#762](https://github.com/Bimmiest/propslab/issues/762)). In props.conf and transforms.conf: **Toggle line comment**, which `Ctrl/Cmd+/` also does, and **Test the regex in the Regex tab** for a line whose value is a regex, without an `EXTRACT`'s `in <field>`. In props.conf: **Show [stanza] in Effective config**, when the stanza at the cursor matches the metadata; when it does not, the menu says so.
- **A context menu on the steps of the Pipeline tab** ([#760](https://github.com/Bimmiest/propslab/issues/760)). **Jump to config** moves the props.conf cursor to the directive the step ran; for a `TRANSFORMS-` or `REPORT-` step, a second item moves to its transforms.conf stanza. The menu also looks the directive up in the dictionary and copies the step's description. Each step can take the focus, so `Shift+F10` or the Menu key opens the menu.
- **An About dialog** ([#739](https://github.com/Bimmiest/propslab/issues/739)). Select the version in the status bar, or choose **About Propslab** in the command palette. The dialog shows the version, the full commit with a link to it on GitHub, and the date of that commit. It has a button that copies the version and the build for a bug report, and links to the source code, the changelog, the issue tracker, the security policy and the licence.
- **The event menu copies the metadata and jumps to the stanzas** ([#759](https://github.com/Bimmiest/propslab/issues/759)). Right-click an event for **Copy metadata**, as `index=… host=… source=… sourcetype=…`, and a **Jump to [stanza]** for each props.conf stanza that applies to the event.
- **A context menu in the editors** ([#745](https://github.com/Bimmiest/propslab/issues/745)). Right-click in the raw log, props.conf or transforms.conf, or press `Shift+F10` or the Menu key, for Cut, Copy, Paste, Select all, Find and the command palette. In a conf file the menu opens the directive on the cursor line in the dictionary, and in the raw log it opens the Scaffold. The menu is the app's own, like every other menu here, and shows each shortcut.
- **The cursor position under each editor** ([#740](https://github.com/Bimmiest/propslab/issues/740)). The raw log, props.conf and transforms.conf show the line and the column of the cursor, and the length of the selection. The raw log also shows the column in bytes, because `TRUNCATE` counts bytes. To find the value for `MAX_TIMESTAMP_LOOKAHEAD` or `TRUNCATE`, put the cursor on the character or select up to it, and read the number.
- **One field menu, with Create FIELDALIAS and Jump to config** ([#745](https://github.com/Bimmiest/propslab/issues/745)). The Fields tab, the Extractions sidebar and a highlighted value now open the same menu. **Create FIELDALIAS…** adds an alias for the field to its stanza, and **Jump to config** moves the props.conf cursor to the directive that made the field. The rows of the Fields tab can take the focus: Tab moves into the table, the arrow keys move between rows, and `Shift+F10` or the Menu key opens a row's menu.
- **The Fields tab lists host, source, sourcetype and index** ([#741](https://github.com/Bimmiest/propslab/issues/741)). Splunk lists these default fields for every event, and `EXTRACT … in source`, `FIELDALIAS` and `EVAL` already read them. Each one that has a value gets a row, marked **default**, with the value of each event after the pipeline, so a transform that rewrites the host or the sourcetype shows in the row. An alias of one of them, such as `FIELDALIAS-x = host AS dvc`, now shows on its row; before, the alias was missing from the table. The field count in the status bar includes them.
- **Context menus in the Effective config, CIM Models and Diff tabs** ([#761](https://github.com/Bimmiest/propslab/issues/761)). A directive in the Effective config tab jumps to props.conf, copies itself or opens the dictionary. A missing CIM field opens **Create FIELDALIAS…** with the field as the alias, so you only type the field the events have, and copies itself or every missing field. A changed event in the Diff tab copies the line, or the event before or after.
- **The Raw Log names the format of the data** ([#742](https://github.com/Bimmiest/propslab/issues/742)). A chip at the left of the line count shows CEF, LEEF, Syslog, Syslog (RFC 5424), Access log, W3C, JSON, XML, Key=value, CSV, TSV, PSV or Multi-line, and its tooltip gives the evidence, for example "9/10 lines parse as JSON". It reads the first 200 lines and updates as you edit.
- **Seven more examples, one for each part of the pipeline** ([#666](https://github.com/Bimmiest/propslab/issues/666)). Linux SSH auth, Windows Security XML, AWS CloudTrail JSON, Cisco ASA, a multi-line Java log, a CSV file with no header row, and FortiGate traffic. An **Examples** button in the header opens them all, grouped by data source, at any time; the empty output has the same button. The user guide lists what each one shows.

### Changed

- **Monaco is updated to 0.58, and the `dompurify` override is removed** ([#798](https://github.com/Bimmiest/propslab/issues/798)). `monaco-editor` 0.58 depends on `dompurify` 3.4.17 and inlines the same version, so the three advisories that the override hid from `npm audit` are fixed in the copy that ships. `npm audit` reports zero vulnerabilities. The editor worker is about 7 kB larger and the lazy editor chunk about 8 kB larger when gzipped, because 0.58 adds the `@vscode/diff` package.
- **Four small polish items** ([#903](https://github.com/Bimmiest/propslab/issues/903)). The welcome banner fits on one row at 1440 px: its steps show their numbers with no arrows, and the descriptions show only at 1500 px and wider. The command palette opens on the commands, and the examples are behind one **Load example…** entry with a second level; a search still finds an example by name. The Settings text for the stanza re-match says what it does and why it is off by default, and the Manual apply text no longer names a mode that has no control. The Metadata and Scaffold buttons and the titles of the editors are at least 24 px high ([WCAG 2.5.8](https://www.w3.org/TR/WCAG22/#target-size-minimum)).
- **The Effective config tab groups the directives by stanza, and the Diff tab says why nothing changed** ([#902](https://github.com/Bimmiest/propslab/issues/902)). Each stanza has one heading, with its kind, and each row keeps its line number as a link to props.conf. A long value, such as `FIELDALIAS-cim`, wraps under its key and is not cut. When the run changed no `_raw`, the Diff tab says that no `SEDCMD`, and no `TRANSFORMS` with `DEST_KEY = _raw`, rewrote it.
- **Each control that was named "Fields" has its own name** ([#895](https://github.com/Bimmiest/propslab/issues/895)). The menu beside the event search is now **Filter by field**. The button in the Extractions tab that opens and closes the sidebar is now **Field list**, and so is the heading of the sidebar. The top-level tab keeps the name **Fields**. A screen reader and a test that selects by name now find one control for each name. The search box inside the menu is now named "Search … options".
- **Propslab and the MCP server need Node 26** ([#717](https://github.com/Bimmiest/propslab/issues/717)). Node 26 is the Active LTS line since 2026-10-28, and Node 24 gets only maintenance fixes now. `npm install` on an older Node stops with an `engines` error. Under Node 26, the permission model of the MCP server also blocks network connections.
- **"Did not fire" warns only about a directive that changed none of the events** ([#772](https://github.com/Bimmiest/propslab/issues/772)). A directive that changed some of the events is in a separate group, **Fired on some events**, which is collapsed and has no warnings. This is usual when a sourcetype has more than one log structure. The Extractions tab now counts all of the events on all pages, not only the current page. A `FIELDALIAS` line with more than one alias has one row for each alias, and a count never goes above the number of events: before, a line with four aliases could show "no effect on 161 of 61 events". The reason for an `EVAL` that evaluated to null no longer says that a field is usually absent.
- **The Preview's Status and Changes filters show only when they can separate the events** ([#752](https://github.com/Bimmiest/propslab/issues/752)). Status shows when the run dropped an event, and Changes shows when the run changed the `_raw` or the metadata of an event. Each lists only the states that the events have. Before, both showed on every run, and most of their choices selected all of the events or none.
- **The event context menu leaves the rest of the page readable** ([#572](https://github.com/Bimmiest/propslab/issues/572)). While it was open, it hid everything else from screen readers, including controls that could still take focus. Escape and a click outside still close it.
- **Propslab has a logo** ([#733](https://github.com/Bimmiest/propslab/issues/733), [#743](https://github.com/Bimmiest/propslab/issues/743)): a config stanza, key = value lines in `[ ]` brackets, on a charcoal tile, or a sand one when it is dark. It is the tab icon, which follows the browser's light or dark mode; the mark in the header, which follows the app's theme; and the README banner. The tab icon was a gear in the old indigo, and the header showed the sliders icon that the Simulator view also uses. A link to the app now shows a preview card with the logo, and an iOS home-screen shortcut gets the icon.
- **The MCP server caps the PCRE2 memory of each worker at 256 MiB** ([#568](https://github.com/Bimmiest/propslab/issues/568)). Before, each worker could grow it to 1 GiB, outside the heap limit. A match that needs more stops with a "no more memory" warning, and the run continues. The app and the MCP server use [pcre2-wasm-utf16 0.2.0](https://github.com/Bimmiest/pcre2-wasm-utf16/releases/tag/v0.2.0), which takes the cap at start-up.
- **The MCP server keeps less of its client's environment, and exits with its launcher** ([#568](https://github.com/Bimmiest/propslab/issues/568)). The launcher passes on only what node reads (`PATH`, `NODE_OPTIONS`, the locale and temp variables, and `SystemRoot` on Windows), so API keys in the client's environment no longer reach the server. A server whose launcher was terminated outright, as clients on Windows do, now exits instead of holding the client's stdio. `--max-old-space-size-percentage` is stripped like the other heap-size flags.
- **No text in the app is smaller than 12 px** ([#564](https://github.com/Bimmiest/propslab/issues/564)). Badges, counts, labels and the Regex tab's error and match count were 9 to 11 px. A test keeps the floor.
- **The app animates its overlays, popups, tabs and buttons** ([#696](https://github.com/Bimmiest/propslab/issues/696), [#702](https://github.com/Bimmiest/propslab/issues/702)). Dialogs, menus and the command palette fade and grow in, and fade out when they close. Settings and the pipeline reference slide in and out. Tooltips come in from their side, and the Examples and filter lists open with a short animation. The content of a tab fades in, sections that expand ease open, and buttons react when you press them. All of it uses one set of durations, and nothing moves when your system asks for reduced motion. Before, only the pipeline reference moved, and it closed with no animation.
- **The borders of text boxes and dropdowns are lighter** ([#695](https://github.com/Bimmiest/propslab/issues/695)). They have a contrast of just over 3:1, which WCAG 1.4.11 asks for, and no more. The change is large in the dark theme (from 3.9–5.5:1) and small in the light theme (from 3.6–4.4:1).
- **The metadata fields are in a dialog** ([#693](https://github.com/Bimmiest/propslab/issues/693)). The **Metadata** button in the Raw Log header opens it, and shows the sourcetype. Before, the fields were below the raw log editor and used its height: at a window height of 800 px, the editor showed no lines.
- **A pull request that changes the app or the MCP server must add a CHANGELOG entry** ([#577](https://github.com/Bimmiest/propslab/issues/577)). The `pr-hygiene` check fails without one. The `no-changelog` label exempts a change that no user can see.
- **A new colour palette for the light and dark themes** ([#688](https://github.com/Bimmiest/propslab/issues/688)). The two themes use the same four colours from Color Hunt: two charcoals, bronze and sand. The dark theme has charcoal surfaces, sand text and a gold accent. The light theme has near-white surfaces, charcoal text and a dark bronze accent. The editor follows the theme. All text has a contrast of 4.5:1 or more, and the borders of text boxes and dropdowns have 3:1 or more. Before, the borders of inputs had less than 3:1 ([#564](https://github.com/Bimmiest/propslab/issues/564)).
- **SECURITY.md gives a timeline and a fallback contact** ([#576](https://github.com/Bimmiest/propslab/issues/576)). A valid report gets a fix within 90 days. If private reporting is not available, open an issue that asks for a contact. The MCP server is supported from `main` only.
- **A run that takes more than 4 s stops, and an error names the stage where it stopped** ([#560](https://github.com/Bimmiest/propslab/issues/560)). The preview shows the result of the stages before that stage. Before, the watchdog stopped the worker and the preview showed no result. A `MATCH_LIMIT` or `DEPTH_LIMIT` of 0 now means 10,000,000 steps, not "no limit", in the app and in the MCP server.
- **The dictionary and the editor hover say where Propslab guesses** ([#561](https://github.com/Bimmiest/propslab/issues/561)). `TIME_FORMAT`, `EXTRACT`, `SEDCMD` and `INGEST_EVAL` show a note for a behaviour that no Splunk recording confirms. [fidelity.md](https://github.com/Bimmiest/propslab-engine/blob/main/docs/fidelity.md#guesses-that-no-recording-confirms) lists each guess.
- **CI and the deploy check `pcre2.wasm` against a hash that this repository records** ([#567](https://github.com/Bimmiest/propslab/issues/567)). Before, the only hash came from the same commit as the binary. Now a change to the `pcre2-wasm-utf16` pin also changes `pcre2.wasm.sha256` at the root, and the reviewer sees it.
- **The MCP server's sandbox workers get no environment, and code generation from strings is refused** ([#568](https://github.com/Bimmiest/propslab/issues/568)). A worker running agent-supplied patterns no longer inherits the API keys an MCP client may start the server with, `eval` and `new Function` throw in the server and its workers, and `PROPSLAB_MCP_NO_REEXEC=1` always warns that it turns the permission model off.

### Fixed

- **`EXTRACT … in <field>` reads the field name as Splunk does** ([#1069](https://github.com/Bimmiest/propslab/issues/1069)). The name has letters, digits and underscores only. With quotes, a dot or a hyphen in the name, the complete value is the regex, as in Splunk 10.4.0. Before, the preview showed fields that Splunk does not make. The engine is now 0.10.0.
- **`FIELDALIAS` reads quotes as Splunk does** ([#1067](https://github.com/Bimmiest/propslab/issues/1067)). A field name with a dot needs no quotes, and gives no warning. Before, the warning told you to add single quotes, and Splunk makes no field from that line. Single quotes are now part of the name, as in Splunk 10.4.0, and a warning gives the form that works. The Windows and CloudTrail examples had single quotes, and are corrected. The engine is now 0.9.0.
- **Create FIELDALIAS writes a line that Splunk reads for a field name with a dot** ([#1065](https://github.com/Bimmiest/propslab/issues/1065)). For the field `event.user`, the dialog now writes `"event.user" AS user`. Before, it wrote `'event.user' AS user`, and Splunk makes no field from that line, because a single quote in `FIELDALIAS` is part of the name.
- **The MCP server release describes what its tarball holds** ([#1011](https://github.com/Bimmiest/propslab/issues/1011), [#1012](https://github.com/Bimmiest/propslab/issues/1012)). The links in the README of the tarball go to GitHub at the release tag, where before some led outside the package. The SBOM lists the packages in the bundle, not each package in the lockfile.
- **A `SEDCMD` with several commands runs all of them** ([#1043](https://github.com/Bimmiest/propslab/issues/1043)). Before, `s/a/b/g s/c/d/g` ran only the first command, so the preview showed data that the config masks. Text that is not a command gives a warning. Splunk's documentation shows this form, and no Splunk instance confirms it. The MCP server names the regex of each command.
- **A crafted config no longer uses all the memory or the time of a run** ([#1043](https://github.com/Bimmiest/propslab/issues/1043)). `CLONE_SOURCETYPE`, the result of an `EVAL` and the search of a `TIME_FORMAT` each have a limit, and a message says when a run reaches one. The engine is now 0.7.0.
- **A call with many unknown arguments does not block the MCP server** ([#1033](https://github.com/Bimmiest/propslab/issues/1033)). The refusal names the first 10 unknown arguments, cuts a name at 64 characters, and counts the rest. Before, one call with 620,000 unknown arguments blocked the server for 15 s, and the answer of 21 MB was larger than the 8 MiB limit.
- **The Fields tab keeps the row of an alias that also has a value of its own** ([#1034](https://github.com/Bimmiest/propslab/issues/1034)). A field that a `FIELDALIAS` and an `EVAL` (or an extraction) both set now has a row with its values and its sources. The source field still lists it in the **Aliases** column. Before, the tab did not show the field. An alias whose source field has no row now has a row too.
- **A crafted conf line or sample no longer stops the simulator** ([#946](https://github.com/Bimmiest/propslab/issues/946)). Seven patterns in the engine took quadratic time, or worse, on a long run of whitespace, on many blank lines, or on many unterminated XML constructs. The engine is now 0.3.0, where each of them is linear. In the app the run was stopped after 5 seconds; in the MCP server, at the run's time budget.
- **The layout fits from 390 to 1100 px wide** ([#893](https://github.com/Bimmiest/propslab/issues/893)). On a phone, the header no longer wraps or cuts its buttons: **Clear All** shows only its icon, and settings, the pipeline reference and the theme are in one **More** menu. The `transforms` tab shows its full name. The field list of the Extractions tab is closed at first below 1100 px, and on a phone it opens as a drawer over the events. When it is open, it is at least 9rem wide, and it cuts a long name in the middle (`bytes_…ceived`), so that names with one prefix stay different. A row of tabs or a table that is wider than its pane fades out at the cut edge, to show that it scrolls. In a narrow pane, **Clear**, **Copy** and **Scaffold** show only their icons, and "Raw Log" stays on one line. At 1280 px and wider, the layout does not change.
- **The problems panel under each editor lists the problems that the editor marks** ([#899](https://github.com/Bimmiest/propslab/issues/899)). The panel, the markers and the status bar now come from one list, so their counts agree. Before, the panel showed only the problems of the last run, and the markers showed only the problems of the editor's own check. A key that is one edit from a directive, such as `TIME_FROMAT`, now gets a warning that asks "Did you mean `TIME_FORMAT`?", in the app and in the `validate` tool of the MCP server. A quick fix in the editor changes the key. A regex that does not compile shows as an error in the panel. The panel uses a maximum of a third of the height of its pane, and its rows scroll.
- **`Shift+F10` opens the context menus in Safari** ([#933](https://github.com/Bimmiest/propslab/issues/933)). Safari sends no `contextmenu` event for the key, so the menu of an editor, a Fields row, a Pipeline step, a highlighted value or the event text did not open from the keyboard, and items such as **Create FIELDALIAS…**, **Jump to config** and **Create EXTRACT…** were out of reach. Now the app opens the menu for `Shift+F10` and the Menu key in each browser. In Chromium and Firefox, the menu opens one time, not two times.
- **The Timestamp, Effective config and Architecture tabs show the configuration of the run on screen** ([#879](https://github.com/Bimmiest/propslab/issues/879)). Before, each tab read the editors again. With manual apply on, it showed the edits that did not run yet when it opened again, for example on each switch to Output on a phone. During a slow run, it showed the new configuration beside the events of the previous run.
- **You can reach a highlighted value in the Extractions view from the keyboard** ([#882](https://github.com/Bimmiest/propslab/issues/882)). Tab moves to the first value of an event, and the Left and Right arrow keys move between its values. Enter or Space pins the field, and `Shift+F10` or the Menu key opens the field menu for that value. A screen reader reads each value with its field and says whether it is pinned. Before, only a mouse could pin a field from the event text or open the menu of a value.
- **With a field pinned, the pager of the Extractions tab pages through the events that have the field** ([#880](https://github.com/Bimmiest/propslab/issues/880)). The summary names the field, for example "Showing events 1-50 of 340 with src_ip". Before, the tab showed the first 100 events with the field, the summary counted all of the events, and Previous and Next changed nothing. You could find a later event only with the search.
- **The CIM Models tab lists the best fit first, and "matching" has a threshold** ([#896](https://github.com/Bimmiest/propslab/issues/896)). The tab sorted by the share of all fields, so a model that the data fits, such as Network Traffic for the Palo Alto example, came ninth. It now lists the matching models first, and sorts each group by the number of required fields that the data has, then by their share, then by the share of all fields. A model matches when the data has 50% or more of its required fields. The header gives this rule, and the count and **Show matching only** use it. Before, a model matched with one shared field, so each of the 27 models matched.
- **Field and stanza names keep their case in headings and menus** ([#897](https://github.com/Bimmiest/propslab/issues/897)). The menu of a field showed `src_ip` as `SRC_IP`, and the Scaffold dialog showed `[pan:traffic]` as `[PAN:TRAFFIC]`. Splunk reads these names with their case, so a name now shows as written, in the monospace style. The same change covers the labels of the transform, CIM and Effective config menus, and the Extract, TIME_PREFIX and alias dialogs. A test fails when a heading that sets `uppercase` holds a bare name.
- **The phone layout recovers from a render error in the Output panel** ([#883](https://github.com/Bimmiest/propslab/issues/883)). When the pipeline runs again, the Output panel clears its error, as the desktop layout does.
- **The MCP server refuses an argument that a tool does not know** ([#884](https://github.com/Bimmiest/propslab/issues/884)). Before, the server dropped it and the call ran on the defaults, so `props` in place of `props_conf` gave a simulation of an empty config and no error. Now the error names each unknown argument, suggests the closest argument, such as `props_conf`, and lists the arguments that the tool takes. The input schema of each tool says `additionalProperties: false`. `explain_precedence` with `transforms.conf` and a `sourcetype` now returns the error `argument_not_applicable`. Before, it ignored the sourcetype.
- **A SEDCMD that matches and writes the same text is no longer reported as "did not match"** ([#875](https://github.com/Bimmiest/propslab/issues/875)). When the pattern matched and the replacement was the matched text, the event did not change, and the note said that the pattern stopped agreeing at a character. Now the note says that the pattern matched and that the replacement is the same as the matched text. The MCP server reports it as the reason `replacement-identical`.
- **The Pipeline tab shows a field that a step changed as changed, not as added** ([#900](https://github.com/Bimmiest/propslab/issues/900)). In the Palo Alto Firewall example, `REPORT-pan_traffic` extracts `action`, and `EVAL-action` then changes it. The EVAL step showed `+action`, and now shows `~action` in a different colour. Put the pointer on the mark to see why. `REPORT`, `KV_MODE` and `FIELDALIAS` show a field that they write over in the same way. An `EVAL` that returns null for a field that the event had shows `−name`.
- **The EVAL step no longer lists a field whose expression evaluated to null** ([#876](https://github.com/Bimmiest/propslab/issues/876)). The step said "Computed fields: x" for a field that the EVAL did not write, and "Did not fire" also listed `EVAL-x`. Now only "Did not fire" lists it. When no EVAL writes a field, the Pipeline tab shows no EVAL step.
- **A misspelt eval function is an error** ([#876](https://github.com/Bimmiest/propslab/issues/876)). `EVAL-y = lenn(_raw)` said "lenn() is not fully simulated", which is the warning for a real Splunk function that Propslab does not compute. Splunk fails the expression, so the error now says "lenn() is not an eval function". This applies to `EVAL-`, `INGEST_EVAL` and `STOP_PROCESSING_IF`.
- **A `TIME_FORMAT` with two or more spaces in a row no longer stops the run** ([#872](https://github.com/Bimmiest/propslab/issues/872)). Each space became a separate pattern for whitespace, and a line with a long run of spaces made the timestamp search try a very large number of ways. With six spaces, one line took 38 seconds, and no run limit could stop it. Now a run of spaces is one pattern. It matches the same text: one or more whitespace characters for each space in the format.
- **A warning tells you when a regex limit stopped a scan for each match** ([#874](https://github.com/Bimmiest/propslab/issues/874)). A global `SEDCMD`, eval `replace()` in `EVAL`, `INGEST_EVAL` or `STOP_PROCESSING_IF`, and a transform that reads each match (at search time, or with `REPEAT_MATCH`) can stop at `MATCH_LIMIT` or `DEPTH_LIMIT` after some matches. Then the result has only the matches before the limit: for example, a masking `SEDCMD` masks part of the event. Before, nothing told you. Now a warning names the directive or the transform, and says that the result is incomplete.
- **Each field count says what it counts** ([#894](https://github.com/Bimmiest/propslab/issues/894)). The status bar counts the field names in the events after the pipeline, with the aliases and the default fields, and a tooltip on the figure gives the split. The Fields tab gives its count with the split of its rows, for example **33 fields (4 default, 7 index-time, 22 search-time)**. The field list in the Extractions tab counts the fields that were **extracted**. Before, the three numbers (42, 33 and 18 for the Palo Alto example) had no definition, so they read as a contradiction.
- **A UTF-8 BOM no longer breaks the first stanza** ([#873](https://github.com/Bimmiest/propslab/issues/873)). A props.conf or transforms.conf that starts with a byte-order mark, as some Windows editors save it, had a malformed first header, and its directives went to `[default]`. They applied to every event. The parser now drops the mark, as Splunk does.
- **Each block of a dictionary page fills its column** ([#824](https://github.com/Bimmiest/propslab/issues/824)). The support note and the description stopped at about 450px, and the example card under them filled the column, so the right edges did not align. Now all the blocks have the same width. The page starts with the key: the label above it repeated the category in the Specification card.
- **Better contrast and heading levels** ([#824](https://github.com/Bimmiest/propslab/issues/824)). The count on an active Preview filter, the Index-time chip on a selected dictionary row in the light theme, and the grip of a resize handle in the dark theme now have the contrast that WCAG 2.2 asks for. The headings of the Examples menu and of a panel error are one level below the page heading. The empty output, a failed run and a panel error show their icon without a tile.
- **After a `rename`, the search-time `sourcetype` field is the new name** ([#757](https://github.com/Bimmiest/propslab/issues/757)). `EVAL`, `FIELDALIAS` and `EXTRACT … in sourcetype` read the original name, and so did the Fields tab. props.conf.spec has a search find renamed events by the new name, and the original in `_sourcetype`, which `EVAL` and `FIELDALIAS` can now read. The event stays indexed under the original name.
- **The Preview filters tick an option on the first click** ([#751](https://github.com/Bimmiest/propslab/issues/751)). Before, a click on an option in the Fields, Status or Changes filter closed the list, and the option stayed clear.
- **The Scaffold no longer proposes `INDEXED_EXTRACTIONS = psv` for CEF or LEEF data** ([#758](https://github.com/Bimmiest/propslab/issues/758)). Their headers are pipe-separated, so the Scaffold read them as a delimited file, with the first event as the header row. It now proposes one event per line and an `EXTRACT` for the header fields: the vendor, product, version, signature ID, name and severity for CEF, and the vendor, product, version and event ID for LEEF. `KV_MODE = auto`, the default, reads the key=value pairs that follow, except the first.
- **TRUNCATE cuts each line before the line-merging rules read it, and index-time transforms keep trailing whitespace** ([#561](https://github.com/Bimmiest/propslab/issues/561)). A `MUST_BREAK_AFTER` or `BREAK_ONLY_BEFORE` match that lies past the `TRUNCATE` limit no longer starts or ends an event. In an index-time transform, a `REGEX` or `FORMAT` that ends in a space keeps the space, so `REGEX = ^ERROR ` no longer matches `ERRORS`; search-time `REPORT-` transforms still drop it. Both now match Splunk 10.4.0 ([ADR 0021](docs/adr/0021-transform-whitespace-and-truncate-order-follow-recorded-splunk.md)).
- **Editing the raw log keeps the page of events you are on** ([#566](https://github.com/Bimmiest/propslab/issues/566)). Before, each keystroke went back to page 1. If the new run has fewer pages, the last page shows.
- **Show full event appears when a narrower pane makes an event overflow** ([#565](https://github.com/Bimmiest/propslab/issues/565)). The Raw tab measures each event again when the splitter moves. Before, it measured only when the text, the search or the toggle changed, so the button could be missing for an event that was cut off. Selecting tokens by dragging across a long event is also faster.
- **A tab that was open during a deploy can open the Dictionary** ([#706](https://github.com/Bimmiest/propslab/issues/706)). Before, the Dictionary, the Scaffold dialog and the output tabs other than Preview showed `error loading dynamically imported module`, and **Try Again** showed the same error. Now the page reloads to get the new version. It keeps the raw data, the configuration and the view that you opened.
- **The list of examples fits in the window and scrolls** ([#694](https://github.com/Bimmiest/propslab/issues/694)). Before, the list from **Load an example** went below the bottom of the output pane, and you could not see the last examples.
- **The Apache Access Log example loads with no warning** ([#666](https://github.com/Bimmiest/propslab/issues/666)). Its dates were in 2000, so `MAX_DAYS_AGO` rejected them. Both existing examples now use documentation addresses, and they map more fields to the CIM.
- **A fast Tab no longer leaves a long Fields table or field list** ([#572](https://github.com/Bimmiest/propslab/issues/572)). The list now shows the rows next to the focused row before it scrolls. Before, a second Tab that came before the scroll found no next row, and focus left the list.
- **The explanation of a regex that does not match reads a POSIX class, a leading `]` and `\k<name>` correctly** ([#561](https://github.com/Bimmiest/propslab/issues/561)). Before, `[[:digit:]]+x` against `123y` said that nothing matched, but `[[:digit:]]+` matches `123`.
- **The preview's Fields filter opens promptly on an event with thousands of fields, and the Timestamp tab no longer re-renders on each config keystroke** ([#565](https://github.com/Bimmiest/propslab/issues/565)). The filter rendered a checkbox row for every field; it now renders the rows near the viewport, as the Fields table does.

## 1.3.0 — 2026-10-25

### Added

- **The status bar names the build** ([#648](https://github.com/Bimmiest/propslab/issues/648)). Hovering the version shows the commit the app was built from, for example `Propslab 1.3.0, build 9f9744f`, and the bug form asks for it, so a report can be tied to a deploy rather than to a version every deploy since the last release shares.
- **CI runs the shared gates from [`Bimmiest/shared-workflows`](https://github.com/Bimmiest/shared-workflows)** ([#602](https://github.com/Bimmiest/propslab/issues/602), [ADR 0017](docs/adr/0017-ci-gates-come-from-shared-workflows.md)). The coverage ratchet, the advisory audit and the install steps are the shared ones now, and CI also checks production dependency licences and every documentation link; a new `pr-hygiene` check holds pull requests to the `<type>/<short-description>-<issue-number>` branch name and an issue link.
- **CI scans the history for secrets and the tree for vulnerabilities** ([#549](https://github.com/Bimmiest/propslab/issues/549)). A separate `Security` workflow runs gitleaks over every commit and Trivy over both lockfiles, from the shared [`Bimmiest/shared-workflows`](https://github.com/Bimmiest/shared-workflows) repository, on every PR, on pushes to main and weekly.
- **An entry-graph gate and an initial-load budget** ([#467](https://github.com/Bimmiest/propslab/issues/467)). `check-entry-graph.mjs` fails the build if the startup path reaches the Monaco chunk; `check-bundle-size.mjs` budgets the modulepreload set and the codicon font.
- **Governance files** ([#520](https://github.com/Bimmiest/propslab/issues/520)): CODEOWNERS, issue forms (bug, fidelity question, enhancement), a PR template, a code of conduct, and a release process in CONTRIBUTING; the environment check now asserts `main`'s branch protection.
- **Directive evidence test** ([#505](https://github.com/Bimmiest/propslab/issues/505)). Every simulated directive must be run through the pipeline by a test, and backed by a test that cites the documentation unless it is on a list that may only shrink.
- **Table-driven eval builtin fidelity test** ([#512](https://github.com/Bimmiest/propslab/issues/512)), a model-based property test of the worker lifecycle ([#513](https://github.com/Bimmiest/propslab/issues/513)), a lint/editor diagnostics parity property ([#500](https://github.com/Bimmiest/propslab/issues/500)), a Monaco `fakeModel` contract test and a grammar/parser agreement property ([#516](https://github.com/Bimmiest/propslab/issues/516)), and a docs consistency test ([#519](https://github.com/Bimmiest/propslab/issues/519)).

- **A weekly check of the `production` environment** ([#456](https://github.com/Bimmiest/propslab/issues/456)). `environment.yml` verifies through the API that deploys come from `main` only and that the deployment token is an environment secret; the secret check needs a read-only `SECRETS_READ_TOKEN`.
- **CI lints the workflows and reviews each PR's dependencies** ([#456](https://github.com/Bimmiest/propslab/issues/456)). New `workflow-lint` and `dependency-review` jobs, a Dependabot cooldown, a `pcre2.wasm` checksum check, and stricter type and switch checks.
- **The MCP server runs under Node's permission model** ([#455](https://github.com/Bimmiest/propslab/issues/455)). The server and its workers can read only `dist/`, and cannot write files, start processes or load addons.
- **The MCP server package installs on its own** ([#455](https://github.com/Bimmiest/propslab/issues/455)). It declares `pcre2-wasm-utf16` itself, has a coverage floor, and its request-id scan, message limiter and serializer are mutation-tested.
- **The CSP enforces Trusted Types** ([#458](https://github.com/Bimmiest/propslab/issues/458)). A new `innerHTML` or script-URL sink fails loudly; only Monaco's, `dompurify` and a same-origin-worker `default` policy are allowed.
- **A close or reload asks first when there are unsaved edits** ([#453](https://github.com/Bimmiest/propslab/issues/453)). Collapsing a panel or switching mobile tabs now keeps each editor's undo history, cursor and scroll.
- **The Fields table and sidebar render only the rows near the viewport** ([#454](https://github.com/Bimmiest/propslab/issues/454)), with `aria-rowcount`/`aria-rowindex`; the Extractions events pane is keyboard-focusable.
- **Regex-heavy configs are covered by the perf test** ([#454](https://github.com/Bimmiest/propslab/issues/454)), and existing budgets are tightened.
- **Mutation testing for the engine** ([#370](https://github.com/Bimmiest/propslab/issues/370)). `npm run test:mutation` runs Stryker over `src/engine/**`; `mutation.yml` runs it weekly and on changed files in engine PRs, with a 78% floor. The tests it prompted raised the score from 73.2% to 79.6%.
- **Wrap markers and two-cell full-width characters in the raw-log editor** ([#392](https://github.com/Bimmiest/propslab/issues/392)). Display only; match positions are unchanged.
- **Structured output and tool annotations for the MCP server** ([#389](https://github.com/Bimmiest/propslab/issues/389)). Each tool declares an `outputSchema` and returns `structuredContent`, and all four are annotated read-only, idempotent and closed-world.
- **Property-based tests for conf parsing, timestamps and the MCP tools** ([#371](https://github.com/Bimmiest/propslab/issues/371)). They found, and this fixes:
  - an indented comment or header, a backslash before whitespace, `[]`, and a broken header containing `=` read differently by the linter and the parser;
  - four-digit years below 100 read as 19xx;
  - a yearless 29 February landing in the future or failing to parse;
  - a yearless stamp from a zone already in the new year placed a year early ([ADR 0005](docs/adr/0005-yearless-timestamps-take-the-most-recent-year.md)).
- **Accessibility checks in the end-to-end suite** ([#372](https://github.com/Bimmiest/propslab/issues/372)). Every main view is scanned with axe-core against WCAG 2.2 AA in both themes. The contrast fixes change the palette visibly, and several landmarks, names and target sizes are corrected.
- **A bundle-size budget** ([#375](https://github.com/Bimmiest/propslab/issues/375)). The editor loads after the page and ships only the Monaco features used (Monaco 913 → 800 kB gzip, initial script 162 → 146 kB); CI fails if a chunk exceeds its budget.
- **A large-input performance budget** ([#376](https://github.com/Bimmiest/propslab/issues/376)). A 20,000-event paste is timed end to end, including switching to every output tab.

- **Property-based tests for the eval parser and the PCRE→JS translation** ([#340](https://github.com/Bimmiest/propslab/issues/340)). fast-check, run with a fixed seed, checks that:
  - the parser throws only its own errors;
  - keyword casing and whitespace never change a result;
  - the operator equivalences hold;
  - an AST survives being printed and parsed again;
  - translation leaves JS-compatible patterns, `(?i)` scoping and class contents intact.
- **Every directive the registry knows is simulated or deliberately out of scope** ([#271](https://github.com/Bimmiest/propslab/issues/271)–[#275](https://github.com/Bimmiest/propslab/issues/275)). Counts finish at 75 simulated, 74 documented, 0 ignored; the new simulations are doc-derived.
  - **`INDEXED_EXTRACTIONS = xml`, `xmlkv` and `xmlkv-winevt`** ([#271](https://github.com/Bimmiest/propslab/issues/271)), with all nine supporting attributes; line merging stays on ([ADR 0008](docs/adr/0008-structured-formats-default-line-merging-off.md)).
  - **The header-side delimited overrides** ([#272](https://github.com/Bimmiest/propslab/issues/272)): `FIELD_HEADER_REGEX`, `HEADER_FIELD_DELIMITER`, `HEADER_FIELD_QUOTE`, `HEADER_FIELD_ACCEPTABLE_SPECIAL_CHARACTERS` and `MISSING_VALUE_REGEX`. Spaces in header names are still replaced with `_`.
  - **Index-time timestamp fields** ([#273](https://github.com/Bimmiest/propslab/issues/273)): `ADD_EXTRA_TIME_FIELDS` writes `date_*`, `timestartpos` and `timeendpos`, and `DETERMINE_TIMESTAMP_DATE_WITH_SYSTEM_TIME` dates a time-only stamp instead of 1 January.
  - **`KV_TRIM_SPACES` and `JSON_TRIM_BRACES_IN_ARRAY_NAMES`** ([#274](https://github.com/Bimmiest/propslab/issues/274)). Automatic KV trims quoted values unless `KV_TRIM_SPACES = false`; the brace trim applies to `INDEXED_EXTRACTIONS = json` only.
  - **`RULESET-<class>`, `STOP_PROCESSING_IF` and `ROUTE_EVENTS_OLDER_THAN`** ([#275](https://github.com/Bimmiest/propslab/issues/275)). `OPTIMIZE_IE_EXTRACT` and `CAN_OPTIMIZE_IE` are `documented`, since the preview runs no search.
- **`transforms.conf.spec` 10.4.3 is covered, and `UNDOCUMENTED_ATTRIBUTES` is empty** ([#178](https://github.com/Bimmiest/propslab/issues/178)). 23 more attributes, mostly lookup and metrics settings, are registered.
- **The undocumented-attribute warning no longer cites a closed issue** ([#227](https://github.com/Bimmiest/propslab/issues/227)). It asks for a report instead, and its tests check each attribute against the conf file it belongs to.
- **The registry covers `props.conf.spec` 10.4.3** ([#178](https://github.com/Bimmiest/propslab/issues/178)). 47 attributes that got no completion, hover or warning are registered with their type, default and values ([#153](https://github.com/Bimmiest/propslab/issues/153)).
- **A README link to a closed issue is replaced** ([#184](https://github.com/Bimmiest/propslab/issues/184) → [#272](https://github.com/Bimmiest/propslab/issues/272)).

### Changed

- **The `dompurify` override is lifted to 3.4.17, past GHSA-cg2g-xh64-v4q7 and GHSA-mrv2-3pqr-j5jr (Monaco ships its own inlined copy, which no reachable path can exploit; CONTRIBUTING says why); `vite` to 8.3.5, `zod` to 4.6.7 and `undici` past their advisories; and the MCP server's `body-parser`, `hono`, `fast-uri` and `ip-address` likewise.** `npm audit` reports zero vulnerabilities in both lockfiles again.
- **`dompurify` is lifted to 3.4.16, past GHSA-p98j-92pf-mc4p.** `monaco-editor` 0.57 pins 3.4.15 exactly, so the fix is an override scoped to it; `npm audit` reports zero vulnerabilities again.
- **The MCP server's `@modelcontextprotocol/sdk` is lifted to 1.32.1 and its `proxy-addr` to 2.0.8**, past GHSA-6qxp-vccf-f47h and GHSA-jqcg-44mw-7w3h, and `source-map-js` to 1.2.2 in both lockfiles, past GHSA-68fv-2mgg-jv7q; `npm audit` reports zero vulnerabilities in both again.
- **Recorded Splunk output is no longer distributed** ([ADR 0016](docs/adr/0016-recorded-splunk-output-is-not-distributed.md)). The fidelity fixtures, their replay suite and the unit tests built on observed output are removed from the source tree and its releases. Engine behaviour is unchanged. `docDerivedDirectives.test.ts` adds pipeline-level tests, written from the spec, for the directives that relied on a fixture.
- **Every CI install runs with `--ignore-scripts`, and the wasm checksum is verified in every job and in the MCP build** ([#504](https://github.com/Bimmiest/propslab/issues/504)). `pcre2-wasm-utf16` is pinned by commit ([#518](https://github.com/Bimmiest/propslab/issues/518)); a weekly job runs the suite shuffled under a non-UTC zone and locale, and the MCP job runs on Windows and macOS too.
- **Deploy hardening** ([#509](https://github.com/Bimmiest/propslab/issues/509)): the CSP test pins every directive's exact sources, a post-deploy step checks the served headers and wasm MIME type, `Strict-Transport-Security` is sent, and the Trusted Types policy is installed by a side-effect module imported first.
- **Test hygiene** ([#507](https://github.com/Bimmiest/propslab/issues/507)): property seeds come from `FC_SEED` when set, mocks and globals are restored per test, Playwright pins a time zone and locale and never reuses a stale server.
- **Booleans**: an unrecognised value now reads as false everywhere, as Splunk's `normalizeBoolean` does, and the engine lint and editor diagnostics share one set of value predicates ([#473](https://github.com/Bimmiest/propslab/issues/473), [#500](https://github.com/Bimmiest/propslab/issues/500)).
- **Editor**: completion no longer fires in comments or continuation lines, inserts a bare key over an existing value, and offers stanza kinds per file ([#501](https://github.com/Bimmiest/propslab/issues/501)); the TIME_FORMAT hover reads the effective stanza through the engine's parser ([#502](https://github.com/Bimmiest/propslab/issues/502)); the Monarch grammar and folding model continuations as the parser does ([#503](https://github.com/Bimmiest/propslab/issues/503)).
- **Lint and TypeScript** ([#510](https://github.com/Bimmiest/propslab/issues/510), in part): config files are linted, the engine cannot import UI modules, and `noImplicitOverride` is on.

- **Large inputs reach the preview faster** ([#454](https://github.com/Bimmiest/propslab/issues/454)). The pipeline worker sends each event's trace without its prose and snapshots, shared between events whose steps match, and summarises the Pipeline tab itself. At 20,000 events the paste to status bar drops from about 2 s to 1.7 s, and the Pipeline tab opens in about 15 ms instead of 95 ([ADR 0013](docs/adr/0013-the-preview-receives-a-reduced-result.md)).
- **Lint runs typescript-eslint's `strictTypeChecked`** ([#456](https://github.com/Bimmiest/propslab/issues/456)), with three rules tuned and the remaining findings fixed.
- **Design rationale lives in [`docs/adr/`](docs/adr/README.md), and changelog entries are short** ([#457](https://github.com/Bimmiest/propslab/issues/457)). History-style code comments moved into ADRs, and older entries are cut to a sentence or two.
- **Every pipeline stage reads one run context** ([#452](https://github.com/Bimmiest/propslab/issues/452)). Stages share one clock, diagnostics list and "already warned" ledger; output is otherwise unchanged.
- **The Timestamp tab's format breakdown and strptime reference agree with the parser** ([#457](https://github.com/Bimmiest/propslab/issues/457)). Both use the parser's tokeniser, so `%j`, `%N`, `%Q` and `%:z` show and `%%Y` is not a year ([ADR 0003](docs/adr/0003-one-strftime-directive-table.md)).
- **The strptime reference marks specifiers the preview does not simulate** ([#457](https://github.com/Bimmiest/propslab/issues/457)), such as `%c`, `%x` and `%U`.
- **Dragging a panel divider previews the split and applies it on release** ([#391](https://github.com/Bimmiest/propslab/issues/391)). Arrow keys still resize per press, and editors collapse only from their header buttons.
- **Monaco is imported through its supported entry points** ([#390](https://github.com/Bimmiest/propslab/issues/390)), `monaco-editor/editor` and `features/<name>/register`; only the suggest controller and editor worker still use internal paths. The hidden find widget no longer takes Tab focus.
- **The largest functions are split into named steps, and ESLint keeps them small** ([#374](https://github.com/Bimmiest/propslab/issues/374)). `max-lines-per-function` (100) and `complexity` (25) are lint errors outside tests. No behaviour change.
- **Code comments state the rule in force, not the issue history behind it** ([#373](https://github.com/Bimmiest/propslab/issues/373)). About 200 files, comments only; the history stays in git and this changelog.
- **Every user-written regex runs on PCRE2 compiled to WebAssembly, and `MATCH_LIMIT` / `DEPTH_LIMIT` are simulated** ([#368](https://github.com/Bimmiest/propslab/issues/368)). The pipeline, editor and MCP server run PCRE2 10.48 from [pcre2-wasm-utf16](https://github.com/Bimmiest/pcre2-wasm-utf16).
  - A match that reaches `MATCH_LIMIT` or `DEPTH_LIMIT` is no match; `DEPTH_LIMIT` is approximate.
  - The structural ReDoS check no longer refuses patterns; replacement syntax (SEDCMD, FORMAT, `replace()`) is unchanged.
  - The CSP allows `'wasm-unsafe-eval'`; cost is about 84 KB gzipped and 5–8% on a 20k-event run.
- **Line breaking, timestamping and the scaffold share one timestamp recogniser** ([#369](https://github.com/Bimmiest/propslab/issues/369)). A line's date starts an event only if it becomes `_time` (#352, #353; [ADR 0007](docs/adr/0007-line-breaking-follows-recorded-splunk-behaviour.md)).
  - An epoch is recognised only at line start or after a delimiter, and only when plausible.
  - Month and weekday names match in any case; a bare month and day is not a date.
  - ctime and RFC 2822 stamps are read whole.
  - A `TIME_PREFIX` that will not compile finds no date for line breaking either.
- **Rollbacks stay in place while the `DEPLOY_PAUSED` repository variable is `true`** ([#345](https://github.com/Bimmiest/propslab/issues/345)).
  - **Before.** A rollback could be displaced or undone by the next automatic run.
  - **Now.** While the variable is set, automatic runs neither queue nor deploy; manual dispatches still work.
  - **The `sha` input** is matched as a whole string and never echoed; every `$GITHUB_OUTPUT` value is validated.
  - **The workflow comments** say the action's SHA pins only its wrapper, not its `:stable` client image.
- **Rollback is a dispatch on `main` with a `sha` input, and build and deploy are separate jobs** ([#333](https://github.com/Bimmiest/propslab/issues/333)).
  - **Why the tag route is gone.** A dispatch from a tag could remove the ancestor check from its own copy of the workflow; only `main` is accepted now.
  - **How rollback works.** The `sha` must look like a hash and be an ancestor of `main`.
  - **Where code runs.** The build job has no environment and installs with `--ignore-scripts`; the deploy job holds the token and runs only the Azure action.
  - **Credentials.** Checkouts no longer keep the GitHub token.
  - **Docs.** CONTRIBUTING no longer claims every deploy is gated on CI.
- **A manual deploy can only ship a commit already on main, from a `production` environment** ([#314](https://github.com/Bimmiest/propslab/issues/314)). The job installs with `--ignore-scripts`; full enforcement needs the token in the environment's secrets.
- **The deploy waits for CI** ([#298](https://github.com/Bimmiest/propslab/issues/298)). It runs on `workflow_run` after CI passes on main and deploys the newest green commit.
- **The MCP server bounds each call's memory and concurrency** ([#299](https://github.com/Bimmiest/propslab/issues/299)). Workers get a 512 MB heap, at most four run at once, an out-of-memory run is a tool error, and signals and exit codes pass through the launcher.
- **Conf booleans are read one way everywhere** ([#301](https://github.com/Bimmiest/propslab/issues/301)). Every boolean accepts true/false, t/f, yes/no, y/n, on/off and 1/0 in any case, and repeated keys in a transforms stanza resolve to the last definition.
- **The largest engine modules are split** ([#301](https://github.com/Bimmiest/propslab/issues/301)): eval into `processors/eval/`, the registry data into `registry/`, and FORMAT parsing out of `regexTransform.ts`. Existing imports still work.
- **Config lint moved out of `runPipeline`** ([#301](https://github.com/Bimmiest/propslab/issues/301)) into `configLint.ts`, and a throw in the line breaker no longer fails the whole run ([ADR 0001](docs/adr/0001-stage-failures-degrade-to-diagnostics.md)).
- **The support counts move to 54 simulated, 50 documented, 22 ignored.** Each real gap names a tracking issue ([#271](https://github.com/Bimmiest/propslab/issues/271)–[#275](https://github.com/Bimmiest/propslab/issues/275)), and three transforms.conf attributes were left for a separate pass.
- **The registry generator proposed in #178 is deliberately not built.** The registry stays hand-maintained, and the drift test that depended on a generator is removed.

### Fixed

- **`%l` in a `TIME_FORMAT` reads three digits of milliseconds** ([#578](https://github.com/Bimmiest/propslab/issues/578)), as Splunk's own `[splunkd]` stanza (`%m-%d-%Y %H:%M:%S.%l %z`) uses it. It was read as a 12-hour clock, so splunkd.log lines had no date, merged into one event, and took the run's clock as `_time`. eval's `strftime()` still renders `%l` as the space-padded hour ([ADR 0018](docs/adr/0018-time-format-reads-l-as-milliseconds.md)).
- **The Regex tab tells a screen reader when a pattern stops compiling, and how many events match** ([#564](https://github.com/Bimmiest/propslab/issues/564)). The pattern field is marked invalid and described by the error, which is announced, and the count sits in a live region. The dictionary search, command palette and scaffold sourcetype inputs now show a focus ring.
- **The "Got it" and "Commands" buttons are named by the text they show** (WCAG 2.5.3, label in name), so a speech user can reach them by saying what is on screen. The command palette button also announces its shortcut through `aria-keyshortcuts`.
- **A time-only `TIME_FORMAT` with a named `TZ` gets today's date in summer** ([#556](https://github.com/Bimmiest/propslab/issues/556)). In the hour after local midnight it took yesterday's, because "today" was worked out at the zone's January offset. This affects the first event, or every event with `DETERMINE_TIMESTAMP_DATE_WITH_SYSTEM_TIME = true`.
- **Hovering a `TIME_FORMAT` cannot freeze the tab** ([#613](https://github.com/Bimmiest/propslab/issues/613)). The hover matched the format against the sample line on the page's own thread, with no time limit, and a format with many variable-width specifiers in a row could block it for seconds or minutes. The format now goes to the worker that already matched `TIME_PREFIX`, in the same request, under its 1-second watchdog.
- **`INDEXED_EXTRACTIONS = w3c` takes its timestamp from the `date` and `time` columns when `TIMESTAMP_FIELDS` is unset** ([#444](https://github.com/Bimmiest/propslab/issues/444)), as if `TIMESTAMP_FIELDS = date, time` were set, rather than from wherever the row holds one. A row with neither column gets the time of indexing, whatever `TIME_FORMAT` says.
- **An empty, negative or malformed `TRUNCATE` caps lines at the 10,000-byte default** ([#559](https://github.com/Bimmiest/propslab/issues/559)). It turned truncation off instead. A malformed value is reported once, by the linter. An empty `LINE_BREAKER` likewise resets to the default without warning that it has no capturing group.
- **Edits made while a slow run is in progress are answered after one more run** ([#562](https://github.com/Bimmiest/propslab/issues/562)). The pipeline worker ran every request still queued, so five quick edits to a 1.5 s input kept "Processing…" up for 7.5 s. It now skips the ones a newer request has superseded, as the Regex and Timestamp tabs already did. The status bar's timing is the run itself, without the wait.
- **`DATETIME_CONFIG = CURRENT` or `NONE` merges lines under the default line merging, as Splunk does** ([#610](https://github.com/Bimmiest/propslab/issues/610)). No timestamp is identified then, so `BREAK_ONLY_BEFORE_DATE` finds no date to break before. The preview showed each dated line as its own event, hiding the merge production would make; set `SHOULD_LINEMERGE = false` to break each line.
- **`[source::]` and `[host::]` patterns are read as Splunk reads them** ([#442](https://github.com/Bimmiest/propslab/issues/442), [#443](https://github.com/Bimmiest/propslab/issues/443)). A source pattern containing `*` or `...` is PCRE with only `...`, `*` and `.` translated, so `(.\d+)?`, `\d`, character classes and lookbehind work; one without a wildcard is compared as written. A host pattern is always PCRE, case-insensitive unless it carries `(?-i)`. Stanzas of one kind and priority are ordered by ASCII name alone, without the literal-character specificity step. The conf lint flags a pattern PCRE rejects.
- **An `INGEST_EVAL` item that is not a `<field>=<expression>` assignment is reported, and writes nothing** ([#612](https://github.com/Bimmiest/propslab/issues/612)). `len(_raw)>=5` created an indexed field named `len(_raw)>`, `a!="x"` one named `a!`, and `len(_raw) > 5` was dropped without a word. The trace now counts only the assignments that ran.
- **Eval edge cases match Splunk** ([#446](https://github.com/Bimmiest/propslab/issues/446), [#447](https://github.com/Bimmiest/propslab/issues/447), [#522](https://github.com/Bimmiest/propslab/issues/522)).
  - Domain errors such as `sqrt(-1)` and `ln(0)` are NULL, while overflow stays `Infinity`.
  - `tostring` gives `True`/`False`, upper-case hex and a `binary` format.
  - Multivalue functions of a missing field are NULL.
  - `len` and `substr` count characters, not UTF-16 units.
  - `like()` and `LIKE` match across newlines.
  - Operands are typed as Splunk types them: a field is compared as a number against a number and as text against a string, and two numeric fields compare as numbers. `+` follows the same rule, and a non-numeric string beside a number is NULL.
  - Ordering operators on a multivalue are NULL, and `!=` stays the complement of `==`.
- **`INGEST_EVAL` writes its indexed fields to `_meta`** ([#558](https://github.com/Bimmiest/propslab/issues/558)), as `WRITE_META` does, so a later transform with `SOURCE_KEY = _meta` or `$0` sees them and a `DEST_KEY = _meta` replacement can drop them. A null assignment removes the field from `_meta` too.
- **Structured data** ([#444](https://github.com/Bimmiest/propslab/issues/444), [#449](https://github.com/Bimmiest/propslab/issues/449)).
  - `TIMESTAMP_FIELDS` applies to `json` and `w3c`. A value that does not parse takes the previous event's time rather than a timestamp found elsewhere in the row.
  - `HEADER_FIELD_LINE_NUMBER` counts raw lines, including blank and preamble lines.
  - `MISSING_VALUE_REGEX` matches whole values.
  - A quoted value containing a line break stays in one row, and a quote opens a value only at the start of a field.
  - `FIELD_NAMES` names columns by position, and a value past the last name is named `EXTRA_FIELD_<column>`.
- **"Add to props.conf", "Create EXTRACT" and "Set as TIME_PREFIX" write into the stanza the event uses** ([#611](https://github.com/Bimmiest/propslab/issues/611)). When a `[source::]` or `[host::]` stanza assigned the sourcetype at input, they wrote into the stanza of the sourcetype typed in the Metadata panel, which never matched. A search-time directive on a stanza with `rename` now goes to the rename target.
- **`FIELDALIAS … AS` removes the target when the source has no value** ([#445](https://github.com/Bimmiest/propslab/issues/445)). `ASNEW` keeps it.
- **A config with more than 256 distinct patterns no longer recompiles every pattern for every event** ([#614](https://github.com/Bimmiest/propslab/issues/614)). The compiled-pattern cache holds 1,024, and a cached pattern no longer keeps the whole config text it was cut from in memory, which over a long editing session held one old config per cached pattern.
- **A transforms.conf `[default]` stanza applies to every transform** ([#615](https://github.com/Bimmiest/propslab/issues/615)), as in every .conf file, and so do settings written above the first stanza. They were ignored, so a global `CLEAN_KEYS = false`, `MATCH_LIMIT` or `KEEP_EMPTY_VALS` did nothing. A transform's own setting still wins.
- **A JSON number keeps the text the event wrote** ([#448](https://github.com/Bimmiest/propslab/issues/448)): `10.50`, `1e3` and integers past 2^53 are no longer rounded through a double.
- **A timestamp read through `TIMESTAMP_FIELDS` gets time fields that describe it** ([#618](https://github.com/Bimmiest/propslab/issues/618)). The event kept the `date_*` fields and `timestartpos` of a different date found earlier in the event, so `_time` and `date_mday` could disagree.
- **`ROUTE_EVENTS_OLDER_THAN` judges a structured event by its `TIMESTAMP_FIELDS` time** ([#557](https://github.com/Bimmiest/propslab/issues/557)). The age test ran before the indexed extractions replaced `_time`, so a year-old CSV row was kept, or a row dropped, on whatever time the event's text gave.
- **`KEEP_EMPTY_VALS` is honoured by a REGEX-based `REPORT`** ([#450](https://github.com/Bimmiest/propslab/issues/450)), and an empty capture is dropped by default. A DELIMS-based `REPORT` drops empty values whatever it says.
- **A leap second lands on the next day, and an impossible `%j` day does not parse** ([#619](https://github.com/Bimmiest/propslab/issues/619)). `2016-12-31 23:59:60` was read as the start of 31 December, a day early, and `%j` clamped `000` to 1 January and `366` in a common year to 31 December instead of rejecting them.
- **`SOURCE_KEY = field:<name>` and `fields:<a>,<b>` read already indexed fields** ([#617](https://github.com/Bimmiest/propslab/issues/617)), the second joined by spaces, as transforms.conf.spec describes. Both read as empty, so a transform chained on another's `WRITE_META` field never matched and was reported as having an empty source.
- **`DEST_KEY = _meta` replaces `_meta` unless `FORMAT` starts with `$0`, and automatic key=value extraction stops at limits.conf's 10,240-character `[kv] maxchars`** ([#451](https://github.com/Bimmiest/propslab/issues/451)). The trace names the fields either one costs.
- **`$0` in `FORMAT` reads a metadata key as `SOURCE_KEY` does** ([#620](https://github.com/Bimmiest/propslab/issues/620)). For `DEST_KEY = MetaData:Host` it was the bare `h`, not `host::h`, so `FORMAT = $0.example.com` wrote a value with no prefix and left the host unchanged. For `queue` it was empty rather than `indexQueue`, and for `_time` empty rather than the epoch.
- **A deploy no longer trusts a stale CI-run lookup.** GitHub's list of CI runs sometimes lags, and twice it named a two-month-old commit as the newest green one. The deploy now requires the commit it resolves to contain both the commit whose CI triggered it and the commit production serves. It retries for about two minutes, and deploys nothing if the lookup never catches up. A rollback with `sha` set is unaffected.
- **An `EXTRACT` that matched but has no named capture group says so** ([#616](https://github.com/Bimmiest/propslab/issues/616)). "Did not fire" said the pattern did not match, sending the author to fix a pattern that worked. A match whose named groups all took no part now says that too, where it said nothing.
- **The weekly environment check matches how `main` is protected** ([#520](https://github.com/Bimmiest/propslab/issues/520)): it requires the pull-request rule rather than an approval count (a sole maintainer cannot approve their own PRs), the core CI checks by name, and an empty bypass list on every ruleset covering `main`.
- **"Copy config" after a crash includes the metadata** ([#621](https://github.com/Bimmiest/propslab/issues/621)). It copied the two config files and the raw data but not the index, host, source and sourcetype, which decide what matches, and inputs are not saved anywhere else.
- **No unit test times itself any more** ([#507](https://github.com/Bimmiest/propslab/issues/507)). Linear-time regressions are caught by counting the work done when the input doubles, and the MCP server's cancellation, busy-refusal and event-loop tests assert ordering or parse counts. The XML reader no longer copies the remaining source for every text run, and the AppShell and MobileShell tests run the real pipeline hook and panels.
- **The Output panel recovers by itself once the input is fixed** ([#563](https://github.com/Bimmiest/propslab/issues/563)). After a render error it stayed on the error card until "Try Again" was clicked, even when a new run's result would render. A new result now clears it.
- **The CI check scripts' logic is unit-tested, and ESLint enforces import order** ([#510](https://github.com/Bimmiest/propslab/issues/510)). `exactOptionalPropertyTypes` stays off; `tsconfig.app.json` records what enabling it would cost.
- **Preview search marks the right text after `İ`** ([#624](https://github.com/Bimmiest/propslab/issues/624)). Matches were found in the lower-cased line and cut from the original, and `İ` lower-cases to two characters, so searching `error` in `İİstanbul error` marked `ror h`.
- **The sources are formatted with Prettier, and CI checks it** ([#510](https://github.com/Bimmiest/propslab/issues/510), in part). The reformat is one commit listed in `.git-blame-ignore-revs`, so `git blame` looks through it.
- **The Extractions tab no longer stays dimmed after a re-run removes the hovered field** ([#623](https://github.com/Bimmiest/propslab/issues/623)). With the pointer resting on a value whose field an edit stopped extracting, every event stayed at 30% opacity until another value was hovered.
- **The PR mutation check skips files whose change is formatting or comments only** (Prettier prints the old and new text identically, or the code is the same once comments are removed), so a reformat or a comment edit across many files does not re-mutate the engine past the job's time limit.
- **Static mutants can be included again.** `--ignoreStatic false`, which CONTRIBUTING and the monthly static-mutant run in `mutation.yml` used, fails on Stryker 10, whose flag can only switch the option on. `MUTATION_STATIC=1` now includes them, in both places.
- **Engine internals have one source each** ([#511](https://github.com/Bimmiest/propslab/issues/511)): the `_MetaData:` alias is folded in one place and stanza headers are classified by one function, so the engine and the editor cannot disagree. The pipeline reference lists Clone Sourcetype, Punctuation Annotation and Sourcetype Rename with their directives, and the dictionary shows `rename` as search-time.
- **Lint and types are stricter** ([#510](https://github.com/Bimmiest/propslab/issues/510), in part):
  - non-null assertions are an error in shipped code;
  - the engine's import boundary now rejects imports from components, hooks, the store and the editor code (it had only caught bare package names);
  - tests are checked for missing assertions and malformed `expect`s;
  - index-signature properties are read with brackets.

  A Prettier config and `npm run format` / `format:check` are added; the reformat and its CI check follow separately.

- **Test scaffolding** ([#507](https://github.com/Bimmiest/propslab/issues/507), in part): `runCtx` requires the clock, and the remaining hand-written event literals use the shared `makeEvent`.
- **An MCP timeout no longer re-parses the caller's conf on the server thread** ([#468](https://github.com/Bimmiest/propslab/issues/468)). The simulate worker builds the regex-suspect list before the pipeline runs. The conf parser is now linear on continuation lines (a 2M-character continued value parses in about 150 ms instead of minutes), and so are the editor's diagnostics.
- **The ReDoS verdict cache no longer keeps each caller's whole conf alive** ([#487](https://github.com/Bimmiest/propslab/issues/487)).
- **The MCP `timeout_ms` budget starts once the sandbox worker is ready** ([#488](https://github.com/Bimmiest/propslab/issues/488)), with its own start-up cap (`start_timeout`). A timeout reports how far the run got and blames a regex only when the run stalled on one event ([ADR 0015](docs/adr/0015-mcp-timeouts-start-on-ready-and-report-progress.md)).
- **MCP hardening** ([#490](https://github.com/Bimmiest/propslab/issues/490)):
  - a stdin error closes the transport;
  - a quoted heap flag in `NODE_OPTIONS` is stripped;
  - `engine_failure` no longer exposes server paths;
  - a server started under `--permission` still moves to `dist/` and warns about wider grants;
  - the README notes that PCRE2's WebAssembly memory sits outside the heap limit.
- **`simulate` returns `fieldOffsets`, `noOps` and `clonedFrom`** ([#489](https://github.com/Bimmiest/propslab/issues/489)). **Breaking:** the duplicate `processingSteps` list is removed. The output schemas are checked against the serializer's types at build time.
- **The regex-suspect list and `validate` read directive patterns one way** ([#517](https://github.com/Bimmiest/propslab/issues/517), in part), including literal regexes in `match()`, `replace()` and `mvfind()`. A new adversarial wall-clock suite exercises every tool at the input limits, and caught a stack overflow on confs of hundreds of thousands of one-line stanzas, which is fixed.
- **The preview stops repeating whole-dataset work** ([#496](https://github.com/Bimmiest/propslab/issues/496)):
  - the worker counts fields once per run, instead of five components each re-scanning every event;
  - the Regex and Timestamp testers send their events to the worker once rather than with every keystroke, and a pattern already typed past is skipped;
  - Architecture follows the last run instead of re-parsing both confs per keystroke;
  - the "Processing…" overlay no longer flashes on short runs.
- **The Preview tab keeps its sub-tab, search and filters** across output-tab switches, phone tabs and the phone breakpoint ([#497](https://github.com/Bimmiest/propslab/issues/497)). Pins on fields a run no longer extracts are dropped, the per-page selector stays available, and hiding the Extractions sidebar keeps the event list and restores the last dragged split.
- **The confirmation, directive and scaffold dialogs share one frame, and the Extractions, Preview and Raw components are split into smaller modules** ([#511](https://github.com/Bimmiest/propslab/issues/511), in part); groups that appear later in the field tree start collapsed.
- **An invalid `LINE_BREAKER` reports its compile error** ([#472](https://github.com/Bimmiest/propslab/issues/472)) instead of advising parentheses for a pattern that already has them.
- **A malformed `SEDCMD` on a `CLONE_SOURCETYPE` target is reported once per run** ([#476](https://github.com/Bimmiest/propslab/issues/476)), not once per cloned event.
- **Diagnostics** ([#477](https://github.com/Bimmiest/propslab/issues/477)):
  - two stanzas failing on the same `INGEST_EVAL` field both report their error;
  - the JSON double-extraction warning reads `KV_MODE` and `AUTO_KV_JSON` from the `rename` target;
  - an unknown `DEST_KEY` gets one warning and no longer invents a field;
  - `s/foo/bar` with no closing delimiter is rejected.
- **`INGEST_EVAL` parses its assignments once per run** ([#486](https://github.com/Bimmiest/propslab/issues/486)), as `EVAL-` does.
- **`mvsort` is confirmed lexicographic for numbers** ([#524](https://github.com/Bimmiest/propslab/issues/524)), as Splunk documents ("10, 9, 70, 100 are sorted lexicographically as 10, 100, 70, 9"); the fidelity table now asserts it.
- **"Every simulated directive is exercised" is measured, not searched for** ([#505](https://github.com/Bimmiest/propslab/issues/505)): the check records the directives tests actually pass to `runPipeline`, and each simulated directive needs a Splunk fixture or a spec-citing test. Twenty-two directives tested only at processor level now run end to end.
- **The Monaco editor is tested against the real editor** ([#516](https://github.com/Bimmiest/propslab/issues/516)): mount and dispose leave nothing behind, each language provider is registered once across mounts, CRLF and LF survive `onChange`, and `SplunkEditor` has its first unit test.
- **A run stops at 25,000 events** ([#479](https://github.com/Bimmiest/propslab/issues/479)), with a warning naming the first line not processed, so a `LINE_BREAKER` that breaks on every character can no longer turn a megabyte into a million events. Library callers can set their own bounds through `PipelineOptions.limits`.
- **A line whose newline falls exactly at the input cap is kept**, and a `DEST_KEY = _meta` FORMAT containing `_queue::…` no longer turns the event's queue into a list ([#478](https://github.com/Bimmiest/propslab/issues/478)).
- **The time-zone formatter cache is bounded** to 64 names, and the ReDoS heuristic flags patterns over 5,000 characters instead of scanning them ([#480](https://github.com/Bimmiest/propslab/issues/480)).
- **Per-event search time keeps an index-time sourcetype rewrite** ([#466](https://github.com/Bimmiest/propslab/issues/466)). An event rewritten by `DEST_KEY = MetaData:Sourcetype` or copied by `CLONE_SOURCETYPE` gets the new sourcetype's search-time settings; the `[source::]` stanza's `sourcetype =` is no longer applied a second time.
- **`TZ = CET` follows summer time** ([#470](https://github.com/Bimmiest/propslab/issues/470)), as do `EET`, `WET` and `MET`, instead of a fixed offset all year; a `CET` read from the event with `%Z` still means standard time.
- **A time-only `TIME_FORMAT` rolls over midnight** ([#471](https://github.com/Bimmiest/propslab/issues/471)): `23:59:59` then `00:00:01` puts the second event on the next day.
- **A loading pipeline worker is no longer terminated when every request waiting on it was superseded** ([#523](https://github.com/Bimmiest/propslab/issues/523)), which on a slow connection rebuilt a healthy worker per edit.
- **First load is held to Web Vitals budgets** ([#514](https://github.com/Bimmiest/propslab/issues/514)): a non-retried perf spec loads the production build cold and checks LCP, total blocking time and transferred bytes, and every perf spec writes its numbers to the job summary.
- **The deploy bundle is attested and verified before upload** ([#518](https://github.com/Bimmiest/propslab/issues/518)). A job holding only the signing permissions attests a manifest of `dist/`; the deploy job checks the attestation and that `dist/` is exactly that manifest.
- **A `supply-chain` workflow checks the Radix overrides and reminds when `.nvmrc` falls behind its Node line** ([#518](https://github.com/Bimmiest/propslab/issues/518)); the override check had been inspecting only one of its three packages. Node moves to 24.21.0.
- **The CIM generator is unit-tested and must reproduce the committed data file** ([#518](https://github.com/Bimmiest/propslab/issues/518)), which caught it dropping the licence header.
- **Coverage floors sit one point under the measured figures** ([#506](https://github.com/Bimmiest/propslab/issues/506)), with per-directory floors for components, hooks, monaco, store and utils, and a CI step fails when any floor falls more than 3 points behind. `main.tsx` and the worker entry points are measured rather than excluded.
- **The weekly randomised run is random** ([#513](https://github.com/Bimmiest/propslab/issues/513)): it draws a fresh property-test seed, uses it for test order too, and prints it with a replay command. Unset, every property test had run on its fixed default.
- **Tests no longer assert wall-clock time** in the wildcard matcher or the MCP server's end-to-end cancellation tests; a shared `makeEvent` helper is introduced and Playwright pins `colorScheme` ([#507](https://github.com/Bimmiest/propslab/issues/507), in part).
- **The mutation gate has a warning band (82 over a break of 78), a canary that fails if the test-name shim breaks, and a monthly report-only run with static mutants** ([#508](https://github.com/Bimmiest/propslab/issues/508)). The worker lifecycle and the store are now mutation-tested.
- **The phone-width Dictionary can be browsed with the arrow keys** ([#494](https://github.com/Bimmiest/propslab/issues/494)); Enter opens an entry, and focus returns to the list on going back instead of being lost.
- **Status badges, diff lines, JSON chips, dimmed rows, inactive Architecture boxes and the Settings switch meet the 4.5:1 contrast policy in both themes** ([#493](https://github.com/Bimmiest/propslab/issues/493)), with new axe checks for those states.
- **Accessibility follow-ups** ([#495](https://github.com/Bimmiest/propslab/issues/495)):
  - toggle buttons expose `aria-pressed`, and `aria-controls` points only at mounted panels;
  - the Fields sidebar tree is one Tab stop, navigated with the arrow keys, Home and End;
  - tooltips can be hovered, and the Regex input is named by its visible label;
  - confirmation dialogs announce their consequence text and ignore outside clicks, and error panels announce as alerts;
  - dismissing the welcome banner keeps focus in the workspace;
  - Ctrl+K no longer opens the palette over another dialog, and its "Open pipeline reference" and Scaffold commands no longer close a panel that is already open.
- **Tailwind transition utilities take effect again, reduced motion is honoured everywhere, and native controls follow the dark theme** ([#498](https://github.com/Bimmiest/propslab/issues/498)).
- **Applying a suggestion over a backslash-continued directive replaces the whole directive** ([#484](https://github.com/Bimmiest/propslab/issues/484)). Only its first line was replaced before, leaving the continuation lines behind as a corrupt props.conf.
- **The weekly production-environment check reads `main`'s rulesets as well as classic branch protection** ([#509](https://github.com/Bimmiest/propslab/issues/509), [#520](https://github.com/Bimmiest/propslab/issues/520)). Either source can meet each requirement, an empty required-checks list no longer counts as configured, and an unreadable classic protection is a warning instead of a failure. The logic is unit-tested.
- **The `docs/engine.md` examples are type-checked in the test suite** and the layered-conf example is run, and CONTRIBUTING's release section describes the process as it works ([#519](https://github.com/Bimmiest/propslab/issues/519)).
- **Dev-dependency advisories are resolved, and `main`'s workflow lint is green again.** `brace-expansion` moves to 5.0.12 and `qs` (under Stryker) to 6.16.0, clearing three high and three moderate `npm audit` findings; an unused loop variable in the post-deploy header check no longer fails `actionlint`.
- **The entry-graph and bundle-size gates parse `dist/index.html` instead of matching tags with a regex.** The regex missed upper-case tags, single-quoted or unquoted attributes and a `>` inside an attribute value, so a startup reference written that way escaped both checks (CodeQL `js/bad-tag-filter`).
- **Directive completion pops up again while a key is being typed.** A key with no `=` yet was coloured as a string, and the editor's quick suggestions are off inside strings, so completion appeared only on Ctrl+Space (a regression from [#501](https://github.com/Bimmiest/propslab/issues/501)).
- **The entry chunk statically imported the whole Monaco chunk** ([#467](https://github.com/Bimmiest/propslab/issues/467)). First load fell from 1108 kB to 232 kB gzip.
- **The windowed field tree stopped following scroll when it mounted past the threshold** ([#469](https://github.com/Bimmiest/propslab/issues/469)).
- **A crash of a superseded worker request was blamed on the newest queued request** ([#491](https://github.com/Bimmiest/propslab/issues/491)).
- **Manual-apply mode**: loading an example now runs it, Ctrl/Cmd+Enter runs, and the empty state says so ([#492](https://github.com/Bimmiest/propslab/issues/492)).
- **eval**: `trim(X, Y)` honours Y and the three trims share one default set ([#474](https://github.com/Bimmiest/propslab/issues/474)); a multivalue operand compares as any-match ([#475](https://github.com/Bimmiest/propslab/issues/475)); a NULL later argument to `split`, `substr` and `mvjoin` yields NULL ([#481](https://github.com/Bimmiest/propslab/issues/481)); non-finite math results yield NULL; deep expressions are rejected with a clear message, `1e3` parses, and `- - x` parses ([#485](https://github.com/Bimmiest/propslab/issues/485)).
- **INDEXED_EXTRACTIONS = json** strips a BOM and reports invalid JSON ([#482](https://github.com/Bimmiest/propslab/issues/482)); **KV_MODE = xml** no longer creates a field named the empty string, and both XML processors share one walker ([#483](https://github.com/Bimmiest/propslab/issues/483)); the KV_MODE and XML reader dedupe loops are linear ([#480](https://github.com/Bimmiest/propslab/issues/480), in part).
- **Completion item kinds** were wrong for Monaco 0.57 ([#499](https://github.com/Bimmiest/propslab/issues/499)); loading an example now has its own undo stop and a remount no longer pushes spurious undo entries on CRLF ([#503](https://github.com/Bimmiest/propslab/issues/503)).
- **Small UX** ([#497](https://github.com/Bimmiest/propslab/issues/497), [#511](https://github.com/Bimmiest/propslab/issues/511), in part): the header shows the platform's modifier key, Enter during IME composition no longer applies a directive, the clipboard fallback restores focus and selection, a loading line shows while the wasm loads, and the error boundary uses the status tokens.

- **A stage that fails on one event no longer drops out for the whole batch** ([#452](https://github.com/Bimmiest/propslab/issues/452)). Per-event stages are re-run per event, and only the failing events pass through unchanged ([ADR 0001](docs/adr/0001-stage-failures-degrade-to-diagnostics.md)).
- **"Did not fire" explanations are capped at 50 missed events per directive** ([#452](https://github.com/Bimmiest/propslab/issues/452)). Later misses read "Not analysed: explanation limit reached for this directive".
- **The `TIME_FORMAT` hover e2e test no longer fails when its worker loads slowly** ([#408](https://github.com/Bimmiest/propslab/issues/408)).

Entries #414–#441 are the seventh review's findings. Its questions about Splunk's own behaviour are filed as #442–#451; the Splunk 10.4.0 fixtures still pass.

- **MCP tool responses are capped in bytes, and a large one no longer crashes the server** ([#414](https://github.com/Bimmiest/propslab/issues/414)). Every tool is held to 8 MiB of UTF-8, a cut list says so in `truncationNote`, and a failed stdout write exits cleanly.
- **No-op explanations no longer slow large previews to a crawl** ([#415](https://github.com/Bimmiest/propslab/issues/415)). They use their own regex cache and a binary search: 5,000 events against 16 non-matching `EXTRACT`s take about 1 s instead of 18 s.
- **`TIMESTAMP_FIELDS` no longer replaces `_time` with the wall clock** ([#416](https://github.com/Bimmiest/propslab/issues/416)). It uses the pipeline's `now` and replaces `_time` only when a stamp was read from the fields.
- **An out-of-range `_time` from `INGEST_EVAL` or `DEST_KEY` no longer breaks the preview or the MCP server** ([#417](https://github.com/Bimmiest/propslab/issues/417)). The event keeps its previous `_time`, with a warning.
- **`INGEST_EVAL` reports each error and warning once per run, not once per event** ([#418](https://github.com/Bimmiest/propslab/issues/418)).
- **`CLONE_SOURCETYPE` no longer repeats transforms warnings once per clone** (follow-up to [#418](https://github.com/Bimmiest/propslab/issues/418)), and `STOP_PROCESSING_IF` de-duplicates with a per-run set.
- **The MCP server stops its work when the client disconnects** ([#419](https://github.com/Bimmiest/propslab/issues/419)). Workers are terminated at EOF, queued calls never start, and the server exits.
- **Typing while a worker is still loading no longer restarts its download** ([#420](https://github.com/Bimmiest/propslab/issues/420)). No watchdog runs until the worker is ready; a load timer bounds the wait.
- **An input that crashed the pipeline worker can no longer end up running on the main thread** ([#421](https://github.com/Bimmiest/propslab/issues/421)), via a sticky `crashed` flag.
- **A `CLONE_SOURCETYPE` copy is its own row in the Raw tab** ([#422](https://github.com/Bimmiest/propslab/issues/422)), and a token selection clears when a re-run changes the event's text.
- **A failed chunk or overlay no longer white-screens the app** ([#423](https://github.com/Bimmiest/propslab/issues/423)). Overlays have their own error boundaries, "Try Again" refetches a failed chunk, and a root screen offers "Copy config" and "Reload".
- **Typing and hovering no longer re-render the whole app** ([#424](https://github.com/Bimmiest/propslab/issues/424)). The pipeline runs in a leaf component, heavy views are memoised, and a hover updates only the spans it changes.
- **An empty `MATCH_LIMIT` or `DEPTH_LIMIT` no longer removes the limit** ([#425](https://github.com/Bimmiest/propslab/issues/425)); blank or non-numeric values use the default.
- **Directive names like `constructor` or `toString` are treated as unknown names** ([#426](https://github.com/Bimmiest/propslab/issues/426)) instead of matching `Object.prototype` members.
- **Automatic KV and the extract-name dialog stay fast on long input** ([#427](https://github.com/Bimmiest/propslab/issues/427)). Both are now linear (32k quoted pairs took 7.5 s).
- **The preview no longer stalls on events with long runs of whitespace** ([#427](https://github.com/Bimmiest/propslab/issues/427)); the change check uses `trimEnd()`.
- **Deeply nested XML no longer strips XML fields from the whole batch** ([#428](https://github.com/Bimmiest/propslab/issues/428)). The walkers are iterative, and a failing event no longer affects the others.
- **eval `strftime()` and the `TIME_FORMAT` preview render every specifier the parser reads; `%j` is right after DST** ([#429](https://github.com/Bimmiest/propslab/issues/429)). Parsing, formatting and linting read one token table ([ADR 0003](docs/adr/0003-one-strftime-directive-table.md)).
- **The Regex tab keeps a capture group named `__proto__`, and draws a group inside a lookahead once** ([#430](https://github.com/Bimmiest/propslab/issues/430)).
- **Apply edits the definition of a directive that takes effect** ([#431](https://github.com/Bimmiest/propslab/issues/431)), the last one, not the first.
- **Preview UI fixes** ([#432](https://github.com/Bimmiest/propslab/issues/432)). The Extractions split is restored, pinned counts are exact, vanished fields stop filtering, tinted fills render again via one `color-mix` helper, and jump-to-line expands a collapsed editor.
- **Escape works again while the pipeline reference is closed, and the panel slides** ([#433](https://github.com/Bimmiest/propslab/issues/433)). The panel unmounts when closed and animates on Radix `data-state`.
- **Screen-reader fixes** ([#434](https://github.com/Bimmiest/propslab/issues/434)). The progress bar is named, disclosures expose `aria-expanded`, and the dictionary's `aria-activedescendant` never points at a hidden entry.
- **MCP server hardening** ([#435](https://github.com/Bimmiest/propslab/issues/435)). `NODE_OPTIONS` heap flags cannot lift the sandbox limit, worker `console.log` goes to stderr, the README setup works on a fresh clone, and `simulate` hides `_queue`.
- **The time-format cache is bounded** ([#436](https://github.com/Bimmiest/propslab/issues/436)) to the 256 most recently used formats ([ADR 0004](docs/adr/0004-bounded-time-format-cache.md)); a Regex tab request that threw during load no longer blocks the queue.
- **`SOURCE_KEY = _meta` no longer shows `_queue`** ([#437](https://github.com/Bimmiest/propslab/issues/437)); `SOURCE_KEY = queue` still reads it.
- **The scaffold keeps a pretty-printed JSON or XML object as one event** ([#438](https://github.com/Bimmiest/propslab/issues/438)) by also suggesting `SHOULD_LINEMERGE = false` and a top-level `LINE_BREAKER`.
- **The scaffold's `TRUNCATE` covers the events its line breaking produces** (follow-up to [#438](https://github.com/Bimmiest/propslab/issues/438)), measured in UTF-8 bytes.
- **Web Workers run under the Content-Security-Policy** ([#439](https://github.com/Bimmiest/propslab/issues/439)). The policy is sent as a header, with `form-action 'none'`, COOP and a `Permissions-Policy`; `vite preview` serves the same headers.
- **Smaller UI fixes** ([#440](https://github.com/Bimmiest/propslab/issues/440)). No dark-theme flash, "Set TIME_PREFIX" validates its pattern, "Open the pipeline reference at this stage" works, and the palette confirms before overwriting edits.
- **The Regex tab keeps its pattern and class name across tab switches, and examples from the empty output panel count as unedited** ([#440](https://github.com/Bimmiest/propslab/issues/440)).
- **The README, Dependabot comments and workflow checkouts match the code again** ([#441](https://github.com/Bimmiest/propslab/issues/441)). Unused `ValidationPanel` and a redundant override are removed, and CI checkouts no longer persist the token.

Entries #398–#404 are the sixth review's findings. Engine tests say whether they are doc- or convention-derived, and the Splunk 10.4.0 fixtures still pass.

- **`EXTRACT` trims whitespace from the ends of extracted values** ([#411](https://github.com/Bimmiest/propslab/issues/411)), as checked on Splunk 10.4.0; a value empty after trimming creates no field, and the preview says so.
- **`EXTRACT … in <field>` can read a field an earlier `EXTRACT` produced** ([#410](https://github.com/Bimmiest/propslab/issues/410)). Extractions run once in class-name order; `KV_MODE` fields remain out of reach.
- **`BREAK_ONLY_BEFORE` breaks before any line it matches, not only a line it starts** ([#323](https://github.com/Bimmiest/propslab/issues/323)), as checked on Splunk 10.4.0; add `^` to anchor it ([ADR 0007](docs/adr/0007-line-breaking-follows-recorded-splunk-behaviour.md)).
- **eval `substr()` matches Splunk at a start of 0 and before the string** ([#397](https://github.com/Bimmiest/propslab/issues/397)): `substr("hello", 0, 3)` is `"hel"` and `substr("hello", -10, 3)` is NULL.
- **Automatic timestamp recognition reads the whole stamp, not a prefix** ([#398](https://github.com/Bimmiest/propslab/issues/398)). Comma fractions, 12-hour clocks, trailing zone names, zoneless Apache and date(1) stamps are read whole.
- **DST gaps and overlaps resolve correctly west of UTC as well as east** ([#399](https://github.com/Bimmiest/propslab/issues/399)), and `%Z` reads `GMT+05:30` whole ([ADR 0006](docs/adr/0006-time-zone-resolution.md)).
- **Re-initialising the regex engine no longer breaks cached patterns** ([#400](https://github.com/Bimmiest/propslab/issues/400)).
- **Mutation testing covers every engine file and the utils it runs on** ([#401](https://github.com/Bimmiest/propslab/issues/401)), including files directly under `src/engine/`, `strftime.ts` and `splunkRegex.ts`.
- **An oversized MCP request fails at once instead of hanging the client** ([#402](https://github.com/Bimmiest/propslab/issues/402)); its `id` is recovered from the ends of the dropped line.
- **Slow worker loads are no longer blamed on the input, and the inline fallback is visible** ([#403](https://github.com/Bimmiest/propslab/issues/403)) as "Main thread (no watchdog)".
- **Stale text about the old regex engine, worker hand-off and Monaco entry points is corrected** ([#404](https://github.com/Bimmiest/propslab/issues/404)), including the MCP `capture_offsets` description.

Entries #351–#366 are the fifth review's findings. Engine tests are doc-derived and say so, and the Splunk 10.4.0 fixtures still pass.

- **BREAK_ONLY_BEFORE_DATE recognises dates by the stanza's own timestamp settings** ([#352](https://github.com/Bimmiest/propslab/issues/352)), matching where the extractor would look.
- **Automatic recognition keeps the zone after long fractions and after a space** ([#353](https://github.com/Bimmiest/propslab/issues/353)); a zone running into a word (`Zookeeper`) is not `Z`.
- **A backslash continuation takes the next line whatever it contains** ([#354](https://github.com/Bimmiest/propslab/issues/354)), as the editor's linter already did.
- **Yearless timestamps take the most recent year, from UTC** ([#356](https://github.com/Bimmiest/propslab/issues/356); [ADR 0005](docs/adr/0005-yearless-timestamps-take-the-most-recent-year.md)). `%b`/`%B` and `%a`/`%A` accept full and abbreviated names.
- **Hitting the JSON depth limit no longer drops the rest of the event** ([#357](https://github.com/Bimmiest/propslab/issues/357)); only the part past the limit is skipped.
- **PCRE syntax that JavaScript reads differently is translated or refused, never passed through** ([#355](https://github.com/Bimmiest/propslab/issues/355)). `\A`, `\z`, `\h`, `\R`, `\Q…\E`, POSIX classes, flag groups and comments are translated; anything else is refused with a reason.
- **Eval reads strings as numbers one way, in decimal** ([#358](https://github.com/Bimmiest/propslab/issues/358)). `substr()` with a negative length returns `""`, and assigning a comparison reports "Fields cannot be assigned a boolean result".
- **`DEST_KEY = _meta` keeps every match and every value** ([#359](https://github.com/Bimmiest/propslab/issues/359)), as multivalue indexed fields.
- **Three smaller regex and FORMAT slips** ([#365](https://github.com/Bimmiest/propslab/issues/365)): an empty-prefix "agreement" in the no-op explainer, one-pass `$N`/`${name}` substitution, and a false ReDoS match on `\d+d+`.
- **The MCP `simulate` response is bounded however many events the sample breaks into** ([#351](https://github.com/Bimmiest/propslab/issues/351)). The worker shapes the response, capped at 2M characters, with a `truncationNote`.
- **MCP `validate` checks every stanza's regexes, and says nothing about text you never sent** ([#360](https://github.com/Bimmiest/propslab/issues/360)); an unclosed group is a syntax error, not a ReDoS risk.
- **Deploy runs that can never deploy no longer displace ones that will** ([#361](https://github.com/Bimmiest/propslab/issues/361)); they get their own concurrency group.
- **Autocomplete lists each directive once** ([#362](https://github.com/Bimmiest/propslab/issues/362)), and the completion and folding providers have tests.
- **Ctrl/Cmd+K opens the command palette from inside an editor** ([#363](https://github.com/Bimmiest/propslab/issues/363)), and the three editors have distinct accessible names.
- **The worker watchdog times a run, not a queue** ([#364](https://github.com/Bimmiest/propslab/issues/364)). A request's budget starts when the worker reaches it, and a slow-loading replacement now receives its input.
- **The Pipeline tab no longer stalls on large inputs** ([#366](https://github.com/Bimmiest/propslab/issues/366)); deduplication uses Sets and details render 100 rows at a time.

Entries #341 and #343–#349 are the rest of the fourth review's findings. Engine tests are doc-derived and say so, and the Splunk 10.4.0 fixtures still pass.

- **Eval comparisons with a missing field give NULL, not a comparison against `""`** ([#343](https://github.com/Bimmiest/propslab/issues/343)).
  - **The bug.** `missing!="a"` was true, so a `level!="INFO"` guard dropped every event without `level`.
  - **The fix.** These now return NULL for a NULL operand:
    - the comparison operators, `LIKE`, and `IN` / `NOT IN` / `in()`;
    - `like()`, `match()` and `cidrmatch()`.
  - **How NULL is treated.** False in `if()`, `case()` and STOP_PROCESSING_IF, three-valued in NOT/AND/OR/XOR, and an EVAL that yields NULL writes no field.
- **A `]` straight after `[` or `[^` in a regex is a literal, as in PCRE** ([#341](https://github.com/Bimmiest/propslab/issues/341)), found by the #340 property tests.
- _*XML_IE_* wildcard lists are matched as globs in linear time_* ([#344](https://github.com/Bimmiest/propslab/issues/344)) instead of backtracking regexes.
- **INGEST_EVAL rewrites now show in the trace** ([#346](https://github.com/Bimmiest/propslab/issues/346); [ADR 0010](docs/adr/0010-engine-decisions-are-structured-data-on-the-event.md)).
  - A `_raw=` rewrite records before, after and the fields it destroyed, like `DEST_KEY = _raw`.
  - Metadata assignments show old → new.
  - A matched stanza that extracts nothing no longer prints an empty field list.
- **UI fixes** ([#347](https://github.com/Bimmiest/propslab/issues/347)).
  - **Last-run inputs.** Effective config and the Timestamp tab show the inputs of the last run, not unrun edits.
  - **Toggle labels.** Fields and metadata toggles keep a fixed name and use `aria-expanded`.
  - **Regex tab while re-matching.** Cards come from the current events, reusing finished results.
- **Each MCP stdio message is capped at 8 MiB before it is parsed** ([#349](https://github.com/Bimmiest/propslab/issues/349)).
  - **Before.** The whole message was buffered and parsed first; one line over 10 MB could close the transport.
  - **Now.** An oversize line is dropped as it streams and answered with a JSON-RPC error.
- **End-to-end tests check that both match workers and the TIME_FORMAT hover actually load** ([#348](https://github.com/Bimmiest/propslab/issues/348)).

Entries #337–#341 came from a fourth review, which targeted the causes of earlier regressions: one worker lifecycle module (#339) and property tests for eval and PCRE translation (#340).

- **`NOT IN` works in any casing again** ([#337](https://github.com/Bimmiest/propslab/issues/337)), fixing a regression from #332.
- **The Regex tab's "Add to props.conf" waits for a successful test and rejects unreadable class names** ([#338](https://github.com/Bimmiest/propslab/issues/338)), following the Create EXTRACT dialog's rule from #329.
- **A worker that throws while loading counts as a load failure everywhere, and the worker lifecycle exists once** ([#339](https://github.com/Bimmiest/propslab/issues/339)). Before, the first worker's load failure was misread as:
  - the pipeline's mount request having "crashed repeatedly";
  - a matcher timeout;
  - a hover fault, rebuilding the worker on every hover.

  Each worker now posts a ready signal, and `createManagedWorker` owns the lifecycle; see the Workers section of [docs/architecture.md](docs/architecture.md).

- **`"x" . .5` parses** ([#340](https://github.com/Bimmiest/propslab/issues/340)).

Entries #326–#335 came from a third review, which also went back over #324's fixes. Engine tests are doc-derived and say so, and the Splunk 10.4.0 fixtures still pass.

- **An input that crashes a worker is never run on the main thread** ([#326](https://github.com/Bimmiest/propslab/issues/326)), fixing a regression from #309; only load failures count toward the cap.
- **`INGEST_EVAL` can set index, host, source and sourcetype, and `:=` is an assignment** ([#327](https://github.com/Bimmiest/propslab/issues/327)). Metadata is rewritten as `DEST_KEY = MetaData:*` does.
- **The Timestamp and Effective config tabs agree with the pipeline** ([#328](https://github.com/Bimmiest/propslab/issues/328); [ADR 0010](docs/adr/0010-engine-decisions-are-structured-data-on-the-event.md)).
  - The Timestamp tab probes the text the extractor read (`timestampText`), not the final `_raw`.
  - An empty `TIME_PREFIX` is unset on both sides.
  - Both follow a sourcetype assigned by a `[source::]` or `[host::]` stanza.
- **The Create EXTRACT dialog enables Add only after the pattern has compiled and its capture has settled** ([#329](https://github.com/Bimmiest/propslab/issues/329)); stale Regex tab results show as "updating…".
- **An input-time sourcetype assignment no longer marks every event "Metadata Modified"** ([#330](https://github.com/Bimmiest/propslab/issues/330)), and clones get their own re-match warning ([ADR 0002](docs/adr/0002-input-time-sourcetype-and-rename.md)).
- **Line breaker fixes** ([#331](https://github.com/Bimmiest/propslab/issues/331)). An event's end line is its last character's, and `BREAK_ONLY_BEFORE_DATE` reads a `MAX_TIMESTAMP_LOOKAHEAD` of `0` or `-1` as no limit.
- **Eval supports `in()`, and fields named `like`, `xor`, `and`, `or` or `in` parse again** ([#332](https://github.com/Bimmiest/propslab/issues/332)).
- **Hovering a TIME_FORMAT can no longer freeze the tab** ([#334](https://github.com/Bimmiest/propslab/issues/334)). The sample runs in a worker behind a 1 s watchdog, so no user regex runs on the main thread.
- **Smaller fixes** ([#335](https://github.com/Bimmiest/propslab/issues/335)).
  - Clicking Run within the debounce no longer leaves a stale "unapplied changes" flag.
  - Regex reference rows stay table rows, with a real button.
  - The Fields and Raw toggles say what they toggle and carry `aria-expanded`.
  - The preview search filters 200 ms after typing stops.
  - Shared constants live in `hooks/workerLifecycle.ts`.
  - The MCP server rejects conf input over 2M characters and calls beyond a full queue.
  - The architecture doc lists the settings kept in localStorage.

Entries #309–#322 came from a second review. The engine tests are doc-derived and say so, and all Splunk 10.4.0 fixtures still pass. `BREAK_ONLY_BEFORE` anchoring ([#323](https://github.com/Bimmiest/propslab/issues/323)) was left for real Splunk output to settle.

- **A worker whose script fails to load is no longer recreated forever** ([#309](https://github.com/Bimmiest/propslab/issues/309)). After two load failures processing runs on the main thread; a mid-run crash restarts and replays once.
- **Assigning `sourcetype =` in a `[source::]` or `[host::]` stanza no longer triggers a `DEST_KEY` rewrite warning** ([#310](https://github.com/Bimmiest/propslab/issues/310)) or a per-event re-match ([ADR 0002](docs/adr/0002-input-time-sourcetype-and-rename.md)).
- **A `LINE_BREAKER` written in PCRE, such as `(?i)([\r\n]+)date`, is used as written** ([#311](https://github.com/Bimmiest/propslab/issues/311)); its groups are counted on the translated pattern.
- **Eval rejects characters it does not recognise, so `.5 * 2` is 1, not 10** ([#312](https://github.com/Bimmiest/propslab/issues/312)). `LIKE` and `XOR` are supported and `NOT NOT x` parses.
- **The Timestamp tab no longer highlights a timestamp the pipeline does not read** ([#313](https://github.com/Bimmiest/propslab/issues/313)); both share one matching function.
- **The Regex tab shows results as pending until matching catches up with the pattern** ([#315](https://github.com/Bimmiest/propslab/issues/315)).
- **Editing the metadata no longer marks every event "Metadata Modified", and typing no longer triggers heavy recomputation** ([#316](https://github.com/Bimmiest/propslab/issues/316)).
  - `ProcessingResult.inputMetadata` is the baseline each event is compared against.
  - The Timestamp tab uses the config of the run beside it.
  - Fields aggregates once per result, and its child counts are no longer O(n²).
- **A merged event's line range covers the blank lines and CRLF breaks it spans** ([#317](https://github.com/Bimmiest/propslab/issues/317); [ADR 0009](docs/adr/0009-truncate-caps-line-breaker-segments.md)).
- **Stanzas tied on kind, `priority` and specificity resolve in ASCII order** ([#318](https://github.com/Bimmiest/propslab/issues/318)), not file order.
- **`propslab-mcp` runs as a command and reports its package.json version** ([#319](https://github.com/Bimmiest/propslab/issues/319)), with an end-to-end SDK client test.
- **Accessibility** ([#320](https://github.com/Bimmiest/propslab/issues/320)).
  - Regex reference rows work from the keyboard.
  - Reference disclosures report `aria-expanded`.
  - The sorted Fields column reports `aria-sort`.
  - Phase filters report `aria-pressed`.
- **Out-of-date docs** ([#321](https://github.com/Bimmiest/propslab/issues/321)).
  - README: the Playwright pin, deploy trigger and tab list.
  - CONTRIBUTING: the MCP server install lint needs, and all three CI jobs.
  - SECURITY.md: covers the MCP server.
  - The command palette: gains the Effective config tab.
- **Smaller issues** ([#322](https://github.com/Bimmiest/propslab/issues/322)).
  - Timers and an interrupted column-resize drag are cleaned up on unmount.
  - A crash in timestamp matching shows its message instead of "timed out".
  - ESLint checks `scripts/` and treats the MCP server as Node code.
  - The structured-format `SHOULD_LINEMERGE` default lives only in the line breaker ([ADR 0008](docs/adr/0008-structured-formats-default-line-merging-off.md)).

Entries #280–#300, and follow-ups #303 and #304, came from one review of the whole project. Engine assertions are doc-derived and say so; all 92 Splunk 10.4.0 fixtures still pass.

- **A valid attribute in the wrong conf file gets one warning naming the right file** ([#278](https://github.com/Bimmiest/propslab/issues/278)), e.g. `STOP_PROCESSING_IF belongs in transforms.conf; in props.conf it has no effect.`
- **Smaller engine gaps** ([#303](https://github.com/Bimmiest/propslab/issues/303)). `\\` in a stanza pattern is one backslash, `like()` with a run of `%` works, and index-time `REPEAT_MATCH` with named groups collects every match.
- **A cancelled MCP request frees its worker slot** ([#304](https://github.com/Bimmiest/propslab/issues/304)), whether queued, running, or cut off by a disconnect.
- **The inline-fallback pipeline tests stopped timing the engine's first load.**
- **`KV_MODE = xml` extracted nothing in the app** ([#280](https://github.com/Bimmiest/propslab/issues/280)). XML is read by a reader inside the engine, and the engine and workers are type-checked without DOM globals.
- **`DEST_KEY = _MetaData:Index` takes the bare index name** ([#281](https://github.com/Bimmiest/propslab/issues/281)); the lint now warns about an `index::` prefix instead of requiring it.
- **`CLONE_SOURCETYPE` copies get their new sourcetype's `SEDCMD` and `TRANSFORMS`** ([#282](https://github.com/Bimmiest/propslab/issues/282)).
- **Line breaking** ([#283](https://github.com/Bimmiest/propslab/issues/283), [#287](https://github.com/Bimmiest/propslab/issues/287)). Zero-width breaks, lookbehind and mid-window dates work; `TRUNCATE` caps each segment ([ADR 0009](docs/adr/0009-truncate-caps-line-breaker-segments.md)).
- **Stanza patterns honour `|` and `( )`** ([#284](https://github.com/Bimmiest/propslab/issues/284)).
- **Regex transforms** ([#285](https://github.com/Bimmiest/propslab/issues/285), [#288](https://github.com/Bimmiest/propslab/issues/288)). Index-time REGEX runs once without `REPEAT_MATCH`, `MV_ADD` and `CLEAN_KEYS` apply consistently, and `REPORT` has no default `FORMAT`.
- **Timestamp settings that failed silently** ([#286](https://github.com/Bimmiest/propslab/issues/286)): `MAX_DIFF_SECS_AGO`/`HENCE` accept the majority format, a lookahead of `0` or `-1` means no limit, and an invalid `TIME_PREFIX` is reported.
- **Spurious "not valid JSON" warnings** ([#289](https://github.com/Bimmiest/propslab/issues/289)) for events such as `[INFO] started`.
- **PCRE translation** ([#290](https://github.com/Bimmiest/propslab/issues/290)). One class- and escape-aware scan applies `(?x)`, scopes a mid-pattern `(?i)`, and reports what it cannot translate.
- **Eval** ([#291](https://github.com/Bimmiest/propslab/issues/291)). `cidrmatch()` matches IPv4 and IPv6, and an uncompilable pattern in `replace()`, `match()` or `mvfind()` warns once.
- **The pipeline reference overclaimed** ([#292](https://github.com/Bimmiest/propslab/issues/292)), and `docs/architecture.md` listed a store field that does not exist.
- **The fidelity suite no longer depends on the wall clock** ([#293](https://github.com/Bimmiest/propslab/issues/293)). `PipelineOptions.now` fixes the clock for every stage.
- **Stale results and stale markers in the app** ([#294](https://github.com/Bimmiest/propslab/issues/294), [#295](https://github.com/Bimmiest/propslab/issues/295)). Late worker answers no longer overwrite cleared requests, lint markers refresh on load, and a failed run says so.
- **Trusted hover Markdown carried the user's text** ([#296](https://github.com/Bimmiest/propslab/issues/296)). Document text is escaped in every hover, and trust is narrowed to the dictionary command.
- **The TIME_FORMAT hover ran `TIME_PREFIX` unguarded on the main thread** ([#297](https://github.com/Bimmiest/propslab/issues/297)); it now uses the ReDoS guard, with a 4 KB sample cap.
- **Accessibility** ([#300](https://github.com/Bimmiest/propslab/issues/300)). A global `:focus-visible` outline, keyboard raw-text selection, keyboard-operable tree rows and resize handles, and a corrected `MultiSelect` (jsx-a11y lint: #302).

---

## 1.2.0 — 2026-09-19

### Fixed

- **`TZ_ALIAS` is simulated, and the `ignored` roster is empty** ([#227](https://github.com/Bimmiest/propslab/issues/227)). An event's zone abbreviation can be remapped to an offset, abbreviation or IANA name, and `TZ = GMT-5` resolves to UTC-5 ([ADR 0006](docs/adr/0006-time-zone-resolution.md)).
- **A scheduled check that every `ignored` roster entry names an open issue** ([.github/workflows/roster.yml](https://github.com/Bimmiest/propslab-engine/blob/main/.github/workflows/roster.yml)). It runs weekly, outside the hermetic `npm test`, and fails on a closed issue or a PR link.
- **The `dompurify` override is raised past GHSA-55q2-fjhq-7xh7** to `^3.4.13` (introduced in [#18](https://github.com/Bimmiest/propslab/issues/18)); `npm audit` now reports zero vulnerabilities.

### Changed

- **`@types/node` follows `.nvmrc` in both trees, and Dependabot stops proposing its majors** ([#243](https://github.com/Bimmiest/propslab/pull/243), [#265](https://github.com/Bimmiest/propslab/pull/265)). Both trees are back on the Node 24 types; the pin moves together with `.nvmrc`.
- **Lockstep peers are grouped for major updates** ([#260](https://github.com/Bimmiest/propslab/pull/260), #215, #217). vitest with `@vitest/coverage-v8`, and vite with `@vitejs/plugin-react`, now arrive as one installable PR.
- **The fixture capture script and its guide are removed; the committed fixtures stay.** CONTRIBUTING makes "assert against the documentation and say so" the rule, and the fixtures README records their provenance.
- **The Azure deploy action is excluded from Dependabot** ([#219](https://github.com/Bimmiest/propslab/pull/219)). Dependabot resolves `v1` to a frozen 2021 tag rather than the maintained branch the workflow pins.
- **Node moves from 22 to 24, the Active LTS line.** `.nvmrc`, both `engines` floors and the MCP server's build target move; the MCP server's V8 regex fallback flags still work on 24.
  - Re-check those experimental V8 flags on every Node major.
  - Node 26 is deferred until it is LTS; its `localStorage` global collides with jsdom in 14 tests.
- **Vite 7 → 8 and `@vitejs/plugin-react` 5 → 6, together** ([#215](https://github.com/Bimmiest/propslab/pull/215), [#217](https://github.com/Bimmiest/propslab/pull/217)). The Monaco split moves to Rolldown's `codeSplitting.groups`, and the app chunk shrinks from 647 to 469 kB.
- **`@types/diff` is removed** ([#216](https://github.com/Bimmiest/propslab/pull/216)); `diff` ships its own types.
- **The docs are restructured by audience.** Engine-library material moves to [docs/engine.md](https://github.com/Bimmiest/propslab-engine/blob/main/docs/api.md), internals to [docs/architecture.md](docs/architecture.md), and recipes to CONTRIBUTING; the fidelity sections are merged.

---

## 1.1.0 — 2026-08-01

### Fixed

- **`priority` was inverted, and could override precedence it cannot touch** ([#198](https://github.com/Bimmiest/propslab/issues/198)). Found by reading `props.conf.spec` after #186.
  - **Defaults.** Literal stanzas default to 100 and pattern stanzas to 0, whatever their kind.
  - **Scope.** `priority` orders stanzas within a kind, never across kinds.
  - Both rules are doc-derived; the README records the caveats.
- **Deploys were authenticating the wrong way.** The OIDC token step, permission and input are removed; the deployment token is the credential.
- **The deploy action was pinned to a 2021 build.** It is now pinned to the maintained `v1` branch head.

### Changed

- **The project is now called Propslab** (formerly "Splunk Toolkit"). The `localStorage` prefix is now `propslab:`; old keys are still read, so settings carry over.
- **The project's independence from Splunk is stated** in the README and the pipeline reference footer.

### Added

- **A `NOTICE` file** attributing the CIM data and the fidelity fixtures.

### Fixed

- **The stanza-level directives `disabled`, `priority`, `sourcetype` and `rename` are honoured** (#186). See [ADR 0002](docs/adr/0002-input-time-sourcetype-and-rename.md) for `sourcetype` and `rename`.
  - **`disabled`** removes a stanza from resolution; a later `disabled = 0` re-enables it.
  - **`priority`** orders stanzas, with Splunk's documented defaults when undeclared.
  - **`sourcetype`** in a `[source::…]` or `[host::…]` stanza assigns the sourcetype at input, and matching re-runs against it.
  - **`rename`** applies at search time only, taking search-time config from the target alone; both rewrites are reported.

### Changed

- **All four are reclassified from `ignored` to `simulated`**, 32 → 36; the README notes they are doc-derived.

---

## 1.0.0 — 2026-08-01

The first released version, with its support boundary stated plainly.

### What is guaranteed

- **32 directives are simulated** and asserted by tests; the classification is in [`src/engine/directiveSupport.ts`](https://github.com/Bimmiest/propslab-engine/blob/main/src/directiveSupport.ts).
- **The fidelity corpus carries no known mismatch.** All 73 cases assert against output captured from **Splunk 10.4.0** (build `f798d4d49089`).
- **Everything outside the boundary says so where you are looking**: diagnostic, hover, autocomplete marker and dictionary callout.
- **977 tests**, with coverage floored in CI (65% overall; 88% statements and 96% functions for `src/engine/**`).

### The support boundary

- **25 directives are `documented`**: outside the simulation for a lasting reason (lookups, forwarder and input settings, match limits).
- **22 directives are `ignored`**, each naming its tracking issue: #85, #87, #183, #184, #185, #186, #190.
- **`INDEXED_EXTRACTIONS`** simulates every format, but the delimited-format overrides are ignored (#184).
- **Known divergences** are listed in the README.
- **Layered conf parsing (`default/` + `local/`) is engine API only**; UI support is #86 ([ADR 0012](docs/adr/0012-layered-conf-input.md)).

### Verifying a claim

Every fidelity case is reproducible:

```bash
npx vitest run src/engine/__tests__/splunkFidelity.test.ts -t "<case-id>"
```

At the time, re-capturing against another Splunk version was a documented manual step; that guide has since been removed (see 1.2.0).

---

## Pre-1.0 — 2026-08-01

### Added

- **A real version, shown in the status bar** (#156). It comes from `package.json` through a build-time define.
- **The editor flags two silent config mistakes.** A transforms setting inert in its stanza's phase (#177), and a value that is not the directive's documented type (#179), checked conservatively.
- **`MUST_NOT_BREAK_BEFORE`, `MUST_NOT_BREAK_AFTER` and `LINE_BREAKER_LOOKBEHIND` are in the registry** (#176). The first two were `ignored` and tracked in #190; `LINE_BREAKER_LOOKBEHIND` is `documented`.
- **Test coverage is measured and floored in CI** (#155), with a higher floor for the engine than for the app.
- **`CONTRIBUTING.md` and `SECURITY.md`** (#157).
- **The simulator declares what it simulates** (#153). Every directive is `simulated`, `documented` or `ignored`, and a non-simulated one is flagged in the editor, hover, autocomplete and dictionary.
- **Tests stop the declared boundary drifting from the code.** Every key must be classified with a reason or issue, and every `simulated` key must appear in a test.
- **Issues filed for the gaps the classification exposed**: #183, #184, #185 and #186.
- **An activity rail and a browsable dictionary of every directive**, built from the same registries as autocomplete and hover; on mobile it is a fifth tab.
- **Stanza header descriptions and the pipeline stage list are shared data** (`stanzaRegistry.ts`, `pipelineStages.ts`), with a test that they agree.
- **Three routes into the dictionary**: a hover link, `Ctrl/Cmd+K` → "Dictionary: KEY", and the pipeline reference's directive chips.

### Changed

- **The dictionary's detail pane is a two-column reference.**
- **The dictionary list can be dragged much narrower**, with badges hidden below 260px.
- **Directive hovers wait 800ms** instead of Monaco's 300ms.

### Fixed

- **`INDEXED_EXTRACTIONS = JSON` extracted nothing because line merging glued records together** (#164). `SHOULD_LINEMERGE` now defaults to false under `INDEXED_EXTRACTIONS`, clearing the last fidelity mismatch ([ADR 0008](docs/adr/0008-structured-formats-default-line-merging-off.md)).
- **`TZ` resolves IANA zone names instead of treating them as UTC** (#159), via `Intl.DateTimeFormat`, including DST edges ([ADR 0006](docs/adr/0006-time-zone-resolution.md)).
- **Automatic KV no longer truncates values containing `=`** (#170).
- **A repeated key in auto-KV keeps the first value** (#169), as the Splunk 10.4.0 capture shows.
- **Auto-KV no longer extracts purely numeric field names** (#166).
- **`case()` fires its `true()` fallback branch** (#165).
- **The eval dot operator propagates null for a missing field** (#168).
- **`TRUNCATE` marks the events it cuts** with `meta = truncated` (#167).
- **`SEDCMD` transliteration (`y///`) is implemented** (#160); sets of differing length are rejected with a diagnostic.
- **A `LINE_BREAKER` with no capturing group falls back to breaking on newlines, with a warning** (#172; [ADR 0007](docs/adr/0007-line-breaking-follows-recorded-splunk-behaviour.md)).
- **`MUST_BREAK_AFTER` as the only rule breaks every line** (#161; [ADR 0007](docs/adr/0007-line-breaking-follows-recorded-splunk-behaviour.md)).
- **`MAX_EVENTS` counts continuation lines**, so `MAX_EVENTS = 3` gives four-line events (#162).
- **An event with no parseable timestamp inherits the previous event's `_time`** (#163), and the trace says so.
- **`$0` in a field-pairs `FORMAT` creates no field** (#175).
- **`MV_ADD` is honoured in the search-time `FORMAT`-pairs path** (#174).
- **The fidelity suite runs under jsdom**, so `KV_MODE = xml` is actually exercised (#171).
- **`KV_MODE = xml` names fields by their dotted path from the root** (#171), e.g. `event.user`.
- **`KV_MODE = xml` has test coverage** in `kvModeXml.test.ts`.
- **Tinted badges render their fill**, using `color-mix`.
- **`DELIMS`, `FIELDS`, `MV_ADD`, `CLEAN_KEYS` and `KEEP_EMPTY_VALS` apply at search time only**, with a warning for `DELIMS` via `TRANSFORMS-`.
- **`CLEAN_KEYS` is implemented** (#173), pinned by the `report-delims-field-and-value` capture.
- **The editor's hover, autocomplete, folding, find and multi-cursor work** again after importing `editor.all`.
- **Resizable panels' `minSize` values are percentages**, not pixels.

---

## Pre-1.0 — 2026-07-30

### Fixed

- **`getDirectiveValue` returns the last definition of a key in a stanza, not the first**, matching `mergeDirectives` (relevant to layered confs, #115).
- **CIM model definitions are regenerated from Splunk's CIM 8.5.0 add-on** (#37). Hand-written field lists are replaced by ones derived from the model JSON, with a `CIM_VERSION` export and no enrichment fields.
- **`Endpoint` is five datasets, each with its own tag pair and fields**, instead of one with a non-existent `tag=endpoint` constraint.

### Added

- **`props.conf`/`transforms.conf` can be parsed as ordered layers** (#115). `default/` and `local/` merge per attribute, and every directive and diagnostic keeps its layer ([ADR 0012](docs/adr/0012-layered-conf-input.md)).
- **`scripts/generate-cim-models.js`** regenerates the CIM data from an extracted add-on.
- **Eleven more CIM datasets** (27 in total); models with no key fields score `n/a` instead of 100%.

---

## Pre-1.0 — 2026-07-28

### Added

- **Index-time rewrites of `_raw` report the fields they devalued or destroyed.** `SEDCMD` and `DEST_KEY = _raw` steps fill `fieldsModified` and `fieldsRemoved`, shown as chips in the Transforms tab and a `masked` badge in Fields ([ADR 0011](docs/adr/0011-raw-rewrites-attributed-by-replay.md)).

### Fixed

- **`SEDCMD` trace snapshots show the region that changed**, with 80 characters of context and `…` elision, instead of a fixed 200-character prefix.
- **A `DEST_KEY = _raw` transform records before and after text** and field attribution, like `SEDCMD`.

---

## Pre-1.0 — 2026-07-04

### Fixed

- **`TIME_FORMAT` is anchored right after `TIME_PREFIX`** instead of matching anywhere in the lookahead window.
- **Duplicate stanzas and repeated transform keys resolve last-wins**, as in Splunk.
- **Index-time `FORMAT` follows transforms.conf.spec**: `_KEY_<n>`/`_VAL_<n>` groups, a default `<stanza>::$1`, and `$0` as the prior `DEST_KEY` value.
- **`TRUNCATE` applies per line, before merging, and cuts on a UTF-8 boundary** ([ADR 0009](docs/adr/0009-truncate-caps-line-breaker-segments.md)).
- **`KV_MODE=multi` tokenises rows by whitespace**, falling back to header offsets only when the token count differs.
- **Field names that collide with `Object.prototype` members are kept intact**, via a shared prototype-safe field writer.
- **Five TIME_FORMAT gaps are closed**: `%:z`, `%::z`, `%N`, the `%Q` family, `%s%3N`, unpadded numeric fields, the POSIX `%y` pivot, and `%%`-aware composites.

---

## Pre-1.0 — 2026-07-01

### Changed

- **The Regex tab matches in a terminatable Web Worker with a 2 s watchdog**, so a runaway pattern no longer freezes the tab.

### Fixed

- **The ReDoS heuristic catches more catastrophic patterns** (`(.*,){20}`, `a*a*`), and the Regex tab translates patterns once.

- **Automatic timestamp recognition prefers the earliest match**, then the more specific format.
- **Out-of-range timestamp fields fail to parse** instead of rolling over.
- **An unresolvable timezone warns** instead of silently becoming UTC.

- **"Create EXTRACT from selection" anchors on the occurrence you selected.**
- **"Create EXTRACT from selection" sanitises field names** into valid capture-group names and says when it did.

- **Monaco diagnostics no longer skip the line after a backslash-terminated header or garbage line.**
- **Field highlights no longer land inside the key or inside a larger number.**
- **Stanza specificity counts literal dots.**
- **`TRUNCATE` rejects malformed values** such as `0x10` or `1e3`, with a warning.
- **The scaffold's `TRUNCATE` suggestion is never below the longest event.**
- **`copyToClipboard` reports failure when the fallback copy fails.**

- **The eval parser rejects trailing tokens and lexes `expr - n` correctly.**
- **eval propagates NULL for non-numeric operands** instead of coercing to `0`.

- **KV `auto` no longer extracts fields from inside quoted values.**
- **`FORMAT` `$N` falls back like PCRE**, so `$10` with one group is group 1 then `0`.
- **`INGEST_EVAL` handles an escaped backslash before a closing quote.**
- **`DEST_KEY` routing applies an empty `FORMAT` result.**
- **`SEDCMD` unescapes the replacement like GNU sed.**
- **eval `mvzip` stops at the shorter field.**
- **eval `mvcount` returns NULL for a field with no values.**

### Added

- **eval `isbool()` and `isstr()`.**

---

## Pre-1.0 — 2026-05-31

### Added

- **Mobile layout.** Below 768px one panel shows at a time, switched by a segmented control.

### Fixed

- **The Raw Log editor uses the app's theme on first load**, via a shared `ensureSplunkMonaco` helper.
- **The first-run banner's dismiss button aligns** on narrow screens.
- **The output tab bar scrolls** instead of clipping on small screens.
- **The header collapses the "Commands" label** on narrow screens.

---

## Pre-1.0 — 2026-04-21

### Fixed

- **Collapsed editor headers match the expanded style.**
- **Azure SWA workflow: `actions/checkout` bumped to `@v4`.**
- **Azure SWA workflow: `actions/github-script` bumped to `@v7`.**
- **Azure SWA workflow: indentation normalised.**
- **Azure SWA workflow: `close_pull_request_job` removed**; PR preview environments are disabled.

---

## Pre-1.0 — 2026-04-21

### Added

- **React component smoke tests** with `@testing-library/react` and jsdom (112 tests in total).
- **`SplunkEvent.fieldOffsets`**: authoritative `[start, end]` ranges in `_raw` for each extracted field.
- **`fieldExtractor` records offsets** for EXTRACTs against `_raw`, one per multivalue occurrence.

### Fixed

- **The Extractions tab highlights regex-extracted values at the right occurrence**, using `fieldOffsets`.
- **Hard-coded hex colours are replaced with CSS tokens** in nine components.
- **A stale fieldHighlight test is updated.**

### Changed

- **`FIELD_COLORS` is defined once**, in `shared/fieldColors.ts`.
- **Monaco editor instances moved out of Zustand**, into `editorRegistry.ts`.
- **`window.monaco` is typed**, removing unsafe casts.
- **`buildContextPatterns` is memoised.**
- **The CIM compliance check is a single pass per field list.**
- **`eventBadgeCounts` is memoised** in `HighlightedTab`.
- **`normalise` is hoisted** to module scope in `PreviewPanel.tsx`.

---

## Pre-1.0 — 2026-04-20

### Added

- **A CI test gate** blocks the deploy when lint, type-check or tests fail.
- **A "Per-event pipeline" chip in the status bar** opens Settings.
- **A Phase column and filter in the Fields tab.**

### Fixed

- **`MAX_TIMESTAMP_LOOKAHEAD` defaults to `150`**, as documented.
- **The Regex tab shows only matching events again.**
- **Long diagnostic messages wrap** instead of clipping.
- **Extractions-tab fallback highlighting marks only the first hit.**

### Changed

- **The Fields sidebar drops its processor-name hover**; the badges are the single source.
- **Known limitations list the delimited `INDEXED_EXTRACTIONS` overrides** as not honoured.

---

## Pre-1.0 — 2026-04-19

### Added

- **A status bar** with worker status, timing, event and field counts, and diagnostics.
- **A command palette** (Ctrl/Cmd+K).
- **The Raw Log editor uses Monaco** in plain-text mode.
- **A pipeline reference panel** listing the 11 stages.
- **A first-run banner**, dismissed to `localStorage`.
- **A collapsible metadata strip** on Raw tab event cards.
- **A pill variant for sub-tabs.**
- **Expand/collapse for long event cards** in the Raw tab.
- **Truncated events are marked** in the trace and with a badge.
- **`SplunkEvent.fieldSourceKeys`** maps a stripped JSON field name to its original key.

### Fixed

- **Underscore-stripped JSON fields no longer steal each other's highlight**, and one-character values highlight.
- **Index-time extraction strips leading underscores** from field names, as Splunk does ([#1](https://github.com/Bimmiest/propslab/issues/1), [0a87733](https://github.com/Bimmiest/propslab/commit/0a87733ac322f7564d3dbaf29bf82d3f005d3b01)).
- **The Diff tab ignores line-ending and trailing-whitespace differences.**
- **EVAL-calculated fields take precedence over EXTRACT in field colouring**, and empty or null results are hidden.
- **A "Clear" link releases stuck pins.**
- **The preview filter bar drops its duplicate event count.**

### Changed

- **The Calc Fields sub-tab is merged into Extractions.**
- **Shared preview-tab components move to `tabs/shared/`**, removing about 350 duplicated lines.
- **Fields sidebar state moves into `HighlightedTab`.**
- **Sub-tabs are ordered Raw → Timestamp → Extractions → Diff → Regex.**
- **The favicon accent is corrected** to `#6366f1`.

---

## Pre-1.0 — 2026-04-18

### Added

- **Design system colour tokens**: zinc canvas, elevated surfaces, indigo accent.
- **Monaco themes follow the new palette**, at 14px.
- **IDE-style pane header typography.**
- **MetadataPanel is redesigned** with per-field info tooltips.
- **Radix tooltips replace `title=` attributes.**
- **A polished empty state** in the preview.
- **An empty-state overlay** in the Raw panel.
- **New icons**: terminal, shield, clipboard, info.
- **Info icons on TransformsTab section headers.**
- **Completion docs render examples as code blocks.**

### Fixed

- **Multiple spaces after `=` no longer flip boolean directives.**
- **`EXTRACT-*` splits at the right `in` keyword.**
- **Quoted `FORMAT` values (`field::"a b"`) parse.**
- **`flattenJson` guards against prototype pollution.**

### Changed

- **`pipeline.ts` uses `mergeDirectives()` output directly.**
- **`breakLines` compiles `LINE_BREAKER` once.**
- **`expandFormat` reuses one named-reference regex.**
- **`KV_MODE=json` tries up to five `{` positions** before giving up.
- **Internal dividers are softened**, and TransformsTab cards elevated.

---

## Pre-1.0 — 2026-04-17

### Fixed

- **EVAL `IN` / `NOT IN` works**, as used in Splunkbase TAs.
- **EVAL accepts a single `=` as equality.**
- **`INGEST_EVAL` splits assignments on top-level commas.**
- **`EXTRACT-*` produces multivalue fields** for repeated matches.
- **`tonumber()` rejects partial numbers.**
- **A restarted worker re-posts its in-flight request.**

### Changed

- **The stanza loop in `pipeline.ts` is a single pass.**
- **Transform stanza lookup uses a `Map`.**
