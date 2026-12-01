import { createFileRoute } from "@tanstack/react-router";
import { AdminScreen } from "@/components/pos/AdminScreen";

export const Route = createFileRoute("/admin")({
  head: () => ({
    meta: [
      { title: "Διαχείριση – ΤΣΙΜΒΡΗΣ ΓΙΩΡΓΟΣ" },
      {
        name: "description",
        content:
          "Back Office καταστήματος: προϊόντα, αποθήκη, προμήθειες, λογιστικά και στατιστικά βαρδιών.",
      },
      { property: "og:title", content: "Διαχείριση – ΤΣΙΜΒΡΗΣ ΓΙΩΡΓΟΣ" },
      { property: "og:description", content: "Προϊόντα, αποθήκη, προμήθειες, λογιστικά και στατιστικά." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: AdminScreen,
});
