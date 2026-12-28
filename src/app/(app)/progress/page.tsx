import { connection } from "next/server";
import { ProgressSummary } from "@/components/progress/ProgressSummary";
import { requirePageUser } from "@/server/auth/session";
import { getProgress } from "@/server/services/progress";

export default async function ProgressPage() {
  await connection();
  await requirePageUser();
  return <ProgressSummary progress={await getProgress(new Date())} />;
}
