import { rpc } from "../../lib/rpc";
import { grammarRuleChoices } from "../../lib/settings";
import { useProjectLanguage, writingLanguage } from "../../state/language";
import { useSettings } from "../../state/settings";

export interface GrammarLint {
  from: number;
  to: number;
  rule: string;
  message: string;
  kind: string;
  replacements: string[];
  insertions: string[];
  remove: boolean;
}

export interface GrammarRule {
  name: string;
  description: string;
  default: boolean;
}

const ENGLISH = new Set(["en-US", "en-GB"]);
const MAX_CACHED_BLOCKS = 20_000;

class GrammarClient {
  private cache = new Map<string, GrammarLint[]>();
  private queued = new Set<string>();
  private ignored = new Set<string>();
  private listeners = new Set<() => void>();
  private rulesList: GrammarRule[] | null = null;
  private rulesLoad: Promise<GrammarRule[]> | null = null;
  private failed = false;
  private revision = 0;

  constructor() {
    let language = writingLanguage();
    let rules = grammarRuleChoices(useSettings.getState().settings.editor.grammarRules);
    const check = () => {
      const next = writingLanguage();
      const nextRules = grammarRuleChoices(useSettings.getState().settings.editor.grammarRules);
      if (next === language && nextRules === rules) return;
      language = next;
      rules = nextRules;
      this.invalidate();
    };
    useProjectLanguage.subscribe(check);
    useSettings.subscribe(check);
  }

  isActive(): boolean {
    return (
      !this.failed &&
      useSettings.getState().settings.editor.grammarCheck &&
      ENGLISH.has(writingLanguage())
    );
  }

  version(): number {
    return this.revision;
  }

  lookup(text: string): GrammarLint[] | undefined {
    return this.cache.get(text);
  }

  isIgnored(message: string): boolean {
    return this.ignored.has(message);
  }

  ignore(message: string) {
    if (!this.ignored.add(message)) return;
    this.revision += 1;
    this.notify();
  }

  async rules(): Promise<GrammarRule[]> {
    if (this.rulesList) return this.rulesList;
    if (!this.rulesLoad) {
      this.rulesLoad = rpc<GrammarRule[]>("grammar.rules").then(
        (list) => {
          this.rulesList = list;
          return list;
        },
        (e) => {
          this.rulesLoad = null;
          throw e;
        },
      );
    }
    return this.rulesLoad;
  }

  async setRuleEnabled(name: string, enabled: boolean): Promise<void> {
    // The dialog has the list already, so the change lands in the store before the click ends
    const known = this.rulesList?.find((rule) => rule.name === name)?.default;
    const usual =
      known ?? (await this.rules()).find((rule) => rule.name === name)?.default ?? false;
    const others = grammarRuleChoices(useSettings.getState().settings.editor.grammarRules).filter(
      (choice) => choice.rule !== name,
    );
    const grammarRules = enabled === usual ? others : [{ rule: name, enabled }, ...others];
    await useSettings.getState().update({ editor: { grammarRules } });
  }

  async check(texts: string[]): Promise<void> {
    if (!this.isActive()) return;
    const fresh = [
      ...new Set(texts.filter((text) => !this.cache.has(text) && !this.queued.has(text))),
    ];
    if (fresh.length === 0) return;
    if (this.cache.size + fresh.length > MAX_CACHED_BLOCKS) this.cache.clear();
    fresh.forEach((text) => this.queued.add(text));
    const language = writingLanguage();
    const version = this.revision;
    try {
      const results = await rpc<GrammarLint[][]>("grammar.check", {
        texts: fresh,
        language,
        rules: Object.fromEntries(
          grammarRuleChoices(useSettings.getState().settings.editor.grammarRules).map((choice) => [
            choice.rule,
            choice.enabled,
          ]),
        ),
      });
      // Answers for rules or a language that have since changed say nothing about these
      if (version !== this.revision) return;
      fresh.forEach((text, index) => {
        this.cache.set(text, results[index] ?? []);
      });
      fresh.forEach((text) => this.queued.delete(text));
      this.notify();
    } catch (e) {
      this.failed = true;
      this.queued.clear();
      console.warn(
        `Grammar checks are off for this session: ${e instanceof Error ? e.message : String(e)}`,
      );
      this.notify();
    }
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private notify() {
    this.listeners.forEach((listener) => listener());
  }

  private invalidate() {
    this.cache.clear();
    this.queued.clear();
    this.revision += 1;
    this.notify();
  }
}

export const grammarClient = new GrammarClient();
