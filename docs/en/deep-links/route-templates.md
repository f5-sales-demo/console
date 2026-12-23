---
title: Console route templates
---

The catalog stores relative Console paths. Pick the base for the signed-in access context and then append the route. The hostnames and resource names below are synthetic examples.

| Access | Example base |
| --- | --- |
| Direct | `https://example-tenant.console.ves.volterra.io` |
| Managed support | `https://example-support.console.ves.volterra.io/managed_tenant/example-tenant` |

Use the trusted tenant host for your context. In managed support, keep the `/managed_tenant/{tenant}` prefix when following a workspace, tab or drawer link. Use the substituted tenant slug as a single DNS label. Validate the namespace and resource name as individual path segments. The known namespace literals `default`, `system` and `shared` are part of the templates where shown.

## Pages, tabs and subjects

- A list or workspace overview can render with no accessible objects. A page's `namespace_scope` describes the page path. An overlay may still require a separate object namespace.
- An object monitoring view can incorporate the kind into the path. For `ves-io-http-loadbalancer-{name}`, substitute the bare load-balancer name once. With `example-lb`, the resulting segment is `ves-io-http-loadbalancer-example-lb`.
- A tab or panel can be a link to a child route or a control on its parent page. Use the recorded destination if it has a URL. A same-route control is described by its parent and label.
- A redirect has a recorded input and destination for a particular access mode. Check both before treating the destination as a reusable link.

## Read-only configuration drawers

A drawer route appends an overlay state to the parent list. For an Origin Pool named `example-pool` in `example-app`, append the
`overlay:object-editor` outlet to the list template and set its fields as shown.

| Field | Value |
| --- | --- |
| `mode` | `view` |
| `name` | `example-pool` |
| `namespace` | `example-app` |
| `objectType` | `origin_pool` |

Use the listed object's own namespace for the overlay. A drawer check verifies a read-only Form or JSON view and a matching name, namespace, and kind. Fixed namespace values inside an overlay are part of its template. The Network Connect Certified Hardware drawer, for example, uses a `shared` object namespace on a tenant-scoped list.

## Time windows and filter state

Some monitoring, request and audit routes accept matrix state separated by semicolons on the final path segment. Consult the row's `matrix_params` and the browser checks for that view.

| State | Interpretation |
| --- | --- |
| `;dateTime=3600` | Look back one hour |
| `;dateTime=7200,1761742800` | Two hours ending at the supplied Unix timestamp in seconds |
| `;logsFilter={filters}` | Encoded JSON filter array, placed after `dateTime` when both are used |
| `;events=securityEvents` | Observed Security Events tab state on specific pages |

In the audited Holmes filter format, a request ID uses `req_id` on the owning load balancer's Requests view. For
instance, the filter JSON for a synthetic request is
`[{"values":["example-request"],"key":"req_id","operator":"In"}]`. Entries combine with AND. Multiple values in one
entry form a set. The link serialization percent-encodes the JSON, leaves structural colons and commas literal, and
encodes delimiters such as slashes, spaces and semicolons inside values. Encode once. Browser checks recorded
restored time pickers and filter chips. A no-match request filter can still verify that URL state.

[Browse the corpus](../corpus/) · [Read the verification evidence](../evidence/)

## Build a link with the lookup command

Choose an exact route ID and access mode from the catalog. The route’s `bindings` show the required inputs and fixed scopes. Save your values privately.
This managed-support example uses a namespaced page and separately supplies the namespace
of the object shown in the drawer.

```json
{
  "tenant": "example-tenant",
  "support_tenant": "example-support",
  "namespace": "example-app",
  "object_namespace": "example-app",
  "name": "example-pool"
}
```

For direct access, supply the target `tenant`. For managed support, also supply
`support_tenant`. Use `namespace` for `{ns}` in the page path and `object_namespace` for
`{ns}` in the overlay. A route with a fixed object namespace retains the fixed scope.
For supported time state, pass `"time": {"seconds": 7200, "end": 1761742800}`. For supported
filter state, pass the filter array as `filters`. The renderer encodes each supplied value.

```sh
npm run catalog:lookup -- /path/to/catalog.json --route-id "$ROUTE_ID" \
  --mode managed_support --values /private/path/values.json
```

A verified page result can render its URL. An object route requires a matching-subject
observation in the selected mode. When a result is conflicting, withheld, or unverified,
the command reports the evidence and an explicitly recorded parent list when one is
available. Choose the list separately to evaluate its own evidence.
