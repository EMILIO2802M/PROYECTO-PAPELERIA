import dotenv from "dotenv";

dotenv.config({ override: true });
import { defineConfig } from "prisma/config";

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
  },
  datasource: {
    adapter: "sqlserver",
    url: process.env["DATABASE_URL"],
  },
});
