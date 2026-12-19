import app from "./app.js";
import { env } from "./config/env.js";
import { connectDB } from "./config/db.js";

connectDB()
  .then(() => {
    app.listen(env.port, () => console.log(`Bechedaw API listening on port ${env.port}`));
  })
  .catch((error) => {
    console.error("Could not start the server:", error.message);
    process.exit(1);
  });
