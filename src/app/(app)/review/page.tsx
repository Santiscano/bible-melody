import { logListeningAction } from "@/app/(app)/progress/actions";
import { connection } from "next/server";
import { ReviewSession } from "@/components/review/ReviewSession";
import { requirePageUser } from "@/server/auth/session";
import { getReviewSession } from "@/server/services/learning";
import { gradeCardAction } from "./actions";

export default async function ReviewPage() {
  await connection();
  await requirePageUser();
  const now = new Date();
  const session = await getReviewSession(now);
  // A new key per request: Next.js keeps visited pages mounted and would show the old session.
  return (
    <ReviewSession
      key={now.getTime()}
      {...session}
      gradeCard={gradeCardAction}
      logListening={logListeningAction}
    />
  );
}
