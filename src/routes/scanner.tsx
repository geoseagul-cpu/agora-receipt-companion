import { createFileRoute } from "@tanstack/react-router";
import { MobileScannerView } from "@/components/pos/scanner/MobileScannerView";

export const Route = createFileRoute("/scanner")({
  head: () => ({
    meta: [
      { title: "Σκάνερ προϊόντων – ΤΣΙΜΒΡΗΣ ΓΙΩΡΓΟΣ" },
      {
        name: "description",
        content:
          "Σάρωση προϊόντων για απογραφή και παραλαβές, με τοπικές λίστες και μεταφορά αρχείων.",
      },
      { property: "og:title", content: "Σκάνερ προϊόντων – ΤΣΙΜΒΡΗΣ ΓΙΩΡΓΟΣ" },
      {
        property: "og:description",
        content: "Σκάνερ κάμερας για απογραφή και παραλαβές του καταστήματος.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: MobileScannerView,
});
