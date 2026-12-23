---
title: Legacy Console crosswalk
---

The public Console Catalog describes navigation, route screens, resources and the workflows that operate on them. The crosswalk pins revision `9e0302785d8c5e085ed9442689493e59e45f0c9c` and compares its route patterns with the frozen reference inventory. [Console Catalog](https://github.com/f5-sales-demo/console/tree/9e0302785d8c5e085ed9442689493e59e45f0c9c)

| Console Catalog layer | Historical crosswalk match |
| --- | --- |
| `catalog/navigation/console-tree.yaml` | `console_crosswalk.navigation` records the tree node path, rendered label, and linked route file where present. Compare it with this catalog's workspace tile and DOM hierarchy. Group controls and route prefixes retain their distinct types. |
| `catalog/routes/` | `console_crosswalk.routes` compares each primary and detail template independently. All nine primary definitions match corrected rows and ledger entries. None of the nine detail paths match an exact ledger template. |
| `catalog/resources/` | `console_crosswalk.resources` combines each resource's route prefix and pattern. 97 of 100 match the ledger and 92 match the corrected snapshot. Its same-kind row IDs are a separate index for reviewing related destinations. |

For exact comparisons, translate `{namespace}` in Console Catalog YAML to `{ns}`. Keep case, fixed scopes, query or matrix state, the parent path and the object-kind spelling intact. A matching resource kind can point to several different routes. An exact match uses the full template.

For HTTP Load Balancers, the route YAML's primary WAAP list matches KB row 568. Its `http_loadbalancers/{name}`
detail template has no exact ledger match. The audited read-only configuration shape uses
`http_loadbalancers(overlay:object-editor;mode=view;…)`. For Namespaces, the tree node and its linked route YAML
contain different paths. The YAML route `/web/workspaces/administration/personal-management/namespaces` matches row
9. Keep these discrepancies visible for review. [HTTP Load Balancers
definition](https://github.com/f5-sales-demo/console/blob/9e0302785d8c5e085ed9442689493e59e45f0c9c/catalog/routes/load-balancers/http-load-balancers.yaml)
· [Namespaces
definition](https://github.com/f5-sales-demo/console/blob/9e0302785d8c5e085ed9442689493e59e45f0c9c/catalog/routes/administration/namespaces.yaml)

## Review a legacy match

1. Pin the Console Catalog revision and preserve the original input template and row ID.
2. Start from an exact route comparison. For an unmatched path, check the workspace, parent control, subject kind and evidence before proposing a relationship.
3. Bring forward the strongest evidence for each access mode. Retain redirects, withheld paths and insufficient fixture outcomes with their provenance.
4. Keep selectors, actions, forms and executable workflows in the Console Catalog. The route observations can inform its route and resource definitions after review.

The [frozen baseline JSON](https://github.com/f5-sales-demo/console/blob/main/vendor/console-links/catalog.json)
contains the complete crosswalk. Each match carries the source path and related baseline IDs where available. The
[unified catalog](../corpus/) joins the pinned 969 URL templates and six additional observed destinations. The
navigation prefix is retained on its workspace control. [Console Catalog
architecture](https://f5-sales-demo.github.io/console/en/architecture/)

The standalone `api-token/create` workflow has a workflow manifest and no resource manifest. The catalog preserves its xcsh key and records that source exception.
