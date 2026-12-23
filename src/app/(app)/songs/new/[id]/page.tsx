import { Suspense } from "react";
import { es } from "@/i18n/es";
import { SongProgressContent, type SongProgressContentProps } from "./SongProgressContent";

export default function SongProgressPage({ params, searchParams }: SongProgressContentProps) {
  return (
    <Suspense
      fallback={
        <p role="status" className="px-6 py-20 text-center text-olive">
          {es.loading}
        </p>
      }
    >
      <SongProgressContent params={params} searchParams={searchParams} />
    </Suspense>
  );
}
