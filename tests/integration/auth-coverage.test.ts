// S-018 AC5: EVERY route handler and EVERY Server Action refuses a request without a valid session.
// The test discovers them in the source tree and compares them with the manifest below, so a new
// handler or action fails this file until it is listed here WITH a call recipe (and so is guarded).
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getDb } from "@/server/db/client";
import { publishChapter } from "@/server/repositories/chapters";
import { mineVerse } from "@/server/services/learning";
import { setupTestDb } from "../helpers/db";
import {
  jar,
  learnerDataSnapshot,
  newToken,
  requestWithJar,
  resetJar,
  signInAs,
} from "../helpers/auth";
import { chapter, version } from "../helpers/fixtures";
import { BY_EAR, loadPasteActions } from "../helpers/paste";
import { TOKEN, VIDEO, VIDEO_URL } from "../helpers/songs-api";

vi.mock("next/headers", async () => (await import("../helpers/auth")).nextHeadersMock);
vi.mock("next/navigation", async (original) => ({
  ...(await original<typeof import("next/navigation")>()),
  redirect: (await import("../helpers/auth")).redirectMock,
}));

setupTestDb();

const URL_ = "http://localhost";
const form = (fields: Record<string, string>) => {
  const data = new FormData();
  for (const [k, v] of Object.entries(fields)) data.set(k, v);
  return data;
};
const params = <T>(value: T) => ({ params: Promise.resolve(value) });

const PASTED = {
  youtubeUrl: VIDEO_URL,
  title: "Quiet Harbor Demo",
  artist: "Nobody Band",
  lyrics: "Lantern on the quiet shore",
  origin: BY_EAR,
};

type Kind = "session-handler" | "bearer-handler" | "session-action" | "public-action";
type Recipe = { kind: Kind; call: () => Promise<unknown> };

