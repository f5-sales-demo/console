---
title: Query the unified catalog
---

The [release manifest](https://github.com/f5-sales-demo/console/releases/download/catalog-v1.0.0/manifest.json)
records the Console release commit, the audited input revisions, and the SHA-256 and byte count
of the JSON, schema, SQLite index, and generated workspace guide. Referenced source files
resolve from the root of the Console checkout at that commit.

| Collection | Contents |
| --- | --- |
| `workspaces`, `controls` | Workspace labels, tiles, groups, links, tabs, and panels. Controls preserve observed modes, destinations, and known parent context. |
| `routes` | Exact relative templates, resource kinds, page types, legacy path assertions, and per-mode summaries. |
| `relationships` | Mode-specific redirects, explicit fallback lists, overlay parents, matrix variants, historical screen details, and review candidates for monitoring pages. |
| `observations`, `sources` | Per-mode route, subject, control, and API-list evidence with source and tested context. |
| `original_rows`, `corrected_rows`, `corrections` | Original and corrected knowledge-base rows, dispositions, and reviewed parent list references. |
| `resources`, `screens`, `workflows`, `forms`, `bindings`, `snapshots` | Source file references, stable keys, operation and resource links, and legacy workflow confidence. |

A route ID uses the first 20 lowercase hex digits of SHA-256 over the UTF-8 compact JSON array
containing its normalized template. The builder translates legacy `{namespace}` to `{ns}` and
preserves the original in `assertions`. Query by route ID to distinguish destinations that
share a label. A same-page control has parent context and a null destination.

## Query the JSON

Download the release assets, or build them from a clean Console tag checkout using Node.js
26.15.1 and the checked-in lockfile. The dependency installation uses the npm registry.
The build reads local files and writes a new output directory.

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

## Query the SQLite index

```sql
SELECT c.workspace, c.label, c.type, r.template, e.status
FROM controls AS c
JOIN control_modes AS m ON m.control_id = c.id
LEFT JOIN routes AS r ON r.id = m.destination_route_id
LEFT JOIN route_evidence AS e ON e.route_id = r.id AND e.mode = m.mode
WHERE c.label = 'TCP Load Balancers' AND m.mode = 'managed_support' AND m.observed = 1
ORDER BY c.workspace, r.template;
```

Use `route_kinds`, `route_page_types`, and `route_evidence` to filter route queries by kind,
page type, and mode. The `observations` table has indices for route, control,
mode, and source. The `records` table supplies each full JSON collection entry in source
order. The `metadata` table contains the remaining root values.

## Inspect the historical export

The frozen [baseline JSON](https://github.com/f5-sales-demo/console/blob/main/vendor/console-links/catalog.json),
[baseline schema](https://github.com/f5-sales-demo/console/blob/main/vendor/console-links/catalog.schema.json),
and [MIT notice](https://github.com/f5-sales-demo/console/blob/main/vendor/console-links/LICENSE)
are preserved byte-for-byte. The portable baseline exporter accepts Python 3 with SQLite 3.38
or newer.

```sh
python3 tools/export_baseline_sqlite.py /path/to/new-baseline.sqlite
```

Its `records` table uses dotted collection names for the historical crosswalk. The
`original_rows`, `corrected_rows`, `route_ledger`, and `navigation` views expose the full
source row in `record`. Remove disposable SQLite files after use.

[Route templates](../route-templates/) · [Verification evidence](../evidence/) · [Workspaces](../workspaces/)
