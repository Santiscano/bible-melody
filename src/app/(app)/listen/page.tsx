import { logListeningAction } from "@/app/(app)/progress/actions";
import { connection } from "next/server";
import { ListeningDrill } from "@/components/review/ListeningDrill";
import { requirePageUser } from "@/server/auth/session";
import { getDrillCards } from "@/server/services/learning";

export default async function ListenPage() {
  await connection();
  await requirePageUser();
  const now = new Date();
  // A new key per request: Next.js keeps visited pages mounted and would show the old list.
  return (
    <ListeningDrill
      key={now.getTime()}
      cards={await getDrillCards()}
      logListening={logListeningAction}
    />
  );
}
