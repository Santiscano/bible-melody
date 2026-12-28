const paths = {
  play: "M7 4.5v15l12-7.5z",
  pause: "M7 5h3.5v14H7zM13.5 5H17v14h-3.5z",
  previous: "M6 5h2.5v14H6zM19 5v14l-9.5-7z",
  next: "M15.5 5H18v14h-2.5zM5 5v14l9.5-7z",
  repeat:
    "M7 7h9V4l5 4.5-5 4.5v-3H9v3H6V8a1 1 0 0 1 1-1zm10 10H8v3l-5-4.5L8 11v3h7v-3h3v5a1 1 0 0 1-1 1z",
  home: "M12 3.5 3 11h2.5v9H10v-6h4v6h4.5v-9H21z",
  review: "M4 7h12v13H4zM8 3h12v13h-2V5H8z",
  progress: "M4 13h4v7H4zM10 4h4v16h-4zM16 9h4v11h-4z",
  bible: "M5 3h14v18H5zM11 6v3H8v2h3v7h2v-7h3V9h-3V6z",
  songs: "M9 5l11-2v12.5a3 3 0 1 1-2-2.8V7.4L11 8.7v8.8a3 3 0 1 1-2-2.8z",
  menu: "M4 6h16v2H4zM4 11h16v2H4zM4 16h16v2H4z",
  close:
    "M6.4 5 12 10.6 17.6 5 19 6.4 13.4 12 19 17.6 17.6 19 12 13.4 6.4 19 5 17.6 10.6 12 5 6.4z",
  chevron: "m6.4 8.6 5.6 5.6 5.6-5.6L19 10l-7 7-7-7z",
} as const;

export function Icon({ name }: { name: keyof typeof paths }) {
  return (
    <svg viewBox="0 0 24 24" className="size-6" fill="currentColor" aria-hidden="true">
      <path d={paths[name]} fillRule="evenodd" />
    </svg>
  );
}
