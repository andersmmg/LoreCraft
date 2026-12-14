/** Next-word suggestions, from `src-tauri/src/autocomplete.rs`. */

import { listen } from "@tauri-apps/api/event";

import { rpc } from "../../lib/rpc";

export interface AutocompleteStatus {
  present: boolean;
  downloading: boolean;
  downloaded: number;
  downloadTotal: number;
  failed: string | null;
}

export interface TokenEvent {
  id: string;
  text: string;
}

export const autocompleteApi = {
  status: () => rpc<AutocompleteStatus>("autocomplete.status"),
  download: () => rpc<AutocompleteStatus>("autocomplete.download"),
  cancelDownload: () => rpc<AutocompleteStatus>("autocomplete.cancelDownload"),
  removeModel: () => rpc<AutocompleteStatus>("autocomplete.removeModel"),
  suggest: (text: string, id: string) =>
    rpc<{ suggestion: string | null }>("autocomplete.suggest", { text, id }),
  prefill: (text: string) => rpc<null>("autocomplete.prefill", { text }),
  onToken: (handler: (event: TokenEvent) => void) =>
    listen<TokenEvent>("autocomplete://token", (event) => handler(event.payload)),
};
