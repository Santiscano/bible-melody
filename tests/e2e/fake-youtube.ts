// S-046 T9: a stand-in for YouTube's player. The "video" is a real cross-origin iframe (answered by
// Playwright, nothing reaches YouTube), so keyboard focus behaves as with the real player. The spec
// drives it through `window.__yt`. Time runs while "playing".
import type { BrowserContext } from "@playwright/test";

export const DURATION = 120;

const api = `
window.YT = {
  PlayerState: { ENDED: 0, PLAYING: 1, PAUSED: 2 },
  Player: function (el, o) {
    var frame = document.createElement("iframe");
    frame.setAttribute("data-fake-player", o.videoId);
    frame.src = "https://www.youtube.com/embed/" + o.videoId;
    frame.style.cssText = "width:100%;height:100%;border:0;display:block";
    el.replaceWith(frame);
    var t = 0, from = 0, playing = false, seeks = [];
    var now = function () { return playing ? (performance.now() - from) / 1000 : t; };
    var seek = function (s) { t = s; from = performance.now() - s * 1000; };
    var play = function () { seek(now()); playing = true; o.events.onStateChange({ data: 1 }); };
    var pause = function () { t = now(); playing = false; o.events.onStateChange({ data: 2 }); };
    this.getCurrentTime = now;
    this.getDuration = function () { return ${DURATION}; };
    this.playVideo = play;
    this.pauseVideo = pause;
    this.seekTo = function (s) { seeks.push(s); seek(s); };
    var onMessage = function (e) { if (e.data === "fake-play") play(); };
    window.addEventListener("message", onMessage);
    var mine = {
      seek: seek,
      seeks: seeks,
      playVars: o.playerVars,
      playing: function () { return playing; },
      fail: function (code) { o.events.onError({ data: code }); },
    };
    window.__yt = mine;
    this.destroy = function () {
      playing = false;
      window.removeEventListener("message", onMessage);
      frame.remove();
    };
    setTimeout(function () { o.events.onReady(); });
  },
};
window.onYouTubeIframeAPIReady && window.onYouTubeIframeAPIReady();
`;

const embed = `<!doctype html><body style="margin:0;background:#000">
<button style="width:100vw;height:100vh;background:#000;color:#fff"
  onclick="parent.postMessage('fake-play','*')">Play inside YouTube</button>`;

export async function fakeYouTube(context: BrowserContext) {
  await context.route("https://www.youtube.com/iframe_api", (route) =>
    route.fulfill({ contentType: "text/javascript", body: api }),
  );
  await context.route("https://www.youtube.com/embed/**", (route) =>
    route.fulfill({ contentType: "text/html", body: embed }),
  );
}

export type Fake = {
  seek(seconds: number): void;
  seeks: number[];
  playVars: Record<string, unknown>;
  playing(): boolean;
  fail(code: number): void;
};
declare global {
  interface Window {
    __yt: Fake;
  }
}
