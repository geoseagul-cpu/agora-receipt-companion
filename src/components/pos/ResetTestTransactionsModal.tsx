import { Download } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { dayKey, normalizeText } from "@/lib/pos/logic";
import { updatePos, usePos } from "@/lib/pos/store";
import { resetTestTransactions } from "@/lib/pos/testReset";
import { Btn, Modal, inputClass } from "./ui";

/** The word to type before the red button works, so a stray tap cannot wipe the history. */
const SAFETY_WORD = "ΜΗΔΕΝΙΣΜΟΣ";

/** Saves a text file made in the app, such as a backup, to the device. */
function downloadJson(filename: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: "application/json;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

export function ResetTestTransactionsModal({ onClose }: { onClose: () => void }) {
  const state = usePos();
  const [typed, setTyped] = useState("");
  const unlocked = normalizeText(typed) === normalizeText(SAFETY_WORD);

  const backup = () => {
    downloadJson(
      `pos-backup-${dayKey(new Date().toISOString())}.json`,
      JSON.stringify(state, null, 2),
    );
    toast.success("Το αντίγραφο ασφαλείας κατέβηκε.");
  };

  const confirm = () => {
    if (!unlocked) return;
    updatePos(resetTestTransactions);
    toast.success("Το δοκιμαστικό ιστορικό μηδενίστηκε. Το ταμείο είναι έτοιμο για επίσημη εκκίνηση.");
    onClose();
  };

  return (
    <Modal title="Μηδενισμός Δοκιμαστικών Συναλλαγών" onClose={onClose}>
      <div className="space-y-4">
        <p>
          <span className="font-bold">Θα διαγραφούν:</span> Δοκιμαστικές πωλήσεις, βάρδιες,
          αναφορές Ζ, κινήσεις ταμείου και παραλαβές. Θα σβηστούν και οι απογραφές, οι παραγγελίες
          και οι αποδείξεις σε αναμονή. Ο μετρητής αποδείξεων θα επανέλθει στο #1 και το ταμείο
          θα μείνει χωρίς ανοιχτή βάρδια.
        </p>
        <p>
          <span className="font-bold">ΔΕΝ θα επηρεαστούν:</span> Τα προϊόντα, οι τιμές, τα
          αποθέματα, οι κατηγορίες, οι συντομεύσεις ταμείου, οι προμηθευτές και οι πελάτες.
        </p>
        <p className="font-semibold text-destructive">Η ενέργεια αυτή δεν αναιρείται.</p>

        <Btn variant="outline" className="w-full" onClick={backup}>
          <Download className="size-5" /> Λήψη Αντιγράφου Ασφαλείας (Backup)
        </Btn>

        <label className="block">
          <span className="mb-1.5 block text-sm font-semibold">
            Για να συνεχίσετε, γράψτε {SAFETY_WORD}
          </span>
          <input
            value={typed}
            onChange={(e) => setTyped(e.target.value)}
            aria-label={`Γράψτε ${SAFETY_WORD} για επιβεβαίωση`}
            autoComplete="off"
            className={inputClass}
          />
        </label>

        <div className="flex gap-2 border-t border-border pt-4">
          <Btn variant="outline" className="flex-1" onClick={onClose}>
            Άκυρο
          </Btn>
          <Btn variant="danger" className="flex-1" disabled={!unlocked} onClick={confirm}>
            Επιβεβαίωση &amp; Εκκίνηση
          </Btn>
        </div>
      </div>
    </Modal>
  );
}
