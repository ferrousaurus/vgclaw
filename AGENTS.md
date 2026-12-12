# Repository guidance

- `mise.toml` selects Aspire 17, Node 26 and pnpm 12. `app/` and `aspire/` are separate pnpm projects with separate lockfiles; install dependencies in each directory.
- `app/` is the TanStack Start frontend. Follow `app/AGENTS.md` for its route generation, aliases and verification commands; its README is a Vite starter leftover.
- `aspire/apphost.mts` orchestrates the app's pnpm `dev` script alongside Redis (`cache`) and PostgreSQL (`db`). From `aspire/`, run `pnpm dev` to start the apphost or `pnpm build` to type-check/compile it. Running the frontend alone from `app/` does not start those resources.
- The apphost imports and compiles modules under `aspire/.aspire/modules/`, an ignored directory; do not treat these as hand-maintained source. The apphost build is separate from the frontend build.
