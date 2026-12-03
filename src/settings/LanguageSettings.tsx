/** Settings > Language: the language of the interface, of new projects and of this project. */

import { useAiEnabled } from "../ai/enabled";
import { INTERFACE_LANGUAGES, t } from "../lib/i18n";
import { WRITING_LANGUAGES, hasDictionary, languageInfo } from "../lib/languages";
import {
  changeInterfaceLanguage,
  setProjectLanguage,
  useLocale,
  useProjectLanguage,
  useWritingLanguage,
} from "../state/language";
import { useProject } from "../state/project";
import { useSettings } from "../state/settings";
import { toast } from "../shell/toasts";
import { errorMessage } from "../lib/rpc";
import { openGrammarRules } from "./GrammarRules";

function languageOptions() {
  return WRITING_LANGUAGES.map((language) => (
    <option key={language.code} value={language.code}>
      {language.nativeName}
    </option>
  ));
}

/** Says when spellcheck has no dictionary to use. Other than that, it just works. */
export function SpellcheckLanguageNote() {
  useLocale();
  const language = useWritingLanguage();
  const spellcheck = useSettings((s) => s.settings.editor.spellcheck);
  if (!spellcheck || hasDictionary(language)) return null;
  return (
    <span className="field-hint language-note" data-testid="spellcheck-off-note">
      {t("Spellcheck is off, because LoreCraft has no dictionary for {language} yet.", {
        language: languageInfo(language)?.nativeName ?? language,
      })}
    </span>
  );
}

export function ProjectLanguageField() {
  useLocale();
  const language = useSettings((s) => s.settings.language);
  const projectOpen = useProject((s) => s.status.open);
  const projectLanguage = useProjectLanguage((s) => s.language);
  const aiOn = useAiEnabled();
  if (!projectOpen) return null;
  const defaultName = languageInfo(language.writing)?.nativeName ?? language.writing;
  return (
    <label className="field language-field">
      <span className="field-label">{t("Language of this project")}</span>
      <select
        className="select"
        data-testid="project-language"
        value={projectLanguage ?? ""}
        onChange={(e) => {
          setProjectLanguage(e.target.value).catch((error) => {
            toast(
              t("Could not change the language: {reason}", { reason: errorMessage(error) }),
              "error",
            );
          });
        }}
      >
        <option value="">{t("The default: {language}", { language: defaultName })}</option>
        {languageOptions()}
      </select>
      <span className="field-hint">
        {aiOn
          ? t("Spellcheck uses this language, and the AI writes in it unless you ask for another.")
          : t("Used for spellcheck.")}
      </span>
      <SpellcheckLanguageNote />
    </label>
  );
}

export function LanguageSettings() {
  useLocale();
  const language = useSettings((s) => s.settings.language);
  const editor = useSettings((s) => s.settings.editor);
  const update = useSettings((s) => s.update);

  return (
    <section>
      <label className="field language-field">
        <span className="field-label">{t("Interface language")}</span>
        <select
          className="select"
          data-testid="interface-language"
          value={language.interface}
          onChange={(e) => void changeInterfaceLanguage(e.target.value)}
        >
          {INTERFACE_LANGUAGES.map((option) => (
            <option key={option.code} value={option.code}>
              {option.name}
            </option>
          ))}
        </select>
        <span className="field-hint">
          {t(
            "The menus and messages are being translated a part at a time. These translations were made by machine, and anyone can improve them: they are plain files in src/locales, in the project on GitHub.",
          )}
        </span>
      </label>
      <label className="field language-field">
        <span className="field-label">{t("Default language for projects")}</span>
        <select
          className="select"
          data-testid="default-language"
          value={language.writing}
          onChange={(e) => void update({ language: { writing: e.target.value } })}
        >
          {languageOptions()}
        </select>
        <span className="field-hint">
          {t("Any project that has not chosen its own language uses this one.")}
        </span>
      </label>
      <fieldset className="settings-group">
        <legend className="settings-legend">{t("Checking as you type")}</legend>
        <label className="checkbox">
          <input
            type="checkbox"
            checked={editor.spellcheck}
            onChange={(e) => void update({ editor: { spellcheck: e.target.checked } })}
          />
          <span>{t("Check spelling as I type")}</span>
        </label>
        <SpellcheckLanguageNote />
        <label className="checkbox">
          <input
            type="checkbox"
            checked={editor.grammarCheck}
            onChange={(e) => void update({ editor: { grammarCheck: e.target.checked } })}
          />
          <span>{t("Check grammar as I type")}</span>
        </label>
        <span className="field-hint">{t("Grammar checks run in English only for now.")}</span>
        <button
          type="button"
          className="btn language-rules"
          onClick={() => void openGrammarRules()}
        >
          {t("Manage grammar rules…")}
        </button>
      </fieldset>
      <fieldset className="settings-group">
        <legend className="settings-legend">{t("In focus mode")}</legend>
        <label className="checkbox">
          <input
            type="checkbox"
            checked={editor.spellcheckInFocus}
            onChange={(e) => void update({ editor: { spellcheckInFocus: e.target.checked } })}
          />
          <span>{t("Check spelling in focus mode")}</span>
        </label>
        <label className="checkbox">
          <input
            type="checkbox"
            checked={editor.grammarCheckInFocus}
            onChange={(e) => void update({ editor: { grammarCheckInFocus: e.target.checked } })}
          />
          <span>{t("Check grammar in focus mode")}</span>
        </label>
        <span className="field-hint">
          {t("Left off, focus mode leaves the page without underlines.")}
        </span>
      </fieldset>
    </section>
  );
}
