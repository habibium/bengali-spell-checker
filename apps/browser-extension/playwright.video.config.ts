import { defineConfig } from "@playwright/test";
import base from "./playwright.config.ts";

export default defineConfig({ ...base, testMatch: "store-video.ts", timeout: 600_000 });
