import type { ImageMetadata } from "astro";
import type { Lang } from "./i18n.ts";

// Screenshots come from `pnpm screenshots`. A missing one leaves its step without a picture instead of failing the build.
const files = import.meta.glob<{ default: ImageMetadata }>("../assets/shots/**/*.png", { eager: true });

export function shot(lang: Lang, name: string): ImageMetadata | undefined {
  return (files[`../assets/shots/${lang}/${name}.png`] ?? files[`../assets/shots/any/${name}.png`])?.default;
}
