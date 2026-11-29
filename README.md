# Agora Receipt Companion

Φτιάξε μια εφαρμογή ταμείου (POS) στα Ελληνικά για οριζόντια οθόνη Android tablet, εμπνευσμένη από το Intale Point. Όλα τα δεδομένα (προϊόντα, κατηγορίες, πελάτες, αποδείξεις) να αποθηκεύονται τοπικά στον browser (LocalStorage / IndexedDB) ώστε να δουλεύει και χωρίς ίντερνετ.

1. Οθόνη Πώλησης (χωρισμένη σε 2 στήλες):

Αριστερά (35% πλάτος - Απόδειξη): Λίστα επιλεγμένων προϊόντων με ποσότητα (κουμπιά + / -), τιμή μονάδας, σύνολο γραμμής και κουμπί διαγραφής (Χ). Κάτω-κάτω να δείχνει με μεγάλα γράμματα το ΣΥΝΟΛΟ, κουμπί "Αναμονή" (για παρκάρισμα απόδειξης και ανάκληση αργότερα) και 3 μεγάλα κουμπιά πληρωμής: "Μετρητά" (ανοίγει παράθυρο για υπολογισμό ρέστων), "Κάρτα" και "Πίστωση/Βερεσέ" (επιλογή πελάτη).

Δεξιά (65% πλάτος - Προϊόντα): Ψηλά μπάρα αναζήτησης που δέχεται αυτόματα σκανάρισμα από barcode scanner (με Enter προσθέτει το προϊόν στο καλάθι) ή αναζήτηση με όνομα. Από κάτω οριζόντιες καρτέλες κατηγοριών (π.χ. Όλα, Καφές, Αναψυκτικά, Τσιγάρα, Ψιλικά). Από κάτω πλέγμα με μεγάλα χρωματιστά πλακίδια (κουμπιά αφής) που δείχνουν όνομα και τιμή.

2. Μενού Διαχείρισης / Backoffice (κουμπί "Διαχείριση" πάνω δεξιά, προστατευμένο με PIN 1234):

Προϊόντα & Εισαγωγή CSV: Προσθήκη/επεξεργασία/διαγραφή προϊόντος (Όνομα, Barcode, Τιμή, Κατηγορία, Χρώμα κουμπιού) ΚΑΙ κουμπί "Εισαγωγή από CSV/Excel" για μαζικό ανέβασμα κωδικολογίου.

Πελάτες (Βερεσέ): Λίστα πελατών, υπόλοιπο οφειλής και κουμπί εξόφλησης.

Ταμείο Ημέρας (Ζ): Σύνολο πωλήσεων ημέρας, ανάλυση Μετρητά vs Κάρτα vs Πίστωση, λίστα σημερινών αποδείξεων και κουμπί "Κλείσιμο Βάρδιας / Εξαγωγή σε Excel (CSV)".

This project was built with [Lovable](https://lovable.dev).

**Live app**: https://agora-receipt-companion.lovable.app

## Build with Lovable

Continue developing this project in the [Lovable editor](https://lovable.dev/projects/3b159821-54b1-4859-bb98-a71f4131e9c4).

- **Ship faster**: describe what you want to build and Lovable handles the code.
- **Stay in sync**: every change made in Lovable is committed straight to this repository.
- **Full ownership**: this code is yours. Push to `main` on GitHub and your changes sync back into Lovable, ready for your next prompt.

## Development

Prefer working locally? You need Node.js and npm — [install with nvm](https://github.com/nvm-sh/nvm#installing-and-updating).

```sh
git clone <this-repository-url>
cd <repository-name>
npm i
npm run dev
```
