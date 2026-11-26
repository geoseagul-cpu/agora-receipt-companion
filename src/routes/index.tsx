import { createFileRoute } from "@tanstack/react-router";
import { SaleScreen } from "@/components/pos/SaleScreen";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Πώληση – ΤΣΙΜΒΡΗΣ ΓΙΩΡΓΟΣ" },
      {
        name: "description",
        content:
          "Οθόνη πώλησης ταμείου: σκανάρισμα barcode, πλακίδια προϊόντων, μετρητά, κάρτα και βερεσέ.",
      },
      { property: "og:title", content: "Πώληση – ΤΣΙΜΒΡΗΣ ΓΙΩΡΓΟΣ" },
      {
        property: "og:description",
        content: "Οθόνη πώλησης ταμείου για tablet, με όλα τα δεδομένα αποθηκευμένα στη συσκευή.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: SaleScreen,
});
