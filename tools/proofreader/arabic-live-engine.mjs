// محرك اقتراحات عربي محلي تجريبي.
// لا يتصل بالإنترنت، ولا يغيّر النص بنفسه. يعيد اقتراحات ذات نطاقات نصية ليختار المستخدم منها.
const WORD_FIXES = new Map(Object.entries({
  "فى":["في"], "الى":["إلى"], "المدرسه":["المدرسة"], "مدرسه":["مدرسة"],
  "هاذا":["هذا"], "هذة":["هذه"], "هاذه":["هذه"], "هاؤلاء":["هؤلاء"], "هولاء":["هؤلاء"],
  "اللذي":["الذي"], "التى":["التي"], "لاكن":["لكن"], "مسوول":["مسؤول"],
  "انشالله":["إن شاء الله"], "انشاءالله":["إن شاء الله"],
  "الاول":["الأول"], "الاولى":["الأولى"], "الاولى":["الأولى"], "الثانى":["الثاني"],
  "الاخير":["الأخير"], "الادارة":["الإدارة"], "ادارة":["إدارة"], "اعلان":["إعلان"],
  "الاعلان":["الإعلان"],
  "الاخبار":["الأخبار"], "الانشطة":["الأنشطة"], "الان":["الآن"],
  "النتيجه":["النتيجة"], "نتيجه":["نتيجة"], "قريبا":["قريبًا"],
  "مسؤلين":["مسؤولين"], "مسئول":["مسؤول"],
  "ايضا":["أيضًا"], "اولا":["أولًا"], "ثانيا":["ثانيًا"],
  "مساءا":["مساءً"], "صباحا":["صباحًا"], "مدرسةه":["مدرسة"]
}));

// قواعد سياقية محدودة جدًا: لا نخمّن في الجمل الحرة.
const CONTEXT_RULES = [
  {
    id: "students-review-verb",
    pattern: /(?<![\p{L}\p{M}])((?:و|ف)?الطلاب)\s+(يُ?راجع)\s+(الدروس|الجدول|الجداول)(?![\p{L}\p{M}])/u,
    replacement: "$1 يراجعون $3",
    reason: "مطابقة الفعل مع الفاعل الجمع «الطلاب».",
    category: "مطابقة نحوية"
  },
  {
    id: "tables-available-feminine",
    pattern: /(?<![\p{L}\p{M}])(هذه\s+الجداول\s+المعلن\s+عنها)\s+(متاح)(?![\p{L}\p{M}])/u,
    replacement: "$1 متاحة",
    reason: "مطابقة الخبر مع «الجداول».",
    category: "مطابقة نحوية"
  },
  {
    id: "students-go-plural",
    pattern: /(?<![\p{L}\p{M}])على\s+الطلاب\s+مراجعة\s+(الجداول|الدروس)\s+قبل\s+أن\s+يتوجه\s+إلى\s+المدرسة(?![\p{L}\p{M}])/u,
    replacement: "على الطلاب مراجعة $1 قبل أن يتوجهوا إلى المدرسة",
    reason: "مطابقة الفعل مع «الطلاب» في الجملة.",
    category: "مطابقة نحوية"
  },
  {
    id: "students-feminine-verb",
    pattern: /(?<![\p{L}\p{M}])الطالبات\s+(يراجع)\s+(الدروس|الجدول|الجداول)(?![\p{L}\p{M}])/u,
    replacement: "الطالبات يراجعن $2",
    reason: "مطابقة الفعل مع الفاعل المؤنث الجمع «الطالبات».",
    category: "مطابقة نحوية"
  }
];

function isArabicWordChar_(char) {
  return !!char && /[\p{Script=Arabic}\p{M}]/u.test(char);
}

function wordRangeAt_(text, cursor) {
  let start = Math.max(0, Math.min(cursor, text.length));
  let end = start;
  while (start > 0 && isArabicWordChar_(text[start - 1])) start--;
  while (end < text.length && isArabicWordChar_(text[end])) end++;
  return start < end ? { start, end, word: text.slice(start, end) } : null;
}

/**
 * @param {string} text النص الجاري تحريره.
 * @param {number} [cursor=text.length] موضع المؤشر بوحدات UTF-16.
 * @returns {Array<{id:string,start:number,end:number,original:string,replacements:string[],reason:string,category:string,confidence:string}>}
 */
export function getArabicSuggestions(text, cursor = text.length) {
  if (typeof text !== "string" || !text.trim()) return [];
  const suggestions = [];
  const seen = new Set();

  const wordRange = wordRangeAt_(text, cursor);
  if (wordRange) {
    const replacements = WORD_FIXES.get(wordRange.word);
    if (replacements?.length) {
      const key = wordRange.start + ":" + wordRange.end;
      seen.add(key);
      suggestions.push({
        id: "word-" + wordRange.word, start: wordRange.start, end: wordRange.end,
        original: wordRange.word, replacements: [...new Set(replacements)],
        reason: "صيغة إملائية شائعة؛ راجع الاقتراح قبل استخدامه.",
        category: "إملاء", confidence: "مرتفع"
      });
    }
  }

  for (const rule of CONTEXT_RULES) {
    rule.pattern.lastIndex = 0;
    const match = rule.pattern.exec(text);
    if (!match) continue;
    const start = match.index;
    const end = start + match[0].length;
    const key = start + ":" + end;
    if (seen.has(key)) continue;
    suggestions.push({
      id: rule.id, start, end, original: match[0],
      replacements: [match[0].replace(rule.pattern, rule.replacement)],
      reason: rule.reason, category: rule.category, confidence: "مبدئي"
    });
    seen.add(key);
  }

  return suggestions.sort((a, b) => a.start - b.start);
}

export { WORD_FIXES, CONTEXT_RULES };
