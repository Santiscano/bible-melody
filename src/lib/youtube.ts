const HOSTS = new Set(["youtube.com", "www.youtube.com", "m.youtube.com", "youtu.be"]);
const ID = /^[\w-]{11}$/;

/** The video id of a YouTube link, or null. Only YouTube's own hosts are accepted. */
export function parseYouTubeId(link: string): string | null {
  let url: URL;
  try {
    url = new URL(link);
  } catch {
    return null;
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") return null;
  if (!HOSTS.has(url.hostname)) return null;
  const [first, second] = url.pathname.split("/").filter(Boolean);
  const id =
    url.hostname === "youtu.be"
      ? first
      : first === "watch"
        ? url.searchParams.get("v")
        : first === "embed"
          ? second
          : null;
  return id && ID.test(id) ? id : null;
}

/** The part of YouTube's IFrame Player API this app uses. */
export type YouTubePlayer = {
  playVideo(): void;
  pauseVideo(): void;
  seekTo(seconds: number, allowSeekAhead: boolean): void;
  getCurrentTime(): number;
  getDuration(): number;
  setPlaybackRate?(rate: number): void;
  destroy(): void;
};
type PlayerOptions = {
  videoId: string;
  width?: string;
  height?: string;
  playerVars: Record<string, string | number>;
  events: {
    onReady: () => void;
    onStateChange: (event: { data: number }) => void;
    onError: (event: { data: number }) => void;
  };
};
type YouTubeApi = {
  Player: new (element: HTMLElement, options: PlayerOptions) => YouTubePlayer;
  PlayerState: { ENDED: number; PLAYING: number; PAUSED: number };
};
declare global {
  interface Window {
    YT?: YouTubeApi;
    onYouTubeIframeAPIReady?: () => void;
  }
}

let loading: Promise<YouTubeApi> | null = null;

/** Loads YouTube's player script once per page. */
export function loadYouTubeApi(): Promise<YouTubeApi> {
  if (window.YT?.Player) return Promise.resolve(window.YT);
  loading ??= new Promise((resolve, reject) => {
    window.onYouTubeIframeAPIReady = () => resolve(window.YT!);
    const script = document.createElement("script");
    script.src = "https://www.youtube.com/iframe_api";
    script.onerror = () => {
      loading = null;
      reject(new Error("YouTube player script did not load"));
    };
    document.head.append(script);
  });
  return loading;
}

/**
 * Why an embedded video will not play. YouTube refuses embeds on pages opened by IP address
 * (127.0.0.1) with error 150 or 153, while the same videos play on localhost.
 */
export function embedProblem(code: number, hostname: string): "use-localhost" | "unavailable" {
  const byAddress = /^\d{1,3}(\.\d{1,3}){3}$/.test(hostname) || hostname.includes(":");
  return byAddress && (code === 150 || code === 153 || code === 101)
    ? "use-localhost"
    : "unavailable";
}
