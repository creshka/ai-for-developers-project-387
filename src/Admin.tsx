import { useEffect, useState, type FormEvent } from "react";
import {
  createEventType,
  listBookings,
  type Booking,
  type EventType,
  type NewEventType,
} from "../generated/sdk/index.ts";
import { useEventTypes } from "./useEventTypes.ts";
import "./admin.css";

const durations: NewEventType["durationMinutes"][] = [15, 30, 45, 60, 75, 90, 105, 120];
type Errors = Partial<Record<keyof NewEventType | "form", string>>;

function TypeForm({ onCreated }: { onCreated?: (type: EventType) => void }) {
  const [errors, setErrors] = useState<Errors>({});
  const [pending, setPending] = useState(false);
  const [saved, setSaved] = useState(false);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending || !onCreated) return;
    const form = event.currentTarget;
    const fields = new FormData(form);
    const title = String(fields.get("title")).trim();
    const description = String(fields.get("description")).trim();
    const durationMinutes = durations.find(
      (value) => value === Number(fields.get("durationMinutes")),
    );
    const invalid: Errors = {};
    if (!title) invalid.title = "Введите название.";
    if (!description) invalid.description = "Добавьте описание.";
    if (!durationMinutes) invalid.durationMinutes = "Выберите длительность.";
    setErrors(invalid);
    setSaved(false);
    if (!title || !description || !durationMinutes) return;
    setPending(true);
    try {
      const { data, error } = await createEventType({
        body: { title, description, durationMinutes },
        signal: AbortSignal.timeout(10000),
      });
      if (data) {
        onCreated(data);
        form.reset();
        setSaved(true);
      } else if (error?.code === "INVALID_INPUT" && error.field) {
        setErrors({ [error.field]: error.message });
      } else {
        setErrors({ form: error?.message || "Проверьте каталог перед повторной отправкой." });
      }
    } catch {
      setErrors({
        form: "Сохранение не подтверждено. Проверьте каталог перед повторной отправкой.",
      });
    } finally {
      setPending(false);
    }
  }

  return (
    <form
      className="type-form"
      onSubmit={submit}
      noValidate
      onChange={(event) => {
        const field = event.target.name;
        setSaved(false);
        setErrors({ ...errors, [field]: undefined });
      }}
    >
      <h2>Новый тип встречи</h2>
      <fieldset disabled={pending || !onCreated}>
        <label htmlFor="title">Название</label>
        <input
          id="title"
          name="title"
          required
          aria-invalid={!!errors.title}
          aria-describedby="title-error"
          placeholder="Например, разбор проекта"
        />
        <span id="title-error" role="alert">
          {errors.title}
        </span>
        <label htmlFor="description">Описание</label>
        <textarea
          id="description"
          name="description"
          required
          aria-invalid={!!errors.description}
          aria-describedby="description-error"
          rows={3}
          placeholder="Что вы обсудите с гостем?"
        />
        <span id="description-error" role="alert">
          {errors.description}
        </span>
        <label htmlFor="durationMinutes">Длительность</label>
        <select
          id="durationMinutes"
          name="durationMinutes"
          defaultValue="30"
          aria-invalid={!!errors.durationMinutes}
          aria-describedby="duration-error"
        >
          {durations.map((value) => (
            <option key={value} value={value}>
              {value} мин
            </option>
          ))}
        </select>
        <span id="duration-error" role="alert">
          {errors.durationMinutes}
        </span>
        <button type="submit">{pending ? "Сохраняем…" : "Создать тип встречи"}</button>
      </fieldset>
      {errors.form && <p role="alert">{errors.form}</p>}
      {saved && <p role="status">Тип встречи добавлен в каталог.</p>}
    </form>
  );
}

