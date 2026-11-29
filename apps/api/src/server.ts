import { serve } from "@hono/node-server";
import { loadSpellChecker } from "bengali-spell-checker/node";
import { createApp } from "./app.ts";

const port = Number(process.env.PORT ?? 8787);
const checker = loadSpellChecker();

serve({ fetch: createApp(checker).fetch, port }, (info) => {
  console.log(`Listening on http://localhost:${info.port}`);
});

checker.then(
  () => console.log("Dictionary ready"),
  (error: unknown) => {
    console.error(error);
    process.exitCode = 1;
  },
);
