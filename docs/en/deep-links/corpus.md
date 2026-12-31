---
title: Query the unified catalog
---

The [release manifest](https://github.com/f5-sales-demo/console/releases/latest/download/manifest.json)
records the Console release commit, the audited input revisions, and the SHA-256 and byte count
of the JSON, self-contained schema, and generated workspace guide. Referenced source files
resolve from the root of the Console checkout at that commit.

| Collection | Contents |
| --- | --- |
| `workspaces`, `controls` | Workspace labels, tiles, groups, links, tabs, and panels. Controls preserve observed modes, destinations, and known parent context. |
| `routes` | Exact relative templates, typed URL bindings, resource kinds, page types, original path assertions, and per-mode summaries. |
| `relationships` | Mode-specific redirects, explicit fallback lists, overlay parents, matrix variants, historical screen details, and review candidates for monitoring pages. |
| `observations`, `sources` | Per-mode route, subject, control, and API-list evidence with source and tested context. |
| `original_rows`, `corrected_rows`, `corrections` | Original and corrected knowledge-base rows, dispositions, and reviewed parent list references. |
| `resources`, `screens`, `workflows`, `forms`, `bindings`, `snapshots` | Resource and screen definitions, discovered form fields, API bindings, workflow parameters and conditions, and source paths. |

A route ID uses the first 20 lowercase hex digits of SHA-256 over the UTF-8 compact JSON array
containing its normalized template. The builder translates legacy `{namespace}` to `{ns}` and
preserves the original in `assertions`. Query by route ID to distinguish destinations that
share a label. A same-page control has parent context and a null destination.

The route's `bindings` distinguish fixed scopes, input parameters, and absent fields. The
separate overlay namespace binding applies to drawer subjects. Resource and screen
`definition` objects carry their source breadcrumbs, attributes, form controls, tables,
and API metadata. Discovered forms and field bindings carry their source definitions as
well. A workflow entry provides parameters, preconditions, postconditions, confidence, and its complete declarative definition. The lookup command reads only the navigation and evidence records.

## Query the JSON

Download the latest catalogue assets. To reproduce that release, check out the Console
revision recorded in its manifest and use the recorded Node.js version and the checked-in
lockfile. The dependency installation uses the npm registry. The build reads local files
and writes a new output directory.
[Latest catalogue release](https://github.com/f5-sales-demo/console/releases/latest)

```sh
npm ci --ignore-scripts
npm run catalog:build -- /path/to/new-output
npm run catalog:lookup -- /path/to/new-output/catalog.json \
  --label "TCP Load Balancers" --mode direct
npm run catalog:lookup -- /path/to/new-output/catalog.json \
  --workspace multi-cloud-app-connect --kind http_loadbalancer --page-type monitoring \
  --mode managed_support
```

The lookup prints evidence references and their original status for each access mode.
`--route-id` selects a single template. To render an eligible link, provide the route ID,
mode, and `--values` pointing to a private local JSON file. See the
[typed values and examples](../route-templates/#build-a-link-with-the-lookup-command).

## Inspect survey coverage

The route-by-mode coverage report records direct and managed-support outcomes for published templates and
additional discovery candidates. It keeps initial navigation, independent replays, discovery, and
evidence gaps distinct.
[Coverage report](https://github.com/f5-sales-demo/console/blob/catalog-v1.3.0/evidence/coverage/2026-12-30-console-survey.json) ·
[Coverage guide](https://github.com/f5-sales-demo/console/blob/catalog-v1.3.0/evidence/coverage/README.md)

## Inspect the historical source

The frozen [baseline JSON](https://github.com/f5-sales-demo/console/blob/main/vendor/console-links/catalog.json),
[baseline schema](https://github.com/f5-sales-demo/console/blob/main/vendor/console-links/catalog.schema.json),
and [MIT notice](https://github.com/f5-sales-demo/console/blob/main/vendor/console-links/LICENSE)
are preserved byte-for-byte. Unified observation references identify the baseline collection
and row ID, or the dated receipt file and its observation ID.

[Route templates](../route-templates/) · [Verification evidence](../evidence/) · [Workspaces](../workspaces/)