const date = new Intl.DateTimeFormat("ru-RU", {
  timeZone: "Europe/Moscow",
  day: "numeric",
  month: "long",
  year: "numeric",
});
const time = new Intl.DateTimeFormat("ru-RU", {
  timeZone: "Europe/Moscow",
  hour: "2-digit",
  minute: "2-digit",
});
const dateKey = new Intl.DateTimeFormat("en-US", {
  calendar: "gregory",
  numberingSystem: "latn",
  timeZone: "Europe/Moscow",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

function moscowDateKey(value: Date) {
  const parts = Object.fromEntries(
    dateKey.formatToParts(value).map(({ type, value }) => [type, value]),
  );
  return `${parts.year}-${parts.month}-${parts.day}`;
}

function Upcoming({ types }: { types: EventType[] }) {
  const [bookings, setBookings] = useState<Booking[]>();
  const [day, setDay] = useState("");
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    listBookings({
      signal: AbortSignal.any([controller.signal, AbortSignal.timeout(10000)]),
      throwOnError: true,
    })
      .then(({ data }) => setBookings(data))
      .catch(() => {
        if (!controller.signal.aborted) setFailed(true);
      });
    return () => controller.abort();
  }, []);
  const titles = new Map(types.map((type) => [type.id, type.title]));
  const visible = day
    ? bookings?.filter((booking) => moscowDateKey(new Date(booking.startsAt)) === day)
    : bookings;
  return (
    <section className="upcoming" aria-labelledby="schedule">
      <h2 id="schedule">Предстоящие встречи</h2>
      {failed ? (
        <p role="alert">
          Не удалось загрузить встречи.{" "}
          <a className="admin-link" href="/admin">
            Попробовать ещё раз
          </a>
        </p>
      ) : !bookings ? (
        <p role="status">Загружаем встречи…</p>
      ) : !bookings.length ? (
        <p>Пока нет предстоящих встреч.</p>
      ) : (
        <>
          <p>Московское время · UTC+3</p>
          <div className="schedule-filter">
            <label htmlFor="schedule-date">Дата встречи</label>
            <input
              id="schedule-date"
              type="date"
              value={day}
              onChange={(event) => setDay(event.target.value)}
            />
            <button type="button" onClick={() => setDay("")}>
              Все встречи
            </button>
          </div>
          {visible?.length ? (
            <ol>
              {visible.map((booking) => (
                <li key={booking.id}>
                  <time dateTime={booking.startsAt}>
                    {date.format(new Date(booking.startsAt))}
                    <strong>
                      {time.format(new Date(booking.startsAt))}–
                      {time.format(new Date(booking.endsAt))}
                    </strong>
                  </time>
                  <div>
                    <h3>{titles.get(booking.eventTypeId) ?? "Встреча"}</h3>
                    <div>
                      {booking.guestName} · {booking.guestEmail}
                    </div>
                    {booking.comment && <p>{booking.comment}</p>}
                  </div>
                </li>
              ))}
            </ol>
          ) : (
            <p role="status">
              На выбранную дату встреч нет. Выберите другую дату или нажмите «Все встречи».
            </p>
          )}
        </>
      )}
    </section>
  );
}

export function Admin() {
  const { types, failed, setTypes } = useEventTypes();
  return (
    <main className="wrap admin">
      <div className="admin-heading">
        <h1>Типы встреч</h1>
        {!failed && (
          <a className="admin-link" href="#schedule">
            Предстоящие встречи ↓
          </a>
        )}
      </div>
      {failed ? (
        <p role="alert">
          Не удалось загрузить каталог.{" "}
          <a className="admin-link" href="/admin">
            Попробовать ещё раз
          </a>
        </p>
      ) : (
        <div className="type-manager">
          <TypeForm onCreated={types && ((created) => setTypes([...types, created]))} />
          {!types ? (
            <p id="schedule" role="status">
              Загружаем типы встреч…
            </p>
          ) : !types.length ? (
            <p>Пока нет типов встреч.</p>
          ) : (
            <ul className="catalog">
              {types.map((type) => (
                <li key={type.id}>
                  <h2>{type.title}</h2>
                  <span>{type.durationMinutes} мин</span>
                  <p>{type.description}</p>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
      {types && <Upcoming types={types} />}
    </main>
  );
}
