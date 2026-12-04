import type { Metadata } from "next";
import { AdminNav } from "../../../components/AdminNav";
import { OficinaVisual } from "./OficinaVisual";

export const metadata: Metadata = {
  title: "Oficina virtual",
  robots: { index: false, follow: false },
};

export default function OficinaPage() {
  return (
    <section className="section admin">
      <div className="wrap">
        <AdminNav active="/admin/oficina" />

        <div className="section-head">
          <h2>Oficina virtual</h2>
          <p>Quién trabaja para ti sin cobrar nómina. Pincha en una mesa para ver qué hace y cómo se le pide.</p>
        </div>

        <OficinaVisual />
      </div>
    </section>
  );
}
