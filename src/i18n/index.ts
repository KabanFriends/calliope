import { en } from "./en.ts";
import { ja } from "./ja.ts";

export type { Catalog } from "./ja.ts";
export const catalogs = { ja, en } as const;
export type Language = keyof typeof catalogs;
