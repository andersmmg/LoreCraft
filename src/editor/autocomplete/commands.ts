import { t, subscribeLocale } from "../../lib/i18n";
import { registerCommands } from "../../shell/commands";
import { useSettings } from "../../state/settings";
import { activeEditor } from "../ai/registry";
import { suggestNow } from "./plugin";

function suggestionsOn(): boolean {
  return useSettings.getState().settings.editor.autocomplete;
}

export function registerAutocomplete() {
  registerAutocompleteCommands();
  subscribeLocale(registerAutocompleteCommands);
}

function registerAutocompleteCommands() {
  registerCommands([
    {
      id: "editor.suggestWords",
      title: t("Suggest the next words"),
      shortcut: "Ctrl+.",
      menu: "Edit",
      order: 30,
      keywords: "autocomplete ghost completion next word tab",
      when: () => suggestionsOn() && !!activeEditor(),
      run: () => {
        const entry = activeEditor();
        if (entry) suggestNow(entry.editor.view);
      },
    },
  ]);
}