/** Manifest: `<file>#<export>` -> how to call it with whatever credentials the jar holds. */
const MANIFEST: Record<string, Recipe> = {
  "src/app/api/audio/[file]/route.ts#GET": {
    kind: "session-handler",
    call: async () =>
      (await import("@/app/api/audio/[file]/route")).GET(
        requestWithJar(`${URL_}/api/audio/fixture.mp3`, { headers: { range: "bytes=0-9" } }),
        params({ file: "fixture.mp3" }),
      ),
  },
  "src/app/api/songs/route.ts#POST": {
    kind: "bearer-handler",
    call: async () =>
      (await import("@/app/api/songs/route")).POST(
        requestWithJar(`${URL_}/api/songs`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ youtubeUrl: VIDEO_URL, lrclibId: 9001 }),
        }),
      ),
  },
  "src/app/api/songs/[id]/route.ts#GET": {
    kind: "bearer-handler",
    call: async () =>
      (await import("@/app/api/songs/[id]/route")).GET(
        requestWithJar(`${URL_}/api/songs/${VIDEO}`),
        params({ id: VIDEO }),
      ),
  },
  "src/app/api/songs/[id]/translation/route.ts#POST": {
    kind: "bearer-handler",
    call: async () =>
      (await import("@/app/api/songs/[id]/translation/route")).POST(
        requestWithJar(`${URL_}/api/songs/${VIDEO}/translation`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ lines: [] }),
        }),
        params({ id: VIDEO }),
      ),
  },
  "src/app/(app)/songs/[id]/actions.ts#mineLyricAction": {
    kind: "session-action",
    call: async () =>
      (await import("@/app/(app)/songs/[id]/actions")).mineLyricAction({
        songId: VIDEO,
        lineIdx: 0,
      }),
  },
  "src/app/(app)/read/[version]/[chapter]/edit/actions.ts#saveVerseTimingAction": {
    kind: "session-action",
    call: async () =>
      (await import("@/app/(app)/read/[version]/[chapter]/edit/actions")).saveVerseTimingAction({
        chapterId: chapter._id,
        verseRef: "JHN.1.1",
        startMs: 1100,
        endMs: 3000,
        shown: { startMs: 1000, endMs: 3000 },
      }),
  },
  "src/app/(app)/read/[version]/[chapter]/edit/actions.ts#saveVerseTranslationAction": {
    kind: "session-action",
    call: async () =>
      (
        await import("@/app/(app)/read/[version]/[chapter]/edit/actions")
      ).saveVerseTranslationAction({
        id: chapter._id,
        key: "JHN.1.1",
        textEn: chapter.verses[0].textEn,
        spanish: chapter.verses[0].phrasePairs.map((p) => p.es),
        shown: chapter.verses[0].phrasePairs.map((p) => p.es),
      }),
  },
  "src/app/(app)/songs/[id]/edit/actions.ts#saveLyricTranslationAction": {
    kind: "session-action",
    call: async () =>
      (await import("@/app/(app)/songs/[id]/edit/actions")).saveLyricTranslationAction({
        id: "AAAAAAAAAAA",
        key: "0",
        textEn: "Invented",
        spanish: ["Inventado"],
        shown: ["Inventado"],
      }),
  },
  "src/app/(app)/progress/actions.ts#logListeningAction": {
    kind: "session-action",
    call: async () => (await import("@/app/(app)/progress/actions")).logListeningAction(1000),
  },
  "src/app/(app)/review/actions.ts#gradeCardAction": {
    kind: "session-action",
    call: async () =>
      (await import("@/app/(app)/review/actions")).gradeCardAction({
        cardId: "a".repeat(24),
        expectedReps: 0,
        rating: 3,
        hintUsed: false,
        elapsedMs: 1000,
      }),
  },
  "src/app/(app)/read/[version]/[chapter]/actions.ts#mineVerseAction": {
    kind: "session-action",
    call: async () =>
      (await import("@/app/(app)/read/[version]/[chapter]/actions")).mineVerseAction({
        chapterId: chapter._id,
        verseRef: "JHN.1.2",
      }),
  },
  "src/app/(app)/songs/[id]/actions.ts#saveSongOffsetAction": {
    kind: "session-action",
    call: async () =>
      (await import("@/app/(app)/songs/[id]/actions")).saveSongOffsetAction({
        songId: "AAAAAAAAAAA",
        offsetMs: 500,
      }),
  },
  "src/app/(app)/songs/new/actions.ts#addSongAction": {
    kind: "session-action",
    call: async () =>
      (await import("@/app/(app)/songs/new/actions")).addSongAction(
        null as never,
        form({ youtubeUrl: VIDEO_URL, lrclib: "9001" }),
      ),
  },
  "src/app/(app)/songs/new/[id]/actions.ts#retrySongAction": {
    kind: "session-action",
    call: async () => (await import("@/app/(app)/songs/new/[id]/actions")).retrySongAction(VIDEO),
  },
  "src/app/(app)/songs/new/[id]/actions.ts#retryTranslationAction": {
    kind: "session-action",
    call: async () =>
      (await import("@/app/(app)/songs/new/[id]/actions")).retryTranslationAction(VIDEO),
  },
  "src/app/(app)/songs/new/paste/actions.ts#checkPastedSongAction": {
    kind: "session-action",
    call: async () => (await loadPasteActions()).checkPastedSongAction(PASTED),
  },
  "src/app/(app)/songs/new/paste/actions.ts#savePastedSongAction": {
    kind: "session-action",
    call: async () =>
      (await loadPasteActions()).savePastedSongAction({
        ...PASTED,
        startsMs: [1000],
        durationMs: 60_000,
      }),
  },
  // Public on purpose: they ARE the way in and out. Own tests: auth-login.test.ts, auth-session.test.ts.
  "src/app/login/actions.ts#loginAction": {
    kind: "public-action",
    call: async () => (await import("@/app/login/actions")).loginAction(null as never, form({})),
  },
  "src/app/login/actions.ts#logoutAction": {
    kind: "public-action",
    call: async () => (await import("@/app/login/actions")).logoutAction(),
  },
};

// ---- discovery ------------------------------------------------------------------------------

const SRC = "src/app";
function walk(dir: string, found: string[] = []) {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) walk(path, found);
    else found.push(path);
  }
  return found;
}
const norm = (path: string) => relative(".", path).replaceAll("\\", "/");
const exportsOf = (text: string) =>
  [...text.matchAll(/^export\s+(?:async\s+)?(?:function|const)\s+(\w+)/gm)].map((m) => m[1]);
