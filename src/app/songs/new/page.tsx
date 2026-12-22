import { Suspense } from "react";
import { es } from "@/i18n/es";
import { NewSongContent, type NewSongContentProps } from "./NewSongContent";

export default function NewSongPage({ searchParams }: NewSongContentProps) {
  return (
    <Suspense
      fallback={
        <p role="status" className="px-6 py-20 text-center text-olive">
          {es.loading}
        </p>
      }
    >
      <NewSongContent searchParams={searchParams} />
    </Suspense>
  );
}
