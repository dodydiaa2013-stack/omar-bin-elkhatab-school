import assert from "node:assert/strict";
import { getArabicSuggestions } from "./arabic-live-engine.mjs";

const cases = [
  { text: "تعلن المدرسه عن جدول الامتحانات", cursor: 13, expected: "المدرسه", replacement: "المدرسة" },
  { text: "يرجى الدخول الى الموقع", cursor: 19, expected: "الى", replacement: "إلى" },
  { text: "هاذا الجدول", cursor: 4, expected: "هاذا", replacement: "هذا" },
  { text: "قريبا سيتم النشر", cursor: 5, expected: "قريبا", replacement: "قريبًا" }
];
for (const item of cases) {
  const found = getArabicSuggestions(item.text, item.cursor);
  assert.ok(found.some(x => x.original === item.expected && x.replacements.includes(item.replacement)),
    "لم يظهر الاقتراح المتوقع للنص: " + item.text);
}

const grammar = getArabicSuggestions("قامت الإدارة بنشر الجداول، والطلاب يراجع الدروس");
assert.ok(grammar.some(x => x.id === "students-review-verb" && x.replacements[0].includes("الطلاب يراجعون الدروس")));

const agreement = getArabicSuggestions("هذه الجداول المعلن عنها متاح للطلاب");
assert.ok(agreement.some(x => x.id === "tables-available-feminine" && x.replacements[0].endsWith("متاحة")));

const plural = getArabicSuggestions("على الطلاب مراجعة الجداول قبل أن يتوجه إلى المدرسة");
assert.ok(plural.some(x => x.id === "students-go-plural" && x.replacements[0].includes("يتوجهوا")));

assert.deepEqual(getArabicSuggestions("اسم المدرسة صحيح", 5), []);
console.log("نجحت اختبارات محرك الاقتراحات العربي: " + cases.length + " إملائية + 3 سياقية + اختبار عدم الاقتراح.");
