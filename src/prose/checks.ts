import type { CheckId, ProseMatch } from "./analyze";
import { t } from "../lib/i18n";

export interface CheckInfo {
  label: string;
  /** Beside the label in the panel: what the check looks for. */
  labelHint: string;
  /** In the menu on that check's marks in the text: what to try. */
  hint: string;
  /** The checkbox, for a screen reader. */
  highlight: string;
  /** The count button, for a screen reader. */
  count: (count: number) => string;
}

/**
 * The order overlapping checks are read in
 */
const CHECK_ORDER: readonly CheckId[] = [
  "doubled",
  "passive",
  "repeated",
  "filter",
  "adverb",
  "overused",
  "longSentence",
];

export function byPriority(matches: readonly ProseMatch[]): ProseMatch[] {
  return [...matches].sort(
    (a, b) =>
      CHECK_ORDER.indexOf(a.check) - CHECK_ORDER.indexOf(b.check) ||
      b.to - b.from - (a.to - a.from) ||
      a.from - b.from,
  );
}

export function checkInfo(): Record<CheckId, CheckInfo> {
  return {
    overused: {
      label: t("Overused words and phrases"),
      labelHint: t("Said more often here than in the rest of the text. Names do not count."),
      hint: t("Use another word, or cut it if the sentence works without it."),
      highlight: t("Highlight overused words and phrases"),
      count: (count) => t("{count} overused words and phrases. Show the next one", { count }),
    },
    repeated: {
      label: t("Repeated close together"),
      labelHint: t("The same word again within a few words."),
      hint: t("Can one of these go, or be replaced?"),
      highlight: t("Highlight repeated close together"),
      count: (count) => t("{count} repeated close together. Show the next one", { count }),
    },
    doubled: {
      label: t("Doubled words"),
      labelHint: t('The same word twice in a row, as in "the the".'),
      hint: t("Delete the extra word."),
      highlight: t("Highlight doubled words"),
      count: (count) => t("{count} doubled words. Show the next one", { count }),
    },
    longSentence: {
      label: t("Very long sentences"),
      labelHint: t("Sentences over 35 words."),
      hint: t("Look for a place to split it or cut what it does not need."),
      highlight: t("Highlight very long sentences"),
      count: (count) => t("{count} very long sentences. Show the next one", { count }),
    },
    adverb: {
      label: t("Adverbs"),
      labelHint: t("Words ending in -ly that may be doing a stronger verb's job."),
      hint: t("Consider using a stronger verb instead."),
      highlight: t("Highlight adverbs"),
      count: (count) => t("{count} adverbs. Show the next one", { count }),
    },
    filter: {
      label: t("Filter words"),
      labelHint: t(
        "Words like felt, saw and seemed, which put distance between the reader and the event.",
      ),
      hint: t("Try saying the action directly: what happened, not what was seen or felt."),
      highlight: t("Highlight filter words"),
      count: (count) => t("{count} filter words. Show the next one", { count }),
    },
    passive: {
      label: t("Passive-looking phrases"),
      labelHint: t('Phrases like "was opened". Some are fine, so this is only a prompt to look.'),
      hint: t("Name the one doing the action, if that reads better."),
      highlight: t("Highlight passive-looking phrases"),
      count: (count) => t("{count} passive-looking phrases. Show the next one", { count }),
    },
  };
}
