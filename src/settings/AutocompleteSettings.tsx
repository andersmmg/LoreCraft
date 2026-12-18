import { useCallback, useEffect, useRef, useState } from "react";

import { useSettings } from "../state/settings";
import { useLocale } from "../state/language";
import { t } from "../lib/i18n";
import { errorMessage } from "../lib/rpc";
import { toast } from "../shell/toasts";
import { autocompleteApi, type AutocompleteStatus } from "../editor/autocomplete/api";
import { getCommand } from "../shell/commands";
import { AUTOCOMPLETE_DELAY, automaticSuggestions, autocompleteDelay } from "../lib/settings";
import { RangeRow } from "./RangeRow";

const DOWNLOAD_POLL_MS = 500;

function megabytes(bytes: number): string {
  return t("{size} MB", { size: Math.round(bytes / 1_000_000) });
}

export function AutocompleteSettings() {
  useLocale();
  const enabled = useSettings((s) => s.settings.editor.autocomplete);
  const delay = useSettings((s) => s.settings.editor.autocompleteDelay);
  const prefill = useSettings((s) => s.settings.editor.autocompletePrefill);
  const update = useSettings((s) => s.update);
  const [status, setStatus] = useState<AutocompleteStatus | null>(null);
  const [waiting, setWaiting] = useState(false);
  const polling = useRef<number | undefined>(undefined);

  const refresh = useCallback(() => {
    void autocompleteApi
      .status()
      .then(setStatus)
      .catch(() => {});
  }, []);

  useEffect(() => refresh(), [refresh, enabled]);

  useEffect(() => {
    if (waiting || !status?.downloading) return;
    const timer = window.setInterval(refresh, DOWNLOAD_POLL_MS);
    return () => window.clearInterval(timer);
  }, [waiting, status?.downloading, refresh]);

  useEffect(() => () => window.clearInterval(polling.current), []);

  const failed = (error: unknown) => toast(errorMessage(error), "error");

  const download = () => {
    setWaiting(true);
    window.clearInterval(polling.current);
    polling.current = window.setInterval(refresh, DOWNLOAD_POLL_MS);
    void autocompleteApi
      .download()
      .then(setStatus)
      .catch(failed)
      .finally(() => {
        window.clearInterval(polling.current);
        polling.current = undefined;
        setWaiting(false);
        refresh();
      });
  };

  const size = megabytes(status?.downloadTotal ?? 229_000_000);
  const downloading = waiting || Boolean(status?.downloading);
  const shortcut = getCommand("editor.suggestWords")?.shortcut ?? "Ctrl+.";
  return (
    <fieldset className="settings-group" data-testid="autocomplete-settings">
      <legend className="settings-legend">{t("Next-word suggestions")}</legend>
      <label className="checkbox">
        <input
          type="checkbox"
          checked={enabled}
          onChange={(e) => void update({ editor: { autocomplete: e.target.checked } })}
        />
        <span>{t("Suggest the next words while I write")}</span>
      </label>
      <span className="field-hint">
        {t(
          "After a pause, a small model on this computer offers the next word or so. Press Tab to take it, or Escape to ignore it.",
        )}
      </span>
      {enabled && (
        <RangeRow
          label={t("Suggest after a pause of")}
          shown={
            automaticSuggestions(delay)
              ? t("{count} ms", { count: autocompleteDelay(delay) })
              : t("Never by itself")
          }
          hint={
            automaticSuggestions(delay)
              ? t(
                  "Shorter reacts sooner; longer gives the model more of a settled sentence to go on. At the end, no suggestion comes by itself: {shortcut} asks for one.",
                  { shortcut },
                )
              : t("No suggestion comes by itself. Press {shortcut} to ask for one.", { shortcut })
          }
          value={delay}
          range={AUTOCOMPLETE_DELAY}
          defaultValue={AUTOCOMPLETE_DELAY.standard}
          onChange={(autocompleteDelay) => void update({ editor: { autocompleteDelay } })}
        />
      )}
      {enabled && (
        <>
          <label className="checkbox">
            <input
              type="checkbox"
              checked={prefill}
              onChange={(e) => void update({ editor: { autocompletePrefill: e.target.checked } })}
            />
            <span>{t("Read ahead while I type")}</span>
          </label>
          <span className="field-hint">
            {t("Uses this computer's processor while you type, so the suggestion is ready sooner.")}
          </span>
        </>
      )}
      {enabled && status && !status.present && !downloading && (
        <div className="ai-settings-test">
          <button type="button" className="btn btn-primary" onClick={download}>
            {t("Download the model ({size})", { size })}
          </button>
          <span className="field-hint">
            {t(
              "From Hugging Face, into this app's data folder. Its checksum is verified when it arrives, and nothing uses the internet after that.",
            )}
          </span>
        </div>
      )}
      {enabled && downloading && (
        <div className="ai-settings-test">
          <span className="field-hint">
            {t("Downloading: {done} of {total}", {
              done: megabytes(status?.downloaded ?? 0),
              total: size,
            })}
          </span>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => void autocompleteApi.cancelDownload().then(setStatus).catch(failed)}
          >
            {t("Stop the download")}
          </button>
        </div>
      )}
      {enabled && status?.failed && !status.present && (
        <p className="ai-settings-problem" role="note">
          {status.failed}
        </p>
      )}
      {enabled && status?.present && (
        <div className="ai-settings-test">
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => void autocompleteApi.removeModel().then(setStatus).catch(failed)}
          >
            {t("Remove the model")}
          </button>
          <span className="field-hint">
            {t("Frees {size}, and suggestions stop until it is downloaded again.", { size })}
          </span>
        </div>
      )}
    </fieldset>
  );
}
