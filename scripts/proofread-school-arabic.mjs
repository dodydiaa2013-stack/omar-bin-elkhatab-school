#!/usr/bin/env node
/**
 * Read-only school Arabic proofreader.
 * Reads index.html + page-changes-production.json and emits reports only.
 * It never edits source files, IDs, or saved page text.
 */
import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const dictionaryPath = path.join(root, "tools/proofreader/dictionary.json");
const htmlPath = path.join(root, "index.html");
const savedPath = path.join(root, "page-changes-production.json");
const outputDir = path.join(root, "proofreading-report");
const dictionary = JSON.parse(fs.readFileSync(dictionaryPath, "utf8"));
const html = fs.readFileSync(htmlPath, "utf8");
const saved = JSON.parse(fs.readFileSync(savedPath, "utf8"));

function decodeEntities(value) {
  return value
    .replace(/&nbsp;|&#160;|&#xA0;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">");
}

function extractHtmlText(source) {
  return decodeEntities(source
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<(script|style|noscript|template)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " "))
    .trim();
}

const sources = [
  { name: "index.html (النصوص الظاهرة)", text: extractHtmlText(html) },
  ...((saved.changes || []).map((item) => ({
    name: `page-changes-production.json — ${item.id}`,
    id: item.id,
    text: String(item.text ?? "")
  })))
];

const findings = [];
function addFinding(source, text, issue, suggestion, reason, severity = "مراجعة") {
  findings.push({ source: source.name, id: source.id || null, original: text, issue, suggestion, reason, severity });
}

const explicitRules = (dictionary.rules || [])
  .filter(rule => rule.id !== "hamza-second")
  .map(rule => ({ ...rule, regex: new RegExp(rule.pattern, "gu") }));

for (const source of sources) {
  const original = source.text;
  if (!original.trim()) continue;

  for (const rule of explicitRules) {
    rule.regex.lastIndex = 0;
    let match;
    while ((match = rule.regex.exec(original)) !== null) {
      const suggested = match[0].replace(new RegExp(rule.pattern, "u"), rule.replacement);
      addFinding(source, original, match[0], suggested, rule.reason, "اقتراح آلي");
      if (match[0].length === 0) rule.regex.lastIndex++;
    }
  }

  for (const term of dictionary.terms || []) {
    for (const variant of term.variants || []) {
      let from = 0;
      while ((from = original.indexOf(variant, from)) !== -1) {
        addFinding(source, original, variant, term.canonical, "صيغة غير موحدة وفق قاموس المدرسة");
        from += variant.length;
      }
    }
  }

  for (const section of dictionary.sections || []) {
    const loose = section.replace(/[أإآ]/g, "[اأإآ]");
    const regex = new RegExp(loose, "u");
    // Section terms are vocabulary references, not automatic replacements.
    if (regex.test(original) && !original.includes(section)) {
      addFinding(source, original, section, section, "تأكد من توحيد اسم القسم كما ورد في القاموس", "مراجعة");
    }
  }
}

const unique = new Map();
for (const item of findings) {
  const key = [item.source, item.issue, item.suggestion, item.reason].join("|");
  if (!unique.has(key)) unique.set(key, item);
}
const report = [...unique.values()];
const counts = report.reduce((acc, item) => {
  acc[item.severity] = (acc[item.severity] || 0) + 1;
  return acc;
}, {});

fs.mkdirSync(outputDir, { recursive: true });
const generatedAt = new Date().toISOString();
const jsonReport = {
  generatedAt,
  dictionaryVersion: dictionary.version,
  inputs: ["index.html", "page-changes-production.json"],
  sourceRecordsChecked: sources.length,
  findingCount: report.length,
  counts,
  findings: report
};
fs.writeFileSync(path.join(outputDir, "report.json"), JSON.stringify(jsonReport, null, 2) + "\n", "utf8");

const lines = [
  "# تقرير المدقق اللغوي لموقع المدرسة",
  "",
  `- وقت الفحص: ${generatedAt}`,
  `- إصدار القاموس: ${dictionary.version}`,
  `- مصادر الفحص: index.html وpage-changes-production.json`,
  `- وحدات النص المفحوصة: ${sources.length}`,
  `- الملاحظات: ${report.length}`,
  "",
  "> هذا التقرير اقتراحي فقط. لا يغيّر الملفات أو النصوص أو معرّفات التحرير.",
  "",
  "## الملاحظات",
  ""
];
if (!report.length) lines.push("لم يرصد الفاحص أي قاعدة مطابقة في هذا التشغيل.");
for (const [index, item] of report.entries()) {
  lines.push(`### ${index + 1}. ${item.reason}`);
  lines.push(`- المصدر: ${item.source}`);
  if (item.id) lines.push(`- معرّف النص: \`${item.id}\``);
  lines.push(`- النص الأصلي: ${item.original}`);
  lines.push(`- موضع/صيغة مرصودة: ${item.issue}`);
  lines.push(`- المقترح: ${item.suggestion}`);
  lines.push(`- التصنيف: ${item.severity}`, "");
}
fs.writeFileSync(path.join(outputDir, "report.md"), lines.join("\n") + "\n", "utf8");
console.log(JSON.stringify({ generatedAt, sourceRecordsChecked: sources.length, findingCount: report.length, counts, outputDir }, null, 2));
