# Test Doubles and External Seams

Run owned collaborators for real across the seam. Substitute only **external seams**—third-party APIs, network, databases, clock, randomness, and filesystem—in this order of preference:

1. **Local stand-in** (test DB, temp directory, local HTTP server / MSW)
2. **In-memory fake** — when a fake implements non-trivial semantics (filtering, ordering, concurrency, error modes), back it with a contract suite run against both the fake and the real adapter
3. **Stub or mock** — last resort for true external seams without a practical stand-in or fake

## When a test needs too many doubles

Substituting more than two domain seams (excluding platform shims required by the test runner) to test one behavior signals a seam or design problem, not a mocking problem. Stop and reshape before stacking doubles:

- **Tangled logic and I/O:** extract decision logic into a pure module testable with zero doubles, leaving a thin I/O shell.
- **Wrong layer:** move the test to a deeper seam backed by real collaborators or a local stand-in.

## Designing external seams for substitution

At external seams, design interfaces that accept a stand-in, fake, or mock cleanly:

**1. Use dependency injection**

Pass external dependencies in rather than creating them internally:

```typescript
// Easy to mock
function processPayment(order, paymentClient) {
  return paymentClient.charge(order.total);
}

// Hard to mock
function processPayment(order) {
  const client = new StripeClient(process.env.STRIPE_KEY);
  return client.charge(order.total);
}
```

**2. Prefer SDK-style interfaces over generic fetchers**

Create specific functions for each external operation instead of one generic function with conditional logic:

```typescript
// GOOD: Each function is independently mockable
const api = {
  getUser: (id) => fetch(`/users/${id}`),
  getOrders: (userId) => fetch(`/users/${userId}/orders`),
  createOrder: (data) => fetch('/orders', { method: 'POST', body: data }),
};

// BAD: Mocking requires conditional logic inside the mock
const api = {
  fetch: (endpoint, options) => fetch(endpoint, options),
};
```

The SDK approach means:
- Each mock returns one specific shape
- No conditional logic in test setup
- Easier to see which endpoints a test exercises
- Type safety per endpoint
