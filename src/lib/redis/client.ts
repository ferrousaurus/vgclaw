import { Redis } from "ioredis";
import { ENV } from "varlock/env";

const RedisClient = new Redis(ENV.REDIS_URL ?? "");

export default RedisClient;
