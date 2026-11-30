/** Whether AI features are on. */

import type { Command } from '../shell/commands';
import { useSettings } from '../state/settings';

export function aiEnabled(): boolean {
  return useSettings.getState().settings.ai.enabled;
}

export function useAiEnabled(): boolean {
  return useSettings((s) => s.settings.ai.enabled);
}

/**
 * AI commands while AI is off: unavailable everywhere and left out of menus.
 */
export function aiCommands(list: Command[]): Command[] {
  return list.map((command) => ({
    ...command,
    hideWhenDisabled: true,
    when: () => aiEnabled() && (command.when ? command.when() : true),
  }));
}
