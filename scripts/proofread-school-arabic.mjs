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

export function extractVisibleHtmlLines(source) {
  const units = [];
  const lines = source.split(/\r?\n/);
  let hiddenTag = null;
  let inComment = false;
  lines.forEach((rawLine, index) => {
    let line = rawLine;
    if (inComment) {
      const end = line.indexOf("-->");
      if (end < 0) return;
      line = line.slice(end + 3);
      inComment = false;
    }
    while (line) {
      if (hiddenTag) {
        const close = new RegExp("</" + hiddenTag + "\\s*>", "i");
        const end = close.exec(line);
        if (!end) { line = ""; break; }
        line = line.slice(end.index + end[0].length);
        hiddenTag = null;
        continue;
      }
      const commentStart = line.indexOf("<!--");
      if (commentStart >= 0) {
        const commentEnd = line.indexOf("-->", commentStart + 4);
        if (commentEnd < 0) { line = line.slice(0, commentStart); inComment = true; }
        else line = line.slice(0, commentStart) + line.slice(commentEnd + 3);
        continue;
      }
      const hiddenOpen = /<(script|style|noscript|template)\b[^>]*>/i.exec(line);
      if (hiddenOpen) {
        const tag = hiddenOpen[1].toLowerCase();
        const afterOpen = line.slice(hiddenOpen.index + hiddenOpen[0].length);
        const close = new RegExp("</" + tag + "\\s*>", "i").exec(afterOpen);
        if (!close) { line = line.slice(0, hiddenOpen.index); hiddenTag = tag; }
        else line = line.slice(0, hiddenOpen.index) + afterOpen.slice(close.index + close[0].length);
        continue;
      }
      break;
    }
    if (!line) return;
    const editId = line.match(/data-page-edit-id\s*=\s*["']([^"']+)["']/i)?.[1] || null;
    const visible = decodeEntities(line.replace(/<[^>]+>/g, "")).trim();
    if (visible) units.push({ text: visible, line: index + 1, id: editId, kind: "visible-text" });
    const attrRe = /\b(alt|title|placeholder|aria-label)\s*=\s*(["'])(.*?)\2/gi;
    let match;
    while ((match = attrRe.exec(line))) {
      const value = decodeEntities(match[3]).trim();
      if (value) units.push({ text: value, line: index + 1, id: editId, kind: "attribute:" + match[1].toLowerCase() });
    }
  });
  return units;
}

const sources = [
  ...extractVisibleHtmlLines(html).map((unit) => ({
    name: "index.html",
    location: unit.kind === "visible-text" ? `السطر ${unit.line}` : unit.kind,
    line: unit.line,
    id: unit.id || null,
    kind: unit.kind,
    text: unit.text
  })),
  ...saved.changes.map(item => ({
    name: "page-changes-production.json",
    location: item.id ? `معرّف النص: ${item.id}` : "سجل نصي بلا معرّف",
    id: item.id || null,
    line: 1,
    kind: "saved-text",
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
      let suggested = matchedText;
      line.replace(new RegExp(rule.pattern, "gu"), (...args) => {
        const offset = args[args.length - 2];
        if (offset === match.index) {
          suggested = rule.replacement.replace(/\$(\d+)/g, (_, group) => args[Number(group)] ?? "");
        }
        return args[0];
      });
      addFinding(source, (source.line || 1) + index, line, match.index, matchedText.length,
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
      addFinding(source, (source.line || 1) + index, line, match.index, match[0].length,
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
  if (source.text.length > 500) {
    const sample = source.text.slice(0, 70);
    addFinding(source, source.line || 1, source.text, 0, sample.length, sample,
      "مراجعة تقسيم النص إلى رسائل أقصر",
      "النص طويل ويتجاوز 500 حرف؛ يُقترح تقسيمه تحريريًا بعد مراجعة مضمونه وتحديث معلوماته",
      "مراجعة تحريرية");
  }
  const timeSensitive = source.text.match(/موعد (?:بدء )?تسليم التابلت/);
  if (timeSensitive) {
    addFinding(source, source.line || 1, source.text, timeSensitive.index, timeSensitive[0].length,
      timeSensitive[0], "تأكيد أن الإعلان ما زال مطلوبًا وصحيحًا قبل إبقائه",
      "يتضمن النص موعدًا أو إعلانًا زمنيًا قد يصبح قديمًا؛ يلزم تأكيده من إدارة المدرسة",
      "مراجعة معلومات زمنية");
  }
}

// Merge duplicate findings from HTML and its editable-text snapshot while preserving every location.
const mergedFindings = new Map();
for (const item of findings) {
  const key = [item.category, item.original, item.suggestion, item.reason,
    item.context.replace(/[.…]/g, "").replace(/[\s\u00A0\u2007\u202F]+/g, " ").trim()].join("|");
  const existing = mergedFindings.get(key);
  const occurrence = { source: item.source, location: item.location, id: item.id, line: item.line };
  if (!existing) mergedFindings.set(key, { ...item, occurrences: [occurrence] });
  else {
    existing.occurrences.push(occurrence);
    if (!existing.id && item.id) existing.id = item.id;
  }
}
const uniqueFindings = [...mergedFindings.values()];
const counts = uniqueFindings.reduce((result, item) => {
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
  findingCount: uniqueFindings.length,
  occurrenceCount: findings.length,
  counts,
  findings: uniqueFindings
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
  `- الملاحظات الفريدة: ${uniqueFindings.length}`,
  `- مرات الظهور قبل دمج التكرار: ${findings.length}`,
  "",
  "> تقرير اقتراحي فقط؛ لا يغيّر ملفات الموقع أو النصوص أو معرّفات التحرير.",
  "> الأسماء المقبولة لا تُعامل كأخطاء. لا تُفحص إلا الصيغ المخالفة المحددة صراحةً في القاموس.",
  "",
  "## الملاحظات",
  ""
];
if (!uniqueFindings.length) markdown.push("لم تُرصد مطابقات للقواعد أو الصيغ المخالفة المسجلة.");
uniqueFindings.forEach((item, index) => {
  markdown.push(
    `### ${index + 1}. ${item.reason}`,
    `- المصدر: ${item.source} — ${item.location}`,
    item.id ? `- معرّف النص: \`${item.id}\`` : null,
    `- النص المرصود: «${item.original}»`,
    `- السياق: ${item.context}`,
    `- المقترح: «${item.suggestion}»`,
    `- التصنيف: ${item.category}`,
    `- عدد مرات الظهور: ${item.occurrences?.length || 1}`,
    ...(item.occurrences || []).map(hit => `- الموضع: ${hit.source} — ${hit.location}${hit.id ? " (" + hit.id + ")" : ""} — السطر ${hit.line}`),
    ""
  );
});
fs.writeFileSync(path.join(outputDir, "report.md"), markdown.filter(value => value !== null).join("\n") + "\n", "utf8");

console.log(JSON.stringify({
  generatedAt,
  sourceUnitsChecked: sources.length,
  editableTextRecordsChecked: saved.changes.length,
  findingCount: uniqueFindings.length,
  occurrenceCount: findings.length,
  counts,
  outputDir
}, null, 2));
