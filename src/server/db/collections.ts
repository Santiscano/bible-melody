import "server-only";
import type { Chapter, Version } from "@/schemas/content";
import type { CardDoc, ReviewLogDoc } from "@/schemas/learning";
import { getDb } from "./client";

export type AppConfigDoc = { _id: string; value: unknown };

export const versions = async () => (await getDb()).collection<Version>("versions");
export const chapters = async () => (await getDb()).collection<Chapter>("chapters");
export const cards = async () => (await getDb()).collection<CardDoc>("cards");
export const reviewLogs = async () => (await getDb()).collection<ReviewLogDoc>("review_logs");
export const appConfig = async () => (await getDb()).collection<AppConfigDoc>("app_config");
