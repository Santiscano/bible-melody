"use client";
import { useEffect, useEffectEvent, useImperativeHandle, useRef, type Ref } from "react";
import { LyricsCredit } from "@/components/songs/LyricsCredit";
import { es } from "@/i18n/es";
import { playAudio } from "@/lib/media";
import { embedProblem, loadYouTubeApi, type YouTubePlayer } from "@/lib/youtube";
import type { ReviewCard } from "@/schemas/learning";

export type ClipHandle = { listen: () => void; pause: () => void };
type Props = {
  ref: Ref<ClipHandle>;
  card: Pick<ReviewCard, "id" | "snapshot" | "offsetMs">;
  speed: number;
  /** The clip played to its end (not a pause). */
  onEnd?: () => void;
  onPlaying?: (playing: boolean) => void;
  /** The clip did not start or was cut short: hidden tab, or player out of view (video only). */
  onStopped?: () => void;
  onProblem: (message: string) => void;
};

/** A seek that has not arrived after this long is no longer waited for. */
const SEEK_MS = 5000;

/** Plays the clip of a card: its verse in the chapter recording, or its lines in the video. */
export function ClipPlayer(props: Props) {
  const { video } = props.card.snapshot;
  // A new video is a new player; cards of the same song or chapter share one.
  return video ? <VideoClip key={video.videoId} {...props} /> : <AudioClip {...props} />;
}

/** Calls `check` on every frame, with the time of the frame. timeupdate fires about 4 times per second: too late for a clip. */
function useFrames(check: (now: number) => void) {
  const onFrame = useEffectEvent(check);
  useEffect(() => {
    let frame = requestAnimationFrame(function loop(now) {
      onFrame(now);
      frame = requestAnimationFrame(loop);
    });
    return () => cancelAnimationFrame(frame);
  }, []);
}

function AudioClip({ ref, card, speed, onEnd, onPlaying, onProblem }: Props) {
  const audioRef = useRef<HTMLAudioElement>(null);
  const { startMs, endMs, audioUrl } = card.snapshot;

  useImperativeHandle(ref, () => ({
    listen() {
      const audio = audioRef.current;
      if (!audio) return;
      audio.currentTime = startMs / 1000;
      playAudio(audio, () => onProblem(es.player.audioError));
    },
    pause: () => audioRef.current?.pause(),
  }));

  const stopAtEnd = () => {
    const audio = audioRef.current;
    if (!audio || audio.paused || audio.currentTime * 1000 < endMs) return;
    audio.pause();
    onEnd?.();
  };
  useFrames(stopAtEnd);

  useEffect(() => {
    const audio = audioRef.current;
    return () => audio?.pause();
  }, [card.id]);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    audio.defaultPlaybackRate = speed;
    audio.playbackRate = speed;
  }, [speed]);

  return (
    <audio
      ref={audioRef}
      src={audioUrl}
      preload="metadata"
      onTimeUpdate={stopAtEnd}
      onPlay={() => onPlaying?.(true)}
      onPause={() => onPlaying?.(false)}
      onEnded={onEnd}
      onError={() => onProblem(es.player.audioError)}
    />
  );
}

/** More than half of the player is on screen: YouTube lets it start on its own only then. */
function mostlyVisible(element: HTMLElement): boolean {
  const { top, bottom, height } = element.getBoundingClientRect();
  const shown = Math.min(bottom, window.innerHeight) - Math.max(top, 0);
  return height === 0 || shown > height / 2;
}

/**
 * The segment of a song in YouTube's own player, always on screen, uncovered and at least
 * 200x200 (S-013 licensing). It pauses when the tab is hidden or the player leaves the view.
 */
