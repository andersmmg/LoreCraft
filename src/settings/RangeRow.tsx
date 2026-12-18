import { useLocale } from "../state/language";
import { t } from "../lib/i18n";
import { RangeInput } from "../shell/RangeInput";

/** A slider with a dynamic label */
export function RangeRow(props: {
  label: string;
  shown: string;
  hint?: string;
  value: number;
  range: { min: number; max: number; step: number };
  defaultValue: number;
  onChange: (v: number) => void;
}) {
  useLocale();
  return (
    <label className="field">
      <span className="field-label">
        {t("{setting}: {value}", { setting: props.label, value: props.shown })}
      </span>
      <RangeInput
        min={props.range.min}
        max={props.range.max}
        step={props.range.step}
        value={props.value}
        defaultValue={props.defaultValue}
        aria-label={props.label}
        style={{
          width: "20rem",
          maxWidth: "100%",
          accentColor: "var(--accent-control, var(--accent))",
        }}
        onChange={props.onChange}
      />
      {props.hint && <span className="field-hint">{props.hint}</span>}
    </label>
  );
}
