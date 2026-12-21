import { QueryClient } from "@tanstack/react-query";
import { createRouter } from "@tanstack/react-router";
import { setupRouterSsrQueryIntegration } from "@tanstack/react-router-ssr-query";
import { routeTree } from "./routeTree.gen";

export function getRouter() {
  // One QueryClient per router instance. Start builds a router for every SSR
  // request, so caches are never shared between users; the browser keeps this
  // single client attached to its router for the whole session.
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: {
        // Prevents an immediate repeat read of server-rendered data on the
        // client after hydration (the recommended Start + Query pattern).
        // Freshness after mutations comes from explicit invalidations.
        staleTime: 30_000,
      },
    },
  });

  const router = createRouter({
    routeTree,
    scrollRestoration: true,
    context: { queryClient },
    // Router's built-in preload cache must not veto Query freshness decisions.
    defaultPreloadStaleTime: 0,
  });

  // Providers owns the QueryClientProvider wrapper, so the integration only
  // handles SSR dehydration, hydration, and streaming.
  setupRouterSsrQueryIntegration({ router, queryClient, wrapQueryClient: false });

  return router;
}

declare module "@tanstack/react-router" {
  // interface is required here: it merges with the generated Register
  // interface in src/routeTree.gen.ts; a type alias would collide with it.
  // eslint-disable-next-line typescript/consistent-type-definitions
  interface Register {
    router: ReturnType<typeof getRouter>;
  }
}
