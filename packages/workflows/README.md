# @romserve/workflows

Top-level orchestrators. The only package permitted to touch more than one
domain — every other package talks solely to its own repositories and Services.

## Flows

### `ImportFlow`

`importDirectory(path)` — scan, hash, DAT-classify, write to the CAS, persist.

### `ProjectCollectionFlow`

```
projectCollection (id: CollectionId) => Effect<ProjectionOutcome, ...>
```

Resolve a collection, render its layout, write the projection:

```
SmartCollectionRepository.findById
  → SmartCollectionEngine.resolve      (which games)
    → planProjection                   (what they are called)
      → ProjectionWriter.reconcile     (put them there)
```

`SmartCollectionEngine` never learns what a symlink is; `ProjectionWriter` never
learns what a rating is. This flow is the single coupling point, by design.

**There is no branch on `materialization` anywhere in the flow.** The mode
selects which `ProjectionWriter` Layer is provided when the flow is constructed.
The test suite proves this by running one test body twice, changing only the
Layer — if the abstraction leaked, the shared body could not pass for both.

`ProjectionOutcome` carries the projection report plus the render-time `skipped` and
`collisions` lists, so a caller can surface "these games did not make it" without
the sync itself failing.

## Helpers

### `planProjection`

`(candidates, layout) => ProjectionPlan` — pure, no IO, where `ProjectionPlan`
is `{ specs, skipped, collisions }`.

The three steps read: the **engine** picks _which games_, **planProjection**
decides _what they are called_, the **writer** puts them there.

It lives here rather than in `targets` because it bridges a `Layout`
(collections) and a `LinkSpec` (targets), which only an orchestrator may do.
