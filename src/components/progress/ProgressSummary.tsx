import { es } from "@/i18n/es";
import type { ProgressView } from "@/schemas/learning";

const dayLabel = (day: string, options: Intl.DateTimeFormatOptions) =>
  new Date(`${day}T12:00:00`).toLocaleDateString("es", options);

/** One hue for every bar: each chart has a single series, and every value is also text. */
export function ProgressSummary({ progress }: { progress: ProgressView }) {
  const { stages, mastered, cards, streakDays, minutesTotal, days } = progress;
  const rows = [
    { label: es.review.stage[1], count: stages[1] },
    { label: es.review.stage[2], count: stages[2] },
    { label: es.review.stage[3], count: stages[3] },
    { label: es.progress.mastered, count: mastered },
  ];
  const most = Math.max(1, ...rows.map((r) => r.count));
  const longest = Math.max(1, ...days.map((d) => d.minutes));
  const tiles = [
    { label: es.progress.streak, value: es.progress.days(streakDays) },
    { label: es.progress.today, value: es.progress.minutes(days.at(-1)?.minutes ?? 0) },
    { label: es.progress.total, value: es.progress.minutes(minutesTotal) },
    { label: es.progress.cards, value: String(cards) },
  ];
  return (
    <div className="mx-auto w-full max-w-3xl px-4 pt-8 pb-20 sm:px-8 sm:pt-12">
      <h1 className="font-reading text-3xl font-semibold sm:text-4xl">{es.progress.title}</h1>
      <dl className="mt-8 grid grid-cols-2 gap-3 sm:grid-cols-4">
        {tiles.map(({ label, value }) => (
          <div key={label} className="flex flex-col-reverse justify-end rounded-2xl bg-mist p-4">
            <dt className="text-sm text-olive">{label}</dt>
            <dd className="font-reading text-2xl font-semibold">{value}</dd>
          </div>
        ))}
      </dl>

      <section className="mt-10">
        <h2 className="text-lg font-semibold">{es.progress.byStage}</h2>
        <ul className="mt-4 space-y-4">
          {rows.map(({ label, count }) => (
            <li key={label}>
              <p className="flex justify-between gap-4">
                <span>{label}</span>
                <span className="font-semibold tabular-nums">{count}</span>
              </p>
              <div aria-hidden="true" className="mt-1 h-3 rounded-r bg-mist">
                <div
                  className="h-full rounded-r bg-olive"
                  style={{ width: `${(count / most) * 100}%` }}
                />
              </div>
            </li>
          ))}
        </ul>
      </section>

      <section className="mt-10">
        <h2 className="text-lg font-semibold">{es.progress.perDay}</h2>
        <ol className="mt-4 flex h-40 items-stretch gap-0.5 border-b border-ink/30">
          {days.map(({ day, minutes }) => (
            <li
              key={day}
              tabIndex={0}
              className="group relative flex flex-1 items-end justify-center"
            >
              <span className="sr-only">
                {dayLabel(day, { day: "numeric", month: "long" })}: {es.progress.minutes(minutes)}
              </span>
              <span
                aria-hidden="true"
                className="pointer-events-none absolute -top-7 z-[1] hidden rounded bg-ink px-2 py-1 text-xs whitespace-nowrap text-paper group-hover:block group-focus:block group-first:left-0 group-last:right-0"
              >
                {dayLabel(day, { day: "numeric", month: "short" })} · {es.progress.minutes(minutes)}
              </span>
              <span
                aria-hidden="true"
                className="w-full max-w-6 rounded-t bg-olive group-hover:bg-ink"
                style={{ height: `${(minutes / longest) * 100}%` }}
              />
            </li>
          ))}
        </ol>
        <p aria-hidden="true" className="mt-1 flex justify-between text-sm text-olive">
          <span>{dayLabel(days[0].day, { day: "numeric", month: "short" })}</span>
          <span>{es.progress.todayLabel}</span>
        </p>
      </section>
      <p className="mt-8 text-sm text-olive">{es.progress.note}</p>
    </div>
  );
}
