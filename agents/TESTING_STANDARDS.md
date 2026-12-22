# Testing standards

## Behavioral tests

- Drive setup and verify observable behavior through public interfaces rather than internal cache keys, raw SQL hooks, or private stores. Keep production code free of test-only exports, hooks, or parameters.
- Assert observable outputs or state read back through the interface. Check call counts, call order, or mock arguments only for fire-and-forget external seams whose effects cannot be read back.
- Write expected outcomes as literals or an explicit input/expected table, independent of implementation constants or logic. Keep test bodies free of branches and loops that derive expected values.
- Run owned collaborators for real across the seam. Substitute only external seams (third-party services, network, clock, randomness, I/O), preferring local stand-ins or in-memory fakes over mocks. When a behavior needs doubles for owned collaborators, extract its decision logic into a pure module or test it at a deeper seam.
- For configurable limits, set explicit values and test below, at, and above each boundary. Use at least two limits to catch ignored configuration. Assert production defaults only when they are explicit product requirements.
- Isolate each test's state: give every test fresh stores, databases, and reset doubles, and restore changed environment variables to their original value or absence.
- Cover every bug fix with a new or existing test at a public seam that turns red on the defect.
- When a change deletes an output, such as a UI element, test the behavior that remains. The deletion needs no test of its own, even when it fixes a bug. An added assertion that the deleted output is absent is a _change detector_: delete it. Keep an absence assertion on an output that the code still produces in another state.
