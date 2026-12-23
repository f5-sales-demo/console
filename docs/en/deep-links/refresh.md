---
title: Refresh the catalog with live testing
---

Use this procedure to refresh navigation and link evidence in F5 Distributed Cloud Console. The operator supplies their own authorized tenant contexts and any test fixtures. The [published catalog](../corpus/) supplies route templates, prior observations, and a baseline for comparison.

## 1. Set the scope and prepare private sessions

1. Record the catalog commit, UTC date, workspaces to check, and whether the run is a full survey or a targeted replay. Plan separate coverage for direct and managed support. Use managed support only if the operator already has authorized access to the target through their own support context. Record the mode as outside the survey if it is unavailable.
2. Use separate authenticated browser sessions for the two modes. Let the operator sign in through the Console.
   Keep hostnames, tenant slugs, namespaces, fixture locations and session state in operator-controlled storage
   outside the repository. Build URLs from trusted bases supplied locally. In the managed session, preserve the
   managed-tenant path prefix on every navigation and confirm the active context privately before collecting
   evidence.
3. Prefer approved fixtures that already exist. Verify the fixture's resource kind and object namespace. Obtain
   subjects from visible lists or documented read-only list operations permitted for that context. Treat 401 or 403
   as an authentication or authorization boundary and record only what the response supports. Back off on rate
   limits. Stop a branch of the survey when access, entitlement, or a suitable fixture is missing.
4. Use private scratch storage only if needed. Configure the browser or local runner to extract the structural
   evidence below before returning output to the agent. Limit exported text to curated control labels and outcomes.
   Keep full page content and object records in the operator's environment. If the available tool emits raw URLs,
   page contents, or session material into shared logs, use an operator-side check and collect the resulting
   sanitized receipt.

## 2. Discover and replay read-only routes

Keep a private checklist by access mode with the normalized input, discovery source, and whether it was attempted. Record any scope you deliberately skipped.

1. Start with the visible Home tiles, previously observed destinations in `routes`, and applicable read-only shapes in `corrected_rows`. Use relevant `original_rows` for targeted regression checks, including routes previously withheld. Record the visible tile label, its parent group, actual landing, and access mode.
2. Within each workspace, enumerate sidebar groups and submenus before following their links. Record the exact
   product label, parent hierarchy, control role, and optional normalized destination. Follow exposed read-only
   workspace routes and their in-scope redirect destinations. Deduplicate by mode and normalized template for route
   replay. Retain different UI parents or labels that point to the same route.
3. Reopen each candidate from a fresh navigation in the matching session. Wait for the route to settle and verify
   the final address plus a page marker such as the workspace, heading, or selected tab. Classify the original
   input and record a sanitized destination if the session redirected. Stop at external destinations, other tenant
   contexts, and write flows. Avoid Create, Edit, Save, Delete, and other state-changing controls.
4. Exercise known read-only tabs and panels. Capture the parent route and label. Record a child path only when navigation exposes it. If the selected tab changes on the same path, keep it as a control observation. Use the representative panels and routes from the [workspace guide](../workspaces/) and [route guide](../route-templates/) as starting points.
5. For a drawer, reopen the view-only URL and verify that the visible Form or JSON view belongs to the expected
   name, kind, and object namespace. Perform those comparisons privately and retain the result. For object
   monitoring, verify the selected subject in the rendered view. For filters, use a synthetic value and verify that
   the intended chip, time window, and tab restore. A synthetic filter can verify restored state even when it
   matches zero records.
6. Retry a timeout within a bounded budget and keep it inconclusive if it persists. Queue fixture gaps separately from successful or negative landings. Where another authorized tenant has a suitable subject, try it under the same read-only rules. Retain only a generic run-local context label such as `primary` or `demo` where the schema uses it. Those labels identify testing roles within a run.

### Classify the outcome

| Observation | Classification |
| --- | --- |
| Expected page marker or selected view appears | Record `page-rendered` with scope `page`. |
| Read-only drawer or object view matches the selected subject | Record `subject-verified` with scope `object-subject`. |
| Read-only drawer closes or the subject cannot be matched | Record `subject-unconfirmed` with scope `object-subject`. |
| Input navigates to a different Console route | Record `redirect` with scope `page` and the normalized destination. |
| Page or feature unavailable for the tested context | Record `unavailable` with the relevant scope. |
| Compatible subject unavailable for an in-scope route | Record `fixture-unavailable` with the relevant scope. |
| Mode or workspace outside this run's coverage | Describe the coverage gap in the source description. |
| Timeout or ambiguous result after retry | Record `inconclusive` with the relevant scope and a sanitized summary. |
| Documented list call returns an authorization result | Record `http-200`, `http-403`, or the observed status with scope `api-list`. |

