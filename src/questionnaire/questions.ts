import { t } from "../lib/i18n";
import { titleKey } from "../lib/text";

export const SECTION_IDS = ["appearance", "personality", "biography", "relationships"] as const;
export type SectionId = (typeof SECTION_IDS)[number];

export const SECTION_HEADINGS: Record<SectionId, string> = {
  appearance: "Appearance",
  personality: "Personality",
  biography: "Biography",
  relationships: "Relationships",
};

export type QuestionType = "text" | "textarea" | "choice" | "multi" | "page" | "pair" | "list";

export type QuestionTarget =
  | { kind: "title" }
  | { kind: "summary" }
  | { kind: "infobox"; key: string }
  | { kind: "section"; section: SectionId };

export interface Question {
  id: string;
  title: string;
  prompt: string;
  hint?: string;
  placeholder?: string;
  type: QuestionType;
  options?: readonly string[];
  allowOther?: boolean;
  pageTypes?: readonly string[];
  optionsFrom?: string;
  target: QuestionTarget;
}

export const QUESTIONS = [
  {
    id: "name",
    title: "Name",
    prompt: "What is the character’s name?",
    placeholder: "Full name",
    type: "text",
    target: { kind: "title" },
  },
  {
    id: "role",
    title: "Role",
    prompt: "What is their role in the story?",
    type: "choice",
    options: ["Protagonist", "Antagonist", "Ally", "Mentor", "Rival", "Side character"],
    allowOther: true,
    target: { kind: "summary" },
  },
  {
    id: "species",
    title: "Species",
    prompt: "What species are they?",
    type: "choice",
    options: ["Human"],
    optionsFrom: "species",
    allowOther: true,
    target: { kind: "infobox", key: "species" },
  },
  {
    id: "gender",
    title: "Gender",
    prompt: "What is their gender?",
    type: "choice",
    options: ["None", "Male", "Female", "Nonbinary", "Woman", "Man", "Boy", "Girl"],
    allowOther: true,
    target: { kind: "infobox", key: "gender" },
  },
  {
    id: "age",
    title: "Age",
    prompt: "How old are they?",
    hint: "A number, if known.",
    placeholder: "e.g. 34",
    type: "text",
    target: { kind: "infobox", key: "age" },
  },
  {
    id: "born",
    title: "Born",
    prompt: "When were they born?",
    placeholder: "e.g. Year 312",
    type: "text",
    target: { kind: "infobox", key: "born" },
  },
  {
    id: "died",
    title: "Died",
    prompt: "When did they die?",
    hint: "(or leave empty)",
    placeholder: "e.g. Year 340",
    type: "text",
    target: { kind: "infobox", key: "died" },
  },
  {
    id: "height",
    title: "Height",
    prompt: "How tall are they?",
    placeholder: "e.g. tall and thin, or 180 cm",
    type: "text",
    target: { kind: "infobox", key: "height" },
  },
  {
    id: "eyes",
    title: "Eyes",
    prompt: "What color are their eyes?",
    type: "choice",
    options: ["Brown", "Blue", "Green", "Hazel", "Grey"],
    allowOther: true,
    target: { kind: "infobox", key: "eyes" },
  },
  {
    id: "hair",
    title: "Hair",
    prompt: "What color is their hair?",
    type: "choice",
    options: [
      "Blond",
      "Dark blond",
      "Medium brown",
      "Dark brown",
      "Black",
      "Auburn",
      "Red",
      "Gray",
      "White",
    ],
    allowOther: true,
    target: { kind: "infobox", key: "hair" },
  },
  {
    id: "appearance",
    title: "Appearance",
    prompt: "What else stands out about how they look?",
    placeholder: "Build, scars, clothes, how they carry themselves",
    type: "textarea",
    target: { kind: "section", section: "appearance" },
  },
  {
    id: "traits",
    title: "Traits",
    prompt: "Pick a few traits that fit them.",
    type: "multi",
    options: [
      "Brave",
      "Cautious",
      "Kind",
      "Cruel",
      "Loyal",
      "Curious",
      "Stubborn",
      "Quiet",
      "Cheerful",
      "Grim",
      "Clever",
      "Reckless",
    ],
    allowOther: true,
    target: { kind: "section", section: "personality" },
  },
  {
    id: "personality",
    title: "Personality",
    prompt: "What are they like, and what do they want?",
    placeholder: "How they act, what they fear, what they want",
    type: "textarea",
    target: { kind: "section", section: "personality" },
  },
  {
    id: "home",
    title: "Home",
    prompt: "Where do they live?",
    placeholder: "A place, or a page name",
    type: "page",
    pageTypes: ["place"],
    target: { kind: "infobox", key: "location" },
  },
  {
    id: "affiliation",
    title: "Affiliation",
    prompt: "What group or cause are they part of?",
    type: "page",
    target: { kind: "infobox", key: "affiliation" },
  },
  {
    id: "parents",
    title: "Parents",
    prompt: "Who are their parents?",
    type: "pair",
    pageTypes: ["character"],
    target: { kind: "infobox", key: "parents" },
  },
  {
    id: "spouse",
    title: "Spouse",
    prompt: "Who is their spouse or partner?",
    type: "page",
    pageTypes: ["character"],
    target: { kind: "infobox", key: "spouse" },
  },
  {
    id: "children",
    title: "Children",
    prompt: "Who are their children?",
    type: "list",
    pageTypes: ["character"],
    target: { kind: "infobox", key: "children" },
  },
  {
    id: "relationships",
    title: "Relationships",
    prompt: "What other relationships matter to them?",
    placeholder: "Friends, enemies, rivals, mentors",
    type: "textarea",
    target: { kind: "section", section: "relationships" },
  },
  {
    id: "biography",
    title: "Biography",
    prompt: "What is their story so far?",
    placeholder: "Where they come from, what happened to them, and where they are now",
    type: "textarea",
    target: { kind: "section", section: "biography" },
  },
] as const satisfies readonly Question[];

