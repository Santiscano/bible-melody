import { es } from "@/i18n/es";
import type { PastedOrigin } from "@/schemas/content";

type Props = {
  /** Only for pasted lyrics; absent means the lyrics came from LRCLIB. */
  credit?: PastedOrigin;
  className?: string;
};

/** Where the lyrics come from, shown wherever they are (licensing P5). */
export function LyricsCredit({ credit, className }: Props) {
  if (!credit) return <p className={className}>{es.songs.lyricsSource}</p>;
  if (credit.kind === "byEar") return <p className={className}>{es.songs.lyricsByEar}</p>;
  return (
    <p className={className}>
      {es.songs.lyricsCopiedFrom}
      {credit.kind === "officialSite" ? (
        <a
          href={credit.url}
          target="_blank"
          rel="noreferrer"
          className="break-words underline underline-offset-4"
        >
          {credit.detail}
        </a>
      ) : (
        credit.detail
      )}
      {es.songs.lyricsCopiedNote}
    </p>
  );
}