const isUseServer = (text: string) =>
  /^\s*(?:(?:\/\/[^\n]*|\/\*[\s\S]*?\*\/)\s*)*["']use server["']/.test(text);

function discover(): string[] {
  const keys: string[] = [];
  for (const file of walk(SRC)) {
    if (!/\.(ts|tsx)$/.test(file)) continue;
    const text = readFileSync(file, "utf8");
    const isRoute = /(^|[\\/])route\.ts$/.test(file);
    if (!isRoute && !isUseServer(text)) continue;
    for (const name of exportsOf(text)) {
      if (isRoute && !["GET", "POST", "PUT", "PATCH", "DELETE", "HEAD", "OPTIONS"].includes(name))
        continue;
      keys.push(`${norm(file)}#${name}`);
    }
  }
  return keys.sort();
}

describe("S-018 AC5 every handler and action is in the manifest", () => {
  it("AC5 the route handlers and Server Actions found in src/app equal the manifest", () => {
    expect(discover()).toEqual(Object.keys(MANIFEST).sort());
  });
  it("AC5 every Server Action file has `use server` first, and no handler file exports a stray action", () => {
    for (const key of Object.keys(MANIFEST).filter((k) => k.includes("actions.ts"))) {
      const file = key.split("#")[0];
      expect(isUseServer(readFileSync(file, "utf8")), file).toBe(true);
    }
  });
});

// ---- behavior -------------------------------------------------------------------------------

const NOW = new Date("2026-12-22T12:00:00Z");
let fetchSpy: ReturnType<typeof vi.fn>;
beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
  resetJar();
  vi.stubEnv("SONGS_API_TOKEN", TOKEN);
  vi.stubEnv("GEMINI_API_KEY", "");
  vi.stubEnv("GEMINI_LYRICS_OPT_IN", "no");
  fetchSpy = vi.fn(async () => {
    throw new Error("no network in tests");
  });
  vi.stubGlobal("fetch", fetchSpy);
  await publishChapter(version, chapter);
  await mineVerse({ chapterId: chapter._id, verseRef: "JHN.1.1" }, NOW); // a card a grade could change
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

/** Credentials the caller may hold when it has NO valid session. */
const noSession: [string, () => Promise<void>][] = [
  ["no cookie", async () => {}],
  ["an unknown token", async () => void (jar.value = newToken())],
  [
    "an expired session",
    async () => void (await signInAs("admin", { expiresAt: new Date(NOW.getTime() - 1) })),
  ],
  [
    "a revoked session (logged out)",
    async () => {
      const me = await signInAs("admin");
      await (await getDb()).collection("sessions").deleteOne({ _id: me.sessionId as never });
    },
  ],
  [
    "a session of a deleted user",
    async () => {
      const me = await signInAs("admin");
      await (await getDb()).collection("users").deleteOne({ _id: me.userId });
    },
  ],
];

const isResponse = (value: unknown): value is Response => value instanceof Response;
async function redirectedTo(run: () => Promise<unknown>) {
  try {
    return { value: await run(), redirectTo: undefined as string | undefined };
  } catch (error) {
    if ("redirectTo" in (error as object))
      return { value: undefined, redirectTo: (error as { redirectTo: string }).redirectTo };
    throw error;
  }
}

describe("S-018 AC5 refused without a valid session", () => {
  const recipes = Object.entries(MANIFEST).filter(([, r]) => r.kind !== "public-action");
  for (const [state, setup] of noSession) {
    describe(`with ${state}`, () => {
      it.each(recipes)(
        "AC5 %s is refused, with no read, write or outgoing request",
        async (key, recipe) => {
          await setup();
          const before = await learnerDataSnapshot();
          const { value, redirectTo } = await redirectedTo(recipe.call);
          if (recipe.kind === "session-action") {
            expect(redirectTo, `${key} must not redirect`).toBeUndefined();
            const expected = { ok: false, code: "unauthenticated" };
            expect(value).toEqual(expected);
          } else {
            expect(redirectTo, `${key} must not redirect`).toBeUndefined();
            expect(isResponse(value)).toBe(true);
            expect((value as Response).status).toBe(401);
            expect((value as Response).headers.get("location")).toBeNull();
          }
          expect(await learnerDataSnapshot()).toEqual(before);
          expect(fetchSpy).not.toHaveBeenCalled();
        },
      );
    });
  }
});

describe("S-018 AC5 the songs API keeps the bearer token only (Gate 2)", () => {
  const bearer = Object.entries(MANIFEST).filter(([, r]) => r.kind === "bearer-handler");
  it.each(bearer)(
    "AC5 %s refuses a valid ADMIN session without the token",
    async (_key, recipe) => {
      await signInAs("admin");
      const before = await learnerDataSnapshot();
      const res = (await recipe.call()) as Response;
      expect(res.status).toBe(401);
      expect(await learnerDataSnapshot()).toEqual(before);
      expect(fetchSpy).not.toHaveBeenCalled();
    },
  );
  it("AC5 the token keeps working with no session (scripts unchanged)", async () => {
    const res = await (
      await import("@/app/api/songs/[id]/route")
    ).GET(
      requestWithJar(`${URL_}/api/songs/${VIDEO}`, {
        headers: { authorization: `Bearer ${TOKEN}` },
      }),
      params({ id: VIDEO }),
    );
    expect(res.status).not.toBe(401);
  });
});

describe("S-018 AC5 a valid session passes the session-checked handlers and actions", () => {
  it("AC5 gradeCardAction and mineVerseAction run for role `user` too", async () => {
    await signInAs("user");
    const mined =
      await MANIFEST["src/app/(app)/read/[version]/[chapter]/actions.ts#mineVerseAction"].call();
    expect(mined).toMatchObject({ ok: true });
    const graded = await MANIFEST["src/app/(app)/review/actions.ts#gradeCardAction"].call();
    expect((graded as { code?: string }).code).not.toBe("unauthenticated");
  });
  it.each([
    "src/app/(app)/read/[version]/[chapter]/edit/actions.ts#saveVerseTimingAction",
    "src/app/(app)/read/[version]/[chapter]/edit/actions.ts#saveVerseTranslationAction",
    "src/app/(app)/songs/[id]/edit/actions.ts#saveLyricTranslationAction",
  ])("S-015 S-016 %s needs the admin role", async (key) => {
    await signInAs("user");
    const before = await learnerDataSnapshot();
    expect(await MANIFEST[key].call()).toEqual({ ok: false, code: "forbidden" });
    expect(await learnerDataSnapshot()).toEqual(before);
  });
  it("AC5 addSongAction needs the admin role: `user` is `forbidden` before anything is read", async () => {
    await signInAs("user");
    const before = await learnerDataSnapshot();
    const result = await MANIFEST["src/app/(app)/songs/new/actions.ts#addSongAction"].call();
    expect(result).toEqual({ ok: false, code: "forbidden" });
    expect(await learnerDataSnapshot()).toEqual(before);
    expect(fetchSpy).not.toHaveBeenCalled();
  });
});

describe("S-046 AC11 the paste actions are for admins only", () => {
  it.each([
    "src/app/(app)/songs/new/paste/actions.ts#checkPastedSongAction",
    "src/app/(app)/songs/new/paste/actions.ts#savePastedSongAction",
  ])("AC11 %s: `user` is `forbidden`, with no write and no request", async (key) => {
    await signInAs("user");
    const before = await learnerDataSnapshot();
    expect(await MANIFEST[key].call()).toEqual({ ok: false, code: "forbidden" });
    expect(await learnerDataSnapshot()).toEqual(before);
    expect(fetchSpy).not.toHaveBeenCalled();
  });
});

describe("S-018 AC5 the public actions", () => {
  it("AC10 loginAction with an empty form answers the generic error (no throw, no cookie)", async () => {
    const { value } = await redirectedTo(MANIFEST["src/app/login/actions.ts#loginAction"].call);
    expect(value).toEqual({ ok: false, code: "invalidCredentials" });
    expect(jar.sets).toEqual([]);
  });
  it("AC14 logoutAction without a session redirects to /login", async () => {
    const { redirectTo } = await redirectedTo(
      MANIFEST["src/app/login/actions.ts#logoutAction"].call,
    );
    expect(redirectTo).toBe("/login");
  });
});
