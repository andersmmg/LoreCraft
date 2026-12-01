import { afterEach, describe, expect, it } from "vitest";

import { useSettings } from "../state/settings";
import { aiCommands } from "./enabled";

const original = useSettings.getState().settings;
const setEnabled = (enabled: boolean) => {
  useSettings.setState({ settings: { ...original, ai: { ...original.ai, enabled } } });
};

afterEach(() => useSettings.setState({ settings: original }));

describe("AI commands", () => {
  it("are hidden and unavailable while AI is off", () => {
    setEnabled(false);
    const [command] = aiCommands([{ id: "ai.test", title: "Test", menu: "AI", run: () => {} }]);
    expect(command!.hideWhenDisabled).toBe(true);
    expect(command!.when?.()).toBe(false);
  });

  it("keep their own condition while AI is on", () => {
    setEnabled(true);
    const [command] = aiCommands([
      { id: "ai.test", title: "Test", when: () => false, run: () => {} },
    ]);
    expect(command!.when?.()).toBe(false);
    const [open] = aiCommands([{ id: "ai.open", title: "Open", run: () => {} }]);
    expect(open!.when?.()).toBe(true);
  });
});
