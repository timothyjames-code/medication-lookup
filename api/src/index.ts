import { createApp } from "./app.js";
import { openDatabase, resolveDatabasePath } from "./db.js";

const port = Number(process.env.PORT) || 3001;
const databasePath = resolveDatabasePath();
const app = createApp({ database: openDatabase(databasePath) });

app.listen(port, () => {
  console.log(`API listening on http://localhost:${port}`);
  console.log(`Medication lists database: ${databasePath}`);
});
