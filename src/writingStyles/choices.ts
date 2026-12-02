import { t } from "../lib/i18n";

export const POV_CHOICES = [
  { id: "first", value: "First person", short: "first person" },
  { id: "second", value: "Second person", short: "second person" },
  { id: "third", value: "Third person", short: "third person" },
  {
    id: "multiple",
    value: "Multiple viewpoints, one per chapter",
    short: "multiple viewpoints",
  },
  { id: "other", value: "Other", short: "other" },
] as const;

export type PovId = (typeof POV_CHOICES)[number]["id"];

export const DISTANCE_CHOICES = [
  { value: "Deep, right inside one mind", modifier: "deep" },
  { value: "Close, with some narration of its own", modifier: "close" },
  { value: "Moderate, like a storyteller nearby", modifier: "moderate" },
  { value: "Distant, like a historian", modifier: "distant" },
] as const;

export const TENSE_CHOICES = [
  { id: "past", value: "Past tense" },
  { id: "present", value: "Present tense" },
  { id: "future", value: "Future tense" },
] as const;

export const SPELLING_CHOICES = [
  "US English",
  "UK English",
  "Canadian English",
  "Australian English",
  "Irish English",
  "Indian English",
] as const;

export const DIALOGUE_CHOICES = [
  "Double quotation marks",
  "Single quotation marks, double inside",
  "Em dashes to open speech",
  "No quotation marks",
] as const;

// Mainly just for the status bar
export function povShort(value: string): string {
  return POV_CHOICES.find((choice) => choice.value === value)?.short ?? value;
}

export function distanceModifier(value: string | undefined): string {
  const text = value?.trim() ?? "";
  return DISTANCE_CHOICES.find((choice) => choice.value === text)?.modifier ?? text;
}

// Fall back if it's not a known value, so probably a user written string
export function choiceLabel(value: string): string {
  switch (value) {
    case "First person":
      return t("First person");
    case "Second person":
      return t("Second person");
    case "Third person":
      return t("Third person");
    case "Third person limited":
      return t("Third person limited");
    case "Third person distant":
      return t("Third person distant");
    case "Third person omniscient":
      return t("Third person omniscient");
    case "Multiple viewpoints, one per chapter":
      return t("Multiple viewpoints, one per chapter");
    case "Other":
      return t("Other");
    case "Deep, right inside one mind":
      return t("Deep, right inside one mind");
    case "Close, with some narration of its own":
      return t("Close, with some narration of its own");
    case "Moderate, like a storyteller nearby":
      return t("Moderate, like a storyteller nearby");
    case "Distant, like a historian":
      return t("Distant, like a historian");
    case "Past tense":
      return t("Past tense");
    case "Present tense":
      return t("Present tense");
    case "Future tense":
      return t("Future tense");
    case "US English":
      return t("US English");
    case "UK English":
      return t("UK English");
    case "Canadian English":
      return t("Canadian English");
    case "Australian English":
      return t("Australian English");
    case "Irish English":
      return t("Irish English");
    case "Indian English":
      return t("Indian English");
    case "Double quotation marks":
      return t("Double quotation marks");
    case "Single quotation marks, double inside":
      return t("Single quotation marks, double inside");
    case "Em dashes to open speech":
      return t("Em dashes to open speech");
    case "No quotation marks":
      return t("No quotation marks");
    default:
      return value;
  }
}
