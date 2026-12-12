import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { extractVisibleHtmlLines } from "../scripts/proofread-school-arabic.mjs";

test("يحافظ على رقم السطر الأصلي في HTML", () => {
  const units = extractVisibleHtmlLines("<div>الأول</div>\n<p>الثاني</p>");
  assert.equal(units.find(x => x.text === "الثاني").line, 2);
});

test("يفحص خصائص النصوص الموجهة للزائر", () => {
  const units = extractVisibleHtmlLines('<img alt="وصف الصورة" title="عنوان"><input placeholder="اكتب هنا" aria-label="بحث">');
  assert.deepEqual(units.filter(x => x.kind.startsWith("attribute:")).map(x => x.text), ["وصف الصورة", "عنوان", "اكتب هنا", "بحث"]);
});

test("يستبعد script وstyle والتعليقات من النص الظاهر", () => {
  const units = extractVisibleHtmlLines("ظاهر<!-- مخفي -->\n<script>نص سري</script><style>.x{}</style><p>مرئي</p>");
  const text = units.filter(x => x.kind === "visible-text").map(x => x.text).join(" ");
  assert.match(text, /ظاهر/);
  assert.match(text, /مرئي/);
  assert.doesNotMatch(text, /نص سري|مخفي/);
});

test("يفك ترميز الكيانات قبل الفحص", () => {
  const units = extractVisibleHtmlLines("<p>رقم&nbsp;الهاتف &amp; الكود</p>");
  assert.match(units[0].text, /رقم الهاتف & الكود/);
});

test("حدود الكلمات تمنع المطابقة داخل كلمة أطول", () => {
  const d = JSON.parse(fs.readFileSync("tools/proofreader/dictionary.json", "utf8"));
  const rule = d.rules.find(x => x.id === "hamza-now");
  const re = new RegExp(rule.pattern, "gu");
  assert.equal("الانطلاق".match(re), null);
  assert.equal("الان".match(re)[0], "الان");
});

test("قواعد المسافات تشمل المسافة غير القابلة للكسر", () => {
  const d = JSON.parse(fs.readFileSync("tools/proofreader/dictionary.json", "utf8"));
  const rule = d.rules.find(x => x.id === "repeated-horizontal-spaces");
  assert.ok(new RegExp(rule.pattern, "u").test("نص\u00A0\u00A0آخر"));
});

test("الصيغ المعتمدة لا تُضاف إلى قائمة الصيغ المخالفة", () => {
  const d = JSON.parse(fs.readFileSync("tools/proofreader/dictionary.json", "utf8"));
  assert.ok(d.people.every(person => Array.isArray(person.accepted) && Array.isArray(person.variants)));
  assert.deepEqual(d.school.variants, []);
});

test("لا يعامل علامة الحذف الثلاثية المستخدمة في رسائل التحميل كخطأ", () => {
  const d = JSON.parse(fs.readFileSync("tools/proofreader/dictionary.json", "utf8"));
  assert.equal(d.rules.some(x => x.id === "repeated-punctuation"), false);
});

test("يستخرج تسمية الهاتف من HTML ويطابق صيغة القاموس", () => {
  const html = fs.readFileSync("index.html", "utf8");
  const units = extractVisibleHtmlLines(html);
  const saved = JSON.parse(fs.readFileSync("page-changes-production.json", "utf8"));
  const report = JSON.parse(fs.readFileSync("proofreading-report/report.json", "utf8"));
  console.log("PHONE DEBUG", {unit: units.filter(x => x.text.includes("الموبايل")).slice(0,3), saved: saved.changes.filter(x => String(x.text).includes("الموبايل")), report: report.findings.filter(x => String(x.original).includes("الموبايل"))});
  assert.ok(units.some(x => x.text === "رقم الموبايل"));
  const d = JSON.parse(fs.readFileSync("tools/proofreader/dictionary.json", "utf8"));
  const term = d.terms.find(x => x.canonical === "رقم الهاتف");
  const pattern = new RegExp("(?<![\\\\p{L}\\\\p{M}\\\\p{N}])" + term.variants[0] + "(?![\\\\p{L}\\\\p{M}\\\\p{N}])", "gu");
  assert.ok(pattern.test("رقم الموبايل"));
});

test("يرصد صيغ المصطلحات الموجودة فعلًا في ملفات الموقع", () => {
  const report = JSON.parse(fs.readFileSync("proofreading-report/report.json", "utf8"));
  assert.ok(report.findings.some(x => x.original === "رقم الموبايل" && x.suggestion === "رقم الهاتف"));
  assert.ok(report.findings.some(x => x.original === "والدخول لمنصة البرمجة" && x.suggestion === "الدخول إلى منصة البرمجة"));
});
