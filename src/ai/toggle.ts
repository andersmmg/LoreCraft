/** Clean up AI when disabled. */

import { openEditors } from "../editor/ai/registry";
import { stopRunningActions } from "../editor/ai/running";
import {
  clearParkedSuggestions,
  dismissSuggestion,
  pendingSuggestions,
  rejectChanges,
} from "../editor/ai/suggestions";
import { mcp } from "../mcp/api";
import { useSettings } from "../state/settings";
import { closeDrafting } from "./drafting/store";
import { resumeSummaries, stopSummaries } from "./summaries/worker";

/** Drop all waiting AI suggestions. */
export function discardPendingSuggestions(): void {
  for (const entry of openEditors()) {
    for (const suggestion of pendingSuggestions(entry.editor)) {
      if (suggestion.stale) dismissSuggestion(entry.editor, suggestion.id);
      else rejectChanges(entry.editor, suggestion.id);
    }
  }
  clearParkedSuggestions();
}

async function stopOutsideTools(): Promise<void> {
  const status = await mcp.status();
  if (status.enabled) await mcp.update({ enabled: false });
}

export async function setAiEnabled(enabled: boolean): Promise<void> {
  if (!enabled) {
    closeDrafting(false);
    stopRunningActions();
    discardPendingSuggestions();
  }
  await useSettings.getState().update({ ai: enabled ? { enabled } : { enabled, paneOpen: false } });
  if (enabled) {
    resumeSummaries();
    return;
  }
  stopSummaries();
  await stopOutsideTools().catch(() => {});
}
