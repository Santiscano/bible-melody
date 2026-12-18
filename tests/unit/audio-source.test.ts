import { describe, expect, it } from "vitest";
import { BSB } from "../../scripts/content/catalog";
import { BSB_AUDIO_BASE_URL, remoteAudioUrl } from "@/server/domain/audio-source";

describe("S-024 audio source", () => {
  it("AC2 declares the openbible base URL", () => {
    expect(BSB_AUDIO_BASE_URL).toBe("https://openbible.com/audio/david/");
  });
  it.each(["BSB_43_Jhn_003_D.mp3", "a.mp3", "A_b-9.mp3"])(
    "AC4 builds a URL on the declared host and path for %s",
    (name) => {
      const url = new URL(remoteAudioUrl(name));
      expect(url.origin).toBe("https://openbible.com");
      expect(url.pathname).toBe(`/audio/david/${name}`);
    },
  );
  it.each(["../x.mp3", "//evil.com/x.mp3", "http://evil.com/x.mp3", "..\\x.mp3", "a/../../x.mp3"])(
    "AC4 refuses %s",
    (name) => {
      expect(() => remoteAudioUrl(name)).toThrow();
    },
  );
  it("AC4 keeps one source of truth for the catalog", () => {
    expect(BSB.audioBaseUrl).toBe(BSB_AUDIO_BASE_URL);
  });
});
