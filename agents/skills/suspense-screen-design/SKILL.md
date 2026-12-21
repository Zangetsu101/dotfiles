---
name: suspense-screen-design
description: Place Suspense and error boundaries when building or refactoring React screens, adding a data read or useSuspenseQuery, designing loading skeletons or retry fallbacks, or keeping previous content visible during transitions.
---

Design boundaries around data dependencies and around what must load, reveal, or fail together. Start with the default behavior of React and the data library.

**Custom coordination** is code that manages loading, transitions, or error state by hand: an effect, status observer, copied data snapshot, loading flag, custom promise gate, hold timer, session key, or custom error boundary. Add custom coordination only for an agreed product requirement. Before adding it, state the extra state and machinery it introduces and confirm the user prefers it over React and query defaults.

## Boundaries and state

- **Reveal and failure groups:** Group regions that must show a consistent snapshot under one boundary. Use sibling boundaries when regions can load and recover independently. Nest a boundary only for a real data dependency.
- **Parallel reads:** Start independent reads at the same time. Two `useSuspenseQuery` calls in one component run sequentially because the first suspends before the second starts; use `useSuspenseQueries` or a prefetch instead.
- **Boundary placement:** A fallback replaces everything inside its boundary. Place each suspending reader below its boundary, and keep controls or regions that already have their data above it (for example, an item picker above the item-details boundary) so they stay mounted through loading, errors, and retry.
- **Shared state:** Put shared state in the nearest common owner of its consumers. When initial state depends on fetched data, suspend on that read first and mount the state owner inside the boundary so `useState` initializes directly from the loaded data.
- **Fallbacks:** Use separate components for ready content, skeletons, and error fallbacks. Compose larger fallbacks from the same layout pieces, match the ready content's dimensions, and respect the reduced-motion setting.

## Scope changes, errors, and query libraries

- **Keep previous content during a scope change:** A **scope** is the input that selects the data (selected item, date, filter). Pass the scope through `useDeferredValue` or update it in `startTransition`. Compare the current scope with the deferred scope to detect staleness, signal the stale status clearly, disable actions that would act on the old scope, and keep labels and links that describe the content tied to the displayed data. Keeping previous content after an error is a separate requirement.
- **Clear error boundaries on scope change:** A tripped error boundary stays on its fallback until it resets or remounts; a prop change leaves it tripped. Choose one method:
  - A React `key` derived from the scope remounts the boundary and its subtree.
  - `resetKeys` from `react-error-boundary` clears the error while keeping healthy children mounted.
- **Query library contract** (check the installed library before adding manual fetch or reset logic; examples use TanStack Query):
  - Changing the query key selects a different cache entry, and the cache policy decides whether to fetch.
  - `useSuspenseQuery` suspends or throws only when it has no data. With cached data, it returns that data during a refresh and after a failed refresh; use `isFetching` and `error` for refresh feedback.
  - Wire refresh triggers in the data layer (invalidation after writes, app focus events).
  - Keep three operations separate:
    1. Clear the error boundary so its children render again.
    2. Call `reset()` from `QueryErrorResetBoundary`, wired to the error boundary's `onReset`, so failed queries can fetch again (after a Suspense query fails, TanStack Query disables `retryOnMount` until `reset()` runs, including when returning to a failed scope).
    3. Clear cached data with `resetQueries` only for an explicit requirement.
  - Keep each retry local to its data owner. Put a shared retry control in the common owner of the reads it recovers.

## Verification

Test every case that applies to the screen: first load, failure and retry, a scope change during a pending read, a return to a failed scope, and a failed cached refresh. Confirm that independent controls stay mounted, late results keep their original scope, and every piece of custom coordination traces to an agreed requirement.

## Upfront design walkthrough

Run this sequence when designing a new screen, planning a Suspense migration, or asked for boundary diagrams before editing code.

1. **Map dependencies and state:** Map each visible region to its data reads (prerequisite vs. independent, and each read's scope), identify every shared state owner, and list all existing custom coordination to audit.
2. **Decide updates and recovery:** For each boundary, answer every row of the table and resolve missing product decisions with the user (use `design-grill` or `prototype` when the choice is visual):

| Situation | Decision |
| --- | --- |
| First read | Which skeleton appears? Which controls stay usable? |
| Cached refresh | Does cached content stay usable? Where does refresh feedback show? |
| Scope change | Show the fallback, or keep previous content while the new scope loads? |
| Failure | Which error fallback replaces which area? Does a failed refresh keep cached data? |
| Retry | Which failed read retries? Which boundary clears its error? |

3. **Show the design:** Draw the component tree annotated with each boundary's suspending reads, pending fallback, error fallback, retry target, and reset conditions, plus state owners and controls outside boundaries. List each item of custom coordination with its agreed requirement and complexity cost; mark the rest for removal.

Finish the walkthrough when the user agrees to the tree and every retained item of custom coordination.
