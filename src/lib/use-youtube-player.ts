// The YouTube player of a song screen: creates it in `hostRef`, destroys it on leaving (S-046).
import { useEffect, useRef, useState } from "react";
import { es } from "@/i18n/es";
import { embedProblem, loadYouTubeApi, type YouTubePlayer } from "@/lib/youtube";

export type PlayerProblem = "use-localhost" | "unavailable" | "script";

export function useYouTubePlayer(videoId: string) {
  const hostRef = useRef<HTMLDivElement>(null);
  const playerRef = useRef<YouTubePlayer | null>(null);
  const [ready, setReady] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [problem, setProblem] = useState<PlayerProblem | null>(null);

  useEffect(() => {
    const container = hostRef.current;
    if (!container) return;
    let gone = false;
    // YouTube replaces this element with its iframe: React never manages it.
    const target = document.createElement("div");
    container.replaceChildren(target);
    loadYouTubeApi()
      .then((YT) => {
        if (gone) return;
        playerRef.current = new YT.Player(target, {
          videoId,
          width: "100%",
          height: "100%",
          playerVars: { playsinline: 1, rel: 0, origin: window.location.origin },
          events: {
            onReady: () => setReady(true),
            onStateChange: ({ data }) => setPlaying(data === YT.PlayerState.PLAYING),
            onError: ({ data }) => setProblem(embedProblem(data, window.location.hostname)),
          },
        });
      })
      .catch(() => !gone && setProblem("script"));
    // Leaving the page (or Next.js hiding it) stops the video: no hidden playback.
    return () => {
      gone = true;
      playerRef.current?.destroy();
      playerRef.current = null;
      container.replaceChildren();
      setPlaying(false);
    };
  }, [videoId]);

  return { hostRef, playerRef, ready, playing, problem };
}

/** What to tell the learner; `unavailable` differs between screens. */
export function playerProblemText(problem: PlayerProblem, unavailable: string): string {
  if (problem === "script") return es.songs.scriptFailed;
  if (problem === "use-localhost") return es.songs.useLocalhost(window.location.port);
  return unavailable;
}

/** Scrolls the page so that `line` shows below a player that stays on screen. */
export function scrollBelowPlayer(line: Element, player: Element): void {
  const playerBox = player.getBoundingClientRect();
  const box = line.getBoundingClientRect();
  // On a phone the sticky player sits above the lyrics: stop the line just under it.
  const coversLyrics = playerBox.left < box.right && playerBox.right > box.left;
  const calm = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  window.scrollTo({
    top: window.scrollY + box.top - (coversLyrics ? playerBox.bottom + 8 : 96),
    behavior: calm ? "auto" : "smooth",
  });
}
