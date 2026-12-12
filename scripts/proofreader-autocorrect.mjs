/**
 * Conservative, dictionary-driven corrections applied before publishing
 * authenticated page-text edits. Only explicitly approved rules live here.
 */
export function autocorrectSchoolArabicText(value, dictionary) {
  let text = String(value ?? "");
  const corrections = [];

  for (const rule of dictionary.autoCorrect || []) {
    if (!rule || typeof rule.pattern !== "string" || typeof rule.replacement !== "string") {
      throw new Error("Invalid automatic correction rule in school dictionary.");
    }
    const flags = [...new Set((rule.flags || "gu").split("").concat("g"))].join("");
    const regex = new RegExp(rule.pattern, flags);
    text = text.replace(regex, (...args) => {
      const matched = args[0];
      const captures = args.slice(1, -2);
      const replacement = rule.replacement.replace(/\$(\d+)/g, (_, number) =>
        captures[Number(number) - 1] ?? ""
      );
      if (matched !== replacement) {
        corrections.push({
          ruleId: rule.id,
          reason: rule.reason,
          original: matched,
          replacement
        });
      }
      return replacement;
    });
  }

  return { text, corrections, changed: corrections.length > 0 };
}
