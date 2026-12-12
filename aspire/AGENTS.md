# Aspire apphost

- Run commands from this directory. This is a separate pnpm project from `../app`; install dependencies in each project.
- `apphost.mts` starts the sibling app's pnpm `dev` script with Redis (`cache`) and PostgreSQL (`db`) references. `pnpm dev` runs the apphost; running the frontend alone does not start those resources.
- The apphost imports generated, ignored `.aspire/modules/` code. Do not edit it by hand; `aspire restore` restores dependencies and generates the SDK. `aspire.config.json` pins the SDK and integrations to 17.0.1.
- `pnpm build` compiles the apphost and generated modules to `dist/apphost`; it does not build the frontend. `pnpm watch` watches that compilation, not the running apphost.
- There are no test or lint scripts in this project. For frontend-specific checks and generated files, see `../app/AGENTS.md`.
