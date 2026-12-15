import { drizzle } from "drizzle-orm/node-postgres";
import { ENV } from "varlock/env";

const db = drizzle(ENV.DATABASE_URL);

export default db;
