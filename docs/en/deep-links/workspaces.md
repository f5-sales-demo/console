---
title: Browse Console workspaces
---

Start with a workspace tile, then follow a sidebar group, submenu or landing-page tab. The paths below are relative to `/web/workspaces/{workspace}/`. Use the full path in the [unified catalog](../corpus/) when building a URL. The [downloadable workspace index](https://github.com/f5-sales-demo/console/releases/download/catalog-v1.1.0/workspaces.md) is generated from the release JSON.

The two access modes showed different tile landings for Bot and Risk Management and Multi-Cloud App Connect. Support Operations surfaced in managed support. A workspace with no observed tile can still have historical KB rows.

| Workspace | Slug | Direct tile landing | Managed-support tile landing | Original / corrected / ledger |
| --- | --- | --- | --- | ---: |
| Administration | `administration` | `tenant-settings/tenant-overview` | Same path | 16 / 16 / 17 |
| Application Traffic Insight | `ati` | `monitoring/dashboard` | Same path | 3 / 3 / 4 |
| Audit Logs & Alerts | `audit-logs-and-alerts` | `notifications/audit_logs` | Same path | 6 / 6 / 6 |
| BIG-IP Utilities | `big-ip-utilities` | `irules-library/irules` | Same path | 3 / 3 / 4 |
| Bot and Risk Management | `bot-defense` | `namespaces/{ns}/notifications/alerts` | `namespaces/{ns}/overview/monitor` | 30 / 29 / 51 |
| Clear View | `clear-view` | Tile not observed | Tile not observed | 3 / 3 / 0 |
| Client-Side Defense | `client-side-defense` | `namespaces/{ns}/monitoring/dashboard` | Same path | 10 / 9 / 16 |
| Content Delivery Network | `content-delivery-network` | `namespaces/{ns}/monitoring/performance` | Same path | 16 / 14 / 17 |
| DNS Management | `dns-management` | `overview/performance/dashboard` | Same path | 9 / 9 / 14 |
| Data Intelligence | `data-intelligence` | `workspace-info/about` | Same path | 3 / 3 / 4 |
| Delegated Access | `delegated-access` | `overview/tenants` | Same path | 2 / 2 / 3 |
| Distributed Apps | `distributed-apps` | `namespaces/{ns}/sites/site_map` | Same path | 78 / 72 / 163 |
| Internal Support | `internal-support` | Tile not observed | Tile not observed | 2 / 2 / 0 |
| Managed Service Provider | `managed-service-provider` | Tile not observed | Tile not observed | 6 / 6 / 0 |
| Mobile App Shield | `mobile-app-shield` | `workspace-info/about` | Same path | 1 / 1 / 2 |
| Multi-Cloud App Connect | `multi-cloud-app-connect` | `namespaces/{ns}/manage/load_balancers/http_loadbalancers` | `namespaces/{ns}/overview/applications/dashboard` | 99 / 95 / 180 |
| Multi-Cloud Network Connect | `multi-cloud-network-connect` | `manage/firewall/fast_acls` | Same path | 116 / 101 / 133 |
| NGINX One | `nginx-one` | `workspace-info/about` | Same path | 0 / 0 / 1 |
| Observability | `observability` | `namespaces/{ns}/synthetic-monitors/http-monitors/dashboard` | Same path | 16 / 15 / 23 |
| Routed DDoS | `ddos-and-transit-services` | `workspace-info/about` | Same path | 12 / 12 / 13 |
| Shared Configuration | `shared-configuration` | `security/app_firewall` | Same path | 78 / 69 / 84 |
| Support Operations | `support-operations` | Tile not observed | `namespaces/{ns}/manage/quota` | 2 / 2 / 5 |
| Usage & Billing | `billing` | `usage/usage_overview` | Same path | 6 / 6 / 6 |
| VoltShare | `voltshare` | `voltshare/requests` | Same path | 2 / 2 / 3 |
| Web App & API Protection | `web-app-and-api-protection` | `namespaces/{ns}/manage/load_balancers/http_loadbalancers` | Same path | 113 / 110 / 159 |
| Web App Scanning | `web-app-scanning` | `workspace-info/about` | Same path | 0 / 0 / 1 |
| Zero Trust Access | `zero-trust-access` | Tile not observed | Tile not observed | 34 / 34 / 0 |

## Follow the controls

| Workspace | Observed hierarchy | Destination or interaction |
| --- | --- | --- |
| Administration | IAM → Groups | `iam/groups` in both modes |
| Multi-Cloud App Connect | Manage → Load Balancers → Origin Pools | Namespace list in both modes. The [route guide](../route-templates/#read-only-configuration-drawers) shows its object drawer |
| Multi-Cloud App Connect | Landing-page tabs → Traffic Graph | `overview/applications/app_traffic` in the managed-support landing survey |
| Multi-Cloud Network Connect | Manage → Networking → BGP Peers & Policies | Group destination redirected to the BGP Peers child in both modes |
| DNS Management | Overview → Performance → Requests | `overview/performance/requests` in both modes |
| Observability | Landing-page tabs → All Monitors | `namespaces/{ns}/synthetic-monitors/http-monitors/all-monitors` in both modes |
| Support Operations | Manage → Quota | `namespaces/{ns}/manage/quota` in managed support |

For the full menu hierarchy, select a workspace and mode from `navigation`. Each record includes the exact visible label, its parent group, the control role, an optional destination and the evidence from the DOM inventory. A greater-than separator in a parent label, such as `Manage › Load Balancers`, denotes nesting.

```sh
jq -r --arg workspace multi-cloud-app-connect --arg mode managed_support '
  .navigation[] | select(.workspace == $workspace and .mode == $mode)
  | [.parent, .label, .role, (.url_template // ""), .evidence] | @tsv
' corpus/catalog.json
```

For subject-level navigation, `panels` records the sampled App Connect **LB Performance Monitoring** and WAAP **LB
Security Monitoring** panels. Metrics and Traffic had child links in the App Connect panel. In WAAP, API Endpoints,
Security Analytics and Requests had child links. Both panels also recorded tab controls with no href. Use
`tab_checks` to see whether a click selected the tab, stayed at its parent URL or navigated to another route.

[Route templates](../route-templates/) · [Browse the corpus](../corpus/) · [Verification evidence](../evidence/)
