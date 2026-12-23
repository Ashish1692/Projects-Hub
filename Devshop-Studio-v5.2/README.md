# Devshop Studio v5.2

Extract the entire ZIP and open index.html in a current desktop Chrome or Edge browser. The app runs locally. No server, installation or network connection is required.

## Moving from v5.1

Use Data → Import & export → Download SQLite in v5.1 to back up your templates and current draft. If the same database is already available in v5.2, check your templates before doing anything else. If the new folder opens with an empty library, use Data → Import & export → Import database and select the backup. Import replaces the active database.

## Moving from v4 or v5

Export your old draft as an editable JSON project before switching folders. In v5.2 use Import for that project. A v5 project containing a separate defaults snapshot exposes it under New → Previous defaults. Open that snapshot and use Save template to keep it independently. Browser storage can be specific to a profile, origin or file location.

## Build and reuse a template

1. Choose New → Blank template or open a built-in template. Use Form builder to add fields, headings, sections, lists, callouts, code, text and tables. New sections can include introductory content.
2. Use the style icon beside the relevant element to set a default. A changed default goes into the saved template. The switch inside that dialog also applies it to the open draft. It starts on for empty fields. Use current value preserves rich formatting. Direct typing in Default value uses plain text. Remove default restores the normal copy behavior.
3. Choose Save template, give the copy a unique name and save. Explicit defaults override draft values. Clear Include current content to omit other field entries, table body values, body text, document title and reference. Section and subsection headings, field labels, hints, table headers, page headers, footers and their logos remain. Check hidden content and defaults before sharing.
4. Open New → My templates to use a fresh copy. Edits never update a saved template automatically. Use Save template again under a new name for another version. The trash button deletes a saved copy. Export a JSON project before switching drafts if you need a separate working document.

## Layout and preview

- Grid width applies to every block. Auto follows the template. Pick Full width or fractional widths that add up to a row. Pair with previous sets equal halves and starts the pair on a new row. Items flow in document order. Narrow phones stack blocks vertically. The grid applies in the editor, preview and browser print layout. Word uses its own document layout.
- In Form builder, use the icon key above the sections. The layers icon edits a section, H edits its heading, the field box edits the whole field, the tag edits its label and the text cursor edits its value. Other elements use their own symbols. Hover over an icon for the target name.
- In Edit, click a numbered control down the left of a table and choose Style row. Click a number above a column for Style column. These actions share the menu with resize, insert and delete. Select the grid icon inside a cell to style just that cell.
- Each property uses the most specific available override in this order, from highest to lowest priority — cell, row, column, table. A row background and column text color can both appear at their intersection. Borders on a row or column apply to individual cells. Styled row and column numbers have teal underlines.
- Style colors, borders and typography affect on-screen previews only. Choose Reset style and then Apply to remove an override. Defaults and widths are saved independently of styling.
- Scrollbars are hidden. Scroll with the mouse wheel, touch, trackpad, keyboard or Shift + wheel for horizontal areas.

## Data and backups

Data stores one active draft and your saved templates in a local SQLite database. The bundled sql.js 1.10.3 engine runs offline. Browser autosave uses IndexedDB. Wait for the saved indicator before closing. Use one editing window and one device at a time. The database is unencrypted.

- Data → Storage → Choose folder is optional in supported desktop Chromium browsers. Choose a dedicated, trusted working folder. This writes devshop.sqlite, devshop.db.js and backups/. If a database already exists, choose between loading it and backing it up before replacing it. Reconnect when the browser asks. The app compares available snapshot timestamps on startup. Folder access can require permission again.
- Data → Backups creates manual copies and lists restore points from the connected folder. The first write of the day creates a daily backup. The latest 14 daily backups are retained. With no folder connected, a manual backup downloads a SQLite file.
- Data → Import & export moves the whole database between browser profiles or app folders. Import validates a Devshop SQLite file or parses the snapshot payload from db.js. The previous database is available through one-level undo after replacement or template deletion. Export before clearing browser data. Keep a copy outside the browser. Only place trusted scripts beside index.html.
- Tables displays schemas, a sample of up to 500 rows and CSV export. SQL runs a single read-only query against a disposable database copy and displays up to 500 results. Large cells are shortened on screen.
- The main Import and Export buttons are for a single project. SQLite backups contain every saved template as well as the active draft.

## Editing

- In Edit, Tab and Shift+Tab move through rich-text fields and table cells. Use the indent arrows or list buttons for indentation.
- Select text before choosing a font, color or case. Inter is included for Latin text. Aptos, Arial, Lucida Sans and Comic Sans MS use locally installed fonts. The browser substitutes a fallback for missing fonts.
- Table header case changes the first row. As typed disables theme capitalization. Undo reverses a conversion. Drag the dividers next to column or row numbers. Click a number for precise sizing, insertion and deletion. Widths share 100% of the available space. Content sets a minimum row height.
- Insert or click an image to set dimensions and borders. Unlock the ratio for independent width and height. Images scale down to fit the available width. Remove deletes an image. Large originals are compressed during insertion.
- Select Header & footer, then Text only or Logo and text. Format selected text independently in each area. Word and on-screen previews support rich text. Browser PDF margins use plain text, logos and page counters. Choose Save as PDF, enable background graphics and disable the browser's own headers and footers. Word uses native document formatting and image dimensions, without CSS image borders.
- On narrow screens scroll the formatting strip sideways, or disable Live for a larger editor.

## Developer notes

The React and Material UI source is in material.jsx. The compiled offline bundle is material.js. To rebuild it from the extracted folder, run npm ci followed by npx esbuild material.jsx --bundle --minify --outfile=material.js. The original editor modules remain plain JavaScript. engine.js contains the embedded SQLite WebAssembly bytes so opening index.html directly needs no fetch request.
