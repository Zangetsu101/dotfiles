# Coding standards

## Events

- Prefer event subscriptions over polling when the system provides them. Use polling when events are unavailable or unreliable.

## Performance

- Run independent async operations concurrently. Use `Promise.all` when all must succeed, or `Promise.allSettled` when every outcome is needed.

## React

Some rules name a feature that needs a recent React version or React Compiler, such as `useEffectEvent`, ref callback cleanups, Suspense for data, `use`, form actions, or `useOptimistic`. Apply such a rule only when the installed React version and renderer support the feature.

### Components and hooks

- Move render helpers into module-level components with explicit props when they represent a named UI element, such as a chip, row, card, field, or section, especially when they own interaction, conditional rendering, or styling. Keep helpers inline when they only format a value or assemble a small markup fragment.
- Prefer `ReactNode` over `() => ReactNode`. Use render props when the caller needs to supply data to render the content.
- When a component joins independent parts, or uses boolean or mode props to show or hide parts, make it a compound component or accept the parts as `children`. Each caller then composes only the parts that it needs.
- Keep each piece of state in the component that owns it. To reset the state of a child, give the child a new `key`, or lift the state into the parent and pass it down. A counter that a parent increments to make a child reset its state shows that the state has the wrong owner.
- Read the current state from the render scope. Use a ref or a cache getter such as `getQueryData` only in code that runs outside render, such as an Effect or a subscription.
- Prefer `useEffectEvent` over `useCallback` for callbacks that belong to Effects and need the latest props or state without restarting the Effect.
- Prefer a ref callback that returns a cleanup over `useEffect` for setup or cleanup tied to a node's mount lifecycle. Keep the ref callback stable across re-renders, because React runs the cleanup and attaches the ref again when the callback changes. React Compiler keeps it stable. Without the compiler, memoize it with `useCallback` or define it at module scope.
- When React Compiler is enabled, write plain functions and values. Use `useCallback`, `useMemo`, or `memo` only when code needs a stable reference that the compiler does not give, such as a value that uncompiled code compares by reference.

### Data

- Load async data with the query hook of the data library that the project uses, such as `useSuspenseQuery` or `useQuery` in TanStack Query. When the project has no data library, pass a cached promise to `use`. Keep data loading out of `useEffect`.
- Use the suspending form of the read, under a Suspense boundary and an error boundary. Let the boundaries handle loading and errors, and keep the component free of its own checks on loading and error state. When a read must not suspend, use the non-suspending hook of the data library. Use the `suspense-screen-design` skill to place the boundaries.
- Write data that a query caches through the mutation API of the data library, such as `useMutation` in TanStack Query. Update or invalidate the cache in its callbacks, and use its pending state to disable the controls.
- When a state update makes a read suspend, keep the current UI on screen:
  - Use a transition (`useTransition` or a form action) when the whole UI can wait for the new data. When one action writes data and then makes such an update, await the mutation inside the transition. Use the form of the mutation that returns a promise, such as `mutateAsync` in TanStack Query.
  - Use `useDeferredValue` when part of the UI must show the new value at once, such as the text in a search box, or when the value comes from props. Pass the deferred value to the suspending reads, and mark the old content as stale. The `suspense-screen-design` skill gives the rules for stale content.
- When the project has no data library, run the async write in a transition and use the pending state of the transition to disable the controls. A transition replaces hand-written pending flags and refs that block repeat calls.
- To show the result of a mutation before it completes, apply `useOptimistic` to the data that the UI already renders, such as the list of people. Render the optimistic data with the same code as the confirmed data, so children receive the same props for pending and confirmed items.

## Jetpack Compose

- When an async result decides an action, such as a save, load it in the ViewModel, not in a composable effect.

## Commit messages

- Use Conventional Commits.

## GitHub Actions

- Use the latest stable release or tag for every added or updated GitHub Action. Verify each version against upstream rather than relying on memory.
