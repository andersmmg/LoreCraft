import { useState } from "react";

import { useNav } from "../state/nav";
import { useSettings } from "../state/settings";
import { CLICK_DELAY } from "../lib/settings";
import { t } from "../lib/i18n";
import { platform } from "../lib/platform";
import { useLocale } from "../state/language";
import { AiSettings } from "../ai";
import { useAiEnabled } from "../ai/enabled";
import { McpSettings } from "../mcp";
import { openBackups } from "../shell/BackupsDialog";
import { SupportSettings } from "../support";
import { LanguageSettings } from "./LanguageSettings";
import { HistoryRetention } from "./HistoryRetention";
import { AutocompleteSettings } from "./AutocompleteSettings";
import { RangeRow } from "./RangeRow";
import { AppearanceSettings } from "./AppearanceSettings";

export { ManageProjectView } from "./ManageProject";

const tabs = () => [
  { id: "appearance", label: t("Appearance") },
  { id: "editor", label: t("Writing") },
  { id: "language", label: t("Language") },
  { id: "saving", label: t("Saving") },
  { id: "ai", label: t("AI") },
  { id: "support", label: t("System") },
  { id: "mcp", label: t("AI tools (MCP)") },
];

export function WritingSettings() {
  useLocale();
  const editor = useSettings((s) => s.settings.editor);
  const update = useSettings((s) => s.update);
  return (
    <section>
      <fieldset className="settings-group">
        <legend className="settings-legend">{t("While you write")}</legend>
        <label className="checkbox">
          <input
            type="checkbox"
            checked={editor.hemingwayMode}
            onChange={(e) => void update({ editor: { hemingwayMode: e.target.checked } })}
          />
          <span>{t("Hemingway mode")}</span>
        </label>
        <span className="field-hint">
          {t(
            "In focus mode, only type forward: no backspace, no selecting text, and the cursor stays at the end",
          )}
        </span>
        <label className="checkbox">
          <input
            type="checkbox"
            checked={editor.typewriterScroll}
            onChange={(e) => void update({ editor: { typewriterScroll: e.target.checked } })}
          />
          <span>{t("Keep the current line in the middle of the screen while writing")}</span>
        </label>
        <RangeRow
          label={t("Ignore clicks right after typing")}
          shown={editor.clickDelay > 0 ? t("{count} ms", { count: editor.clickDelay }) : t("Off")}
          value={editor.clickDelay}
          range={CLICK_DELAY}
          defaultValue={CLICK_DELAY.standard}
          onChange={(clickDelay) => void update({ editor: { clickDelay } })}
        />
        {platform().os === "linux" && (
          <label className="checkbox">
            <input
              type="checkbox"
              checked={editor.middleClickPaste}
              onChange={(e) => void update({ editor: { middleClickPaste: e.target.checked } })}
            />
            <span>{t("Middle-click pastes text")}</span>
          </label>
        )}
        <label className="checkbox">
          <input
            type="checkbox"
            checked={editor.highlightNames}
            onChange={(e) => void update({ editor: { highlightNames: e.target.checked } })}
          />
          <span>{t("Underline the names of wiki pages in the manuscript")}</span>
        </label>
        <label className="field" style={{ maxWidth: "14rem" }}>
          <span className="field-label">{t("Daily word goal")}</span>
          <input
            className="input"
            type="number"
            min={0}
            step={50}
            value={editor.dailyWordGoal}
            onChange={(e) =>
              void update({ editor: { dailyWordGoal: Math.max(0, Number(e.target.value) || 0) } })
            }
          />
        </label>
      </fieldset>
      <AutocompleteSettings />
    </section>
  );
}

function Saving() {
  useLocale();
  const save = useSettings((s) => s.settings.save);
  const update = useSettings((s) => s.update);
  return (
    <section>
      <p className="muted" style={{ marginBottom: "1rem", maxWidth: "40rem" }}>
        {t(
          "Every edit goes straight to a recovery copy, so a crash does not lose your work. Your project file changes only when you save, as in Word.",
        )}
      </p>
      <label className="field" style={{ maxWidth: "20rem" }}>
        <span className="field-label">{t("Save to the file automatically")}</span>
        <select
          className="select"
          value={save.autoSaveMinutes}
          onChange={(e) => void update({ save: { autoSaveMinutes: Number(e.target.value) } })}
        >
          <option value={0}>{t("Off, I'll save myself")}</option>
          <option value={1}>{t("Every minute")}</option>
          <option value={5}>{t("Every {count} minutes", { count: 5 })}</option>
          <option value={15}>{t("Every {count} minutes", { count: 15 })}</option>
        </select>
      </label>
      <label className="field" style={{ maxWidth: "14rem" }}>
        <span className="field-label">{t("Backups to keep per project")}</span>
        <input
          className="input"
          type="number"
          min={0}
          max={200}
          value={save.backupsToKeep}
          onChange={(e) =>
            void update({ save: { backupsToKeep: Math.max(0, Number(e.target.value) || 0) } })
          }
        />
        <span className="field-hint">
          {t("Each save keeps a copy of the previous file. 0 turns this off.")}
        </span>
      </label>
      <label className="checkbox">
        <input
          type="checkbox"
          checked={save.reopenLast}
          onChange={(e) => void update({ save: { reopenLast: e.target.checked } })}
        />
        <span>
          {t("Reopen the last project at startup, with its tabs and your place in each document")}
        </span>
      </label>
      <button type="button" className="btn" onClick={() => void openBackups()}>
        {t("Browse backups…")}
      </button>
      <HistoryRetention />
    </section>
  );
}

export function SettingsView({ tab }: { tab?: string }) {
  useLocale();
  const replace = useNav((s) => s.replace);
  const [fallback] = useState("appearance");
  const aiOn = useAiEnabled();
  const active = !aiOn && tab === "mcp" ? "ai" : (tab ?? fallback);
  const shown = tabs().filter((item) => aiOn || item.id !== "mcp");
  return (
    <div className="view-pad settings-view">
      <h1 className="view-title">{t("App settings")}</h1>
      <div className="settings-tabs" role="tablist">
        {shown.map((item) => (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={active === item.id}
            className={`settings-tab${active === item.id ? " is-active" : ""}`}
            onClick={() => replace({ view: "settings", tab: item.id })}
          >
            {item.label}
          </button>
        ))}
      </div>
      {active === "appearance" && <AppearanceSettings />}
      {active === "editor" && <WritingSettings />}
      {active === "language" && <LanguageSettings />}
      {active === "saving" && <Saving />}
      {active === "ai" && <AiSettings />}
      {active === "support" && <SupportSettings />}
      {active === "mcp" && aiOn && <McpSettings />}
    </div>
  );
}
