import { useState } from "react";

import { t } from "../lib/i18n";
import { showDialog } from "../shell/dialogs";
import { useLocale } from "../state/language";

export interface NewBookChoice {
  title: string;
  action: "create" | "plan";
}

function NewBookForm({ close }: { close: (choice: NewBookChoice | null) => void }) {
  useLocale();
  const [title, setTitle] = useState("");
  const clean = title.trim();
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (clean) close({ title: clean, action: "create" });
      }}
    >
      <h2 id="dialog-title" className="dialog-title">
        {t("New book")}
      </h2>
      <label className="field">
        <span className="field-label">{t("Title")}</span>
        <input
          className="input"
          autoFocus
          value={title}
          onChange={(e) => setTitle(e.target.value)}
        />
      </label>
      <div className="dialog-actions">
        <button type="button" className="btn" onClick={() => close(null)}>
          {t("Cancel")}
        </button>
        <button
          type="button"
          className="btn"
          onClick={() => close({ title: clean, action: "plan" })}
        >
          {t("Plan a story…")}
        </button>
        <button type="submit" className="btn btn-primary" disabled={!clean}>
          {t("Create")}
        </button>
      </div>
    </form>
  );
}

export function promptNewBook(): Promise<NewBookChoice | null> {
  return showDialog<NewBookChoice | null>((close) => <NewBookForm close={close} />, null, {
    wide: false,
  });
}
