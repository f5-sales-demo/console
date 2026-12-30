# Console survey route-by-mode coverage

The [December 30, 2026 coverage report](./2026-12-30-console-survey.json) includes the 977 templates from the
pinned release and 34 additional discovery candidates. Each row has separate direct and managed-support
records. The report names published templates and assigns opaque sequential IDs to discovery candidates.
The independent managed-support reopens supply the outcomes for the ten candidates originally queued in
direct access alone. [Pinned catalogue release](https://github.com/f5-sales-demo/console/releases/tag/catalog-v1.2.0)

Each mode records the initial navigation, independent replay, and discovery pass when available. An outcome
describes what the browser confirmed. The interaction and response fields separately describe the scope of
the evidence. A null visit or coverage field means that phase or evidence was not recorded. A redirect's
destination ID points to another row when present in the report. A replay conflict remains visible as reported
by the survey.

The primary evidence-gap count follows the survey checkpoint's gap predicate. The report separates the
checkpoint's gaps from its combined count after adding the ten managed reopens. A completed discovery
pass can corroborate a page whose initial interactions were pending. The corroboration flag requires the same
concrete scoped landing on the initial visit, independent replay, and discovery, with complete replay and
discovery evidence and no conflict or scheduled retry. A flagged record retains its primary gap.

A fixture gap, a policy block, an access denial, or an inconclusive outcome remains specific to the observed
access mode and context. The report preserves gaps and conflicting observations for the next refresh.
[Survey issue](https://github.com/f5-sales-demo/console/issues/680)
