import { Suspense } from "react";
import { es } from "@/i18n/es";
import { PasteSongContent, type PasteSongContentProps } from "./PasteSongContent";

export default function PasteSongPage({ searchParams }: PasteSongContentProps) {
  return (
    <Suspense
      fallback={
        <p role="status" className="px-6 py-20 text-center text-olive">
          {es.loading}
        </p>
      }
    >
      <PasteSongContent searchParams={searchParams} />
    </Suspense>
  );
}
