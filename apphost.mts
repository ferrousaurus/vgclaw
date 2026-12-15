import { createBuilder } from "./.aspire/modules/aspire.mjs";

const builder = await createBuilder();

const redis = await builder.addRedis("cache").withRedisInsight();

const postgres = await builder.addPostgres("postgres").withPgAdmin();

const betterAuthSecret = await builder.addParameterWithGeneratedValue(
  "better-auth-secret",
  { minLength: 48, lower: true, upper: true, numeric: true, special: false },
  { secret: true, persist: true },
);

const drizzleGenerate = await builder
  .addExecutable("drizzle-generate", "pnpm", ".", [
    "exec",
    "drizzle-kit",
    "generate",
    "--config=drizzle.config.ts",
  ])
  .withReference(postgres)
  .waitFor(postgres)
  .withEnvironment("DATABASE_URL", await postgres.uriExpression())
  .withEnvironment("BETTER_AUTH_SECRET", betterAuthSecret);

const postgresdb = await postgres.addDatabase("db");
const databaseUrl = await postgresdb.uriExpression();

const drizzleMigrate = await builder
  .addExecutable("drizzle-migrate", "pnpm", ".", ["exec", "drizzle-kit", "migrate"])
  .withReference(postgresdb)
  .waitFor(postgresdb)
  .waitForCompletion(drizzleGenerate, { exitCode: 0 })
  .withEnvironment("DATABASE_URL", databaseUrl);

const app = await builder
  .addViteApp("vgclaw", ".", { runScriptName: "vite:dev" })
  .withPnpm()
  .withHttpEndpointCallback(async (endpoint) => {
    await endpoint.port.set(5173);
  })
  .withReference(redis)
  .waitFor(redis)
  .withEnvironment("REDIS_URL", await redis.uriExpression())
  .withReference(postgresdb)
  .waitFor(postgresdb)
  .withEnvironment("DATABASE_URL", databaseUrl)
  .withEnvironment("BETTER_AUTH_SECRET", betterAuthSecret)
  .waitForCompletion(drizzleMigrate, { exitCode: 0 });

app.withEnvironment("BETTER_AUTH_URL", app.getEndpoint("http"));

await builder.build().run();
