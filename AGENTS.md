<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.

## What Lovable manages

Rules outside this block are the project's own. Change the pieces below in
Lovable, not by hand. With the [Lovable MCP](https://mcp.lovable.dev)
connected, `send_message` asks Lovable to do it; otherwise ask the user to
use the editor.

- **Database.** Do not add or edit `supabase/migrations/` or `drizzle/`.
  Ask Lovable to change the schema.
- **Generated files.** Do not edit a file whose header says it is automatically
  generated.
- **AI gateway.** Keep model calls on Lovable's gateway, and keep
  `LOVABLE_API_KEY` out of browser code.
- **Connectors.** Lovable provides native connectors. `list_connectors` shows
  which are enabled; `add_connector` only returns the dashboard link. When a
  connector is enabled, calls go through the connector gateway and need
  `LOVABLE_API_KEY`. When Lovable does not provide one, users can bring their
  own key and store it in Secrets.
- **Secrets.** Lovable manages them. Do not put secret values in the repo.
<!-- LOVABLE:END -->

## Project rules

- Procurement screens live under `components/pos/supplies`, share navigation intents, and call pure rules from `lib/pos/supply.ts` through `updatePos`; CSV helpers also live there. Why: importing the supplied UI preserves offline state and independently tested procurement rules.
- A receipt matched to Quick Receive cannot initiate another drawer payment; enforce this in `saveSupplyDoc` and disable the UI action. Why: completing invoice details must never charge the same invoice twice.

- POS business rules live as pure functions in `src/lib/pos/logic.ts` (state in, state out) and are covered by `logic.test.ts`; components only call them through `updatePos`. Why: rules stay testable without a browser.
- All app data is one object persisted to localStorage by `src/lib/pos/store.ts` and read with `usePos()` (useSyncExternalStore with an empty server snapshot). Why: offline use and no hydration mismatch.
- Tile and payment colors are design tokens in `src/styles.css`; components map a stored color key to a static class. Why: Tailwind cannot see dynamic class names.
- The shop's product list ships as `src/lib/pos/catalog.json` (generated from the owner's spreadsheet, loaded lazily) and is merged into local data once per `CATALOG_VERSION` by `installCatalog`; bump the version when the file is replaced. Why: every device gets the list offline without overwriting local edits.
- A product has one main `barcode` plus optional `extraBarcodes`; always match codes through `hasBarcode`/`productBarcodes`. Why: suppliers reuse one product under several barcodes.
- Stock changes only inside `completeSale` (and explicit edits/imports); read it through `stockOf`, which treats a missing value as zero. Why: one place decides what a sale does to inventory.
- `installCatalog` only fills fields a previously installed catalog product lacks (matched by its `k<index>` id). Why: a new catalog version must not overwrite prices or stock changed on the device.
- The sale screen's bottom-row buttons are `quickGroups` in the state (a name, a color and a list of product ids), separate from back-office `categories`; change them only through `addToQuickGroup`/`removeFromQuickGroup`/`createQuickProduct`. Why: the owner's buttons hold hand-picked products, while catalog categories stay for the back office.
- Back-office sections are the `SECTIONS` list in `AdminScreen.tsx` (Products, Stock, Supply, Accounting, Statistics); there is no Customers, Settings or Insights section. Why: the owner approved exactly these five.
- The back-office product list is filtered only through `filterProducts`, and supplier names come from `supplierOptions`; a product stores its suppliers as names in `suppliers`. Why: one tested rule for search and filters until supplier profiles exist.
- Warehouse figures come from `stockByCategory` (negative stock counts as zero) and stock takes from `stockTakeList`; every export is a `...ToCsv` function in `logic.ts` (BOM, semicolons, decimal commas) saved with `downloadCsv` from `ui.tsx`. Why: screen, file and tests show the same numbers, and Greek Excel opens the file cleanly.

- Statistics views live under `components/pos/stats`; read-only analytics and Greek CSV formatting are pure functions in `stats/shared.ts`, covered by adjacent tests. Why: uploaded views share one tested calculation without changing persisted POS data.
- Sales analytics resolve VAT from product category IDs and treat stored average purchase cost as VAT-exclusive; cancelled/waste receipts are excluded and refund lines are signed. Why: statistics agree with procurement and receipt totals.

- Scanner JSON validation, barcode resolution and import rules live in `lib/pos/scannerSync.ts`; inventory uses `countStock`, receiving only stages lines until `saveSupplyDoc`. Why: transfers cannot bypass inventory history or duplicate invoice payments.
- Camera capture dynamically imports `html5-qrcode` after a user gesture; the phone scanner keeps separate local draft lists and transfers JSON, not live device synchronization. Why: SSR stays browser-safe and all shop data remains offline.
