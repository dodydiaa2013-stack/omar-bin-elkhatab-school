import fs from "node:fs";
import { createHash } from "node:crypto";
import { JSDOM } from "jsdom";
import { autocorrectSchoolArabicText } from "./proofreader-autocorrect.mjs";

const htmlPath = "index.html";
const changesPath = "page-changes-production.json";
const html = fs.readFileSync(htmlPath, "utf8");
const payload = JSON.parse(fs.readFileSync(changesPath, "utf8"));
const dictionary = JSON.parse(fs.readFileSync("tools/proofreader/dictionary.json", "utf8"));

if (!payload || payload.success !== true || !Array.isArray(payload.changes)) {
  throw new Error("page-changes-production.json has an invalid structure.");
}
if (payload.changes.length > 500) {
  throw new Error("Too many page text changes.");
}

// Parse only for locating nodes. Never serialize the DOM or inject edit markers:
// publication may update text only inside explicitly approved existing IDs.
function parseWithLocations(source) {
  // The source file starts with a UTF-8 BOM. JSDOM treats a leading BOM in
  // an already-decoded string as text before the doctype, which moves the
  // entire head into the body. Strip it only for parsing and shift every
  // reported source offset by one so edits still target the original source.
  const hasBom = source.charCodeAt(0) === 0xFEFF;
  const dom = new JSDOM(hasBom ? source.slice(1) : source, {
    includeNodeLocations: true
  });

  return {
    window: dom.window,
    nodeLocation(node) {
      const location = dom.nodeLocation(node);
      if (!location || !hasBom) return location;

      const shiftPart = part => part ? {
        ...part,
        startOffset: part.startOffset + 1,
        endOffset: part.endOffset + 1
      } : null;

      return {
        ...location,
        startOffset: location.startOffset + 1,
        endOffset: location.endOffset + 1,
        startTag: shiftPart(location.startTag),
        endTag: shiftPart(location.endTag)
      };
    }
  };
}

function assertDocumentStructure(document, stage) {
  if (!document.doctype || document.documentElement?.tagName !== "HTML" ||
      !document.head || !document.body ||
      !document.head.querySelector("title") ||
      !document.head.querySelector('meta[charset]') ||
      !document.head.querySelector('link[rel="stylesheet"]')) {
    throw new Error("HTML structure validation failed " + stage + ".");
  }
}

const initialDom = parseWithLocations(html);
const document = initialDom.window.document;
assertDocumentStructure(document, "before text synchronization");

// Only IDs explicitly present in the source HTML are eligible for syncing.
// Never generate or inject edit markers during publication.
const targets = new Map();
for (const element of document.querySelectorAll("[data-page-edit-id]")) {
  const id = element.getAttribute("data-page-edit-id");
  if (!id) throw new Error("An HTML page-edit marker has an empty ID.");
  if (targets.has(id)) throw new Error("Duplicate HTML edit id: " + id);
  targets.set(id, element);
}

const seen = new Set();
const missing = [];
const textEdits = [];
const changedIds = new Set();
const automaticCorrections = [];

function getPayloadHash(value) {
  const normalized = value.changes.slice().sort((a, b) => a.id.localeCompare(b.id));
  return createHash("sha256")
    .update(JSON.stringify(normalized), "utf8")
    .digest("base64url");
}

function escapeHtml(value) {
  return value.replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

for (const item of payload.changes) {
  if (!item || typeof item.id !== "string" || typeof item.text !== "string" ||
      item.id.length > 200 || item.text.length > 10000) {
    throw new Error("A change item has invalid id/text values.");
  }
  if (seen.has(item.id)) throw new Error("Duplicate edit id: " + item.id);
  seen.add(item.id);

  const target = targets.get(item.id);
  if (!target) {
    missing.push(item.id);
    continue;
  }

  // Only correct text that differs from the currently published page.
  // This prevents an unrelated save from rewriting older, untouched records.
  if (target.textContent !== item.text) {
    const correctionResult = autocorrectSchoolArabicText(item.text, dictionary);
    if (correctionResult.changed) {
      automaticCorrections.push({ id: item.id, corrections: correctionResult.corrections });
      item.text = correctionResult.text;
      if (item.text.length > 10000) {
        throw new Error("Automatically corrected text exceeds the maximum length for edit id: " + item.id);
      }
    }
  }
  const location = initialDom.nodeLocation(target);
  if (!location?.startTag || !location?.endTag ||
      location.endTag.startOffset < location.startTag.endOffset) {
    throw new Error("Could not safely locate the content for edit id: " + item.id);
  }
  if (target.textContent !== item.text) changedIds.add(item.id);
  textEdits.push({
    start: location.startTag.endOffset,
    end: location.endTag.startOffset,
    replacement: escapeHtml(item.text)
  });
}

const htmlOnlyIds = [...targets.keys()].filter(id => !seen.has(id));
if (missing.length || htmlOnlyIds.length) {
  const details = [];
  if (missing.length) details.push("missing from HTML: " + missing.join(", "));
  if (htmlOnlyIds.length) details.push("missing from JSON: " + htmlOnlyIds.join(", "));
  throw new Error(
    "Refusing to publish because HTML and saved JSON edit IDs do not match (" +
    details.join("; ") + ")."
  );
}

textEdits.sort((a, b) => b.start - a.start);
let output = html;
let previousTextStart = html.length + 1;
for (const edit of textEdits) {
  if (edit.end > previousTextStart) {
    throw new Error("Overlapping text replacements detected; refusing to write.");
  }
  output =
    output.slice(0, edit.start) +
    edit.replacement +
    output.slice(edit.end);
  previousTextStart = edit.start;
}

// Text replacement can make a pre-existing end-of-line space appear as newly
// added whitespace to git diff --check. Remove trailing horizontal whitespace
// only from source lines whose page-edit text actually changed; preserve every
// other line, newline style, and the original HTML structure.
if (changedIds.size) {
  const changedMarkers = [...changedIds].map(id => `data-page-edit-id="${id}"`);
  const lines = output.split(/(\r\n|\n|\r)/);
  for (let index = 0; index < lines.length; index += 2) {
    if (changedMarkers.some(marker => lines[index].includes(marker))) {
      lines[index] = lines[index].replace(/[ \t]+$/, "");
    }
  }
  output = lines.join("");
}

const finalDom = parseWithLocations(output);
assertDocumentStructure(finalDom.window.document, "after text synchronization");
if (finalDom.window.document.head.querySelectorAll("meta").length < 5) {
  throw new Error("The document head appears incomplete; refusing to write index.html.");
}
if (finalDom.window.document.body.querySelectorAll("script").length < 1) {
  throw new Error("The document body appears incomplete; refusing to write index.html.");
}

if (automaticCorrections.length) {
  // Preserve the hash of the exact authenticated save before safe spelling
  // corrections. Apps Script uses it to confirm this save after publication.
  payload.sourceHash = getPayloadHash(JSON.parse(fs.readFileSync(changesPath, "utf8")));
  fs.writeFileSync(changesPath, JSON.stringify(payload, null, 2) + "\n", "utf8");
  console.log("Applied conservative automatic Arabic corrections before publication:");
  console.log(JSON.stringify(automaticCorrections, null, 2));
} else {
  console.log("No safe automatic spelling or spacing corrections were needed.");
}

fs.writeFileSync(htmlPath, output, "utf8");
console.log("Updated " + payload.changes.length + " text nodes in index.html.");
console.log("Preserved the original HTML source structure and existing edit markers.");
