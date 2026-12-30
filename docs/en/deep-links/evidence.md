---
title: Verification evidence
---

To collect a new audit in your own authorized Console contexts, use the [live refresh guide](../refresh/).
The 2026-12-23 audit used authenticated read-only Console sessions for direct and managed-support access. The
recursive replay started from workspace tiles, visible navigation and pinned templates. It followed destinations
and redirect targets exposed by those sessions. The fixture follow-up used two authorized tenant contexts, labeled
**primary** and **demo**, to supply compatible subjects. Their resource names and account identifiers are
generalized.

| Recursive landing outcome | Direct | Managed support |
| --- | ---: | ---: |
| Rendered content | 507 | 525 |
| Redirect | 78 | 66 |
| Object view verified | 36 | 30 |
| Workspace home | 1 | 1 |
| Page not found | 12 | 12 |
| Feature unavailable | 16 | 23 |
| Drawer closed on landing | 0 | 1 |
| Drawer without verified subject | 10 | 14 |
| Fixture unavailable | 184 | 185 |
| Outside the mode's survey | 65 | 52 |
| Total ledger entries | 909 | 909 |

A rendered page confirms the destination within the tested context. It can have an empty or inaccessible data table. Object-view evidence also requires the matching resource in the visible view. For drawers, the check compares the read-only Form or JSON view and the name, namespace and type in the route state. A closed drawer or unconfirmed subject has its own outcome.

A fixture-unavailable outcome means there was no compatible subject for that browser check. A page-not-found or
feature-unavailable outcome applies to the tested tenant and access mode. For example, CloudLink has limited
availability and the AWS Transit Gateway site type has creation restrictions. Existing entitled fixtures are needed
to check those editors. [CloudLink
availability](https://docs.f5.com/distributed-cloud/how-to/networking/cloudlink/) · [F5 SaaS release
notes](https://docs.f5.com/distributed-cloud/changelog/saas-rel-notes/)

The 201 targeted follow-up records preserve outcomes by mode and the generalized context where the result was
reported. The earlier ledger remains visible when a later check supplies stronger evidence. The nine managed list
probes record HTTP 200 or 403 for the corresponding API list in each context. For example, row 39 returned 403 in
primary and 200 in demo. List authorization and rendering a matching object editor are separate checks.

## Popup behavior for automations

The generated catalog attaches a `popup` object to verified controls. Use the control's access mode and
parent route to choose the observation. The `trigger`, `selector`, and `readiness` fields describe when to
wait for the UI. The `obstruction` field describes the verified recovery or tells the automation to stop
the affected branch. The lookup command returns the contract with the same-page control.

```sh
npm run catalog:lookup -- ./catalog.json --label "Notification toast" --mode direct
```

| Surface | Browser state to verify |
| --- | --- |
| Notification toast | Confirm the visible toast is the element covering the native pager. Click its dedicated Close button once, hit-test Next again, and verify a table change after clicking it. |
| Support flyout | Activate Support and wait for new visible destination controls. |
| Modeless notifications | Activate the notification control and wait for the visible panel containing the notification component. |
| Read-only object drawer | Open the view route and verify the visible subject and its exact documented object read. |

Use hit testing before a pointer action. When the target remains obstructed or its readiness condition
doesn't settle, record the gap and stop that branch. The observations preserve the tested routes and
access modes. [Popup observations](https://github.com/f5-sales-demo/console/blob/main/evidence/observations/2026-12-30-console-popups.json)

## Corrections and withheld routes

The corrected snapshot retains 624 rows. It carries 13 changes, removes 13 rows for broken or misclassified destinations, and withholds 29 editor templates with unresolved managed-support subjects.

| Row or group | Reviewed disposition |
| --- | --- |
| 398, Certified Hardware | Use the Network Connect drawer with `namespace=shared`. The browser showed the matching platform object in primary direct and demo managed access. The former `system` binding left its subject unconfirmed. |
| 399–400, Cloud Credentials | Keep the Cloud Credentials list and its own drawer. The list and editor were checked in direct and managed access. The corrected rows qualify managed access and mark the parameters verified. |
| 312–313, Cloud User Account | Remove this Console list and overlay. The parent route returned Page not found and the overlay lacked a confirmed fixture. Cloud User Account remains a separately documented API resource. |
| 371 and 450, NFV Services and Root CA Certificates | Fresh direct and managed checks landed on the intended lists. The earlier managed redirects remain visible in the ledger. |
| 11 namespace overlays | Remove overlays where `objectType=namespace` described list context. Keep the corresponding policy and ACL lists. |
| 29 unresolved editors | Withhold the editor templates. Use a surviving list where applicable. Eight separately verified application editor rows remain available as alternate paths. |
| System-scope BGP ASN Set and Secret Policy Rule | Use their lists under the Holmes review. The application-scope editors remain in the corrected snapshot. |

The [JSON change records](https://github.com/f5-sales-demo/console/blob/main/vendor/console-links/catalog.json) link to original rows, surviving parent lists, and follow-up observations where present. Redirects in `aliases` are per-mode observations from the recursive ledger. Consult the later correction and fixture evidence when choosing a current route.

## Provenance

| Source | Snapshot and verification |
| --- | --- |
| Original KB | `kb-2026.12.3`, uncompressed SQLite SHA-256 `7a184767692229bf921995faa7b8f44b337597fb3d182d54e6cce129f5d0f419` |
| Corrected Holmes snapshot | `kb-2026.12.3-holmes-console.1`, uncompressed SQLite SHA-256 `22aceba260d9a5115506c99f1df6e25304d2deb88c366546f985f6464eafea93` |
| Correction recipe | Reviewed Holmes SQL dated 2026-12-23. Replaying it on the original snapshot reproduced all corrected route rows. |
| Browser audit | The catalog includes the normalized recursive ledger, DOM control inventory, tab replay, targeted fixture outcomes and sampled panels from the 2026-12-23 audit. |

The source hashes identify the historical upstream database inputs. The publication contains the Console route rows and generalized observation records as text. The provenance labels identify the source records and excerpts. [Catalog data model](../corpus/)

The unified catalog retains the source, access mode, and tested context for each observation.
A mode summary can show conflicting landings when different checks disagreed. A verification
result describes the sampled subject and context. A rendered link for a supplied name still
depends on that object's presence and your session's authorization.
