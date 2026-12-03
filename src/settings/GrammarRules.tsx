import { useMemo, useState } from "react";

import { grammarClient, type GrammarRule } from "../editor/grammar/client";
import { t } from "../lib/i18n";
import { errorMessage } from "../lib/rpc";
import { showDialog } from "../shell/dialogs";
import { toast } from "../shell/toasts";
import { useLoad } from "../state/events";
import { useLocale } from "../state/language";
import { useSettings } from "../state/settings";

function RuleRow(props: {
  rule: GrammarRule;
  checked: boolean;
  onChange: (enabled: boolean) => void;
}) {
  return (
    <li>
      <label className="checkbox grammar-rule">
        <input
          type="checkbox"
          checked={props.checked}
          onChange={(e) => props.onChange(e.target.checked)}
        />
        <span className="grammar-rule-text">
          <span className="grammar-rule-name">{props.rule.name}</span>
          <span className="muted small">{props.rule.description}</span>
        </span>
      </label>
    </li>
  );
}

function RulesEditor({ close }: { close: (value: null) => void }) {
  useLocale();
  const { data: rules, error } = useLoad(() => grammarClient.rules(), []);
  const chosen = useSettings((s) => s.settings.editor.grammarRules);
  const picked = useMemo(
    () => new Map(chosen.map((choice) => [choice.rule, choice.enabled])),
    [chosen],
  );
  const [query, setQuery] = useState("");
  // Rows keep their place while the dialog is open (ux)
  const [pinned, setPinned] = useState(() => chosen.map((choice) => choice.rule));

  const ordered = useMemo(() => {
    if (!rules) return [];
    const byName = new Map(rules.map((rule) => [rule.name, rule]));
    const first = pinned
      .map((name) => byName.get(name))
      .filter((rule): rule is GrammarRule => rule !== undefined);
    const names = new Set(first.map((rule) => rule.name));
    return [...first, ...rules.filter((rule) => !names.has(rule.name))];
  }, [rules, pinned]);

  const needle = query.trim().toLowerCase();
  const shown = needle
    ? ordered.filter(
        (rule) =>
          rule.name.toLowerCase().includes(needle) ||
          rule.description.toLowerCase().includes(needle),
      )
    : ordered;

  const setRule = (rule: GrammarRule, enabled: boolean) => {
    setPinned((list) => (list.includes(rule.name) ? list : [rule.name, ...list]));
    grammarClient.setRuleEnabled(rule.name, enabled).catch((e) => {
      toast(t("Could not change the rule: {error}", { error: errorMessage(e) }), "error");
    });
  };

  return (
    <div className="grammar-rules-editor">
      <h2 className="dialog-title">{t("Grammar rules")}</h2>
      <input
        className="input grammar-rule-search"
        type="search"
        autoFocus
        aria-label={t("Find a rule")}
        placeholder={t("Find a rule")}
        value={query}
        onChange={(e) => setQuery(e.target.value)}
      />
      <p className="dialog-message">
        {t(
          "Rules you turn on or off come first in the list. Grammar checks run in English only for now.",
        )}
      </p>
      {error && (
        <div className="field-error" role="alert">
          {errorMessage(error)}
        </div>
      )}
      {!rules && !error && <p className="muted">{t("Loading the rules…")}</p>}
      {rules && shown.length === 0 && <p className="muted">{t("No rules match.")}</p>}
      {rules && shown.length > 0 && (
        <ul className="grammar-rules" data-testid="grammar-rules">
          {shown.map((rule) => (
            <RuleRow
              key={rule.name}
              rule={rule}
              checked={picked.get(rule.name) ?? rule.default}
              onChange={(enabled) => setRule(rule, enabled)}
            />
          ))}
        </ul>
      )}
      <div className="dialog-actions">
        <button type="button" className="btn btn-primary" onClick={() => close(null)}>
          {t("Done")}
        </button>
      </div>
    </div>
  );
}

export function openGrammarRules(): Promise<null> {
  return showDialog<null>((close) => <RulesEditor close={close} />, null);
}
