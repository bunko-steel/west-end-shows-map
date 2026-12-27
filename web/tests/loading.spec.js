/** The map must always appear, or say that it couldn't and offer to try again. */
import fs from "node:fs";
import { expect, test } from "@playwright/test";

const assets = new URL("./build/assets/", import.meta.url);

test("nothing imports the worker's own file, which Safari 18 would run twice", () => {
  const files = fs.readdirSync(assets).filter((name) => name.endsWith(".js"));
  const [worker] = files.filter((name) => name.startsWith("worker-"));
  expect(worker).toBeTruthy();
  const importers = files.filter((name) => {
    const code = fs.readFileSync(new URL(name, assets), "utf-8");
    return new RegExp(`(from|import\\(?)\\s*["'\`]\\./${worker}`).test(code);
  });
  expect(importers).toEqual([]);
});