Use the [evidence guide](../evidence/) to interpret historical checks. A result describes the tested mode, role, and entitlement. An unavailable view or a list that returns zero objects establishes a gap in that context.

## 3. Build a public receipt

Construct each public record from allowed fields. Use a relative Console path starting with `/web/` for published
route and redirect templates. Keep the product's static route components, matrix parameter names, overlay syntax,
and reserved scope words such as `default`, `system`, or `shared` where they name built-in scopes. Replace
tenant-specific path components with the schema's placeholders before deriving IDs or comparing routes.

| Private input | Public representation |
| --- | --- |
| Hostname, tenant slug, organization or account details, managed-tenant prefix with a real slug | Relative route template. The shared base templates use `{tenant}` and `{support-tenant}` |
| Object and custom namespace names, site IDs, request IDs, filter values, or customer domains | `{name}`, `{ns}`, or `{filters}` where supported. Match the real values only in the private session |
| Customer-defined UI text, user details, IP addresses, timestamps from tenant activity, or errors containing private context | Curated product label, generic status, or omission |
| Credentials, cookies, headers, session IDs, browser captures, API bodies, and debug or terminal logs | Keep outside the checkout and any public issue, pull request, comment, or build log |

An Origin Pools drawer receipt uses the application list as its base path and an
`overlay:object-editor` outlet with `view` mode, a `{name}` placeholder for the
subject name, a `{ns}` placeholder for the object namespace, and `origin_pool`
as its object type. See the [drawer template guide](../route-templates/#read-only-configuration-drawers).

Copy static route pieces and product labels only after classifying those pieces. If you cannot distinguish a custom
path segment or label from product vocabulary, withhold that field or record. Keep hostnames, private file paths,
customer data, and reversible encodings or hashes of private identifiers out of the public receipt. Free-text
descriptions and notes should be written from the outcome, using the browser or API text only for private
verification.

## 4. Add and validate a dated receipt

1. Add one JSON file under `evidence/observations/` with a filename starting in the UTC source date. Specify a unique source ID, date, scope, and sanitized coverage description. Follow the [receipt schema](https://github.com/f5-sales-demo/console/blob/main/schemas/catalog-observation.schema.json).
2. Join observations by exact normalized input template. New route IDs use the first 20 lowercase hex digits of SHA-256 over the UTF-8 compact JSON array containing the template. For new observations, choose a unique ID that includes the source run and appropriate public context. Preserve previous receipts.
3. Record tiles, groups, links, tabs, and panels in `controls`. Store the parent route and product label when known. A same-page control has a parent template and no destination. Store observed route outcomes and tested matrix state in `observations`.
4. Check the full diff for tenant slugs, hostnames, users, namespaces, object names and IDs, filter values, and their encoded forms. Keep match contents private. Review the staged diff, new files, and public notes. Resolve every unexpected match and run a secret scan before publishing.
5. Run `npm test` and `npm run validate`. Build the release from a fresh checkout twice into different empty output paths. The build validates both JSON schemas and references. Compare the outputs byte-for-byte and verify the checksums in `manifest.json`.
6. Publish the reviewed receipt and sanitized coverage summary through the Console repository. Publish versioned assets and verify the public Pages guides and download checksums. Keep the raw captures outside Git. Remove disposable build outputs after verification and document the release condition of any private evidence retained for an open issue.

Use the [historical baseline](https://github.com/f5-sales-demo/console/blob/main/vendor/console-links/catalog.json)
for original ledger, correction, and crosswalk records. The unified build preserves dated evidence
and reports conflicting observations together.

## Recheck the customer support form

On macOS, open the approved demo Console in Chrome and sign in. Chrome needs
JavaScript from Apple Events enabled and the terminal needs existing macOS
Automation and Accessibility access to navigate the Support menu. Run the
check while Chrome is available for its keyboard steps.

```sh
npm ci --ignore-scripts
node tools/check-customer-support.mjs "https://TENANT.console.ves.volterra.io"
```

The check opens and closes a task tab. It follows the Support menu and
all three Contact Support entry points, selects the Requests tabs, and checks
every available workspace, namespace, type, topic, and priority combination.
After selecting a workspace, it waits for the expected Namespace choices to settle.
It also checks both timezone layouts and the phone dialog. The task tab
blocks form submission, network writes through fetch or XMLHttpRequest,
and beacons during the check. Output contains only workspace labels and
counts. Case detail and post-submit behavior require a separate case fixture.
