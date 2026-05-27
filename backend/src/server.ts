import dotenv from "dotenv";

dotenv.config({ override: true });

import { app } from "./app.js";
import { env } from "./config/env.js";

app.listen(env.PORT, () => {
  console.log(`API ejecutandose en http://localhost:${env.PORT}`);
});
