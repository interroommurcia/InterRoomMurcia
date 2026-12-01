import type { Metadata } from "next";
import "./portal.css";

export const metadata: Metadata = {
  title: "Mi panel de propietario",
  robots: { index: false, follow: false },
};

export default function PropietarioLayout({ children }: { children: React.ReactNode }) {
  return children;
}
