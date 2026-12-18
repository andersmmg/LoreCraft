import type { InputHTMLAttributes } from "react";

type RangeInputProps = Omit<
  InputHTMLAttributes<HTMLInputElement>,
  "type" | "value" | "defaultValue" | "onChange"
> & {
  value: number;
  defaultValue: number;
  onChange: (value: number) => void;
};

/** A range slider that goes back to its default on right-click. */
export function RangeInput(props: RangeInputProps) {
  const { value, defaultValue, onChange, onContextMenu, ...rest } = props;
  return (
    <input
      {...rest}
      type="range"
      value={value}
      onChange={(e) => onChange(Number(e.target.value))}
      onContextMenu={(e) => {
        e.preventDefault();
        onContextMenu?.(e);
        if (value !== defaultValue) onChange(defaultValue);
      }}
    />
  );
}