function VideoClip({ ref, card, speed, onEnd, onPlaying, onStopped, onProblem }: Props) {
  const host = useRef<HTMLDivElement>(null);
  const player = useRef<YouTubePlayer | null>(null);
  const ready = useRef(false);
  /** Asked to play before the player was ready. */
  const waiting = useRef(false);
  /** A clip is under way; the learner may also use YouTube's own controls outside of one. */
  const active = useRef(false);
  /** A seek is under way: YouTube may still answer the position from before it. */
  const seeking = useRef(false);
  const seekingSince = useRef<number | null>(null);
  const { startMs, endMs, video, lyrics } = card.snapshot;
  const videoId = video?.videoId;
  const offset = card.offsetMs ?? 0;

  const stopped = () => {
    pause();
    onStopped?.();
  };
  const start = () => {
    if (!host.current) return;
    if (document.hidden) return stopped();
    if (!mostlyVisible(host.current)) host.current.scrollIntoView({ block: "nearest" });
    active.current = true;
    seeking.current = true;
    seekingSince.current = null;
    player.current?.setPlaybackRate?.(speed);
    player.current?.seekTo(Math.max(0, startMs - offset) / 1000, true);
    player.current?.playVideo();
  };
  const pause = () => {
    waiting.current = false;
    active.current = false;
    if (ready.current) player.current?.pauseVideo();
  };
  useImperativeHandle(ref, () => ({
    listen() {
      if (ready.current) start();
      else if (document.hidden) stopped();
      else waiting.current = true;
    },
    pause,
  }));

  const whenReady = useEffectEvent(() => {
    ready.current = true;
    if (waiting.current) start();
    waiting.current = false;
  });
  const report = useEffectEvent((message: string) => onProblem(message));
  const playing = useEffectEvent((on: boolean) => onPlaying?.(on));
  const leave = useEffectEvent(() => {
    if (active.current || waiting.current) stopped();
    else pause();
  });
  // On its first report the player may be below the fold, waiting: `start` scrolls to it.
  const outOfView = useEffectEvent(() => !waiting.current && leave());
  const finish = () => {
    if (!active.current) return;
    pause();
    onEnd?.();
  };
  const ended = useEffectEvent(finish);

  useFrames((now) => {
    if (!active.current || !ready.current) return;
    const time = (player.current?.getCurrentTime() ?? 0) * 1000 + offset;
    if (time >= startMs && time < endMs) seeking.current = false;
    if (seeking.current) {
      seekingSince.current ??= now;
      if (now - seekingSince.current < SEEK_MS) return;
      seeking.current = false;
    }
    // Far past the end is the learner moving with YouTube's own controls.
    if (time >= endMs && time <= endMs + 2000) finish();
  });

  useEffect(() => {
    const container = host.current;
    if (!container || !videoId) return;
    let gone = false;
    // YouTube replaces this element with its iframe: React never manages it.
    const target = document.createElement("div");
    container.replaceChildren(target);
    loadYouTubeApi()
      .then((YT) => {
        if (gone) return;
        player.current = new YT.Player(target, {
          videoId,
          width: "100%",
          height: "100%",
          playerVars: { playsinline: 1, rel: 0, origin: window.location.origin },
          events: {
            onReady: () => !gone && whenReady(),
            onStateChange: ({ data }) => {
              playing(data === YT.PlayerState.PLAYING);
              // The video may be shorter than the last line says.
              if (data === YT.PlayerState.ENDED) ended();
            },
            onError: ({ data }) =>
              report(
                embedProblem(data, window.location.hostname) === "use-localhost"
                  ? es.songs.useLocalhost(window.location.port)
                  : es.songs.unavailable,
              ),
          },
        });
      })
      .catch(() => !gone && report(es.songs.scriptFailed));
    const onHide = () => document.hidden && leave();
    document.addEventListener("visibilitychange", onHide);
    const watcher =
      typeof IntersectionObserver === "undefined"
        ? null
        : new IntersectionObserver(
            (entries) => !entries[entries.length - 1].isIntersecting && outOfView(),
          );
    watcher?.observe(container);
    return () => {
      gone = true;
      ready.current = false;
      document.removeEventListener("visibilitychange", onHide);
      watcher?.disconnect();
      player.current?.destroy();
      player.current = null;
      container.replaceChildren();
      playing(false);
    };
  }, [videoId]);

  if (!video) return null;
  return (
    <section aria-label={es.songs.controls} className="mt-4">
      <div
        ref={host}
        data-video
        className="aspect-video min-h-[200px] w-full overflow-hidden rounded-xl bg-night"
      />
      <p className="pt-2 text-sm text-olive">
        <a
          href={`https://www.youtube.com/watch?v=${video.videoId}`}
          target="_blank"
          rel="noreferrer"
          className="underline underline-offset-4"
        >
          {es.songs.video(video.title, video.channelTitle)}
        </a>
      </p>
      <LyricsCredit
        credit={lyrics?.source === "pasted" ? lyrics.origin : undefined}
        className="text-sm text-olive"
      />
    </section>
  );
}
