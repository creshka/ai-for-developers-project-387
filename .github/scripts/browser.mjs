import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdir, writeFile } from "node:fs/promises";
import { chromium } from "playwright";
import { createWebApp } from "../../server/app.ts";

const output = process.env.BROWSER_OUTPUT ?? "coverage/browser";
await mkdir(output, { recursive: true });
const sha = execFileSync("git", ["rev-parse", "HEAD"], { encoding: "utf8" }).trim();
const result = { sha, status: "failed", guestBooking: false, dateFilter: "not tested" };
console.log("Testing", sha);
if (process.env.EXPECTED_SHA) assert.equal(sha, process.env.EXPECTED_SHA);

const app = createWebApp({ now: () => new Date("2026-12-14T05:30:00Z") });
const url = await app.listen({ port: 0, host: "127.0.0.1" });
let browser;
try {
  browser = await chromium.launch();
  const context = await browser.newContext({
    timezoneId: "America/Los_Angeles",
    viewport: { width: 1280, height: 900 },
  });
  context.setDefaultTimeout(6000);
  await context.tracing.start({ screenshots: true, snapshots: true });
  const page = await context.newPage();
  const owner = await context.newPage();
  const schedule = owner.getByRole("region", { name: "Предстоящие встречи" });
  try {
    await owner.goto(url + "/admin");
    await schedule.getByText("Пока нет предстоящих встреч.").waitFor();
    for (const [day, name, email] of [
      [14, "Анна", "anna@example.org"],
      [15, "Пётр", "petr@example.org"],
    ]) {
      await page.goto(url + "/booking");
      await page.getByRole("button", { name: "Консультация" }).click();
      if (day === 15) await page.getByRole("button", { name: /15 декабря/ }).click();
      await page.getByRole("radio", { name: "09:00" }).check();
      await page.getByLabel("Имя", { exact: true }).fill(name);
      await page.getByLabel("Электронная почта").fill(email);
      await page.getByRole("button", { name: "Подтвердить запись" }).click();
      await page.getByRole("heading", { name: "Запись подтверждена" }).waitFor();
    }
    await owner.reload();
    const anna = schedule.getByText("anna@example.org");
    const petr = schedule.getByText("petr@example.org");
    await anna.waitFor();
    await petr.waitFor();
    result.guestBooking = true;
    console.log("PASS guest booking → owner schedule");

    const date = schedule.locator('input[type="date"]');
    if (await date.count()) {
      // 09:00 Moscow is still the previous calendar day in Los Angeles.
      await date.fill("2026-12-14");
      await petr.waitFor({ state: "hidden" });
      await anna.waitFor();
      await owner.screenshot({ path: output + "/filtered.png", fullPage: true });
      await date.fill("2026-12-15");
      await anna.waitFor({ state: "hidden" });
      await petr.waitFor();
      await date.fill("2026-12-16");
      await petr.waitFor({ state: "hidden" });
      await schedule.getByRole("status").waitFor();
      await owner.setViewportSize({ width: 360, height: 820 });
      await owner.evaluate(() => document.fonts.ready);
      assert(await owner.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      await schedule.getByRole("button", { name: "Все встречи" }).click();
      assert.equal(await date.inputValue(), "");
      await anna.waitFor();
      await petr.waitFor();
      result.dateFilter = "passed";
      console.log("PASS Moscow date, empty day, narrow screen and reset");
    } else if (process.env.REQUIRE_FILTER === "true") {
      result.dateFilter = "missing";
      console.error("FAIL no date filter in owner schedule");
      process.exitCode = 42;
    }
  } finally {
    await owner.screenshot({ path: output + "/schedule.png", fullPage: true });
    await context.tracing.stop({ path: output + "/trace.zip" });
  }
  if (!process.exitCode) result.status = "passed";
} finally {
  await writeFile(output + "/result.json", JSON.stringify(result, null, 2));
  await browser?.close();
  await app.close();
}
