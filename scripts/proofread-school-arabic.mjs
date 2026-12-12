#!/usr/bin/env node
/**
 * Read-only Arabic proofreader for the school website.
 * Scans visible HTML text and saved editable text records.
 * Never writes to source files or changes page-edit IDs.
 */
import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const dictionary = JSON.parse(fs.readFileSync(path.join(root, "tools/proofreader/dictionary.json"), "utf8"));
const html = fs.readFileSync(path.join(root, "index.html"), "utf8");
const saved = JSON.parse(fs.readFileSync(path.join(root, "page-changes-production.json"), "utf8"));
const outputDir = path.join(root, "proofreading-report");

if (!Array.isArray(saved.changes)) {
  throw new Error("تنسيق page-changes-production.json غير متوقع: الخاصية changes ليست قائمة.");
}

function decodeEntities(value) {
  return value
    .replace(/&nbsp;|&#160;|&#xA0;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">");
}

function extractVisibleHtmlLines(source) {
  const visible = decodeEntities(source
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<(script|style|noscript|template)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, " ")
    .replace(/<[^>]+>/g, "\n"));
  return visible.split(/\r?\n/).map(line => line.trim()).filter(Boolean);
}

const sources = [
  ...extractVisibleHtmlLines(html).map((text, index) => ({
    name: "index.html",
    location: `مقطع نصي ${index + 1}`,
    text
  })),
  ...saved.changes.map(item => ({
    name: "page-changes-production.json",
    location: item.id ? `معرّف النص: ${item.id}` : "سجل نصي بلا معرّف",
    id: item.id || null,
    text: String(item.text ?? "")
  }))
];

const findings = [];
const seen = new Set();
const wordBoundary = "[\\p{L}\\p{M}\\p{N}]";

function addFinding(source, lineNumber, line, start, length, issue, suggestion, reason, category) {
  const key = [source.name, source.id || "", source.location, lineNumber, start, issue, suggestion, reason].join("|");
  if (seen.has(key)) return;
  seen.add(key);
  const from = Math.max(0, start - 55);
  const to = Math.min(line.length, start + length + 55);
  findings.push({
    source: source.name,
    location: source.location,
    id: source.id || null,
    line: lineNumber,
    original: issue,
    suggestion,
    context: (from > 0 ? "…" : "") + line.slice(from, to) + (to < line.length ? "…" : ""),
    reason,
    category
  });
}

function scanRegexRule(source, rule) {
  const regex = new RegExp(rule.pattern, "gu");
  const lines = source.text.split(/\r?\n/);
  lines.forEach((line, index) => {
    regex.lastIndex = 0;
    let match;
    while ((match = regex.exec(line)) !== null) {
      const matchedText = match[0];
      const suggested = matchedText.replace(new RegExp(rule.pattern, "u"), rule.replacement);
      addFinding(source, index + 1, line, match.index, matchedText.length,
        matchedText, suggested, rule.reason, rule.category || "قاعدة إملائية/تنسيقية");
      if (match[0].length === 0) regex.lastIndex++;
    }
  });
}

function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function scanTermVariant(source, canonical, variant, category = "توحيد مصطلحات") {
  if (!variant || variant === canonical) return;
  const pattern = new RegExp(`(?<!${wordBoundary})${escapeRegex(variant)}(?!${wordBoundary})`, "gu");
  const lines = source.text.split(/\r?\n/);
  lines.forEach((line, index) => {
    pattern.lastIndex = 0;
    let match;
    while ((match = pattern.exec(line)) !== null) {
      addFinding(source, index + 1, line, match.index, match[0].length,
        match[0], canonical, `صيغة غير معتمدة في قاموس المدرسة؛ الصيغة الموحدة: «${canonical}»`, category);
    }
  });
}

for (const source of sources) {
  if (!source.text.trim()) continue;
  for (const rule of dictionary.rules || []) scanRegexRule(source, rule);
  for (const term of dictionary.terms || []) {
    for (const variant of term.variants || []) {
      scanTermVariant(source, term.canonical, variant, term.category);
    }
  }
  for (const person of dictionary.people || []) {
    for (const variant of person.variants || []) {
      scanTermVariant(source, person.canonical, variant, "توحيد أسماء الأشخاص");
    }
  }
  for (const variant of dictionary.school?.variants || []) {
    scanTermVariant(source, dictionary.school.canonicalName, variant, "توحيد اسم المدرسة");
  }
  for (const section of dictionary.sections || []) {
    for (const variant of section.variants || []) {
      scanTermVariant(source, section.canonical, variant, "توحيد أسماء الأقسام");
    }
  }
}

const counts = findings.reduce((result, item) => {
  result[item.category] = (result[item.category] || 0) + 1;
  return result;
}, {});
const generatedAt = new Date().toISOString();
const report = {
  generatedAt,
  dictionaryVersion: dictionary.version,
  inputs: ["index.html", "page-changes-production.json"],
  sourceUnitsChecked: sources.length,
  editableTextRecordsChecked: saved.changes.length,
  findingCount: findings.length,
  counts,
  findings
};

fs.mkdirSync(outputDir, { recursive: true });
fs.writeFileSync(path.join(outputDir, "report.json"), JSON.stringify(report, null, 2) + "\n", "utf8");

const markdown = [
  "# تقرير المدقق اللغوي لموقع المدرسة",
  "",
  `- وقت الفحص: ${generatedAt}`,
  `- إصدار القاموس: ${dictionary.version}`,
  `- مقاطع النص المفحوصة: ${sources.length}`,
  `- سجلات النصوص القابلة للتحرير: ${saved.changes.length}`,
  `- الملاحظات: ${findings.length}`,
  "",
  "> تقرير اقتراحي فقط؛ لا يغيّر ملفات الموقع أو النصوص أو معرّفات التحرير.",
  "> الأسماء المقبولة لا تُعامل كأخطاء. لا تُفحص إلا الصيغ المخالفة المحددة صراحةً في القاموس.",
  "",
  "## الملاحظات",
  ""
];
if (!findings.length) markdown.push("لم تُرصد مطابقات للقواعد أو الصيغ المخالفة المسجلة.");
findings.forEach((item, index) => {
  markdown.push(
    `### ${index + 1}. ${item.reason}`,
    `- المصدر: ${item.source} — ${item.location}`,
    item.id ? `- معرّف النص: \`${item.id}\`` : null,
    `- النص المرصود: «${item.original}»`,
    `- السياق: ${item.context}`,
    `- المقترح: «${item.suggestion}»`,
    `- التصنيف: ${item.category}`,
    ""
  );
});
fs.writeFileSync(path.join(outputDir, "report.md"), markdown.filter(value => value !== null).join("\n") + "\n", "utf8");

console.log(JSON.stringify({
  generatedAt,
  sourceUnitsChecked: sources.length,
  editableTextRecordsChecked: saved.changes.length,
  findingCount: findings.length,
  counts,
  outputDir
}, null, 2));
