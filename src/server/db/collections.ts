import "server-only";
import type { Chapter, Song, Version } from "@/schemas/content";
import type { RateLimit, SongIngestion, TranslatorUsage } from "@/schemas/songs";
import type { LoginAttemptDoc, SessionDoc, UserDoc } from "@/schemas/auth";
import type { CardDoc, ListeningDay, ReviewLogDoc } from "@/schemas/learning";
import { getDb } from "./client";

export type AppConfigDoc = { _id: string; value: unknown };

export const versions = async () => (await getDb()).collection<Version>("versions");
export const chapters = async () => (await getDb()).collection<Chapter>("chapters");
export const songs = async () => (await getDb()).collection<Song>("songs");
export const cards = async () => (await getDb()).collection<CardDoc>("cards");
export const reviewLogs = async () => (await getDb()).collection<ReviewLogDoc>("review_logs");
export const appConfig = async () => (await getDb()).collection<AppConfigDoc>("app_config");
export const songIngestions = async () =>
  (await getDb()).collection<SongIngestion>("song_ingestions");
export const translatorUsage = async () =>
  (await getDb()).collection<TranslatorUsage>("translator_usage");
export const rateLimits = async () => (await getDb()).collection<RateLimit>("rate_limits");
export const users = async () => (await getDb()).collection<UserDoc>("users");
export const sessions = async () => (await getDb()).collection<SessionDoc>("sessions");
export const loginAttempts = async () =>
  (await getDb()).collection<LoginAttemptDoc>("login_attempts");
export const listeningDays = async () => (await getDb()).collection<ListeningDay>("listening_days");
