import dotenv from "dotenv";
import { z } from "zod";

dotenv.config({ override: true });

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().int().positive().default(4000),
  DATABASE_URL: z.string().min(1),
  FRONTEND_URL: z.string().url().default("http://localhost:5173"),
  AUTH_SECRET: z.string().default("dev-auth-secret-change-me")
});

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  console.error("Configuracion de entorno invalida:");
  console.error(parsed.error.format());
  process.exit(1);
}

export const env = parsed.data;
