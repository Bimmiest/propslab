---
type: reference
---

# Using the app

This file describes the app for a user: the layout, the output tabs, the editor and the dictionary. [the engine's pipeline.md](https://github.com/Bimmiest/propslab-engine/blob/main/docs/pipeline.md) describes what the simulation does with the input.

## Layout

The layout has four parts:

- a header
- an activity rail that shows only icons
- the active view
- a status bar at the bottom.

The rail selects one of two top-level views:

- **Simulator**: two panels, with the inputs on the left and the output on the right. The left column holds Raw log → props.conf → transforms.conf, in a group that you can resize. The **Metadata** button in the Raw log header opens a dialog for the index, the host, the source and the sourcetype. The button shows the sourcetype. A collapsed editor becomes a bar of fixed height at the bottom, so that the resize handle can use its space. Below each editor, the footer shows the line and the column of the cursor, and the length of the selection. The column counts characters. The raw log footer also shows the column in bytes, because `TRUNCATE` counts bytes. In the raw log footer, a chip shows the format of the data, for example JSON, CSV, Syslog or CEF. The format comes from the first 200 lines. Put the pointer on the chip to see the evidence.
- **Dictionary**: a reference that you can browse, for each directive and each stanza kind ([Dictionary](#dictionary)).

The two views stay mounted. The app shows one of them with `hidden`, and does not render them conditionally. Thus, when you go to the dictionary and back, Monaco keeps its undo history, cursor and folding state. The output filters also stay as they were. An `ErrorBoundary` wraps each major panel.

Below 768px, the labelled tab strip of `MobileShell` replaces the rail. The rail shows its labels only in hover tooltips, and a touch screen cannot open a hover tooltip. On a phone, the **More** button (⋯) in the header holds settings, the pipeline reference and the theme, and **Clear All** shows only its icon. The field list of the Extractions tab opens as a drawer over the events. Below 1100px, the field list is closed at first: select **Field list** to open it.

The header and the panes follow the width of their container, not of the window. In a narrow pane, **Clear**, **Copy** and **Scaffold** show only their icons, and their names stay in the tooltip and for a screen reader. A row of tabs or a table that is wider than its pane fades out at the edge where it is cut. Scroll it sideways to see the rest.

**Keyboard:** `Ctrl/Cmd+K` opens the command palette. The palette has three groups: Actions, Navigate and Look up (for a directive). The **Load example…** action opens a second level that lists the examples, and Backspace in an empty query goes back. When you type the name of an example, it also shows in the first level. The header info button (ⓘ) opens a slide-out reference to the 11 pipeline stages.

**Context menus from the keyboard:** `Shift+F10` or the Menu key opens the context menu of the item that has the focus. The app handles these keys itself, so they also work in Safari. On a Mac keyboard, press `Shift+Fn+F10` if the top row does media functions.

**Status bar:** the status bar shows these items:

- the worker status
- the time that the pipeline took
- the event count
- the count of fields. It counts the field names in the events after the pipeline: the extracted fields, the aliases, and the default fields `host`, `source`, `sourcetype` and `index`. Hover over it, or move the focus to it, to see how the Fields tab divides them
- the error and warning counts
- a "Per-event pipeline" chip, when that setting is on
- the version. Select it to open the About dialog. The dialog shows the build and the date of its commit. It also shows the version of the engine, `propslab-engine`, and the engine commit that Propslab installs. The dialog has links to the source code and the changelog of Propslab and of the engine, and to the issue tracker. If a simulation result is not the same as the result of Splunk, use **Report a wrong simulation result**. This link opens a fidelity question in the engine repository. Use the **Copy** button to put the version and the build of Propslab and of the engine in a bug report.


## Examples

The **Examples** button in the header opens the example library, which groups the examples by the kind of data source. The empty output has the same button, and the command palette lists the examples under **Load example…**. If you edited the inputs, the app asks before an example replaces them. Each example loads a raw log, its metadata, `props.conf` and `transforms.conf`, and shows a different part of the pipeline. The data is invented: the addresses are documentation or private ranges, and the domains are `example.com`. The configurations are written from the `.spec` files.

| Example | Sourcetype | What it shows |
|---|---|---|
| Apache Access Log | `access_combined` | `EXTRACT`, a `REPORT` transform on an extracted field, `EVAL`, and aliases for the CIM Web model |
| Palo Alto Firewall | `pan:traffic` | One `REPORT` regex over a CSV-like line, `FIELDALIAS` and `EVAL` for the CIM Network Traffic model |
| Linux SSH Auth | `linux_secure` | A syslog timestamp with no year, and `EXTRACT` and `EVAL` for the CIM Authentication model |
| Windows Security (XML) | `XmlWinEventLog:Security` | `KV_MODE = xml`: each named `Data` element is a field, and `Data_Name` is multivalue |
| AWS CloudTrail (JSON) | `aws:cloudtrail` | `INDEXED_EXTRACTIONS = json`, with the timestamp from `TIMESTAMP_FIELDS` |
| Cisco ASA | `cisco:asa` | `REPORT` transforms that read the ASA message ID, for the CIM Network Traffic model |
| Java App (Multi-line) | `java:app` | A `LINE_BREAKER` with a lookahead, so that a stack trace stays with its event |
| CSV Export | `vpn:sessions:csv` | `INDEXED_EXTRACTIONS = csv` for a file with no header row, with the columns named by `FIELD_NAMES` |
| FortiGate Traffic | `fgt_traffic` | `KV_MODE = auto` for `key=value` pairs, with aliases for the CIM Network Traffic model |

The examples are dated October 2026. Until 2032 they are inside the default `MAX_DAYS_AGO` of 2000 days, so they load with no warning.
## Output tabs

**Top-level tabs:** Preview, Schemas, Fields, Pipeline, Effective config, Architecture.

**Preview sub-tabs**, in this order: Raw → Timestamp → Extractions → Diff → Regex.

| Sub-tab | Shows |
|---|---|
| Raw | The events after line breaking and event breaking, with line numbers and timestamp regions. A truncated event has a `Truncated` badge. A copy that `CLONE_SOURCETYPE` makes has a `Cloned from <sourcetype>` badge. You can expand and collapse a long event. |
| Timestamp | For each event: the prefix that matched, the text that the timestamp came from, and the parsed `_time`. When props.conf sets no `TIME_FORMAT`, the tab shows what automatic recognition did (refer to **Timestamp tab** below). |
| Extractions | The field extractions, inline in `_raw`. Each extraction has a class: auto (KV_MODE / INDEXED_EXTRACTIONS), manual (EXTRACT / REPORT / TRANSFORMS / SEDCMD) or calc (EVAL). The filter pills are `Auto / Manual / Calculated / All`. The **Field list** button opens and closes a sidebar with the heading **Field list**. The sidebar counts the fields that were extracted, as **N extracted**. It has search, hover-focus and pin-to-filter. |
| Diff | A character-level unified diff of the original raw data and the processed `_raw`. |
| Regex | An interactive regex tester for the event text. It shows only the matches. When you enter no pattern, it shows an empty-state prompt. `Add to props.conf` upserts the `EXTRACT-` line that you built into the sourcetype stanza of the event. If the event has no sourcetype, the button writes a placeholder stanza *and* points the metadata to it. The event cannot match a stanza without this change, and such a stanza is a scaffold that does nothing. The panel says this before you click. |

**Pages of events.** The Preview sub-tabs show the events in pages of 5, 10, 25 or 50. The pager below the events has buttons for the first, the previous, the next and the last page. To go to a page, type its number in the **Page** box and press Enter. A screen reader announces the page that you go to. When you pin a field in the Extractions view, the pager shows only the events that have the field, and the summary names the field: for example, "Showing events 1-50 of 340 with src_ip". When you pin or unpin a field, the pager goes to the first page.

**Field highlights.** A highlight uses the authoritative byte offsets that the extraction recorded, when they exist. These offsets exist for positional EXTRACT captures against `_raw`. For EVAL-computed, aliased, JSON-flattened and KV-mode fields, the highlight uses a context-aware match instead: `"key":"value"`, `key="value"`, `key: value` or `key=value`. A value of one character gets a highlight only when the context-aware match succeeds. Without this rule, a plain substring search for `"0"` highlights the whole event.

**Timestamp tab.** When props.conf sets no `TIME_FORMAT`, Splunk finds the timestamp with automatic recognition. The tab then shows the format that automatic recognition found for most events, and how many events it read and did not read. When the events use more than one format, the tab lists the other formats with their counts, and each event of another format shows its format. In each event that it read, the tab underlines the text of the timestamp and shows the `_time`. An event that it did not read has no underline and has a marked edge. Its label gives the reason, and says if the `_time` came from the previous event or from the time of indexing. **Write this as TIME_FORMAT** adds the format of most events to the stanza of the sourcetype of the run, with the `TIME_PREFIX` and `MAX_TIMESTAMP_LOOKAHEAD` that the Scaffold calculates. When props.conf sets `TIME_PREFIX`, the button adds only `TIME_FORMAT`. When no event has a timestamp, the button is not shown. The legend shows only the marks that are in the events.

**Fields tab.** This tab lists each extracted field, with its phase (index-time or search-time) and the processors that made it. It also lists the default fields `host`, `source`, `sourcetype` and `index` that have a value in the metadata, with the label **default**. These come from the metadata of each event after the pipeline. An extracted field with the same name replaces the metadata value in that event. After a `rename`, the `sourcetype` row shows the new name, as a search in Splunk does. The count above the table gives the split: for example, **33 fields (4 default, 7 index-time, 22 search-time)**. A field that an index-time step and a search-time step made counts as index-time, and a kind with no field is not shown. An alias is not a row, because the **Aliases** column lists it. It has a row only when something else also sets the field, for example an `EVAL`, or when its source has no row. Thus the count in the status bar can be larger. When a search or a filter leaves fewer rows, the count says **5 of 33 fields**. The filter pill is `All / Index-time / Search-time`.

**Names of the field controls.** The **Fields** tab is a top-level tab. **Filter by field** is the menu beside the event search in the Preview tabs. **Field list** is the button in the Extractions tab that opens and closes the sidebar, and it is the heading of that sidebar.

**Field menu.** Right-click a field in the Fields tab, in the Field list of the Extractions tab or in the event text to open its menu. From the keyboard, move to a row with the arrow keys and press `Shift+F10` or the Menu key. The menu is the same in each place. It has these items:

- copy the field name, the value or the sample values
- pin the field, in the Extractions view
- **Create FIELDALIAS…**, which adds `FIELDALIAS-<alias> = <field> AS <alias>` to the stanza of the sourcetype
- **Jump to config**, which moves the props.conf cursor to the directive that made the field. This item is not available when no line in props.conf made the field, for example a default field or `KV_MODE = auto`.

**Field values from the keyboard.** In the Extractions view, press Tab to move to the first highlighted value of an event. The Left and Right arrow keys move to the other values of the event, and Home and End move to the first and the last value. Enter or Space pins the field. `Shift+F10` or the Menu key opens the field menu for that value. Press Tab again to go to the next event.

**Event menu.** Right-click an event in the Raw or Extractions view to open its menu. It copies the event, its fields as JSON, or its metadata as `index=… host=… source=… sourcetype=…`. For each props.conf stanza that applies to the event, a **Jump to [stanza]** item moves the props.conf cursor to the stanza header. With text selected, the menu also copies the selection and makes an `EXTRACT` or a `TIME_PREFIX` from it.

**TIME_FORMAT preview.** When you hover over a `TIME_FORMAT` value, the editor does three things:

- It renders the current time with that pattern.
- It tries the pattern against the first line of the loaded raw data. It obeys `TIME_PREFIX`, and it anchors after it exactly as the engine does.
- It names each specifier that the simulator does not implement.

The strftime completions show the same rendered time. Thus you can choose between five opaque token strings when you see what each one makes. An unsimulated specifier also gets an informational marker in the editor. The config can be correct for a real indexer, but this preview does not resolve `_time` from it.

**Pipeline tab.** Right-click a step, or move to it with Tab and press `Shift+F10` or the Menu key, to open its menu. **Jump to config** moves the props.conf cursor to the directive that the step ran. For a `TRANSFORMS-` or `REPORT-` step, the menu also moves to the transforms.conf stanza. The menu also opens the directive in the dictionary and copies the description of the step.

Each step shows the fields that it changed, with a mark and a colour for each type of change. Put the pointer on a mark to see the reason.

- `+name` is a new field.
- `~name` is a field that the event had before the step, and that the step changed. At index time, a rewrite of `_raw` changed the value that an extraction finds. At search time, the step wrote a new value: for example, `EVAL-action` changes the `action` field that a `REPORT` extracted.
- `−name` is a field that the step removed.

**"Did not fire".** This list appears in the Pipeline and Extractions tabs when a directive ran against the loaded events and changed nothing. Without the list, the preview shows this failure as a usual event that did not change. The list has two groups:

- **Did not fire** shows each directive that had no effect on all of the events, with a warning. Each row gives the directive, the number of events and the reason.
- **Fired on some events** shows each directive that had no effect on some of the events only. This is usual when a sourcetype has more than one log structure, because a directive is often written for one structure. This group is collapsed. Each row gives the directive and the number of events. Select **Why** to see the reasons.

The Extractions tab counts all of the events that the filters show, on all pages. The reason is one of these:

- The transforms stanza that it references is not defined.
- Its pattern did not compile.
- Its `SOURCE_KEY` was empty.
- The pattern did not match. The row gives the character where the match stopped.
- The fields that it makes were already set.
- The pattern matched, but it has no named capture group, or none of its named groups took part in the match.
- An `EVAL` expression evaluated to null.

The list covers `EXTRACT`, `TRANSFORMS`/`REPORT`, `SEDCMD`, `FIELDALIAS` and `EVAL`. A `FIELDALIAS` line with more than one alias has one row for each alias. When you click the line reference, the editor moves to that line.

**Effective config tab.** This tab shows what `splunk btool props list <sourcetype> --debug` prints, resolved for the metadata that you configured. It shows these items:

- each directive that applies, in a group under a heading for its stanza and the kind of that stanza
- the definitions that the directive beat, in stanzas of lower precedence. You can expand each row to see them.

When you click a line number or a stanza heading, the props.conf editor moves to that line. A long value wraps and is not cut. `Show contested only` shows only the keys that two or more matched stanzas define. Precedence surprises occur in these keys. The tab resolves the configuration, not the output. Thus it gives an answer before Propslab processes any data.

**Context menus in the Effective config, Schemas and Diff tabs.** Right-click a directive in the Effective config tab to move to it in props.conf, copy it, or open it in the dictionary. Right-click a missing field or attribute in the Schemas tab to copy it, copy all the missing fields of its group, or **Create FIELDALIAS…**. In that dialog, the missing field is the alias, and you type the field that the events already have. A missing OCSF `class_uid` or `category_uid` also has **Add EVAL-class_uid = …**, with the value of the class. A missing OCSF object has only the copy items: open it, and make an alias for one of its attributes. Right-click a changed event in the Diff tab to copy the line, or the event before or after the pipeline. When no event changed, the Diff tab says that no `SEDCMD`, and no `TRANSFORMS` with `DEST_KEY = _raw`, rewrote `_raw`.

**Architecture tab.** This tab shows where each props.conf directive runs in a Splunk deployment. It has a box for each tier: universal forwarder, heavy forwarder, indexer and search head. Each box lists the directives that run on that tier, by stanza. A box that the config uses has a border in the accent colour and the text **Used**. The other boxes are grey and have the text **Not used by this config**. Select a directive to move the props.conf cursor to its line. The tab uses these rules:

- A search-time directive runs on the search head.
- An index-time directive runs on the first full Splunk instance on the path of the data. This is the heavy forwarder, or the indexer when there is no heavy forwarder. `SEGMENTATION` runs on the indexer, and a `RULESET-` runs on the heavy forwarder and on the indexer.
- `EVENT_BREAKER`, `EVENT_BREAKER_ENABLE`, `force_local_processing` and the directives of the input layer, for example `CHARSET`, run on the universal forwarder. The tier of XML extraction comes from `XML_INDEXED_EXTRACTIONS_PIPELINE`.
- When Propslab cannot find the tier of a directive, the directive goes under **Tier not known**, with the reason. Examples are the other `INDEXED_EXTRACTIONS` formats and a key that is not in the directive registry.

**Schemas tab.** This tab checks the extracted fields against a schema. Select **CIM** or **OCSF** at the top of the tab. CIM is the default.

**Schemas › CIM.** This view validates the extracted fields against 27 CIM datasets:

- Alerts
- Authentication
- Certificates
- Change
- Data Access
- Databases
- DLP
- Email
- Endpoint (Filesystem, Ports, Processes, Registry, Services)
- Event Signatures
- Interprocess Messaging
- Intrusion Detection
- Inventory
- JVM
- Malware
- Network Resolution (DNS)
- Network Sessions
- Network Traffic
- Performance
- Ticket Management
- Updates
- Vulnerabilities
- Web

The view lists the models in order of fit. The matching models come first. In each group, a model with more of its required fields in the data comes before one with fewer, then the share of the required fields decides, then the share of all the fields. A model *matches* when the data has 50% or more of its required fields, and at least one field of the model. A model with no required fields matches when the data has 50% or more of all its fields. The header of the view gives the count of matching models and this rule. **Show matching only** hides the other models.

These items all come from the model JSON in the CIM add-on of Splunk (`Splunk_SA_CIM` **8.5.0**):

- the field lists
- the split into required and recommended fields
- the constraint tags.

The header of [`src/cim/cimModelsData.ts`](https://github.com/Bimmiest/propslab-engine/blob/main/src/cim/cimModelsData.ts) in propslab-engine gives the exact rules for this derivation. There is one entry for each CIM *root dataset*. Endpoint has five root datasets and no model-wide `tag=endpoint`, so it appears five times. Three models declare no key fields in the CIM: Databases, JVM and Interprocess Messaging. Their required score shows `n/a`, not a 100% that means nothing.

**Schemas › OCSF.** This view checks the extracted fields against the 57 event classes of OCSF **1.9.0** that are not deprecated. Each card shows the caption, the category and the `class_uid` of a class, the share of its required attributes that the data has, and the share of its required and recommended attributes. Open a card to see the attributes by requirement. The optional attributes are closed at first. An object attribute, for example `src_endpoint`, opens to the attributes of its object, one level down. A card also shows each constraint of the class, for example "At least one of `dst_endpoint`, `service`", and if the data satisfies it.

- **An attribute is present** when a field name is its path, or starts with its path and a `.`. Propslab first removes each `{}`, the array marker of the JSON extraction. Thus the field `src_endpoint.ip` makes `src_endpoint` and its attribute `ip` present. The field `src_endpoint_ip` does not. The comparison is case-sensitive.
- **The order.** A class whose `class_uid` is a value of the `class_uid` field in the events comes first, with the badge **class_uid in the data**. The matching classes come next. In each group, the count of key attributes in the data decides, then their share, then the share of all the required and recommended attributes. The *key attributes* of a class are its required attributes that it does not take from the base event of OCSF. Each class has the seven required attributes of the base event, so they cannot tell one class from another. A class with no key required attributes uses its recommended attributes. A class *matches* when the data has 50% or more of its key attributes.
- **The limits.** The view checks that an attribute is present, not its type or its value. An `activity_id` of `99` is present. It does not include profiles or extensions, so the attributes that the `cloud` or `host` profile adds are not in a class. It goes one level into an object, and no further.

The filter at the top finds a class by its caption, its name, its category or its `class_uid`. **Show matching only** hides the other classes. The header of [`src/ocsf/ocsfClassesData.ts`](https://github.com/Bimmiest/propslab-engine/blob/main/src/ocsf/ocsfClassesData.ts) in propslab-engine gives the rules that make the data from the schema.

## Monaco editor

The editor has a custom language, `splunk-conf`:

- A Monarch tokenizer. A `\` line continuation keeps the context of the parent directive (eval, regex, alias values), with dedicated continuation states.
- Autocomplete: directive keys at the start of a line, enum/boolean/strftime values after `=`, and stanza types inside `[`.
- Hover tooltips in rich Markdown: description, default, example, category, phase, value type and valid values.
- Folding for stanzas and for consecutive comments.
- Lint markers through `setModelMarkers`: unknown directives, invalid regex, type mismatches, duplicate stanzas, a stanza header without its `]`, and best-practice warnings. A key that is one edit from a directive, such as `TIME_FROMAT`, gets a warning that names the directive, and a quick fix. The editor also marks the diagnostics of the last run. The panel under the editor lists the same problems as the markers, and the status bar counts them. When the linter and the run report the same line, the panel shows the problem one time.
- Light and dark themes (`splunk-light`, `splunk-dark`) that use the same charcoal, sand and gold colours as the app.
- A context menu. Right-click in an editor, or press `Shift+F10` or the Menu key. The menu has Cut, Copy, Paste, Select all, Find and the command palette, with their shortcuts. In props.conf and transforms.conf, it also opens the directive on the cursor line in the dictionary, comments the lines in or out (also `Ctrl/Cmd+/`), and sends a regex value to the Regex tab. In props.conf, it opens the Effective config tab when the stanza at the cursor matches the metadata. In the raw log, it opens the Scaffold. A right-click outside the selection moves the cursor to the pointer first.

`directiveRegistry.ts` drives all three features. When you add a `DirectiveInfo` entry, autocomplete, hover and lint use it automatically, and so does the dictionary. [architecture.md](architecture.md#monaco-bundling) describes how Monaco is bundled:

- the slim `monaco-editor/editor` entry
- the hand-picked `features/*/register` contributions
- the lazy load and the `codeSplitting` group around it.

## Dictionary

The dictionary is a reference view. It has each `props.conf` and `transforms.conf` setting that the simulator knows, and the four kinds of stanza header. In the dictionary, you can do these things:

- Search by key or by description.
- Filter by phase (index-time / search-time) and by conf file.
- Hide deprecated keys.
- Read the description, example, default, valid values and pipeline stage of each entry.

Each row in the browse list shows two designations: the conf file that it belongs in, and the phase that it runs at. Thus you know both before you open the entry. The designations also show the difference between the two entries of `MATCH_LIMIT`, and between the two entries of `DEPTH_LIMIT`. The registry defines each of these two keys one time for each conf file, with text for that file.

The dictionary has no text that the editor does not also have. Its entries come from `directiveRegistry.ts` and `stanzaRegistry.ts`, so the dictionary and the hover tooltips cannot become different. The pipeline reference drawer and the dictionary answer different questions. The drawer answers "what runs when", and the dictionary answers "what does this key do". Each one links to the other.

You can open the dictionary in three ways:

- from the activity rail
- with `Ctrl/Cmd+K` → "Dictionary: KEY"
- with the "Open in dictionary" link at the bottom of a directive hover.
