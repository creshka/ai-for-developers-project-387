import { browserFixture } from "./fixtures/browser.ts";
import { test, expect } from "vitest";
import type { Page } from "playwright";

import { createApp } from "./app.ts";
import { readJson } from "./contract.ts";
import type { EventType } from "../generated/sdk/index.ts";

function watchApiRequests(page: Page) {
  const requests: string[] = [];
  let active = false;
  page.on("request", (request) => {
    const path = new URL(request.url()).pathname;
    if (active && path.startsWith("/api/")) {
      requests.push(`${request.method()} ${path}`);
    }
  });
  return {
    start() {
      active = true;
    },
    pause() {
      active = false;
    },
    list() {
      return [...requests];
    },
  };
}

test("расписание объединяет типы по времени и исключает встречи с момента начала", async ({
  onTestFinished,
}) => {
  let now = new Date("2026-12-14T05:30:00Z");
  const app = createApp({ now: () => now });
  onTestFinished(() => app.close());
  const url = await app.listen({ port: 0, host: "127.0.0.1" });
  const types: EventType[] = await readJson(await fetch(url + "/api/event-types"));
  async function upcoming() {
    const response = await fetch(url + "/api/bookings");
    expect(response.status).toBe(200);
    return readJson(response);
  }
  async function book(type: EventType, startsAt: string, comment?: string) {
    const response = await fetch(url + "/api/bookings", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        eventTypeId: type.id,
        startsAt,
        guestName: "Лена",
        guestEmail: "guest@example.org",
        comment,
      }),
    });
    expect(response.status).toBe(201);
    return readJson(response, "post");
  }
  expect(await upcoming()).toEqual([]);
  const later = await book(types[1], "2026-12-15T06:00:00Z", "Поговорим о проекте");
  const first = await book(types[0], "2026-12-14T06:00:00Z");
  const second = await book(types[2], "2026-12-14T06:15:00Z");
  expect(await upcoming()).toEqual([first, second, later]);
  now = new Date(first.startsAt);
  expect(await upcoming()).toEqual([second, later]);
  now = new Date("2026-12-14T06:30:00Z");
  expect(await upcoming()).toEqual([later]);
});

test.for([360, 1280])(
  "владелец видит запись гостя на новый тип после обновления при ширине %i",
  { timeout: 15000 },
  async (width, testContext) => {
    const { url, context } = await browserFixture(
      testContext,
      width,
      () => new Date("2026-12-14T05:30:00Z"),
    );
    const owner = await context.newPage();
    let resume!: () => void;
    const catalog = new Promise<void>((resolve) => {
      resume = resolve;
    });
    await owner.route(
      "**/api/event-types",
      async (route) => {
        await catalog;
        await route.continue();
      },
      { times: 1 },
    );
    await owner.goto(url + "/admin");
    await owner.getByRole("status").waitFor();
    await owner.evaluate(() => document.fonts.ready);
    const link = owner.getByRole("link", { name: /Предстоящие встречи/ });
    const before = await link.boundingBox({ timeout: 1000 });
    resume();
    const schedule = owner.getByRole("region", { name: "Предстоящие встречи" });
    await schedule.getByText("Пока нет предстоящих встреч.").waitFor();
    expect(await link.boundingBox()).toEqual(before);
    await owner.getByLabel("Название").fill("Демо проекта");
    await owner.getByLabel("Описание").fill("Обзор прототипа");
    await owner.getByRole("button", { name: "Создать тип встречи" }).click();
    await owner.getByText("Тип встречи добавлен в каталог.").waitFor();

    const guest = await context.newPage();
    await guest.goto(url + "/booking");
    await guest.getByRole("button", { name: "Демо проекта" }).click();
    await guest.getByRole("radio", { name: "09:00" }).check();
    await guest.getByLabel("Имя", { exact: true }).fill("Лена");
    await guest.getByLabel("Электронная почта").fill("guest@example.org");
    await guest.getByLabel(/Комментарий/).fill("Покажу макет");
    await guest.getByRole("button", { name: "Подтвердить запись" }).click();
    await guest.getByRole("heading", { name: "Запись подтверждена" }).waitFor();

    await owner.reload();
    await schedule.getByText("Демо проекта").waitFor();
    const text = await schedule.innerText();
    for (const part of [
      "14 декабря",
      "09:00–09:30",
      "Московское время",
      "Лена",
      "guest@example.org",
      "Покажу макет",
    ])
      expect(text).toContain(part);
    expect(await owner.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
      true,
    );
  },
);
const filterNow = () => new Date("2026-12-14T05:30:00Z");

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
    const { url, context } = await browserFixture(testContext, 1280, filterNow);
    await seed(url);
    const owner = await context.newPage();
    const apiRequests = watchApiRequests(owner);
    await owner.goto(url + "/admin");
    const schedule = owner.getByRole("region", { name: "Предстоящие встречи" });
    await schedule.getByText("anna@example.org").waitFor();
    await schedule.getByText("petr@example.org").waitFor();
    apiRequests.start();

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
    expect(apiRequests.list()).toEqual([]);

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
    expect(apiRequests.list()).toEqual([]);
    expect(owner.url()).toBe(url + "/admin");
  },
);

