import { es } from "@/i18n/es";

export default function Loading() {
  return (
    <p role="status" className="px-6 py-20 text-center text-olive">
      {es.loading}
    </p>
  );
}
