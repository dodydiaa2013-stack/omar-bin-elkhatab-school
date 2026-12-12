import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { extractVisibleHtmlLines } from "../scripts/proofreader-html.mjs";
import { autocorrectSchoolArabicText } from "../scripts/proofreader-autocorrect.mjs";

test("يحافظ على رقم السطر الأصلي في HTML", () => {
  const units = extractVisibleHtmlLines("<div>الأول</div>\n<p>الثاني</p>");
  assert.equal(units.find(x => x.text === "الثاني").line, 2);
});

test("يفحص خصائص النصوص الموجهة للزائر", () => {
  const units = extractVisibleHtmlLines('<img alt="وصف الصورة" title="عنوان"><input placeholder="اكتب هنا" aria-label="بحث">');
  assert.deepEqual(units.filter(x => x.kind.startsWith("attribute:")).map(x => x.text), ["وصف الصورة", "عنوان", "اكتب هنا", "بحث"]);
});

test("يستبعد script وstyle وnoscript وtemplate والتعليقات من النص الظاهر", () => {
  const units = extractVisibleHtmlLines("ظاهر<!-- مخفي -->\n<script>نص سري</script><style>.x{}</style><noscript>نص بديل</noscript><template>قالب مخفي</template><p>مرئي</p>");
  const text = units.filter(x => x.kind === "visible-text").map(x => x.text).join(" ");
  assert.match(text, /ظاهر/);
  assert.match(text, /مرئي/);
  assert.doesNotMatch(text, /نص سري|مخفي|نص بديل|قالب/);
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

test("يرصد المسافات العادية المتكررة ويحافظ على فواصل NBSP المقصودة", () => {
  const d = JSON.parse(fs.readFileSync("tools/proofreader/dictionary.json", "utf8"));
  const rule = d.rules.find(x => x.id === "repeated-horizontal-spaces");
  const pattern = new RegExp(rule.pattern, "u");
  assert.ok(pattern.test("نص  آخر"));
  assert.equal(pattern.test("نص\u00A0\u00A0آخر"), false);
  assert.equal(pattern.test("نص\u2007\u202Fآخر"), false);
});

test("اقتراح الدخول إلى منصة البرمجة يحافظ على واو العطف", () => {
  const d = JSON.parse(fs.readFileSync("tools/proofreader/dictionary.json", "utf8"));
  const withWa = d.terms.find(x => x.canonical === "والدخول إلى منصة البرمجة");
  const withoutWa = d.terms.find(x => x.canonical === "الدخول إلى منصة البرمجة");
  assert.deepEqual(withWa.variants, ["والدخول لمنصة البرمجة"]);
  assert.deepEqual(withoutWa.variants, ["الدخول لمنصة البرمجة"]);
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

test("يستخرج النصوص الصحيحة ولا يصنف الصيغة المعتمدة خطأ", () => {
  const html = fs.readFileSync("index.html", "utf8");
  const units = extractVisibleHtmlLines(html);
  assert.ok(units.some(x => x.text.includes("رقم الهاتف")));
  const saved = JSON.parse(fs.readFileSync("page-changes-production.json", "utf8"));
  const phone = saved.changes.find(x => x.id === "contact-label-phone");
  assert.equal(phone?.text, "رقم الهاتف");
});

test("يربط النص بمعرّف أقرب عنصر أب لا بمعرّف عنصر آخر في السطر نفسه", () => {
  const html = '<section data-page-edit-id="parent"><p>نص أول</p><p data-page-edit-id="child">نص ثان</p></section><p data-page-edit-id="other">نص ثالث</p>';
  const units = extractVisibleHtmlLines(html).filter(x => x.kind === "visible-text");
  assert.deepEqual(units.map(x => [x.text, x.id]), [
    ["نص أول", "parent"], ["نص ثان", "child"], ["نص ثالث", "other"]
  ]);
});

test("يربط خصائص الزائر بمعرّف العنصر أو أقرب أب", () => {
  const units = extractVisibleHtmlLines('<div data-page-edit-id="hero"><img alt="وصف الصورة"><input placeholder="اكتب هنا"></div>');
  assert.deepEqual(units.map(x => [x.text, x.id]), [["وصف الصورة", "hero"], ["اكتب هنا", "hero"]]);
});

test("القاموس لا يحتوي إدخالات مصطلحات مكررة", () => {
  const d = JSON.parse(fs.readFileSync("tools/proofreader/dictionary.json", "utf8"));
  const keys = d.terms.map(term => JSON.stringify({ canonical: term.canonical, variants: [...term.variants].sort() }));
  assert.equal(new Set(keys).size, keys.length);
});


test("يصحح الأخطاء الإملائية والمسافات الآمنة قبل النشر", () => {
  const dictionary = JSON.parse(fs.readFileSync("tools/proofreader/dictionary.json", "utf8"));
  const result = autocorrectSchoolArabicText("معرض الاخبار  و كود الطالب ، قريبا", dictionary);
  assert.equal(result.text, "معرض الأخبار وكود الطالب، قريبًا");
  assert.equal(result.changed, true);
  assert.ok(result.corrections.length >= 4);
});

test("يضيف مسافة بعد علامات الترقيم العربية عند التصاق الكلمة", () => {
  const dictionary = JSON.parse(fs.readFileSync("tools/proofreader/dictionary.json", "utf8"));
  const result = autocorrectSchoolArabicText("أخبار،أنشطة؟تابع", dictionary);
  assert.equal(result.text, "أخبار، أنشطة؟ تابع");
});

test("لا يغير الكلمات الصحيحة أو الصياغات التي تحتاج فهم السياق", () => {
  const dictionary = JSON.parse(fs.readFileSync("tools/proofreader/dictionary.json", "utf8"));
  const source = "الأخبار والأنشطة والدخول لمنصة البرمجة";
  const result = autocorrectSchoolArabicText(source, dictionary);
  assert.equal(result.text, source);
  assert.equal(result.changed, false);
});

test("لا يخمن إضافة واو العطف عند غيابها", () => {
  const dictionary = JSON.parse(fs.readFileSync("tools/proofreader/dictionary.json", "utf8"));
  const source = "الطلاب حضروا إلى المدرسة";
  assert.equal(autocorrectSchoolArabicText(source, dictionary).text, source);
});

test("لا يصحح الانطلاق بوصفها كلمة أطول تحتوي على الان", () => {
  const dictionary = JSON.parse(fs.readFileSync("tools/proofreader/dictionary.json", "utf8"));
  const source = "الانطلاق إلى المدرسة";
  assert.equal(autocorrectSchoolArabicText(source, dictionary).text, source);
});

test("يربط المصحح التلقائي بمسار نشر النصوص ويحفظ النسخة المصححة", () => {
  const syncScript = fs.readFileSync("scripts/sync-page-texts.mjs", "utf8");
  assert.match(syncScript, /autocorrectSchoolArabicText/);
  assert.match(syncScript, /automaticCorrections/);
  assert.ok(syncScript.includes("fs.writeFileSync(changesPath"));
});

test("يصحح النص داخل نسخة اختبار معزولة قبل تحديث HTML وJSON معًا", () => {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "school-proofreader-"));
  try {
    fs.mkdirSync(path.join(tempDir, "tools", "proofreader"), { recursive: true });
    fs.copyFileSync(
      "tools/proofreader/dictionary.json",
      path.join(tempDir, "tools", "proofreader", "dictionary.json")
    );
    fs.writeFileSync(
      path.join(tempDir, "index.html"),
      '<!doctype html><html><head><meta charset="utf-8"><title>اختبار</title><link rel="stylesheet" href="test.css"><meta name="viewport" content="width=device-width"><meta name="description" content="test"><meta name="theme-color" content="#fff"><meta name="author" content="test"></head><body><p data-page-edit-id="fixture-1">نص سابق</p><p data-page-edit-id="fixture-2">الاخبار القديمة</p><script>void 0;</script></body></html>',
      "utf8"
    );
    fs.writeFileSync(
      path.join(tempDir, "page-changes-production.json"),
      JSON.stringify({
        success: true,
        changes: [
          { id: "fixture-1", text: "معرض الاخبار  و كود الطالب ، قريبا" },
          { id: "fixture-2", text: "الاخبار القديمة" }
        ]
      }),
      "utf8"
    );

    const syncScript = path.resolve("scripts/sync-page-texts.mjs");
    const output = execFileSync(process.execPath, [syncScript], {
      cwd: tempDir,
      encoding: "utf8"
    });
    const html = fs.readFileSync(path.join(tempDir, "index.html"), "utf8");
    const payload = JSON.parse(fs.readFileSync(path.join(tempDir, "page-changes-production.json"), "utf8"));

    assert.match(html, /معرض الأخبار وكود الطالب، قريبًا/);
    assert.match(html, /الاخبار القديمة/);
    assert.doesNotMatch(html, /الأخبار القديمة/);
    assert.equal(payload.changes[0].text, "معرض الأخبار وكود الطالب، قريبًا");
    assert.match(output, /Applied conservative automatic Arabic corrections/);
  } finally {
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
});

test("يحافظ المصحح على مسافات NBSP المستخدمة كفواصل داخل النص", () => {
  const dictionary = JSON.parse(fs.readFileSync("tools/proofreader/dictionary.json", "utf8"));
  const separator = String.fromCharCode(0x00A0).repeat(24);
  const source = "إعلان أول" + separator + "إعلان ثانٍ";
  const result = autocorrectSchoolArabicText(source, dictionary);
  assert.equal(result.text, source);
  assert.equal(result.changed, false);
});

test("لا يصنف رقم الموبايل صيغة مخالفة في قاموس المدرسة", () => {
  const dictionary = JSON.parse(fs.readFileSync("tools/proofreader/dictionary.json", "utf8"));
  assert.equal(
    dictionary.terms.some(term => term.variants?.includes("رقم الموبايل")),
    false
  );
});

test("يصحح عنوان مسؤولو التطوير المعتمد دون تغيير استعمالات أخرى", () => {
  const dictionary = JSON.parse(fs.readFileSync("tools/proofreader/dictionary.json", "utf8"));
  assert.equal(
    autocorrectSchoolArabicText("مسؤولي التطوير:", dictionary).text,
    "مسؤولو التطوير:"
  );
  assert.equal(
    autocorrectSchoolArabicText("تواصل مع مسؤولي التطوير اليوم", dictionary).text,
    "تواصل مع مسؤولي التطوير اليوم"
  );
});
