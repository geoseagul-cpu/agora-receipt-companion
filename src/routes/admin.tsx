import { createFileRoute } from "@tanstack/react-router";
import { AdminScreen } from "@/components/pos/AdminScreen";

export const Route = createFileRoute("/admin")({
  head: () => ({
    meta: [
      { title: "Διαχείριση – ΤΣΙΜΒΡΗΣ ΓΙΩΡΓΟΣ" },
      {
        name: "description",
        content:
          "Διαχείριση ταμείου: προϊόντα και εισαγωγή κωδικολογίου, πελάτες βερεσέ και ταμείο ημέρας (Ζ).",
      },
      { property: "og:title", content: "Διαχείριση – ΤΣΙΜΒΡΗΣ ΓΙΩΡΓΟΣ" },
      { property: "og:description", content: "Προϊόντα, πελάτες βερεσέ και ταμείο ημέρας." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: AdminScreen,
});