test(
  "фильтр сравнивает дату в формате YYYY-MM-DD при резервном формате en-US",
  { timeout: 30000 },
  async (testContext) => {
    const { url, context } = await browserFixture(testContext, 1280, filterNow);
    await seed(url);
    const owner = await context.newPage();
    await owner.addInitScript(() => {
      const NativeDateTimeFormat = Intl.DateTimeFormat;
      class FallbackDateTimeFormat extends NativeDateTimeFormat {
        constructor(locales?: Intl.LocalesArgument, options?: Intl.DateTimeFormatOptions) {
          super(locales === "sv-SE" ? "en-US" : locales, options);
        }
      }
      Object.defineProperty(Intl, "DateTimeFormat", {
        value: FallbackDateTimeFormat,
        configurable: true,
        writable: true,
      });
    });
    const apiRequests = watchApiRequests(owner);
    await owner.goto(url + "/admin");
    const schedule = owner.getByRole("region", { name: "Предстоящие встречи" });
    await schedule.getByText("anna@example.org").waitFor();
    await schedule.getByText("petr@example.org").waitFor();
    apiRequests.start();

    const date = schedule.getByLabel("Дата встречи");
    await date.fill("2026-12-14");
    await schedule.getByText("petr@example.org").waitFor({ state: "hidden" });
    await schedule.getByText("anna@example.org").waitFor();
    await schedule.getByText("boris@example.org").waitFor();
    expect(await schedule.locator("li").count()).toBe(2);

    await date.fill("2026-12-15");
    await schedule.getByText("anna@example.org").waitFor({ state: "hidden" });
    await schedule.getByText("petr@example.org").waitFor();
    expect(await schedule.locator("li").count()).toBe(1);
    expect(apiRequests.list()).toEqual([]);
  },
);

