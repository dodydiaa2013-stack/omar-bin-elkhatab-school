import { } from "node:fs";

const VOID_TAGS = new Set(["area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "param", "source", "track", "wbr"]);
const HIDDEN_TAGS = new Set(["script", "style", "noscript", "template"]);

function decodeEntities(value) {
  return value.replace(/&nbsp;|&#160;|&#xA0;/gi, " ")
    .replace(/&amp;/gi, "&").replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'").replace(/&lt;/gi, "<").replace(/&gt;/gi, ">");
}

function parseAttributes(tagSource) {
  const attributes = new Map();
  const tagNameEnd = tagSource.search(/\\s|\\/?>/);
  const rest = tagSource.slice(tagNameEnd < 0 ? tagSource.length : tagNameEnd);
  const attrRe = /([^\\s=/>]+)(?:\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+)))?/g;
  let match;
  while ((match = attrRe.exec(rest))) attributes.set(match[1].toLowerCase(), match[2] ?? match[3] ?? match[4] ?? "");
  return attributes;
}

export function extractVisibleHtmlLines(source) {
  const units = [];
  const stack = [];
  const tokenRe = /<!--[\\s\\S]*?-->|<\\/?[A-Za-z][^>]*>|[^<]+|</g;
  let hiddenDepth = 0;
  let match;
  while ((match = tokenRe.exec(source)) !== null) {
    const token = match[0];
    const line = source.slice(0, match.index).split("\\n").length;
    if (token.startsWith("<!--")) continue;
    if (token.startsWith("</")) {
      const tagName = token.match(/^<\\/\\s*([A-Za-z][\\w:-]*)/)?.[1]?.toLowerCase();
      if (!tagName) continue;
      for (let i = stack.length - 1; i >= 0; i--) {
        const popped = stack.pop();
        if (popped.hidden) hiddenDepth--;
        if (popped.tag === tagName) break;
      }
      continue;
    }
    if (token.startsWith("<") && token.length > 1) {
      const tagName = token.match(/^<\\s*([A-Za-z][\\w:-]*)/)?.[1]?.toLowerCase();
      if (!tagName) continue;
      const attrs = parseAttributes(token);
      const parentId = stack.length ? stack[stack.length - 1].id : null;
      const id = attrs.get("data-page-edit-id") || parentId || null;
      const hidden = HIDDEN_TAGS.has(tagName) || Boolean(stack.length && stack[stack.length - 1].hidden);
      if (!hidden && !hiddenDepth) {
        for (const attrName of ["alt", "title", "placeholder", "aria-label"]) {
          const value = attrs.get(attrName);
          if (value?.trim()) units.push({ text: decodeEntities(value).trim(), line, id, kind: "attribute:" + attrName });
        }
      }
      if (!VOID_TAGS.has(tagName) && !/\\/\\s*>$/.test(token)) {
        stack.push({ tag: tagName, id, hidden });
        if (hidden) hiddenDepth++;
      }
      continue;
    }
    if (hiddenDepth || !token.trim()) continue;
    const id = stack.length ? stack[stack.length - 1].id : null;
    const text = decodeEntities(token).trim();
    if (text) units.push({ text, line, id, kind: "visible-text" });
  }
  return units;
}
