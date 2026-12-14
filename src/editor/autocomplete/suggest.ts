const SENTENCE_END = /[.!?…]["'”’)\]]*$/u;

/** True when the text ends inside a sentence that already has words */
export function midSentence(before: string): boolean {
  const text = before.replace(/\s+$/u, "");
  if (text.length === 0 || SENTENCE_END.test(text)) return false;
  return text.split(/\s+/u).length >= 2;
}
