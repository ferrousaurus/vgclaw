# Repository guidance

- Use `pnpm`.
- Run `pnpm run dev` to start TanStack Start on port 3000 by default. The README and `index.html` are Vite starter leftovers; `src/router.tsx` exports `getRouter`, and `src/routes/__root.tsx` wires up the document shell.
- Define routes in `src/routes/`. The `/` route delegates to `src/pages/index.tsx`. Do not hand-edit `src/routeTree.gen.ts`; start the dev server to regenerate it after adding, moving, or removing route files, before type-checking.
- Shared Mantine and React Query providers live in `src/components/utils/Providers.tsx`. The root route imports global CSS. The `#components/*.tsx` and `#styles/*.css` aliases require file extensions and are defined in `package.json`.
- Run `pnpm run lint` for Oxlint, `pnpm exec tsc -b` for a type-check without bundling, or `pnpm run build` for TypeScript followed by the Vite build. Use `tsc -b`, not plain `tsc`, because the root config delegates to the app and Vite config projects. No test script is configured.
