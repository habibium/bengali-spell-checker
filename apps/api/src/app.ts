import { Hono } from "hono";
import { cors } from "hono/cors";
import type { SpellChecker } from "bengali-spell-checker";

const MAX_TEXT_LENGTH = 100_000;
const DEFAULT_LIMIT = 5;
const LIMIT_ERROR = "limit must be an integer from 1 to 20";

export function createApp(checker: SpellChecker | Promise<SpellChecker>) {
  let ready = true;
  if (checker instanceof Promise) {
    ready = false;
    void checker.then(
      () => {
        ready = true;
      },
      () => {
        // Leave `ready` false. Handlers await the same promise and surface the rejection.
      },
    );
  }

  const app = new Hono().basePath("/api");

  app.use(
    cors({
      origin: ["https://hoppscotch.io", "http://localhost:3000"],
    }),
  );

  app.get("/health", (c) => c.json({ ready }));

  app.post("/check", async (c) => {
    let body: unknown;
    try {
      body = await c.req.json();
    } catch {
      return c.json({ error: "Invalid JSON" }, 400);
    }

    if (typeof body !== "object" || body === null) {
      return c.json({ error: "text must be a string" }, 400);
    }

    const { text, suggestions, limit } = body as {
      text?: unknown;
      suggestions?: unknown;
      limit?: unknown;
    };

    if (typeof text !== "string") return c.json({ error: "text must be a string" }, 400);
    if (text.length > MAX_TEXT_LENGTH) {
      return c.json({ error: "text must be at most 100000 characters" }, 413);
    }
    if (suggestions !== undefined && typeof suggestions !== "boolean") {
      return c.json({ error: "suggestions must be a boolean" }, 400);
    }

    const parsedLimit = jsonLimit(limit);
    if (parsedLimit === undefined) return c.json({ error: LIMIT_ERROR }, 400);

    const loaded = await checker;
    const misses = loaded.check(text);
    if (suggestions === false) {
      return c.json({
        misspellings: misses.map(({ word, start, end }) => ({ word, start, end })),
      });
    }
    return c.json({
      misspellings: misses.map((token) => ({
        word: token.word,
        start: token.start,
        end: token.end,
        suggestions: loaded.suggest(token.word, parsedLimit),
      })),
    });
  });

  app.get("/suggest", async (c) => {
    const word = c.req.query("word");
    if (!word) return c.json({ error: "word is required" }, 400);

    const parsedLimit = queryLimit(c.req.query("limit"));
    if (parsedLimit === undefined) return c.json({ error: LIMIT_ERROR }, 400);

    const loaded = await checker;
    const correct = loaded.correct(word);
    return c.json({
      word,
      correct,
      suggestions: correct ? [] : loaded.suggest(word, parsedLimit),
    });
  });

  return app;
}

function jsonLimit(value: unknown): number | undefined {
  if (value === undefined) return DEFAULT_LIMIT;
  if (typeof value !== "number" || !limitInRange(value)) return undefined;
  return value;
}

function queryLimit(value: string | undefined): number | undefined {
  if (value === undefined) return DEFAULT_LIMIT;
  if (!/^\d+$/.test(value)) return undefined;
  const parsed = Number(value);
  return limitInRange(parsed) ? parsed : undefined;
}

function limitInRange(value: number): boolean {
  return Number.isInteger(value) && value >= 1 && value <= 20;
}