export type QuestionId = (typeof QUESTIONS)[number]["id"];
export const REVIEW_STEP = "review";
export type StepId = QuestionId | typeof REVIEW_STEP;
export const STEP_IDS: StepId[] = [...QUESTIONS.map((question) => question.id), REVIEW_STEP];
export const REVIEW_INDEX = QUESTIONS.length;

export type Answers = Record<string, string[]>;

export function emptyAnswers(): Answers {
  return {};
}

export function isStepId(value: unknown): value is StepId {
  return typeof value === "string" && (STEP_IDS as string[]).includes(value);
}

export function questionForStep(step: StepId): Question | undefined {
  if (step === REVIEW_STEP) return undefined;
  return QUESTIONS.find((question) => question.id === step);
}

export function answerValues(answers: Answers, id: string): string[] {
  return (answers[id] ?? []).map((value) => value.trim()).filter(Boolean);
}

export function answerText(answers: Answers, id: string): string {
  return answerValues(answers, id).join(", ");
}

const TEXT: Record<string, () => string> = {
  // Step titles and field labels
  Name: () => t("Name"),
  Role: () => t("Role"),
  Species: () => t("Species"),
  Gender: () => t("Gender"),
  Age: () => t("Age"),
  Born: () => t("Born"),
  Died: () => t("Died"),
  Height: () => t("Height"),
  Eyes: () => t("Eyes"),
  Hair: () => t("Hair"),
  Appearance: () => t("Appearance"),
  Traits: () => t("Traits"),
  Personality: () => t("Personality"),
  Home: () => t("Home"),
  Affiliation: () => t("Affiliation"),
  Parents: () => t("Parents"),
  Spouse: () => t("Spouse"),
  Children: () => t("Children"),
  Relationships: () => t("Relationships"),
  Biography: () => t("Biography"),

  // Prompts
  "What is the character’s name?": () => t("What is the character’s name?"),
  "What is their role in the story?": () => t("What is their role in the story?"),
  "What species are they?": () => t("What species are they?"),
  "What is their gender?": () => t("What is their gender?"),
  "How old are they?": () => t("How old are they?"),
  "When were they born?": () => t("When were they born?"),
  "When did they die?": () => t("When did they die?"),
  "How tall are they?": () => t("How tall are they?"),
  "What color are their eyes?": () => t("What color are their eyes?"),
  "What color is their hair?": () => t("What color is their hair?"),
  "What else stands out about how they look?": () => t("What else stands out about how they look?"),
  "Pick a few traits that fit them.": () => t("Pick a few traits that fit them."),
  "What are they like, and what do they want?": () =>
    t("What are they like, and what do they want?"),
  "Where do they live?": () => t("Where do they live?"),
  "What group or cause are they part of?": () => t("What group or cause are they part of?"),
  "Who are their parents?": () => t("Who are their parents?"),
  "Who is their spouse or partner?": () => t("Who is their spouse or partner?"),
  "Who are their children?": () => t("Who are their children?"),
  "What other relationships matter to them?": () => t("What other relationships matter to them?"),
  "What is their story so far?": () => t("What is their story so far?"),

  // Hints
  "A number, if known.": () => t("A number, if known."),
  "(or leave empty)": () => t("(or leave empty)"),

  // Placeholders
  "Full name": () => t("Full name"),
  "e.g. 34": () => t("e.g. 34"),
  "e.g. Year 312": () => t("e.g. Year 312"),
  "e.g. Year 340": () => t("e.g. Year 340"),
  "e.g. tall and thin, or 180 cm": () => t("e.g. tall and thin, or 180 cm"),
  "Build, scars, clothes, how they carry themselves": () =>
    t("Build, scars, clothes, how they carry themselves"),
  "How they act, what they fear, what they want": () =>
    t("How they act, what they fear, what they want"),
  "A place, or a page name": () => t("A place, or a page name"),
  "Friends, enemies, rivals, mentors": () => t("Friends, enemies, rivals, mentors"),
  "Where they come from, what happened to them, and where they are now": () =>
    t("Where they come from, what happened to them, and where they are now"),

  // Choices
  Protagonist: () => t("Protagonist"),
  Antagonist: () => t("Antagonist"),
  Ally: () => t("Ally"),
  Mentor: () => t("Mentor"),
  Rival: () => t("Rival"),
  "Side character": () => t("Side character"),
  Human: () => t("Human"),
  None: () => t("None"),
  Male: () => t("Male"),
  Female: () => t("Female"),
  Nonbinary: () => t("Nonbinary"),
  Woman: () => t("Woman"),
  Man: () => t("Man"),
  Boy: () => t("Boy"),
  Girl: () => t("Girl"),
  Brown: () => t("Brown"),
  Blue: () => t("Blue"),
  Green: () => t("Green"),
  Hazel: () => t("Hazel"),
  Grey: () => t("Grey"),
  Red: () => t("Red"),
  Black: () => t("Black"),
  Blond: () => t("Blond"),
  "Dark blond": () => t("Dark blond"),
  "Medium brown": () => t("Medium brown"),
  "Dark brown": () => t("Dark brown"),
  Auburn: () => t("Auburn"),
  Gray: () => t("Gray"),
  White: () => t("White"),
  Brave: () => t("Brave"),
  Cautious: () => t("Cautious"),
  Kind: () => t("Kind"),
  Cruel: () => t("Cruel"),
  Loyal: () => t("Loyal"),
  Curious: () => t("Curious"),
  Stubborn: () => t("Stubborn"),
  Quiet: () => t("Quiet"),
  Cheerful: () => t("Cheerful"),
  Grim: () => t("Grim"),
  Clever: () => t("Clever"),
  Reckless: () => t("Reckless"),
};

export const QUESTION_TEXT_KEYS = Object.keys(TEXT);

export function questionText(text: string): string {
  return TEXT[text]?.() ?? text;
}

export interface PageTitleInfo {
  title: string;
  pageType: string;
}

export interface QuestionOption {
  value: string;
  label: string;
}

export function questionOptions(question: Question, entries: PageTitleInfo[]): QuestionOption[] {
  const seen = new Set<string>();
  const result: QuestionOption[] = [];
  const add = (value: string, label: string) => {
    const keys = [titleKey(value), titleKey(label)].filter(Boolean);
    if (keys.some((key) => seen.has(key))) return;
    for (const key of keys) seen.add(key);
    result.push({ value, label });
  };
  for (const option of question.options ?? []) add(option, questionText(option));
  if (question.optionsFrom) {
    const titles = entries
      .filter((entry) => entry.pageType === question.optionsFrom)
      .map((entry) => entry.title.trim())
      .filter(Boolean)
      .sort((a, b) => a.localeCompare(b));
    for (const title of titles) add(title, title);
  }
  return result;
}
