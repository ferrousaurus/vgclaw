# VGClaw

## Set up Discord sign-in

1. **Create an application** in the [Discord Developer Portal](https://discord.com/developers/applications).
2. **Set your credentials.** On the Discord application's **OAuth2** page, copy the client ID and client secret. Set `DISCORD_CLIENT_ID` and `DISCORD_CLIENT_SECRET` in `.env.local` for development or in your hosting environment for deployments.
3. **Register the callback.** Under **OAuth2 → Redirects**, add `http://localhost:5173/api/auth/callback/discord` for local development. Aspire pins the VGClaw HTTP endpoint to port `5173` and sets `BETTER_AUTH_URL` to that endpoint. For deployments, register your `BETTER_AUTH_URL` followed by `/api/auth/callback/discord` instead.

Discord sign-in creates an account for new users. This change does not migrate existing password accounts to Discord.

## Choose a theme

Signed-in users, including accounts pending admin approval, can switch between **Pokémon Emerald** (`emerald`, default) and **Pokémon Red & Blue** (`red-blue`). Open your profile avatar menu in the header, select **THEME**, and pick a theme in the modal. Visitors who are not signed in see the default `emerald` theme.

VGClaw stores your selection in the `user.theme` Postgres column instead of browser `localStorage`. Reloading the page or signing in on another device reads that preference from your account in the database.

Apply the database migration that adds `user.theme` before starting an app build that uses it. Running `pnpm dev` starts Aspire, which runs `drizzle-kit generate` and `drizzle-kit migrate` automatically before starting Vite. If you start the app without Aspire, see [Run without Aspire](#run-without-aspire) to start Postgres and Redis with Compose and run `pnpm db:migrate` before starting Vite.

## Run without Aspire

`pnpm dev` starts Aspire, which is macOS-only. On any machine with Docker, start the backing services with Compose and keep the app and migrations on the host.

1. **Start Postgres and Redis.** Run `docker compose up -d`. To also start PgAdmin and RedisInsight, run `docker compose --profile tools up -d`; PgAdmin listens on `http://localhost:5050` and RedisInsight listens on `http://localhost:5540`.

2. **Add the connection values to `.env.local`.** The credentials are local development defaults only:

   - `DATABASE_URL=postgres://postgres:postgres@localhost:5432/db`
   - `REDIS_URL=redis://localhost:6379`

   If a host port is already in use, change the host side of the port mapping in `docker-compose.yml` and update these URLs to match.

3. **Generate `BETTER_AUTH_SECRET`.** Run this command and put the output in `.env.local`:

   ```sh
   LC_ALL=C tr -dc 'A-Za-z0-9' < /dev/urandom | head -c 64
   ```

   The result is at least 48 characters long, with uppercase, lowercase, and numeric characters and no special characters, matching the secret Aspire generates.

4. **Set `BETTER_AUTH_URL`.** Add `BETTER_AUTH_URL=http://localhost:5173` to `.env.local`.

5. **Run the migrations, then start the app.** Export `DATABASE_URL` in your shell first, because `drizzle-kit` does not read `.env*` files and `drizzle.config.ts` fails at load time without it:

   ```sh
   export DATABASE_URL=postgres://postgres:postgres@localhost:5432/db
   pnpm db:migrate
   pnpm vite:dev
   ```

   Unlike `pnpm db:migrate`, `pnpm vite:dev` loads `.env.local` through varlock.

6. **Add the remaining required values.** Sign-in needs `DISCORD_CLIENT_ID` and `DISCORD_CLIENT_SECRET`, which [Set up Discord sign-in](#set-up-discord-sign-in) describes, including the `http://localhost:5173/api/auth/callback/discord` redirect. Chat needs `OPENROUTER_API_KEY`.

`docker compose down` stops the services and keeps the Postgres data in the `pgdata` volume. `docker compose down -v` stops the services and deletes the data.

## React + TypeScript + Vite

This template provides a minimal setup to get React working in Vite with HMR and some Oxlint rules.

Currently, two official plugins are available:

- [@vitejs/plugin-react](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react) uses [Oxc](https://oxc.rs)
- [@vitejs/plugin-react-swc](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react-swc) uses [SWC](https://swc.rs/)

## React Compiler

The React Compiler is enabled on this template. See [this documentation](https://react.dev/learn/react-compiler) for more information.

Note: This will impact Vite dev & build performances.
You can also try [the experimental native React Compiler support in plugin-react](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react/README.md#rust-react-compiler) by using `compiler: true` in the plugin options instead of using the Babel plugin.

## Expanding the Oxlint configuration

If you are developing a production application, we recommend enabling type-aware lint rules by installing `tsrs` and editing `oxlint.config.ts`:

```ts
import { defineConfig } from "oxlint";

export default defineConfig({
  plugins: ["react", "typescript", "oxc"],
  options: {
    typeAware: true,
  },
  rules: {
    "react/rules-of-hooks": "error",
    "react/only-export-components": ["warn", { allowConstantExport: true }],
  },
});
```

See the [Oxlint rules documentation](https://oxc.rs/docs/guide/usage/linter/rules) for the full list of rules and categories.
