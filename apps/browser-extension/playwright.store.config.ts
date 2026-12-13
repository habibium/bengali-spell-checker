import { defineConfig } from "@playwright/test";
import base from "./playwright.config.ts";

export default defineConfig({ ...base, testMatch: "store-shots.ts", timeout: 180_000 });