test.for([360, 1280])(
  "кнопка «Все встречи», пустой день, перезагрузка и доступность фильтра при ширине %i",
  { timeout: 30000 },
  async (width, testContext) => {
    const { url, context } = await browserFixture(testContext, width, filterNow);
    await seed(url);
    const owner = await context.newPage();
    const apiRequests = watchApiRequests(owner);
    await owner.goto(url + "/admin");
    const schedule = owner.getByRole("region", { name: "Предстоящие встречи" });
    await schedule.getByText("anna@example.org").waitFor();
    await schedule.getByText("petr@example.org").waitFor();
    apiRequests.start();
    const initialItems = await schedule.locator("li").allInnerTexts();
    const initialHistory = await owner.evaluate(() => history.length);
    const date = schedule.getByLabel("Дата встречи");
    const reset = schedule.getByRole("button", { name: "Все встречи" });
    expect(await reset.isVisible()).toBe(true);
    expect(await reset.isDisabled()).toBe(false);

    await owner.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
    let reachedDate = false;
    for (let step = 0; step < 20 && !reachedDate; step++) {
      await owner.keyboard.press("Tab");
      reachedDate = await date.evaluate((element) => document.activeElement === element);
    }
    expect(reachedDate).toBe(true);

    await schedule.getByText("Дата встречи", { exact: true }).click();
    expect(await date.evaluate((element) => document.activeElement === element)).toBe(true);

    await date.fill("2026-12-16");
    const status = schedule.getByRole("status");
    await status.waitFor();
    const statusText = await status.innerText();
    expect(statusText).toContain("На выбранную дату встреч нет");
    expect(statusText).toContain("Все встречи");
    expect(await schedule.locator("li").count()).toBe(0);
    expect(await date.isVisible()).toBe(true);
    expect(await reset.isVisible()).toBe(true);
    expect(apiRequests.list()).toEqual([]);
    await owner.evaluate(() => document.fonts.ready);
    expect(await owner.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
      true,
    );
    expect(await schedule.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(
      true,
    );

    await date.focus();
    let reachedReset = false;
    for (let step = 0; step < 10 && !reachedReset; step++) {
      await owner.keyboard.press("Tab");
      reachedReset = await reset.evaluate((element) => document.activeElement === element);
    }
    expect(reachedReset).toBe(true);
    await owner.keyboard.press("Enter");
    await schedule.getByText("petr@example.org").waitFor();
    await status.waitFor({ state: "hidden" });
    expect(await date.inputValue()).toBe("");
    expect(await schedule.locator("li").allInnerTexts()).toEqual(initialItems);
    expect(apiRequests.list()).toEqual([]);

    await reset.click();
    expect(await date.inputValue()).toBe("");
    expect(await schedule.locator("li").allInnerTexts()).toEqual(initialItems);
    expect(await schedule.getByRole("status").count()).toBe(0);
    expect(apiRequests.list()).toEqual([]);

    await date.fill("2026-12-14");
    await schedule.getByText("petr@example.org").waitFor({ state: "hidden" });
    expect(await schedule.locator("li").count()).toBe(2);
    expect(owner.url()).toBe(url + "/admin");
    expect(await owner.evaluate(() => history.length)).toBe(initialHistory);
    expect(await owner.evaluate(() => localStorage.length + sessionStorage.length)).toBe(0);

    await date.fill("");
    await schedule.getByText("petr@example.org").waitFor();
    expect(await schedule.locator("li").allInnerTexts()).toEqual(initialItems);

    await date.fill("2026-12-14");
    await schedule.getByText("petr@example.org").waitFor({ state: "hidden" });
    expect(apiRequests.list()).toEqual([]);
    apiRequests.pause();
    await owner.reload();
    await schedule.getByText("anna@example.org").waitFor();
    await schedule.getByText("petr@example.org").waitFor();
    apiRequests.start();
    expect(apiRequests.list()).toEqual([]);
    expect(await schedule.getByLabel("Дата встречи").inputValue()).toBe("");
    expect(await schedule.locator("li").allInnerTexts()).toEqual(initialItems);
    expect(owner.url()).toBe(url + "/admin");
    expect(await owner.evaluate(() => localStorage.length + sessionStorage.length)).toBe(0);
  },
);

test(
  "фильтр не маскирует загрузку и ошибку загрузки встреч",
  { timeout: 20000 },
  async (testContext) => {
    const { url, context } = await browserFixture(testContext, 1280, filterNow);
    const owner = await context.newPage();
    let release!: () => void;
    const pending = new Promise<void>((resolve) => {
      release = resolve;
    });
    await owner.route("**/api/bookings", async (route) => {
      await pending;
      await route.abort();
    });
    await owner.goto(url + "/admin");
    const schedule = owner.getByRole("region", { name: "Предстоящие встречи" });
    await schedule.getByText("Загружаем встречи…").waitFor();
    expect(await schedule.getByLabel("Дата встречи").count()).toBe(0);
    release();
    const alert = schedule.getByRole("alert");
    await alert.waitFor();
    expect(await alert.innerText()).toContain("Не удалось загрузить встречи");
    expect(await schedule.getByLabel("Дата встречи").count()).toBe(0);
    expect(await schedule.getByRole("button", { name: "Все встречи" }).count()).toBe(0);
  },
);

test(
  "фильтр разделяет встречи около московской полуночи по Europe/Moscow",
  { timeout: 20000 },
  async (testContext) => {
    const { url, context } = await browserFixture(testContext, 1280, filterNow);
    const types: EventType[] = await readJson(await fetch(url + "/api/event-types"));
    const late = {
      id: "late",
      eventTypeId: types[0].id,
      startsAt: "2026-12-14T20:50:00Z",
      endsAt: "2026-12-14T21:05:00Z",
      guestName: "Поздний",
      guestEmail: "late@example.org",
    };
    const early = {
      id: "early",
      eventTypeId: types[1].id,
      startsAt: "2026-12-14T21:10:00Z",
      endsAt: "2026-12-14T21:40:00Z",
      guestName: "Ранний",
      guestEmail: "early@example.org",
    };
    const owner = await context.newPage();
    await owner.route("**/api/bookings", (route) => route.fulfill({ json: [late, early] }));
    await owner.goto(url + "/admin");
    const schedule = owner.getByRole("region", { name: "Предстоящие встречи" });
    await schedule.getByText("late@example.org").waitFor();
    await schedule.getByText("early@example.org").waitFor();
    const date = schedule.getByLabel("Дата встречи");

    // В часовом поясе браузера обе встречи приходятся на 14 декабря,
    // но по Москве это 23:50 14-го и 00:10 15-го.
    await date.fill("2026-12-14");
    await schedule.getByText("early@example.org").waitFor({ state: "hidden" });
    const day14 = await schedule.locator("li").allInnerTexts();
    expect(day14).toHaveLength(1);
    expect(day14[0]).toContain("Поздний");
    expect(day14[0]).toContain("23:50–00:05");

    await date.fill("2026-12-15");
    await schedule.getByText("late@example.org").waitFor({ state: "hidden" });
    await schedule.getByText("early@example.org").waitFor();
    const day15 = await schedule.locator("li").allInnerTexts();
    expect(day15).toHaveLength(1);
    expect(day15[0]).toContain("Ранний");
    expect(day15[0]).toContain("00:10–00:40");
  },
);

test(
  "запись гостя через /booking и создание типа встречи работают с фильтром по Москве",
  { timeout: 30000 },
  async (testContext) => {
    const { url, context } = await browserFixture(testContext, 1280, filterNow);
    const owner = await context.newPage();
    await owner.goto(url + "/admin");
    const schedule = owner.getByRole("region", { name: "Предстоящие встречи" });
    await schedule.getByText("Пока нет предстоящих встреч.").waitFor();
    await owner.getByLabel("Название").fill("Демо проекта");
    await owner.getByLabel("Описание").fill("Обзор прототипа");
    await owner.getByRole("button", { name: "Создать тип встречи" }).click();
    await owner.getByText("Тип встречи добавлен в каталог.").waitFor();

    const guest = await context.newPage();
    await guest.goto(url + "/booking");
    await guest.getByRole("button", { name: "Демо проекта" }).click();
    await guest.getByRole("radio", { name: "09:00" }).check();
    await guest.getByLabel("Имя", { exact: true }).fill("Лена");
    await guest.getByLabel("Электронная почта").fill("guest@example.org");
    await guest.getByLabel(/Комментарий/).fill("Покажу макет");
    await guest.getByRole("button", { name: "Подтвердить запись" }).click();
    await guest.getByRole("heading", { name: "Запись подтверждена" }).waitFor();

    await owner.reload();
    await schedule.getByText("guest@example.org").waitFor();
    const initialItems = await schedule.locator("li").allInnerTexts();
    expect(initialItems).toHaveLength(1);
    for (const part of [
      "14 декабря",
      "09:00–09:30",
      "Демо проекта",
      "Лена",
      "guest@example.org",
      "Покажу макет",
    ]) {
      expect(initialItems[0]).toContain(part);
    }
    const date = schedule.getByLabel("Дата встречи");
    await date.fill("2026-12-14");
    expect(await schedule.locator("li").allInnerTexts()).toEqual(initialItems);
    // 09:00 по Москве — это 13 декабря в часовом поясе браузера.
    await date.fill("2026-12-13");
    await schedule.getByRole("status").waitFor();
    expect(await schedule.locator("li").count()).toBe(0);
  },
);
