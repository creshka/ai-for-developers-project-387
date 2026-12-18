import { browserFixture } from "./fixtures/browser.ts";
import { test, expect } from "vitest";
import { readJson } from "./contract.ts";
import type { EventType } from "../generated/sdk/index.ts";

const now = () => new Date("2026-12-14T05:30:00Z");

async function seed(url: string) {
  const types: EventType[] = await readJson(await fetch(url + "/api/event-types"));
  async function book(
    type: EventType,
    startsAt: string,
    guestName: string,
    guestEmail: string,
    comment?: string,
  ) {
    const response = await fetch(url + "/api/bookings", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        eventTypeId: type.id,
        startsAt,
        guestName,
        guestEmail,
        comment,
      }),
    });
    expect(response.status).toBe(201);
    return readJson(response, "post");
  }
  await book(types[0], "2026-12-14T06:00:00Z", "Анна", "anna@example.org", "Первый комментарий");
  await book(types[1], "2026-12-14T07:00:00Z", "Борис", "boris@example.org");
  await book(types[2], "2026-12-15T06:00:00Z", "Пётр", "petr@example.org", "Второй комментарий");
  return types;
}

test(
  "выбор даты фильтрует предстоящие встречи по московскому дню без новых запросов",
  { timeout: 30000 },
  async (testContext) => {
    const { url, context } = await browserFixture(testContext, 1280, now);
    await seed(url);
    const owner = await context.newPage();
    let bookingRequests = 0;
    owner.on("request", (request) => {
      const path = new URL(request.url()).pathname;
      if (request.method() === "GET" && path === "/api/bookings") bookingRequests++;
    });
    await owner.goto(url + "/admin");
    const schedule = owner.getByRole("region", { name: "Предстоящие встречи" });
    await schedule.getByText("anna@example.org").waitFor();
    await schedule.getByText("petr@example.org").waitFor();

    const initialItems = await schedule.locator("li").allInnerTexts();
    expect(initialItems).toHaveLength(3);
    expect(initialItems[0]).toContain("14 декабря");
    expect(initialItems[0]).toContain("09:00–09:15");
    expect(initialItems[0]).toContain("Знакомство");
    expect(initialItems[0]).toContain("Анна · anna@example.org");
    expect(initialItems[0]).toContain("Первый комментарий");
    expect(initialItems[1]).toContain("Консультация");
    expect(initialItems[1]).toContain("Борис · boris@example.org");
    expect(initialItems[2]).toContain("15 декабря");
    expect(initialItems[2]).toContain("Подробное обсуждение");
    expect(initialItems[2]).toContain("Пётр · petr@example.org");
    expect(initialItems[2]).toContain("Второй комментарий");
    expect(bookingRequests).toBe(1);

    const date = schedule.getByLabel("Дата встречи");
    expect(await date.getAttribute("type")).toBe("date");
    expect(await date.inputValue()).toBe("");

    await date.fill("2026-12-14");
    await schedule.getByText("petr@example.org").waitFor({ state: "hidden" });
    await schedule.getByText("anna@example.org").waitFor();
    await schedule.getByText("boris@example.org").waitFor();
    expect(await schedule.locator("li").allInnerTexts()).toEqual(initialItems.slice(0, 2));

    // 09:00 по Москве — это ещё 13 декабря в часовом поясе браузера America/Los_Angeles.
    await date.fill("2026-12-13");
    await schedule.getByText("anna@example.org").waitFor({ state: "hidden" });
    expect(await schedule.locator("li").count()).toBe(0);

    await date.fill("2026-12-15");
    await schedule.getByText("anna@example.org").waitFor({ state: "hidden" });
    await schedule.getByText("petr@example.org").waitFor();
    expect(await schedule.locator("li").allInnerTexts()).toEqual(initialItems.slice(2));

    // Произвольная дата без встреч оставляет фильтр доступным для изменения.
    await date.fill("2026-12-16");
    await schedule.getByText("petr@example.org").waitFor({ state: "hidden" });
    expect(await schedule.locator("li").count()).toBe(0);
    expect(await date.isVisible()).toBe(true);
    await date.fill("2026-12-14");
    await schedule.getByText("anna@example.org").waitFor();
    expect(await schedule.locator("li").allInnerTexts()).toEqual(initialItems.slice(0, 2));

    await date.fill("");
    await schedule.getByText("petr@example.org").waitFor();
    expect(await schedule.locator("li").allInnerTexts()).toEqual(initialItems);
    expect(bookingRequests).toBe(1);
    expect(owner.url()).toBe(url + "/admin");
  },
);
