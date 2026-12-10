# API Police

A browser extension that intercepts `fetch`/`XMLHttpRequest` calls matching a URL
pattern and returns a fully custom response instead of hitting the network.
Configure rules from the extension's own page (opened via the toolbar popup).

## How it works

- A content script running in the page's **isolated world** reads rules from
  `chrome.storage.local` and relays them into the page via `window.postMessage`.
- A second content script running in the page's **main world** patches
  `window.fetch` and `window.XMLHttpRequest`. When a request's URL matches an
  enabled rule, it short-circuits the call and resolves with the status,
  content type, and body you defined, instead of making the real request.
- This only intercepts requests the page itself makes via `fetch`/XHR (not
  `<img>`/`<iframe>`/navigation loads, and not requests from other
  extensions or service workers).
- There's a brief window right at page load before rules arrive from storage
  (storage reads are async); requests fired in that first tick won't be
  intercepted. In practice this only matters for calls made synchronously at
  parse time, which is rare for API calls.

## Load it locally

### Chrome / Edge / Brave

1. Go to `chrome://extensions`.
2. Enable "Developer mode" (top right).
3. Click "Load unpacked" and select this folder.

### Firefox

1. Rename or copy `manifest.firefox.json` over `manifest.json` (Firefox needs
   the `browser_specific_settings.gecko.id` field; Chrome ignores it but
   some versions warn on unknown keys, so keep them as two files and swap
   as needed), **or** just point Firefox at `manifest.firefox.json` directly
   if your Firefox version supports `--manifest` style loading.
2. Go to `about:debugging#/runtime/this-firefox`.
3. Click "Load Temporary Add-on" and select `manifest.json` (or the
   Firefox-specific one, renamed to `manifest.json`, inside this folder).

Temporary add-ons are removed when Firefox restarts; reload as needed during
development.

## Usage

1. Click the toolbar icon, then "Open Rule Manager".
2. Add a rule: a URL pattern (substring or `*` wildcard), HTTP method, status
   code, content type, and the response body you want returned.
3. Save it, then enabled rules apply immediately to matching requests across
   all open tabs/pages (new page loads pick up rules right away; existing
   open tabs will use rules on their next request after the rule is saved,
   since `chrome.storage.onChanged` pushes updates live).
4. Use the popup's "Enabled" checkbox to quickly turn all interception on/off
   without deleting rules.

## Modes

- **Replace response**: the request never reaches the network; the page gets the status,
  content type and body you defined.
- **Patch real response**: the request goes to the network as normal and the real JSON response
  is edited before the page sees it. Status and headers are untouched. Non-JSON responses pass
  through unchanged.

Patch rules hold a JSON array of edits:

```json
[
  { "path": "[*].secondaryFilingMethod", "value": "Paper" },
  { "path": "[*].secondaryFilingMethod", "value": "None", "where": { "status": "Bypassed" } }
]
```

- `path`: keys separated by dots, `[0]` for an index, `[*]` for every element. A missing final key is added.
  The path starts at the real response body, so check its shape in the Network tab: a list endpoint
  often returns a bare array (`[*].field`), not an `items` wrapper (`items[*].field`).
- `value`: any JSON value, including `null`.
- `where` (optional): shallow field equality on the object that owns the final key. Edits apply
  in order, so a later patch overrides an earlier one.

## Rule packs

An imported pack shows up in the rule manager as its own collapsible section with its description, an
"N of M on" badge, a switch that turns every rule in it on or off, and Export and Delete pack buttons.
Rules you create by hand live in a "My rules" section, which has a Delete all button (packs are not affected). Open a rule's "Test steps" to read what the pack
author wants you to click and check. Rules are checked from top to bottom, sections in order, and the
first enabled match wins, so to test an alternative state turn off the rule it replaces.

Importing a pack whose `name` is already imported replaces that pack in place (after a confirmation), so
fixed packs can be re-shared without duplicates; your on/off choices and edits in that pack are reset.
When a new pack is imported and "My rules" already holds rules with the same name, URL pattern, method
and mode (for example from an import made before packs had sections), the manager offers to move them
into the pack instead of duplicating them. "Export all rules" saves every rule as one pack.

The format is fixed by `schema/api-police-pack.schema.json` (version 1) and enforced by `pack.js`:

```json
{ "format": "api-police-pack", "version": 1, "name": "...", "description": "...", "rules": [ ... ] }
```

| Field | Replace rule | Patch rule |
|---|---|---|
| `name`, `urlPattern`, `mode` | required | required |
| `description` | optional (what to do and expect) | optional |
| `matchType` (`contains`/`wildcard`), `method`, `enabled` | optional (defaults: `contains`, `ANY`, `true`) | optional |
| `status` (100-599), `body` | required | not allowed |
| `contentType` | optional (default `application/json`) | not allowed |
| `patches` | not allowed | required, non-empty |

The pack itself needs `format`, `version`, `name` (also its identity for re-import) and `rules`;
`description` is optional. A replace rule's `body` can be a JSON value or a string. Unknown fields are
rejected, and an invalid rule rejects the whole file with the rule number and the problem. See
`examples/` for a ready pack.

## Rule matching

- **Contains**: matches if the pattern is a substring of the request URL.
- **Wildcard**: `*` matches any characters; the rest of the pattern must
  match exactly (e.g. `https://api.example.com/users/*` matches
  `https://api.example.com/users/42` but not `.../users/42/orders`).
