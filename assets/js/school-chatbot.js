
(() => {
  'use strict';
  const launcher = document.getElementById('school-chatbot-launcher');
  const panel = document.getElementById('school-chatbot-panel');
  const closeButton = panel.querySelector('.scb-close');
  const clearButton = panel.querySelector('.scb-clear');
  const messages = document.getElementById('school-chatbot-messages');
  const form = document.getElementById('school-chatbot-form');
  const input = document.getElementById('school-chatbot-input');
  const micButton = document.getElementById('school-chatbot-mic');
  const autoVoiceButton = document.getElementById('school-chatbot-auto-voice');
  const voiceStatus = document.getElementById('school-chatbot-voice-status');
  if (!launcher || !panel || !messages || !form || !input) return;

  const HISTORY_KEY = 'schoolChatbotConversationV1';
  const LAST_RESULT_KEY = 'schoolChatbotLastResultV1';
  let conversation = [];
  let lastChatbotResult = null;
  try {
    const savedResult = JSON.parse(sessionStorage.getItem(LAST_RESULT_KEY) || 'null');
    if (savedResult && typeof savedResult === 'object') {
      lastChatbotResult = {
        tab: String(savedResult.tab || ''), label: String(savedResult.label || ''),
        serviceId: String(savedResult.serviceId || ''), scrollTarget: String(savedResult.scrollTarget || ''),
        services: Array.isArray(savedResult.services) ? savedResult.services : [],
        albums: Array.isArray(savedResult.albums) ? savedResult.albums : [],
        images: Array.isArray(savedResult.images) ? savedResult.images : [],
        videos: Array.isArray(savedResult.videos) ? savedResult.videos : [],
        items: Array.isArray(savedResult.items) ? savedResult.items : []
      };
    }
  } catch (_) { lastChatbotResult = null; }
  try {
    const saved = JSON.parse(sessionStorage.getItem(HISTORY_KEY) || '[]');
    if (Array.isArray(saved)) conversation = saved.filter(item =>
      item && (item.type === 'user' || item.type === 'bot') && typeof item.text === 'string'
    ).slice(-60);
  } catch (_) { conversation = []; }

  const normalize = value => String(value || '')
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u064B-\u065F\u0670\u0640]/g, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ؤ/g, 'و')
    .replace(/[ئىي]/g, 'ي')
    .replace(/ة/g, 'ه')
    // توحيد أشهر صيغ الكتابة العامية والأخطاء الشائعة دون تغيير نص السؤال المعروض.
    .replace(/ازاى|ازايى/g, 'ازاي')
    .replace(/عاوزة?|عايزه|عايزة/g, 'عايز')
    .replace(/امتحنات|امتحاناتى/g, 'امتحانات')
    .replace(/جداولات/g, 'جداول')
    .replace(/صورر+/g, 'صور')
    .replace(/فديوهات?|فيديوهات/g, 'فيديو')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const stopWords = new Set(['ما','ماذا','هل','من','في','عن','على','الى','إلى','هو','هي','هذا','هذه','ذلك','هناك','لي','مع','اريد','عايز','ممكن','لو','سمحت','فضلا','من فضلك','اين','فين','كيف','كم','ايه','ماهي','ماهو']);
  const wordSynonyms = {
    'نتيجه':['نتائج','درجات'], 'درجات':['نتيجة','نتائج'],
    'جدول':['جداول','امتحان'], 'جداول':['جدول','امتحانات'],
    'امتحان':['امتحانات','جدول'], 'امتحانات':['امتحان','جداول'],
    'صوره':['صور','صورة'], 'صور':['صورة'],
    'فيديو':['فيديوهات','مقطع'], 'فيديوهات':['فيديو','مقاطع'],
    'البوم':['البومات','صور'], 'البومات':['البوم','صور'],
    'فصل':['فصول','قائمة'], 'فصول':['فصل','قوائم']
  };
  const words = value => {
    const base = normalize(value).split(' ')
      .map(word => word.startsWith('ال') && word.length > 4 ? word.slice(2) : word)
      .filter(word => word.length > 1 && !stopWords.has(word));
    return [...new Set(base.flatMap(word => [word, ...(wordSynonyms[word] || [])]))];
  };

  function persistConversation() {
    try { sessionStorage.setItem(HISTORY_KEY, JSON.stringify(conversation.slice(-60))); } catch (_) {}
  }

  let activeSpeechButton = null;
  let autoSpeakReplies = false;
  const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  let recognition = null;
  let isListening = false;

  function setVoiceStatus(message) {
    if (voiceStatus) voiceStatus.textContent = message;
  }

  function stopListening() {
    if (recognition && isListening) {
      try { recognition.stop(); } catch (_) {}
    }
    isListening = false;
    if (micButton) {
      micButton.textContent = '🎙️ تحدث';
      micButton.setAttribute('aria-pressed', 'false');
    }
  }

  function startListening() {
    if (!SpeechRecognition) {
      setVoiceStatus('التحدث غير مدعوم في هذا المتصفح؛ يمكنك استخدام الكتابة.');
      return;
    }
    if (isListening) { stopListening(); setVoiceStatus('تم إيقاف الاستماع.'); return; }
    try {
      recognition = new SpeechRecognition();
      recognition.lang = 'ar-EG';
      recognition.interimResults = true;
      recognition.continuous = false;
      recognition.maxAlternatives = 1;
      let finalTranscript = '';
      recognition.onstart = () => {
        isListening = true;
        micButton.textContent = '⏹ إيقاف الاستماع';
        micButton.setAttribute('aria-pressed', 'true');
        setVoiceStatus('أنا أستمع إليك الآن...');
      };
      recognition.onresult = event => {
        let interim = '';
        for (let i = event.resultIndex; i < event.results.length; i++) {
          const transcript = event.results[i][0] && event.results[i][0].transcript || '';
          if (event.results[i].isFinal) finalTranscript += transcript;
          else interim += transcript;
        }
        if (interim) setVoiceStatus('سمعت: ' + interim);
        if (finalTranscript.trim()) {
          const spokenQuestion = finalTranscript.trim();
          input.value = spokenQuestion;
          setVoiceStatus('تم التعرف على سؤالك، جارٍ إرساله...');
          stopListening();
          submitQuestion(spokenQuestion);
        }
      };
      recognition.onerror = event => {
        stopListening();
        setVoiceStatus(event.error === 'not-allowed' ? 'لم تسمح باستخدام الميكروفون.' : 'تعذر التعرف على الصوت. حاول مرة أخرى أو اكتب سؤالك.');
      };
      recognition.onend = () => {
        isListening = false;
        if (micButton) { micButton.textContent = '🎙️ تحدث'; micButton.setAttribute('aria-pressed', 'false'); }
      };
      recognition.start();
    } catch (_) {
      stopListening();
      setVoiceStatus('تعذر تشغيل الميكروفون. تحقق من إذن المتصفح.');
    }
  }

  function speakReplyIfEnabled(record) {
    if (!autoSpeakReplies || !record || record.type !== 'bot' || !window.speechSynthesis || typeof window.SpeechSynthesisUtterance !== 'function') return;
    stopSpeech();
    const utterance = new window.SpeechSynthesisUtterance(String(record.text || ''));
    utterance.lang = 'ar-EG';
    utterance.rate = 0.95;
    const voice = window.speechSynthesis.getVoices().find(item => /^ar(?:-|$)/i.test(item.lang || ''));
    if (voice) utterance.voice = voice;
    window.speechSynthesis.speak(utterance);
  }

  function stopSpeech() {
    if (window.speechSynthesis) window.speechSynthesis.cancel();
    if (activeSpeechButton) {
      activeSpeechButton.textContent = '🔊 استمع للإجابة';
      activeSpeechButton.setAttribute('aria-pressed', 'false');
    }
    activeSpeechButton = null;
  }

  function appendSpeechControl(item, record) {
    if (record.type !== 'bot' || !window.speechSynthesis || typeof window.SpeechSynthesisUtterance !== 'function') return;
    const wrapper = document.createElement('div');
    wrapper.className = 'scb-speech';
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = '🔊 استمع للإجابة';
    button.setAttribute('aria-pressed', 'false');
    button.addEventListener('click', () => {
      if (activeSpeechButton === button) {
        stopSpeech();
        return;
      }
      stopSpeech();
      const utterance = new window.SpeechSynthesisUtterance(String(record.text || ''));
      utterance.lang = 'ar-EG';
      utterance.rate = 0.95;
      utterance.pitch = 1;
      const arabicVoice = window.speechSynthesis.getVoices().find(voice => /^ar(?:-|$)/i.test(voice.lang || ''));
      if (arabicVoice) utterance.voice = arabicVoice;
      activeSpeechButton = button;
      button.textContent = 'إيقاف القراءة';
      button.setAttribute('aria-pressed', 'true');
      const reset = () => {
        if (activeSpeechButton !== button) return;
        button.textContent = '🔊 استمع للإجابة';
        button.setAttribute('aria-pressed', 'false');
        activeSpeechButton = null;
      };
      utterance.onend = reset;
      utterance.onerror = reset;
      window.speechSynthesis.speak(utterance);
    });
    wrapper.appendChild(button);
    item.appendChild(wrapper);
  }

  function appendFeedback(item, record) {
    if (record.type !== 'bot') return;
    const feedback = document.createElement('div');
    feedback.className = 'scb-feedback';
    const label = document.createElement('span');
    label.textContent = record.feedback ? 'شكرًا لتقييمك' : 'هل كانت الإجابة مفيدة؟';
    feedback.appendChild(label);
    [['yes','مفيدة'],['no','غير مفيدة']].forEach(([value, caption]) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = caption;
      button.setAttribute('aria-pressed', String(record.feedback === value));
      button.disabled = Boolean(record.feedback);
      button.addEventListener('click', () => {
        record.feedback = value;
        label.textContent = 'شكرًا لتقييمك';
        feedback.querySelectorAll('button').forEach(control => {
          control.disabled = true;
          control.setAttribute('aria-pressed', String(control === button));
        });
        persistConversation();
      });
      feedback.appendChild(button);
    });
    item.appendChild(feedback);
  }

  function renderRecord(record) {
    const item = document.createElement('div');
    item.className = 'scb-msg ' + (record.type === 'user' ? 'scb-user' : 'scb-bot');
    item.dataset.chatMessage = 'true';
    const body = document.createElement('div');
    body.textContent = record.text;
    item.appendChild(body);
    if (record.sourceLabel || record.confidence) {
      const evidence = document.createElement('div');
      evidence.className = 'scb-evidence';
      const source = document.createElement('span');
      source.textContent = 'المصدر: ' + (record.sourceLabel || 'غير محدد');
      const level = document.createElement('span');
      level.textContent = 'مستوى الاستناد: ' + (record.confidence || 'غير متاح');
      evidence.append(source, level);
      const note = document.createElement('span');
      note.className = 'scb-evidence-note';
      note.textContent = 'مستوى الاستناد يوضح مدى ارتباط الرد بمصدر متاح، ولا يمثل ضمانًا مطلقًا لصحة كل معلومة.';
      evidence.appendChild(note);
      item.appendChild(evidence);
    }
    appendSpeechControl(item, record);
    appendFeedback(item, record);
    messages.appendChild(item);
    return item;
  }

  function addMessage(text, type, evidence) {
    const record = { text: String(text), type: type === 'user' ? 'user' : 'bot' };
    if (record.type === 'bot' && evidence) {
      record.sourceLabel = evidence.sourceLabel || '';
      record.confidence = evidence.confidence || '';
    }
    conversation.push(record);
    renderRecord(record);
    speakReplyIfEnabled(record);
    persistConversation();
    messages.scrollTop = messages.scrollHeight;
  }

  function restoreConversation() {
    conversation.forEach(renderRecord);
    if (conversation.length) messages.scrollTop = messages.scrollHeight;
  }

  function clearConversation() {
    stopSpeech();
    conversation = [];
    lastChatbotResult = null;
    messages.querySelectorAll('[data-chat-message="true"]').forEach(item => item.remove());
    try { sessionStorage.removeItem(HISTORY_KEY); sessionStorage.removeItem(LAST_RESULT_KEY); } catch (_) {}
    input.value = '';
    input.focus();
  }

  // يبني قاعدة معرفة من محتوى الموقع العام كله، وليس من القسم المفتوح فقط.
  // يظل محتوى الأقسام المخفية متاحًا للبحث، مع استبعاد أدوات الإدارة والنماذج الخاصة.
  let pageKnowledgeCache = null;
  let pageKnowledgeRefreshTimer = null;

  function isPublicKnowledgeElement(element) {
    if (!element || element.closest(
      '#school-chatbot, #devControlBar, #adminModal, [id*="admin" i], [class*="admin" i], script, style, noscript'
    )) return false;

    const tab = element.closest('.tab-content');
    let current = element;
    while (current && current !== tab) {
      if (current.hidden || current.hasAttribute('inert') ||
          current.getAttribute('aria-hidden') === 'true' ||
          current.classList.contains('hidden')) return false;
      current = current.parentElement;
    }
    if (!tab && (element.closest('[hidden], [inert], [aria-hidden="true"]'))) return false;
    return true;
  }

  function collectPageText(forceRefresh) {
    if (pageKnowledgeCache && !forceRefresh) return pageKnowledgeCache;
    const root = document.getElementById('main-content');
    if (!root) return [];

    const selector = 'h1,h2,h3,h4,h5,h6,p,li,a,button,strong,span,td,th,dt,dd,summary,figcaption,label,blockquote,[data-search-text],[data-search-title]';
    const candidates = [
      ...Array.from(root.querySelectorAll(selector)),
      ...Array.from(document.querySelectorAll('header h1,header p,footer h1,footer h2,footer h3,footer p,footer a'))
    ].filter(isPublicKnowledgeElement);

    const results = [];
    const seen = new Set();
    for (const element of candidates) {
      const text = String(element.innerText || element.textContent || '').replace(/\s+/g, ' ').trim();
      if (text.length < 4 || text.length > 1200) continue;
      const tabElement = element.closest('.tab-content');
      const tab = tabElement?.id?.replace(/^content-/, '') || '';
      const section = element.closest('section,article,[data-section]');
      const headingElement = section?.querySelector('h2,h3,h4,h5') ||
        (tabElement ? tabElement.querySelector('h1,h2,h3,h4') : null);
      const heading = String(headingElement?.innerText || headingElement?.textContent || '').replace(/\s+/g, ' ').trim();
      const key = normalize(text) + '|' + tab;
      if (seen.has(key)) continue;
      seen.add(key);
      results.push({ text, heading, tab, targetId: element.id || '', kind: 'نص' });
    }
    // فهرسة الوسائط المنشورة اعتمادًا على النصوص الوصفية المتاحة فقط، دون ادعاء فهم محتواها بصريًا.
    root.querySelectorAll('img,video,audio,iframe,svg[aria-label],[role="img"][aria-label],canvas[data-search-text]').forEach(element => {
      if (!isPublicKnowledgeElement(element)) return;
      const figure = element.closest('figure');
      const caption = figure?.querySelector('figcaption')?.textContent || '';
      const text = [element.getAttribute('alt'), element.getAttribute('title'), element.getAttribute('aria-label'),
        element.getAttribute('data-search-text'), element.getAttribute('data-search-title'),
        element.getAttribute('data-search-keywords'), element.getAttribute('data-caption'), caption].filter(Boolean).join(' ').trim();
      if (text.length < 2) return;
      const tabElement = element.closest('.tab-content');
      const tab = tabElement?.id?.replace(/^content-/, '') || '';
      const headingElement = element.closest('section,article,[data-section]')?.querySelector('h2,h3,h4,h5') ||
        (tabElement ? tabElement.querySelector('h1,h2,h3,h4') : null);
      const heading = String(headingElement?.innerText || headingElement?.textContent || '').replace(/\s+/g, ' ').trim();
      const key = normalize(text) + '|' + tab;
      if (seen.has(key)) return;
      seen.add(key);
      results.push({ text, heading, tab, targetId: element.id || '', kind: element.matches('img') ? 'صورة' : 'وسائط' });
    });
    // اكتشاف المحتوى المنشور القادم من مصادر البيانات، حتى إن لم يُرسم كبطاقات داخل الصفحة.
    if (typeof photoAlbumsCache !== 'undefined' && Array.isArray(photoAlbumsCache)) {
      photoAlbumsCache.forEach(album => {
        if (!album || !album.title) return;
        results.push({text:String(album.title)+' '+String(album.description||''),heading:'معرض الصور والأنشطة — ألبوم',tab:'alerts'});
      });
    }
    const publicServices=window.__schoolChatbotPublicServices;
    if(publicServices&&publicServices.loaded===true&&Array.isArray(publicServices.items)){
      publicServices.items.forEach(service=>{
        if(!service||!service.title)return;
        results.push({text:String(service.title)+' '+String(service.description||''),heading:'الروابط والخدمات الإلكترونية',tab:'important-services',serviceId:String(service.id||''),kind:'خدمة'});
      });
    }
    const publicNotifications=window.__schoolChatbotPublicNotifications;
    if(Array.isArray(publicNotifications)){
      publicNotifications.forEach(note=>{
        if(!note||!note.title)return;
        results.push({text:String(note.title)+' '+String(note.message||''),heading:'إشعارات الموقع',tab:note.tab||'home'});
      });
    }
    // عناصر القائمة الجديدة مصدر إضافي لاكتشاف أسماء الأقسام وطرق الوصول إليها.
    document.querySelectorAll('#site-menu-sections [data-site-tab]').forEach(link=>{
      const label=String(link.textContent||'').replace(/\\s+/g,' ').trim();
      if(label)results.push({text:label,heading:'قائمة أقسام الموقع',tab:String(link.dataset.siteTab||'home')});
    });
    pageKnowledgeCache = results;
    return results;
  }

  // خريطة الأقسام تُبنى من تبويبات الصفحة نفسها، ولا تعتمد على قائمة أسماء ثابتة.
  // نستخدم أسماء التبويبات وعناوينها ووصفها العام، مع تطبيق مرشح المحتوى المنشور نفسه.
  function getPublicTabCatalog() {
    return Array.from(document.querySelectorAll('.tab-content[id^="content-"]')).map(tabElement => {
      const tab = String(tabElement.id || '').replace(/^content-/, '');
      if (!tab) return null;
      const nav = document.getElementById('tab-' + tab);
      const publicHeadings = Array.from(tabElement.querySelectorAll('h1,h2,h3,h4,h5,h6'))
        .filter(isPublicKnowledgeElement)
        .map(element => String(element.innerText || element.textContent || '').replace(/\s+/g, ' ').trim())
        .filter(Boolean);
      const publicParagraphs = Array.from(tabElement.querySelectorAll('p'))
        .filter(isPublicKnowledgeElement)
        .map(element => String(element.innerText || element.textContent || '').replace(/\s+/g, ' ').trim())
        .filter(text => text.length >= 12);
      const heading = publicHeadings[0] || '';
      const navLabel = String(nav?.innerText || nav?.textContent || '').replace(/\s+/g, ' ').trim();
      const label = navLabel || heading || tab.replace(/-/g, ' ');
      return {
        tab,
        label,
        heading,
        summary: publicParagraphs[0] || '',
        searchText: normalize([tab, label, ...publicHeadings, ...publicParagraphs.slice(0, 3)].join(' '))
      };
    }).filter(Boolean);
  }

  // أي تحديث في الأقسام العامة يبطل نسخة المعرفة السابقة؛ تُقرأ البيانات الجديدة عند السؤال التالي.
  const knowledgeRoot = document.getElementById('main-content');
  if (typeof MutationObserver === 'function') {
    const invalidateKnowledge = () => {
      pageKnowledgeCache = null;
      if (pageKnowledgeRefreshTimer) window.clearTimeout(pageKnowledgeRefreshTimer);
      pageKnowledgeRefreshTimer = window.setTimeout(() => {
        pageKnowledgeRefreshTimer = null;
        collectPageText(true);
      }, 250);
    };
    [knowledgeRoot,document.getElementById('site-menu-sections'),document.getElementById('siteNotificationsList')]
      .filter(Boolean)
      .forEach(root=>new MutationObserver(invalidateKnowledge).observe(root,{childList:true,subtree:true,characterData:true,
        attributes:true,attributeFilter:['alt','title','aria-label','data-search-text','data-search-title','data-search-keywords','data-caption']}));
  }
  ['school:albums-updated','school:services-updated','school:notifications-updated','school:content-updated'].forEach(name =>
    window.addEventListener(name, () => { pageKnowledgeCache = null; })
  );

  // أجب عن الأسئلة التي لها مصدر محدد قبل البحث النصي العام؛ لا تستبدل المطلوب بنبذة عشوائية.
  function answerSpecificSiteQuestion(question) {
    const q = normalize(question);
    if (/^(افتح|افتحلي|اذهب|روح|وديني|انتقل|اعرض القسم)/.test(q)) return null;

    const asksPrincipalMessage = /(كلمه).*(مدير|مدرسه)|((مدير|مدرسه).*(كلمه))/.test(q);
    if (asksPrincipalMessage) {
      const messageElement = document.querySelector('.principal-message-text[data-page-edit-id="principal-message"]') ||
        document.querySelector('[data-page-edit-id="principal-message"]');
      const message = String(messageElement?.innerText || messageElement?.textContent || '').replace(/\s+/g, ' ').trim();
      const nameElement = document.querySelector('[data-page-edit-id="principal-name"]');
      const name = String(nameElement?.innerText || nameElement?.textContent || '').trim();
      if (!message) {
        return { text: 'لم أتمكن من العثور على نص كلمة مدير المدرسة في المحتوى المحمّل حاليًا بالموقع.', tab: 'home', label: 'كلمة مدير المدرسة', sourceLabel: 'قسم كلمة مدير المدرسة', confidence: 'غير متاح' };
      }
      return { text: 'كلمة مدير المدرسة' + (name ? ' ' + name : '') + ':\n' + message, tab: 'home', label: 'كلمة مدير المدرسة', sourceLabel: 'النص المنشور لكلمة مدير المدرسة', confidence: 'مرتفع' };
    }

    const asksContact = /(تواصل|التواصل|اتصل|رابط.*(مدرسه|تواصل)|(مدرسه|تواصل).*(رابط|وسيله))/.test(q);
    if (asksContact) {
      const section = document.getElementById('home-contact');
      const form = section?.querySelector('form');
      const directLinks = section ? Array.from(section.querySelectorAll('a[href^="tel:"],a[href^="mailto:"]')) : [];
      if (directLinks.length) {
        const links = directLinks.map(link => (link.innerText || link.textContent || link.href).trim()).filter(Boolean);
        return { text: 'وسائل التواصل المنشورة: ' + links.join('، '), tab: 'home', label: 'التواصل مع المدرسة', sourceLabel: 'روابط التواصل المنشورة', confidence: 'مرتفع' };
      }
      if (form) {
        return { text: 'نعم، يوجد قسم «تواصل معنا» في أسفل الصفحة الرئيسية، ويحتوي على نموذج لإرسال استفسارك إلى المدرسة. لا يظهر في الموقع رابط هاتف أو بريد مباشر منشور؛ استخدم نموذج التواصل الموجود بالقسم.', tab: 'home', label: 'التواصل مع المدرسة', sourceLabel: 'نموذج التواصل بالصفحة الرئيسية', confidence: 'مرتفع', scrollTarget: 'home-contact' };
      }
      return { text: 'لم أجد وسيلة تواصل مباشرة أو نموذج تواصل ظاهرًا في المحتوى الحالي للموقع.', tab: 'home', label: 'التواصل مع المدرسة', sourceLabel: 'محتوى الصفحة الرئيسية', confidence: 'غير متاح' };
    }
    return null;
  }

  function answerLiveQuestion(question) {
    const q = normalize(question);

    // الإشعارات المنشورة مصدر حي مستقل عن نصوص الصفحة الثابتة.
    if (/(اشعار|اشعارات|تنبيه|تنبيهات|اعلان|اعلانات|مستجدات|الجديد|اخر الاخبار|اخبار|ايه الجديد|جديد الموقع)/.test(q)) {
      const notes=Array.isArray(window.__schoolChatbotPublicNotifications)?window.__schoolChatbotPublicNotifications:[];
      if(window.__schoolChatbotNotificationsLoadState!=='loaded'||!Array.isArray(window.__schoolChatbotPublicNotifications)){
        return {text:'تعذر التأكد من حالة الإشعارات المنشورة الآن؛ لم يصل تأكيد حديث من مصدر الإشعارات. حاول مرة أخرى بعد قليل.',tab:'home',label:'إشعارات الموقع',sourceLabel:'مصدر إشعارات الموقع',confidence:'غير متاح'};
      }
      if(!notes.length)return {text:'لا توجد إشعارات منشورة حاليًا وفق آخر قراءة ناجحة من مصدر الإشعارات.',tab:'home',label:'إشعارات الموقع',sourceLabel:'مصدر إشعارات الموقع',confidence:'مرتفع'};
      const latest=notes.slice(0,5);
      const details=latest.map((note,index)=>{
        const date=note.createdAt?new Date(note.createdAt):null;
        const dateText=date&&!Number.isNaN(date.getTime())?' — '+new Intl.DateTimeFormat('ar-EG',{dateStyle:'short'}).format(date):'';
        return (index+1)+'. '+note.title+(note.message?'\n'+note.message:'')+dateText;
      });
      const tab=latest.find(note=>note.tab)?.tab||'home';
      return {text:'أحدث إشعارات المدرسة المنشورة:\n'+details.join('\n\n'),tab,label:'الإشعارات',sourceLabel:'الإشعارات المنشورة مباشرة من الخادم',confidence:'مرتفع'};
    }

    // أسئلة النماذج تُجاب من قائمة الخدمات المنشورة التي جرى تحديثها من الخادم قبل الإجابة.
    if (/نماذج/.test(q) && /(ما|ايه|اي|الموجود|المتاح|عندكم|فيه|فيها|قائمه|عدد)/.test(q)) {
      const serviceSnapshot = window.__schoolChatbotPublicServices;
      if (!serviceSnapshot || serviceSnapshot.loaded !== true) {
        return { text: 'تعذر تحميل قائمة النماذج الإلكترونية من الخادم الآن، لذلك لا أستطيع تأكيد النماذج المتاحة. حاول مرة أخرى بعد قليل.', tab: 'important-services', label: 'النماذج الإلكترونية', sourceLabel: 'الخدمات المنشورة', confidence: 'غير متاح' };
      }
      const forms = serviceSnapshot.items.filter(item => item && item.category === 'forms' && item.title);
      if (!forms.length) {
        return { text: 'راجعت تبويب «نماذج إلكترونية» في الخدمات المنشورة، ولا توجد نماذج ظاهرة للزوار حاليًا.', tab: 'important-services', label: 'النماذج الإلكترونية', sourceLabel: 'قائمة النماذج المنشورة', confidence: 'مرتفع' };
      }
      const details = forms.map((item, index) => {
        const description = item.description ? ' — ' + item.description : '';
        const link = item.url || item.embedUrl;
        return (index + 1) + '. ' + item.title + description + (link ? '\nالرابط: ' + link : '');
      });
      return { text: 'النماذج الإلكترونية المنشورة حاليًا (' + forms.length + '):\n' + details.join('\n\n'), tab: 'important-services', label: 'النماذج الإلكترونية', sourceLabel: 'قائمة النماذج المنشورة', confidence: 'مرتفع' };
    }

    const address = document.querySelector('[data-page-edit-id="footer-school-address"]')?.innerText?.trim();
    const hours = document.querySelector('[data-page-edit-id="footer-working-hours"]')?.innerText?.trim();
    const readPageText = id => document.querySelector('[data-page-edit-id="' + id + '"]')?.innerText?.trim();
    const principal = readPageText('principal-name') || readPageText('footer-manager')?.replace(/^مدير المدرسة:\s*/, '');
    const vision = readPageText('home-vision-text');
    const mission = readPageText('home-mission-text');
    const principalMessage = readPageText('principal-message');
    const principalSignature = readPageText('principal-signature') || 'مدير المدرسة';
    if (/(اوائل|الاوائل|متفوقين|المتفوقين|الطلاب الاوائل)/.test(q)) {
      return { text: 'قسم أوائل المدرسة موجود داخل صفحة Apps Script مستقلة. الصفحة المضمّنة لا تسمح للمساعد بقراءة بياناتها مباشرة، لذلك لن أخمّن أسماء الطلاب أو أرقامهم. يلزم توفير واجهة قراءة عامة وآمنة من Apps Script حتى أستطيع جلب الأوائل الحاليين وعرضهم عند كل سؤال.', tab: 'leaders', label: 'أوائل المدرسة', sourceLabel: 'مصدر أوائل المدرسة المضمّن', confidence: 'غير متاح' };
    }
    if (/(رؤيه|رؤية|رويه|رساله|رسالة)/.test(q)) {
      // normalize() يحوّل ؤ إلى و وة إلى ه؛ لذلك تظهر «الرؤية» بصيغة «الرويه» بعد التطبيع.
      const asksVision = /(رؤيه|رؤية|رويه)/.test(q);
      const asksMission = /(رساله|رسالة)/.test(q);
      if (asksVision && asksMission) {
        return { text: 'رؤية المدرسة: ' + (vision || 'غير متاحة حاليًا في الموقع.') + '\\n\\nرسالة المدرسة: ' + (mission || 'غير متاحة حاليًا في الموقع.'), tab: 'home', label: 'رؤية ورسالة المدرسة' };
      }
      if (asksVision) return { text: vision ? 'رؤية المدرسة: ' + vision : 'رؤية المدرسة غير ظاهرة حاليًا في الموقع.', tab: 'home', label: 'رؤية ورسالة المدرسة' };
      return { text: mission ? 'رسالة المدرسة: ' + mission : 'رسالة المدرسة غير ظاهرة حاليًا في الموقع.', tab: 'home', label: 'رؤية ورسالة المدرسة' };
    }
    if (/(كلمه|كلمة).*(مدير|المدرسه)|((مدير|المدرسه).*(كلمه|كلمة))/.test(q)) {
      return { text: principalMessage ? 'كلمة مدير المدرسة ' + (principal || '') + ':\n' + principalMessage + '\\n\\n' + principalSignature + (principal ? ': ' + principal : '') : 'كلمة مدير المدرسة غير ظاهرة حاليًا في الموقع.', tab: 'home', label: 'كلمة مدير المدرسة' };
    }
    const developmentTitle = readPageText('support-responsibles-title') || 'مسؤولو التطوير:';
    const developmentNames = ['support-diaa-name', 'support-mona-name']
      .map(readPageText).filter(Boolean).map(name => name.replace(/^•\s*/, ''));
    const educationSpecialist = readPageText('auto-0076d0d6b1099a60');
    const educationSpecialistRole = readPageText('auto-ff76cf43f921a517');

    if (/(مدير المدرسه|مين المدير|من المدير|مديركم)/.test(q)) {
      return { text: principal ? 'مدير المدرسة هو ' + principal + '.' : 'اسم مدير المدرسة غير ظاهر حاليًا في بيانات الموقع.', tab: 'home', label: 'إدارة المدرسة' };
    }
    if (/(مسوول|مسول|القائمين).*(تطوير|تكنولوجي)|((تطوير|تكنولوجي).*(مسوول|مسول|القائمين))/.test(q)) {
      return { text: developmentNames.length ? developmentTitle + ' ' + developmentNames.join('، ') + '.' : 'أسماء مسؤولي التطوير غير ظاهرة حاليًا في بيانات الموقع.' };
    }
    if (/(اخصائي|أخصائي|متخصص).*(تكنولوجيا التعليم|تكنولوجيا)|((تكنولوجيا التعليم|تكنولوجيا).*(اخصائي|أخصائي|متخصص))/.test(q)) {
      return { text: educationSpecialist ? (educationSpecialistRole ? educationSpecialistRole + ': ' : '') + educationSpecialist + '.' : 'بيانات أخصائي تكنولوجيا التعليم غير ظاهرة حاليًا في الموقع.', tab: 'home', label: 'التطوير التكنولوجي' };
    }

    if (/(عنوان المدرسه|مكان المدرسه|فين المدرسه|موقع المدرسه|عنوانكم)/.test(q)) {
      return { text: address ? 'عنوان المدرسة: ' + address : 'عنوان المدرسة غير ظاهر حاليًا في الصفحة.', tab: 'home', label: 'معلومات المدرسة' };
    }
    if (/(مواعيد العمل|مواعيد المدرسه|المدرسه بتفتح|ساعات العمل|ميعاد العمل)/.test(q)) {
      return { text: hours ? 'مواعيد العمل: ' + hours : 'مواعيد العمل غير ظاهرة حاليًا في الصفحة.', tab: 'home', label: 'معلومات المدرسة' };
    }

    const firstExam = document.getElementById('exam-first-grade-images');
    const secondExam = document.getElementById('exam-second-grade-images');
    const countImages = box => box ? Array.from(box.querySelectorAll('img')).filter(img => img.getAttribute('src') && !img.hidden).length : 0;
    const firstExamCount = countImages(firstExam);
    const secondExamCount = countImages(secondExam);
    const examQuestion = /(جدول|جداول|امتحان|امتحانات)/.test(q);
    if (examQuestion) {
      const statusQuestion = /(نزل|اتنشر|اتنش|موجود|ظهر|متاح|جاهز|حاله)/.test(q);
      const countQuestion = /(عدد|كام|كم|صور|صوره)/.test(q);
      if (statusQuestion) {
        const asksFirstGrade = /(الصف الاول|اولى ثانوي|الاول الثانوي)/.test(q);
        const asksSecondGrade = /(الصف الثاني|تانيه ثانوي|الثاني الثانوي)/.test(q);
        if (asksFirstGrade || asksSecondGrade) {
          const gradeLabel = asksSecondGrade ? 'الصف الثاني الثانوي' : 'الصف الأول الثانوي';
          const count = asksSecondGrade ? secondExamCount : firstExamCount;
          return { text: count ? 'نعم، توجد صورة جدول منشورة حاليًا لـ' + gradeLabel + ' في قسم جداول الامتحانات.' : 'لا تظهر لديّ صورة جدول محمّلة حاليًا لـ' + gradeLabel + '. هذا لا يثبت عدم نشره؛ قد يحتاج القسم إلى تحديث أو تحميل.', tab: 'exam-schedules', label: 'جداول الامتحانات' };
        }
        if (firstExamCount || secondExamCount) {
          const published = [];
          if (firstExamCount) published.push('الصف الأول الثانوي');
          if (secondExamCount) published.push('الصف الثاني الثانوي');
          return { text: 'تظهر حاليًا صورة جدول منشورة في قسم الامتحانات للصف: ' + published.join('، ') + '. هذه هي حالة الصور المعروضة حاليًا على الصفحة.', tab: 'exam-schedules', label: 'جداول الامتحانات' };
        }
        return { text: 'قسم جداول الامتحانات موجود على الموقع للصف الأول والثاني الثانوي، لكن لا تظهر لديّ صورة جدول محمّلة حاليًا. لذلك لا أستطيع الجزم بأن الجداول لم تُنشر؛ افتح القسم وتأكد من تحميل محتواه.', tab: 'exam-schedules', label: 'جداول الامتحانات' };
      }
      if (countQuestion) {
        if (!firstExam && !secondExam) return { text: 'تعذر قراءة قسم جداول الامتحانات حاليًا. افتح القسم أولًا ثم اسألني عن عدد الصور المعروضة.', tab: 'exam-schedules', label: 'جداول الامتحانات' };
        return { text: 'عدد صور الجداول المعروضة حاليًا: الصف الأول الثانوي ' + firstExamCount + '، والصف الثاني الثانوي ' + secondExamCount + '. الإجمالي ' + (firstExamCount + secondExamCount) + ' صورة.', tab: 'exam-schedules', label: 'جداول الامتحانات' };
      }
      return { text: 'قسم جداول الامتحانات يضم جدول الصف الأول الثانوي وجدول الصف الثاني الثانوي. يمكنك فتح القسم لمشاهدة الصور المنشورة.', tab: 'exam-schedules', label: 'جداول الامتحانات' };
    }

    if (/(عدد|كام|كم)/.test(q) && /(قوائم|كشوف|فصول)/.test(q)) {
      const firstGrid = document.getElementById('schedulesGrid');
      const secondGrid = document.getElementById('secondGradeSchedulesGrid');
      if (!firstGrid && !secondGrid) return { text: 'تعذر قراءة قوائم الفصول حاليًا. افتح قسم قوائم الفصول ثم اسألني عن العدد المعروض.', tab: 'schedules', label: 'قوائم الفصول' };
      const countUploadedLists = grid => grid ? Array.from(grid.children).filter(card => card.querySelector('img[src]')).length : 0;
      const firstCount = countUploadedLists(firstGrid);
      const secondCount = countUploadedLists(secondGrid);
      if (!firstCount && !secondCount) return { text: 'لم تُحمّل بطاقات قوائم الفصول في الصفحة بعد؛ لا أستطيع تأكيد العدد. افتح قسم قوائم الفصول وحدّث القوائم ثم أعد السؤال.', tab: 'schedules', label: 'قوائم الفصول' };
      return { text: 'عدد قوائم الفصول المعروضة حاليًا: الصف الأول الثانوي ' + firstCount + ' قائمة، والصف الثاني الثانوي ' + secondCount + ' قائمة. الإجمالي ' + (firstCount + secondCount) + ' قائمة.', tab: 'schedules', label: 'قوائم الفصول' };
    }

    if (/(عدد|كام|كم)/.test(q) && /(صور|صوره|البومات|البوم|معرض)/.test(q)) {
      const albums = document.getElementById('photoAlbumsGrid');
      const gallery = document.getElementById('tabletGallery');
      const albumCount = albums ? albums.querySelectorAll(':scope > article').length : 0;
      const galleryCount = gallery ? gallery.children.length : 0;
      if (!albumCount && !galleryCount) return { text: 'لم تُحمّل عناصر المعرض في الصفحة بعد؛ افتح معرض الصور والأنشطة أولًا ثم أعد السؤال.', tab: 'alerts', label: 'معرض الصور والأنشطة' };
      return { text: 'المعروض حاليًا: ' + albumCount + ' ألبومًا في معرض الصور والأنشطة، و' + galleryCount + ' عنصرًا في معرض صور التابلت. هذا عدّ للمحتوى المحمّل حاليًا فقط.', tab: 'alerts', label: 'معرض الصور والأنشطة' };
    }
    return null;
  }

  async function answerMediaQuestion(question) {
    const q = normalize(question);
    const asksMedia = /(البوم|البومات|صور|صوره|فيديو|فيديوهات|مقاطع|معرض|انشطه)/.test(q);
    if (!asksMedia) return null;

    const asksVideo = /(فيديو|فيديوهات|مقطع|مقاطع)/.test(q);
    const asksCount = /(عدد|كام|كم|احصاء|احصائيه)/.test(q);
    const asksAlbum = /(البوم|البومات|معرض)/.test(q);
    const asksImage = /(صور|صوره)/.test(q);

    let albums;
    try {
      albums = await fetchPhotoAlbumsSnapshot();
      photoAlbumsCache = Array.isArray(albums) ? albums : [];
      photoAlbumsLoadedOnce = true;
      window.dispatchEvent(new CustomEvent('school:albums-updated'));
    } catch (error) {
      return { text: 'تعذر الاتصال ببيانات معرض الصور والفيديوهات الآن. حاول مرة أخرى بعد قليل.', tab: 'alerts', label: 'معرض الصور والأنشطة', sourceLabel: 'بيانات ألبومات معرض المدرسة', confidence: 'غير متاح' };
    }

    const getImages = album => album._contentsLoaded && Array.isArray(album.images)
      ? album.images.length
      : Math.max(0, Number(album.imageCount) || 0);
    const getVideos = album => album._contentsLoaded && Array.isArray(album.media)
      ? album.media.filter(item => item && item.type === 'video')
      : (Array.isArray(album.videos) ? album.videos : []);
    const getVideoCount = album => album._contentsLoaded
      ? getVideos(album).length
      : Math.max(0, Number(album.videoCount) || 0);
    const imageTotal = albums.reduce((sum, album) => sum + getImages(album), 0);
    const videoTotal = albums.reduce((sum, album) => sum + getVideoCount(album), 0);

    if (asksCount) {
      if (asksVideo && !asksImage) {
        return { text: 'إجمالي الفيديوهات المسجلة في ألبومات معرض المدرسة: ' + videoTotal + ' فيديو، موزعة على ' + albums.filter(a => getVideoCount(a)).length + ' ألبوم.\\nتم جلب الأعداد من بيانات الألبومات، وليس من البطاقات الظاهرة فقط.', tab: 'alerts', label: 'معرض الصور والفيديوهات', sourceLabel: 'بيانات الألبومات المنشورة مباشرة', confidence: 'مرتفع' };
      }
      if (asksImage && !asksVideo) {
        return { text: 'إجمالي الصور المسجلة في ألبومات معرض المدرسة: ' + imageTotal + ' صورة، موزعة على ' + albums.filter(a => getImages(a)).length + ' ألبوم.\\nلا يشمل هذا العدد معرض صور التابلت المنفصل.', tab: 'alerts', label: 'معرض الصور والأنشطة', sourceLabel: 'بيانات الألبومات المنشورة مباشرة', confidence: 'مرتفع' };
      }
      return { text: 'ملخص معرض الألبومات: ' + albums.length + ' ألبومًا، و' + imageTotal + ' صورة، و' + videoTotal + ' فيديو. الأعداد مأخوذة من بيانات الألبومات المحفوظة.', tab: 'alerts', label: 'معرض الصور والأنشطة', sourceLabel: 'بيانات الألبومات المنشورة مباشرة', confidence: 'مرتفع' };
    }

    if (asksVideo) {
      const videos = [];
      albums.forEach(album => getVideos(album).forEach((video, index) => {
        const id = String(video && (video.driveFileId || video.id || video.fileId) || '');
        if (!/^[A-Za-z0-9_-]{10,200}$/.test(id)) return;
        videos.push({
          id,
          name: String(video.name || ('فيديو ' + (index + 1))),
          albumTitle: String(album.title || 'ألبوم بدون عنوان')
        });
      }));
      if (!videos.length) return {
        text: videoTotal
          ? 'توجد ' + videoTotal + ' فيديوهات مسجلة في ألبومات المعرض، لكن أسماء الملفات لا تُحمّل إلا عند فتح الألبوم لتقليل وقت تحميل المعرض. افتح الألبوم المطلوب من قسم معرض الصور والأنشطة.'
          : 'لا توجد فيديوهات مسجلة حاليًا في بيانات ألبومات المعرض.',
        tab: 'alerts',
        label: 'معرض الصور والأنشطة',
        sourceLabel: 'بيانات الألبومات المنشورة مباشرة',
        confidence: videoTotal ? 'متوسط' : 'مرتفع'
      };
      const genericVideoTerms = new Set(['فيديو','فيديوهات','مقطع','مقاطع','هات','اعرض','عرض','شغل','شاهد','عايز','عاوزه','عاوز','من','في','عن','على','بالموقع','الموقع','المدرسه','مدرسه','موجود','موجوده','الموجود','الموجوده','المتاح','المتاحه','كل','جميع','لي']);
      const terms = [...new Set(words(question).filter(word => !genericVideoTerms.has(word)))];
      const ranked = videos.map(video => {
        const haystack = normalize(video.name + ' ' + video.albumTitle);
        const score = terms.reduce((sum, term) => sum + (haystack.includes(term) ? (term.length > 3 ? 3 : 1) : 0), 0);
        return { ...video, score };
      }).sort((a,b) => b.score-a.score);
      if (terms.length && !ranked.some(item => item.score > 0)) {
        return { text: 'لم أجد فيديو يطابق الاسم أو الوصف الذي كتبته في بيانات الألبومات الحالية. جرّب اسم النشاط أو الألبوم.', tab: 'alerts', label: 'معرض الصور والأنشطة', sourceLabel: 'بيانات الألبومات المنشورة', confidence: 'غير متاح' };
      }
      const matches = terms.length ? ranked.filter(item => item.score > 0).slice(0, 4) : ranked.slice(0, 4);
      const intro = terms.length
        ? 'وجدت الفيديوهات الأقرب لبحثك:'
        : 'هذه بعض الفيديوهات المنشورة في ألبومات المدرسة:';
      return {
        text: intro + '\n' + matches.map((video, index) => (index + 1) + '. ' + video.name + ' — ألبوم: ' + video.albumTitle).join('\n'),
        tab: 'alerts',
        label: 'معرض الصور والأنشطة',
        videos: matches,
        sourceLabel: 'بيانات الألبومات المنشورة مباشرة',
        confidence: terms.length ? 'متوسط' : 'مرتفع'
      };
    }

    if (asksImage && !asksAlbum) {
      const genericImageTerms = new Set(['صور','صوره','الصوره','الصور','اعرض','عرض','هات','عايز','عاوزه','موجوده','موجود','في','من','عن','المدرسه','مدرسه','معرض','البوم','البومات','نشاط','انشطه','معا','مع','كمان','ايضا','بالاضافه','لي','من فضلك']);
      const terms = [...new Set(words(question).filter(word => !genericImageTerms.has(word)))];
      const photoResults = [];
      albums.forEach(album => {
        const sourceImages = Array.isArray(album.images)
          ? album.images
          : (Array.isArray(album.media) ? album.media.filter(item => item && item.type !== 'video') : []);
        sourceImages.forEach((photo, index) => {
          const url = getSafeHttpsUrl(photo && photo.url);
          if (!url) return;
          const name = String(photo.name || ('صورة ' + (index + 1)));
          const albumTitle = String(album.title || 'ألبوم بدون عنوان');
          const haystack = normalize(name + ' ' + albumTitle + ' ' + String(album.description || ''));
          const score = terms.reduce((sum, term) => sum + (haystack.includes(term) ? (term.length > 3 ? 3 : 1) : 0), 0);
          photoResults.push({ url, name, albumTitle, albumId: String(album.id || ''), score });
        });
      });
      const rankedPhotos = photoResults.sort((a, b) => b.score - a.score);
      const matches = terms.length
        ? rankedPhotos.filter(photo => photo.score > 0).slice(0, 6)
        : rankedPhotos.slice(0, 6);
      if (!matches.length) {
        return {
          text: photoResults.length
            ? 'لم أجد صورًا تطابق وصفك في الألبومات الحالية. جرّب اسم النشاط أو المناسبة أو اسم الألبوم.'
            : imageTotal
              ? 'توجد ' + imageTotal + ' صورة في ألبومات المعرض، لكن روابط الصور تُحمّل عند فتح الألبوم فقط لتقليل وقت تحميل المعرض. افتح الألبوم المطلوب من قسم معرض الصور والأنشطة.'
              : 'لم أتمكن من قراءة روابط الصور من بيانات الألبومات حاليًا. يمكنك فتح معرض الصور والأنشطة لمراجعة الألبومات.',
          tab: 'alerts',
          label: 'معرض الصور والأنشطة',
          sourceLabel: 'بيانات الألبومات المنشورة',
          confidence: photoResults.length ? 'متوسط' : 'غير متاح'
        };
      }
      return {
        text: (terms.length ? 'وجدت الصور الأقرب لوصفك:' : 'دي بعض الصور المنشورة في ألبومات المدرسة:') +
          '\\nعدد النتائج المعروضة: ' + matches.length + (photoResults.length > matches.length ? ' من أصل ' + photoResults.length + ' صورة متاحة.' : '.'),
        tab: 'alerts',
        label: 'معرض الصور والأنشطة',
        images: matches,
        sourceLabel: 'بيانات الألبومات المنشورة مباشرة',
        confidence: terms.length ? 'متوسط' : 'مرتفع'
      };
    }

    if (asksAlbum) {
      // أسئلة القائمة العامة يجب أن تعرض الألبومات كلها، لا أن تعامل اسم القسم كاسم ألبوم.
      const asksAlbumList = /(?:ما هي|ايه)\s+ال?البومات|(?:اسماء|قائمه|كل)\s+ال?البومات|ال?البومات\s+(?:الموجوده|المتاحه)/.test(q);
      const genericAlbumTerms = new Set([
        'البوم','البومات','صور','صوره','معرض','المدرسه','مدرسه',
        'ايه','اي','عندكم','موجود','موجوده','متاح','متاحه',
        'اسم','اسماء','قائمه','اعرض','عرض','هات','من','في','عن','لي',
        'عايز','عاوزه','عايزه','ممكن','فضلك','قسم','اقسام',
        'اخبار','خبر','انشطه','نشاط','صوره','صور','الصور','الصوره','الموقع','بالموقع','الموجوده','الموجود','المتاحه','المتاح'
      ]);
      const terms = [...new Set(words(question).filter(word => !genericAlbumTerms.has(word)))];
      const rankedAlbums = albums.map(album => {
        const title = String(album.title || 'ألبوم بدون عنوان');
        const description = String(album.description || '');
        const haystack = normalize(title + ' ' + description);
        const score = terms.reduce((sum, term) => sum + (haystack.includes(term) ? (normalize(title).includes(term) ? 5 : 2) : 0), 0);
        return { id: String(album.id || ''), title, description, images: getImages(album), videos: getVideoCount(album), score };
      }).sort((a, b) => b.score - a.score);
      const isGeneralListRequest = asksAlbumList || !terms.length;
      const matched = isGeneralListRequest
        ? rankedAlbums.slice(0, 30)
        : rankedAlbums.filter(album => album.score > 0).slice(0, 8);
      if (!isGeneralListRequest && !matched.length) {
        return { text: 'لم أجد ألبومًا يطابق الاسم أو الوصف الذي كتبته في بيانات الألبومات الحالية. جرّب جزءًا آخر من الاسم أو اسألني عن الألبومات المتاحة.', tab: 'alerts', label: 'معرض الصور والأنشطة', sourceLabel: 'بيانات الألبومات المنشورة', confidence: 'غير متاح' };
      }
      const summary = matched.map((album, index) => (index + 1) + '. ' + album.title + ': ' + album.images + ' صورة، ' + album.videos + ' فيديو');
      const intro = isGeneralListRequest
        ? 'الألبومات المتاحة حاليًا (' + albums.length + '):'
        : 'الألبومات الأقرب لبحثك:';
      return {
        text: intro + '\n' + (summary.join('\n') || 'لا توجد ألبومات منشورة حاليًا.'),
        tab: 'alerts',
        label: 'معرض الصور والأنشطة',
        albums: matched,
        sourceLabel: 'بيانات الألبومات المنشورة مباشرة',
        confidence: isGeneralListRequest ? 'مرتفع' : 'متوسط'
      };
    }
    return null;
  }

  // أعطِ بيانات الخدمات العامة أولوية على نصوص الصفحة العامة؛ حتى لا تُستبدل
  // خدمة مطابقة بنبذة المدرسة لمجرد اشتراكهما في كلمة مثل «تعليمية».
  function answerPublicServiceQuestion(question) {
    const q = normalize(question);
    const serviceIntent = /(خدمات|خدمه|روابط|منصه|منصات|فورم|استبيان)/.test(q);
    if (!serviceIntent) return null;

    const snapshot = window.__schoolChatbotPublicServices;
    if (!snapshot || snapshot.loaded !== true || !Array.isArray(snapshot.items)) {
      return {
        text: 'قائمة الخدمات الإلكترونية لم تُحمّل من الخادم حاليًا؛ لذلك لن أعرض نصًا عامًا عن المدرسة على أنه خدمة. حاول مرة أخرى بعد قليل أو افتح قسم الروابط والخدمات الإلكترونية.',
        tab: 'important-services',
        label: 'الروابط والخدمات الإلكترونية',
        sourceLabel: 'مصدر الخدمات المنشورة',
        confidence: 'غير متاح'
      };
    }

    const services = snapshot.items.filter(item => item && item.id && item.title);
    const asksAllServices = /(ما|ايه|اي|اعرض|قائمه|كل|الموجود|الموجوده|المتاح|المتاحه|عندكم)/.test(q) &&
      /(خدمات|روابط|الكتروني)/.test(q);
    if (asksAllServices) {
      if (!services.length) {
        return {
          text: 'لا توجد خدمات إلكترونية منشورة ومتاحة للزوار في البيانات الحالية.',
          tab: 'important-services',
          label: 'الروابط والخدمات الإلكترونية',
          sourceLabel: 'قائمة الخدمات المنشورة',
          confidence: 'مرتفع'
        };
      }
      const list = services.map((item, index) =>
        (index + 1) + '. ' + item.title + (item.description ? ' — ' + item.description : '')
      );
      return {
        text: 'الخدمات الإلكترونية المنشورة حاليًا (' + services.length + '):\n' + list.join('\n'),
        tab: 'important-services',
        label: 'الروابط والخدمات الإلكترونية',
        services: services.map(item => ({ id: String(item.id), title: String(item.title) })),
        sourceLabel: 'قائمة الخدمات المنشورة مباشرة',
        confidence: 'مرتفع'
      };
    }

    const generic = new Set(['منصه','منصات','خدمه','خدمات','رابط','روابط','الكتروني','فورم','استبيان',
      'افتح','اعرض','عرض','هات','عايز','عاوزه','عايزه','ممكن','فين','الاقي','اجد','في','من','عن','ما','ايه','اي','الموجود','الموجوده','متاح','متاحه','المتاح','المتاحه','عندكم']);
    const terms = [...new Set(words(question).filter(word => !generic.has(word)))];
    const ranked = services.map(item => {
      const title = normalize(item.title);
      const description = normalize(item.description || '');
      const haystack = title + ' ' + description;
      let score = 0;
      if (q.length >= 4 && (title.includes(q) || q.includes(title))) score += 100;
      const titleMatches = terms.filter(term => title.includes(term)).length;
      const allTermsMatch = terms.length > 0 && terms.every(term => haystack.includes(term));
      score += titleMatches * 12;
      if (allTermsMatch) score += 30;
      return { item, score, titleMatches, allTermsMatch };
    }).sort((a, b) => b.score - a.score || b.titleMatches - a.titleMatches);

    const matches = ranked.filter(entry => entry.score >= 30 && (entry.allTermsMatch || entry.score >= 100))
      .slice(0, 5).map(entry => entry.item);
    if (!matches.length) {
      return {
        text: 'لم أجد خدمة منشورة تطابق الاسم «' + question.trim() + '». لن أستبدلها بمعلومات عامة عن المدرسة. يمكنك فتح قسم الروابط والخدمات الإلكترونية لمراجعة الخدمات المتاحة.',
        tab: 'important-services',
        label: 'الروابط والخدمات الإلكترونية',
        sourceLabel: 'قائمة الخدمات المنشورة',
        confidence: 'مرتفع'
      };
    }

    const details = matches.map(item =>
      String(item.title) + (item.description ? ': ' + String(item.description) : '')
    );
    return {
      text: details.join('\n\n'),
      tab: 'important-services',
      label: 'الروابط والخدمات الإلكترونية',
      serviceId: String(matches[0].id),
      serviceTitle: String(matches[0].title),
      services: matches.map(item => ({ id: String(item.id), title: String(item.title) })),
      scrollTarget: 'important-service-' + String(matches[0].id),
      sourceLabel: 'قائمة الخدمات المنشورة مباشرة',
      confidence: 'مرتفع'
    };
  }

  function answerQuestion(question) {
    const liveAnswer = answerLiveQuestion(question);
    if (liveAnswer) return liveAnswer;

    const serviceAnswer = answerPublicServiceQuestion(question);
    if (serviceAnswer) return serviceAnswer;

    const normalizedQuestion = normalize(question);
    const queryWords = [...new Set(words(question))];
    if (!queryWords.length) return 'اكتب سؤالك بتفاصيل أكثر حتى أبحث لك في محتوى الموقع.';

    const entries = collectPageText();
    if (!entries.length) {
      return 'محتوى الموقع لم يكتمل تحميله بعد. حاول مرة أخرى بعد فتح الصفحة أو القسم المطلوب.';
    }

    // أسئلة التعريف العام بالموقع تعرض الأقسام المكتشفة فعليًا من الصفحة.
    if (/(فكره|نبذه|عرفني|محتوي|محتويات|اقسام|عن الموقع|الموقع بيقدم|الموقع فيه)/.test(normalizedQuestion)) {
      const catalog = getPublicTabCatalog();
      const overview = [];
      for (const section of catalog) {
        const group = entries.filter(entry => entry.tab === section.tab);
        const headings = [...new Set(group.map(entry => entry.heading).filter(Boolean))];
        const usefulHeadings = headings.filter(heading => !group.some(entry => normalize(entry.text) === normalize(heading)));
        const sample = group.find(entry => entry.text && !headings.some(heading => normalize(entry.text) === normalize(heading)));
        const detail = usefulHeadings.slice(0, 3).join('، ') ||
          (sample ? sample.text.slice(0, 150) : section.summary.slice(0, 150)) ||
          'يضم محتوى وخدمات منشورة للزوار.';
        overview.push('• ' + section.label + ': ' + detail);
      }
      if (overview.length) {
        return {
          text: 'دي نبذة مختصرة عن موقع المدرسة والأقسام المتاحة فيه:\n' + overview.join('\\n') + '\\n\\nتقدر تسألني عن أي قسم أو تطلب فتحه مباشرة.',
          tab: '',
          label: 'نبذة عن الموقع'
        };
      }
    }

    const phrase = normalizedQuestion;
    const intentWords = queryWords.some(word => ['اشرح','وضح','تفاصيل','معلومات','محتويات','بيحتوي','بيضم','ازاي','كيف','طريقه','ماذا','هل','اين','فين'].includes(word));
    const ranked = entries.map((entry, index) => {
      const normalizedText = normalize(entry.text);
      const normalizedHeading = normalize(entry.heading || '');
      let score = 0;
      let matched = 0;
      for (const word of queryWords) {
        const inText = normalizedText.includes(word);
        const inHeading = normalizedHeading.includes(word);
        if (inText || inHeading) {
          matched++;
          score += word.length >= 5 ? 4 : word.length >= 3 ? 2 : 1;
          if (inHeading) score += 3;
        }
      }
      if (phrase.length >= 7 && normalizedText.includes(phrase)) score += 12;
      if (phrase.length >= 5 && normalizedHeading.includes(phrase)) score += 8;
      // فضّل الإجابة التي تغطي معظم كلمات السؤال بدل التطابق العرضي مع كلمة واحدة.
      score += matched / Math.max(1, queryWords.length) * 4;
      if (entry.tab && /(نتيجه|درجات)/.test(normalizedQuestion) && entry.tab === 'results') score += 2;
      return { ...entry, score, matched, index };
    }).filter(entry => entry.score > 0)
      .sort((a, b) => b.score - a.score || b.matched - a.matched || a.index - b.index);

    if (!ranked.length || ranked[0].score < 4 ||
        (ranked[0].matched < 2 && queryWords.length > 2 &&
          !(phrase.length >= 7 && normalize(ranked[0].text).includes(phrase)))) {
      return 'لم أجد معلومة مؤكدة تجيب عن سؤالك في محتوى الموقع الحالي. جرّب صياغة السؤال بكلمات مختلفة، أو افتح القسم المرتبط بالسؤال.';
    }

    const selected = [];
    const used = new Set();
    for (const entry of ranked) {
      const key = normalize(entry.text);
      if (used.has(key)) continue;
      used.add(key);
      selected.push(entry);
      if (selected.length === 3) break;
    }

    const bestTab = selected.find(entry => entry.tab)?.tab || '';
    const bestHeading = selected.find(entry => entry.heading)?.heading || '';
    const intro = intentWords
      ? 'بحسب المعلومات المنشورة على الموقع'
      : 'وجدت في الموقع المعلومات التالية';
    const details = selected.map(entry => {
      const text = entry.text;
      return entry.heading && normalize(entry.heading) !== normalize(text)
        ? entry.heading + ': ' + text
        : text;
    });
    const response = intro + (bestHeading ? ' ضمن قسم «' + bestHeading + '»' : '') +
      ':\n' + details.join('\n');

    const publicServices = window.__schoolChatbotPublicServices && Array.isArray(window.__schoolChatbotPublicServices.items)
      ? window.__schoolChatbotPublicServices.items : [];
    const selectedServices = selected.filter(entry => entry.serviceId).map(entry => {
      const service = publicServices.find(item => String(item.id || '') === String(entry.serviceId));
      return {
        id: String(entry.serviceId),
        title: String(service && service.title || entry.text || 'الخدمة'),
        category: service && service.category === 'forms' ? 'forms' : 'links'
      };
    }).filter((service, index, list) => service.id && list.findIndex(item => item.id === service.id) === index);
    const bestService = selected.find(entry => entry.serviceId);
    const bestTarget = selected.find(entry => entry.targetId);
    return {
      text: response,
      tab: bestTab,
      label: bestHeading || 'القسم المرتبط بالسؤال',
      serviceId: bestService ? bestService.serviceId : '',
      services: selectedServices,
      scrollTarget: bestService ? 'important-service-' + bestService.serviceId : (bestTarget ? bestTarget.targetId : ''),
      items: selected.map(entry => ({
        text: entry.text,
        tab: entry.tab || '',
        label: entry.heading || '',
        targetId: entry.targetId || '',
        serviceId: entry.serviceId || ''
      }))
    };
  }

  function getSectionShortcut(question) {
    const q = normalize(question);
    if (/(اشرح|ماذا يوجد|محتويات|بيحتوي|بيضم)/.test(q)) return null;
    if (/(كيف|ازاي|طريقه)/.test(q) && /(كود الطالب|نتيجه|نتائج|تابلت|دعم)/.test(q)) return null;

    // استخدم صيغ الكلمات بعد التطبيع العربي، بما فيها اختلافات الهمزة والتاء المربوطة.
    // طابق طلب فتح القسم مع فهرس التبويبات المنشور، بما فيها الأقسام التي ستُضاف مستقبلًا.
    const ignoredTerms = new Set(['افتح','افتحلي','اذهب','روح','وديني','وصلني','انتقل','اعرض','وريني','خليني','عايز','عاوزه','اشوف','فين','الاقي','اجد','القسم','قسم','الى','الي','من','فضلك','لي','على','ممكن','عاوز']);
    const queryTerms = [...new Set(words(question).filter(term => term.length >= 3 && !ignoredTerms.has(term)))];
    const dynamicMatches = getPublicTabCatalog().map(section => {
      let score = 0;
      for (const term of queryTerms) {
        if (section.searchText.includes(term)) score += term.length >= 5 ? 4 : 2;
      }
      if (queryTerms.length && section.searchText.includes(queryTerms.join(' '))) score += 5;
      return { ...section, score };
    }).sort((a, b) => b.score - a.score);
    if (dynamicMatches[0] && dynamicMatches[0].score >= 2) {
      return { tab: dynamicMatches[0].tab, label: dynamicMatches[0].label };
    }

    if (/(جداول|جدول|امتحانات|امتحان)/.test(q)) {
      return { tab: 'exam-schedules', label: 'جداول الامتحانات' };
    }
    if (/(قوائم|قائمه|فصول|فصل|كشف)/.test(q)) {
      return { tab: 'schedules', label: 'قوائم الفصول' };
    }
    if (/(نتائج|نتيجه|درجات|مجموع|رقم قومي)/.test(q)) {
      return { tab: 'results', label: 'نتائج الطلاب' };
    }
    if (/(اوايل|اوائل|متفوقين|العشره الاوايل|العشره الاوائل)/.test(q)) {
      return { tab: 'leaders', label: 'أوائل المدرسة' };
    }
    if (/(استعلام|كود الطالب|منصه البرمجه|البرمجه)/.test(q)) {
      return { tab: 'student-queries', label: 'الاستعلامات الطلابية' };
    }
    if (/(تابلت|تطوير|تكنولوج|سيرفر|شبكه|دعم فني)/.test(q)) {
      return { tab: 'tablet', label: 'التطوير التكنولوجي والتابلت' };
    }
    if (/(معرض|صور|البوم|انشطه|فعاليات|ندوه|ورشه)/.test(q)) {
      return { tab: 'alerts', label: 'معرض الصور والأنشطة' };
    }
    if (/(تواصل|التواصل|اتصل|رساله للمدرسه)/.test(q)) {
      return { tab: 'home', label: 'التواصل مع المدرسة', scrollTarget: 'home-contact' };
    }
    if (/(الرئيسيه|الصفحه الرئيسيه|بدايه الموقع)/.test(q)) {
      return { tab: 'home', label: 'الرئيسية' };
    }
    return null;
  }

  function openChatbotSection(tab, label, scrollTarget) {
    if (typeof window.switchTab !== 'function') {
      addMessage('تعذر فتح القسم تلقائيًا. يمكنك اختياره من شريط أقسام الموقع.', 'bot');
      return;
    }
    window.switchTab(tab, { focus: false, scroll: !scrollTarget });
    if (scrollTarget) {
      window.requestAnimationFrame(() => {
        const target = document.getElementById(scrollTarget);
        if (target) target.scrollIntoView({ behavior: 'smooth', block: 'start' });
      });
    }
    addMessage('تم فتح قسم ' + label + ' لك. يمكنك الآن تصفح محتوياته.', 'bot');
  }

  // افتح الخدمة المحددة نفسها إن كان لها رابط HTTPS منشور، وإلا انتقل إلى بطاقتها داخل التبويب الصحيح.
  function openChatbotService(serviceId) {
    const snapshot = window.__schoolChatbotPublicServices;
    const service = snapshot && snapshot.loaded === true && Array.isArray(snapshot.items)
      ? snapshot.items.find(item => String(item.id || '') === String(serviceId || ''))
      : null;
    if (service) {
      const rawCandidates = [service.url, service.embedUrl].filter(Boolean).map(value => {
        const raw = String(value).trim();
        const match = raw.match(/\bsrc\s*=\s*["']([^"']+)["']/i);
        return match ? match[1] : raw;
      });
      const destination = rawCandidates.map(value => getSafeHttpsUrl(value)).find(Boolean) || '';
      if (destination) {
        const opened = window.open(destination, '_blank');
        if (opened) {
          try { opened.opener = null; } catch (_) {}
          addMessage('فتحت لك خدمة «' + String(service.title || 'الخدمة المطلوبة') + '» في نافذة جديدة.', 'bot');
          return;
        }
      }
    }
    const category = service && service.category === 'forms' ? 'forms' : 'links';
    const categoryButton = document.getElementById(category === 'forms' ? 'importantServicesFormsTab' : 'importantServicesLinksTab');
    if (categoryButton) categoryButton.click();
    openChatbotSection('important-services', 'الروابط والخدمات الإلكترونية', 'important-service-' + String(serviceId || ''));
  }

  function resolveFollowUpQuestion(question, previousQuestion, previousResult) {
    const current = normalize(question);
    const previous = String(previousQuestion || '').trim();
    if (getDirectNavigationTarget(question) || isFirstResultCommand(question)) return question;
    if (!previous) return question;
    const followUpStart = /^(طب|طيب|كمان|وكمان|وفيه|وفيها|وكم|وده|دي|ده|ماذا عن|وماذا عن|هل فيها|هل فيه|وال|و?التاني|و?الثاني|و?التانيه|و?الثانيه|افتحه|افتحها|اعرضه|اعرضها|شوفه|شوفها|فينه|فينها)/;
    if (!followUpStart.test(current)) return question;
    const previousNormalized = normalize(previous);
    const previousTab = previousResult && previousResult.tab || '';
    const examContext = /(جدول|امتحان)/.test(previousNormalized) || previousTab === 'exam-schedules' ||
      /جداول الامتحانات/.test(normalize(previousResult && previousResult.label || ''));
    const classListContext = /(قوائم|فصول|كشف)/.test(previousNormalized) || previousTab === 'schedules';
    // بعد التطبيع تصبح «والتانية؟» = «والتانيه»؛ عالج الواو و«الـ» والتاء المربوطة صراحة.
    const asksSecond = /^(?:و)?(?:ال)?(?:تاني|ثاني)(?:ه)?(?:\s|$)/.test(current);
    const asksFirst = /^(?:و)?(?:ال)?(?:اول|اولى)(?:ه)?(?:\s|$)/.test(current);
    if (asksSecond && examContext) return 'جدول امتحانات الصف الثاني الثانوي متاح؟';
    if (asksSecond && classListContext) return 'قوائم فصول الصف الثاني الثانوي متاحة؟';
    if (asksFirst && examContext) return 'جدول امتحانات الصف الأول الثانوي متاح؟';
    if (asksFirst && classListContext) return 'قوائم فصول الصف الأول الثانوي متاحة؟';
    return previous + '، ' + question;
  }

  async function refreshQuestionSectionData(question) {
    const q = normalize(question);
    // تحديث قوائم الفصول من مصدرها قبل السؤال، دون قراءة بيانات الطلاب الخاصة أو عرضها.
    if (/(قوائم|كشوف|فصول)/.test(q) && !/(نتيجه|درجات|طالب|اسم طالب)/.test(q)) {
      const jobs = [];
      if (typeof window.loadSchedulesFromDrive === 'function') jobs.push(window.loadSchedulesFromDrive());
      if (typeof window.loadSecondGradeSchedulesFromDrive === 'function') jobs.push(window.loadSecondGradeSchedulesFromDrive());
      if (jobs.length) await Promise.allSettled(jobs);
    }
    // تحديث صور ونشرات التابلت عند السؤال عنها، حتى لو لم يكن القسم مفتوحًا.
    if (/(تابلت|نشرات|نشره|دعم فني|صور التابلت)/.test(q) && typeof window.fetchTabletGalleryImages === 'function') {
      try {
        const images = await window.fetchTabletGalleryImages();
        if (typeof window.renderTabletGallery === 'function') await window.renderTabletGallery(images);
      } catch (error) {
        console.warn('[SchoolChatbot] تعذر تحديث معرض التابلت قبل الإجابة:', error);
      }
    }
    // حدّث الخدمات الإلكترونية المنشورة عند السؤال عنها أو عند طلب نبذة عامة عن الموقع،
    // عبر واجهة قراءة عامة آمنة؛ لا يصل الشات بوت إلى دوال الإدارة أو صلاحياتها.
    const needsServicesKnowledge = /(خدمات|خدمه|نماذج|روابط|الكتروني|منصه|منصات|تعليمي|فورم|استبيان|اقسام|محتوي|نبذه|فكره|الموقع بيقدم|الموقع فيه|الموقع يحتوي)/.test(q);
    if (needsServicesKnowledge && typeof window.refreshImportantServicesForChatbot === 'function') {
      try { await window.refreshImportantServicesForChatbot(); }
      catch (error) { console.warn('[SchoolChatbot] تعذر تحديث الخدمات المنشورة قبل الإجابة:', error); }
    }
    // حدّث الإشعارات العامة عند السؤال عن الجديد أو التنبيهات أو الأخبار.
    if (/(اشعار|اشعارات|تنبيه|تنبيهات|اعلان|اعلانات|مستجدات|الجديد|اخر الاخبار|اخبار|ايه الجديد|جديد الموقع)/.test(q) &&
        typeof window.refreshSiteNotificationsForChatbot === 'function') {
      try { await window.refreshSiteNotificationsForChatbot(true); window.__schoolChatbotNotificationsLoadState='loaded'; }
      catch (error) { window.__schoolChatbotNotificationsLoadState='error'; console.warn('[SchoolChatbot] تعذر تحديث الإشعارات قبل الإجابة:', error); }
    }
    if (typeof collectPageText === 'function') collectPageText(true);
  }

  function isFirstResultCommand(question) {
    const q = normalize(question);
    const hasAction = /(?:افتح|افتحلي|روح|روحي|وديني|وصلني|اعرض|هات|شغل)/.test(q);
    const hasOrdinal = /(?:^|\s)(?:اول|الاولي|اولى)(?:\s|$)/.test(q) || /(?:اول\s+حاجه|اول\s+شيء|اول\s+عنصر)/.test(q);
    return hasAction && hasOrdinal;
  }

  function getDirectNavigationTarget(question) {
    const q = normalize(question);
    if (!/^(?:روح|روحي|اذهب|اذهبي|افتح|افتحلي|افتح لي|وديني|وصلني|انتقل|اعرض|وريني|هات)/.test(q)) return null;
    if (/(خريطه|الخريطه|موقع المدرسه|الموقع الجغرافي)/.test(q)) {
      return { tab: 'home', label: 'موقع المدرسة والخريطة', scrollTarget: 'home-school-map' };
    }
    if (/(تواصل|التواصل|اتصل)/.test(q)) {
      return { tab: 'home', label: 'التواصل مع المدرسة', scrollTarget: 'home-contact' };
    }
    if (/(رئيسيه|الصفحه الرئيسيه|الصفحه الاولى|بدايه الموقع)/.test(q)) {
      return { tab: 'home', label: 'الرئيسية' };
    }
    return getSectionShortcut(question);
  }

  function openFirstResultItem(previousResult, question) {
    if (!previousResult) return false;
    const q = normalize(question);
    const wantsService = /(خدمه|خدمات|منصه|منصات|رابط)/.test(q);
    const wantsVideo = /(فيديو|مقطع|شغل)/.test(q);
    const wantsAlbum = /(البوم|البومات|معرض)/.test(q);
    const wantsImage = /(صوره|صور)/.test(q);
    const services = Array.isArray(previousResult.services) ? previousResult.services : [];
    const albums = Array.isArray(previousResult.albums) ? previousResult.albums : [];
    const videos = Array.isArray(previousResult.videos) ? previousResult.videos : [];
    const images = Array.isArray(previousResult.images) ? previousResult.images : [];
    const items = Array.isArray(previousResult.items) ? previousResult.items : [];

    const openService = service => {
      if (!service || !service.id) return false;
      openChatbotService(service.id);
      return true;
    };
    const openAlbum = album => {
      if (!album || !album.id) return false;
      openChatbotSection('alerts', 'معرض الصور والأنشطة');
      window.setTimeout(() => { if (typeof window.openPhotoAlbum === 'function') window.openPhotoAlbum(album.id); }, 250);
      return true;
    };
    const openVideo = video => {
      if (!video || !video.id) return false;
      openChatbotSection('alerts', 'معرض الصور والأنشطة');
      window.setTimeout(() => {
        const url = 'https://drive.google.com/file/d/' + encodeURIComponent(video.id) + '/preview';
        if (typeof window.openPhotoAlbumVideoViewer === 'function') {
          window.openPhotoAlbumVideoViewer(url, video.name || 'الفيديو', 'medium');
        }
      }, 250);
      return true;
    };
    const openImage = photo => {
      if (!photo || !photo.albumId) return false;
      openChatbotSection('alerts', 'معرض الصور والأنشطة');
      window.setTimeout(() => { if (typeof window.openPhotoAlbum === 'function') window.openPhotoAlbum(photo.albumId); }, 250);
      return true;
    };

    if (wantsService && services.length) return openService(services[0]);
    if (wantsAlbum && albums.length) return openAlbum(albums[0]);
    if (wantsVideo && videos.length) return openVideo(videos[0]);
    if (wantsImage && images.length) return openImage(images[0]);
    if (services.length) return openService(services[0]);
    if (albums.length) return openAlbum(albums[0]);
    if (videos.length) return openVideo(videos[0]);
    if (images.length) return openImage(images[0]);
    if (items.length) {
      const first = items[0];
      if (first.serviceId) return openService({ id: first.serviceId });
      if (first.albumId) return openAlbum(first);
      if (first.videoId) return openVideo({ id: first.videoId, name: first.text });
      if (first.imageAlbumId) return openImage({ albumId: first.imageAlbumId });
      if (first.tab) {
        openChatbotSection(first.tab, first.label || first.heading || first.text || 'النتيجة الأولى', first.targetId || '');
        return true;
      }
    }
    if (previousResult.serviceId) return openService({ id: previousResult.serviceId });
    return false;
  }

  async function submitQuestion(question) {
    const clean = String(question || '').trim().slice(0, 240);
    if (!clean) return;
    const previousUserQuestion = [...conversation].reverse().find(record => record.type === 'user')?.text || '';
    const previousResult = lastChatbotResult;
    const firstResultCommand = isFirstResultCommand(clean);
    const directNavigation = firstResultCommand ? null : getDirectNavigationTarget(clean);
    const resolvedQuestion = (firstResultCommand || directNavigation)
      ? clean
      : resolveFollowUpQuestion(clean, previousUserQuestion, previousResult);
    // أزل اقتراحات الإجابة السابقة عند بدء سؤال جديد حتى تظل مرتبطة بآخر رد فقط.
    messages.querySelectorAll('.scb-suggestions').forEach(node => node.remove());
    addMessage(clean, 'user');
    input.value = '';

    // الأوامر الترتيبية تُنفّذ على عناصر آخر نتيجة، لا على أقسام الموقع العامة.
    if (firstResultCommand) {
      if (openFirstResultItem(previousResult, clean)) return;
      addMessage('لا أملك بيانات آخر قائمة لفتح العنصر الأول. اعرض الفيديوهات أو الخدمات مرة أخرى، ثم قل «افتح أول حاجة».', 'bot', {
        sourceLabel: 'سياق نتائج المحادثة',
        confidence: 'غير متاح'
      });
      return;
    }
    if (directNavigation) {
      lastChatbotResult = { tab: directNavigation.tab, label: directNavigation.label, scrollTarget: directNavigation.scrollTarget || '', services: [], albums: [], images: [], videos: [], items: [] };
      try { sessionStorage.setItem(LAST_RESULT_KEY, JSON.stringify(lastChatbotResult)); } catch (_) {}
      openChatbotSection(directNavigation.tab, directNavigation.label, directNavigation.scrollTarget || '');
      return;
    }

    // افهم طلبات «افتحه/افتحها» بالرجوع إلى نتيجة الرد السابق، ولا تخمّن عند تعدد النتائج.
    if (/^(افتحه|افتحها|افتح ده|افتح دي|اعرضه|اعرضها|شغله|شغلها)$/.test(normalize(clean)) && previousResult) {
      if (previousResult.albums.length === 1) {
        const album = previousResult.albums[0];
        openChatbotSection('alerts', 'معرض الصور والأنشطة');
        window.setTimeout(() => { if (typeof window.openPhotoAlbum === 'function') window.openPhotoAlbum(album.id); }, 250);
        return;
      }
      if (previousResult.albums.length > 1) {
        addMessage('عرضت لك أكثر من ألبوم. اكتب اسم الألبوم الذي تريد فتحه حتى لا أفتح ألبومًا غير المقصود.', 'bot', {sourceLabel:'نتيجة الألبومات السابقة',confidence:'مرتفع'});
        return;
      }
      if (previousResult.images.length > 1) {
        addMessage('عرضت لك أكثر من صورة. اكتب وصف الصورة أو اسم الألبوم الذي تقصده حتى أفتح المكان الصحيح.', 'bot', {sourceLabel:'نتائج الصور السابقة',confidence:'مرتفع'});
        return;
      }
      if (previousResult.images.length === 1) {
        const photo = previousResult.images[0];
        openChatbotSection('alerts', 'معرض الصور والأنشطة');
        window.setTimeout(() => { if (typeof window.openPhotoAlbum === 'function') window.openPhotoAlbum(photo.albumId); }, 250);
        return;
      }
      if (previousResult.videos.length > 1) {
        addMessage('عرضت لك أكثر من فيديو. اكتب اسم الفيديو أو النشاط الذي تقصده حتى أشغّل الصحيح.', 'bot', {sourceLabel:'نتائج الفيديوهات السابقة',confidence:'مرتفع'});
        return;
      }
      if (previousResult.videos.length === 1) {
        const video = previousResult.videos[0];
        openChatbotSection('alerts', 'معرض الصور والأنشطة');
        window.setTimeout(() => {
          const url = 'https://drive.google.com/file/d/' + encodeURIComponent(video.id) + '/preview';
          if (typeof window.openPhotoAlbumVideoViewer === 'function') window.openPhotoAlbumVideoViewer(url, video.name, 'medium');
        }, 250);
        return;
      }
      if (Array.isArray(previousResult.services) && previousResult.services.length === 1) {
        openChatbotService(previousResult.services[0].id);
        return;
      }
      if (Array.isArray(previousResult.services) && previousResult.services.length > 1) {
        addMessage('عرضت لك أكثر من خدمة. اكتب اسم الخدمة التي تريد فتحها حتى أفتح الخدمة الصحيحة.', 'bot', {sourceLabel:'الخدمات المنشورة السابقة',confidence:'مرتفع'});
        return;
      }
      if (previousResult.serviceId) {
        openChatbotService(previousResult.serviceId);
        return;
      }
      if (previousResult.tab) {
        openChatbotSection(previousResult.tab, previousResult.label || 'القسم المرتبط بالسؤال', previousResult.scrollTarget || '');
        return;
      }
    }
    lastChatbotResult = null;

    try { await refreshQuestionSectionData(resolvedQuestion); }
    catch (error) { console.warn('[SchoolChatbot] تعذر تحديث بيانات القسم قبل الإجابة:', error); }

    // حدّث صور جداول الامتحانات من المصدر قبل الإجابة، حتى لو كان القسم مغلقًا.
    if (/(جدول|جداول|امتحان|امتحانات)/.test(normalize(resolvedQuestion)) &&
        typeof window.refreshExamSchedulesForChatbot === 'function') {
      try {
        await window.refreshExamSchedulesForChatbot();
      } catch (error) {
        console.warn('[SchoolChatbot] تعذر تحديث صور جداول الامتحانات قبل الإجابة:', error);
      }
    }

    // طلب فتح القسم له الأولوية على البحث في بيانات الوسائط.
    const normalizedResolvedQuestion = normalize(resolvedQuestion);
    const asksToOpen = /(افتح|افتحلي|افتح لي|اذهب|روح|وديني|وديني على|وصلني|انتقل|اعرض لي القسم|اعرض القسم|دخول القسم|وريني|وريني فين|خليني في|عايز اشوف|عاوزه اشوف|فين الاقي|فين اجد)/.test(normalizedResolvedQuestion);
    const asksExamAndPhotos = /(جدول|جداول|امتحان|امتحانات)/.test(normalizedResolvedQuestion) && /(صور|صوره)/.test(normalizedResolvedQuestion);
    if (!asksToOpen && asksExamAndPhotos) {
      // افصل كلمات الجداول عن استعلام الصور حتى لا تُستخدم كمرشحات لأسماء الصور.
      const mediaOnlyQuestion = String(resolvedQuestion)
        .replace(/جداول|جدول|امتحانات|امتحان/g, ' ')
        .replace(/معًا|معا|بالإضافة|ايضًا|أيضًا/g, ' ')
        .trim() || 'اعرض الصور';
      const mediaAnswer = await answerMediaQuestion(mediaOnlyQuestion);
      // لا تمرر كلمات الصور إلى محلل الجداول؛ وإلا فسيعاملها كسؤال عن عدد صور الجداول.
      const scheduleOnlyQuestion = String(resolvedQuestion)
        .replace(/صور|صوره|الصوره|الصور|معرض الصور|معرض|البوم|البومات|الالبوم|الالبومات/g, ' ')
        .replace(/معًا|معا|بالإضافة|ايضًا|أيضًا/g, ' ')
        .trim();
      const scheduleAnswer = answerLiveQuestion(scheduleOnlyQuestion);
      if (mediaAnswer || scheduleAnswer) {
        const combinedText = [scheduleAnswer && scheduleAnswer.text, mediaAnswer && mediaAnswer.text].filter(Boolean).join('\n\n');
        const relatedSections = scheduleAnswer && scheduleAnswer.tab && scheduleAnswer.tab !== (mediaAnswer && mediaAnswer.tab)
          ? [{ tab: scheduleAnswer.tab, label: scheduleAnswer.label || 'جداول الامتحانات' }]
          : [];
        addSearchAnswer({
          ...(mediaAnswer || {}),
          text: combinedText || 'وجدت محتوى مرتبطًا بالجداول والصور.',
          tab: (mediaAnswer && mediaAnswer.tab) || (scheduleAnswer && scheduleAnswer.tab) || 'alerts',
          label: (mediaAnswer && mediaAnswer.label) || (scheduleAnswer && scheduleAnswer.label) || 'المحتوى المطلوب',
          relatedSections,
          sourceLabel: 'نصوص جداول الامتحانات وبيانات ألبومات المعرض',
          confidence: mediaAnswer && scheduleAnswer ? 'متوسط' : 'منخفض'
        });
        return;
      }
    }
    if (!asksToOpen) {
      const mediaAnswer = await answerMediaQuestion(resolvedQuestion);
      if (mediaAnswer) {
        const mediaText = String(mediaAnswer.text || '');
        const mediaLevel = /تعذر|لم أتمكن/.test(mediaText) ? 'منخفض' : /لم أجد/.test(mediaText) ? 'متوسط' : 'مرتفع';
        addSearchAnswer({ ...mediaAnswer, sourceLabel: mediaAnswer.sourceLabel || 'بيانات ألبومات معرض المدرسة', confidence: mediaAnswer.confidence || mediaLevel });
        return;
      }
    }

    const targetedAnswer = answerSpecificSiteQuestion(resolvedQuestion);
    if (targetedAnswer) {
      addSearchAnswer(targetedAnswer);
      return;
    }

    const liveAnswer = answerLiveQuestion(resolvedQuestion);
    if (liveAnswer) {
      const liveText = String(liveAnswer.text || '');
      const liveLevel = /غير ظاهرة|غير متاحة|تعذر|لا أستطيع/.test(liveText) ? 'منخفض' : 'مرتفع';
      addSearchAnswer({ ...liveAnswer, sourceLabel: 'النصوص الحالية المنشورة في الموقع', confidence: liveLevel });
      return;
    }

    // لا نفتح القسم لمجرد ذكر اسمه؛ نفتح فقط عندما يطلب الزائر الانتقال إليه صراحة.
    const shortcut = asksToOpen ? getSectionShortcut(resolvedQuestion) : null;
    if (shortcut) {
      openChatbotSection(shortcut.tab, shortcut.label, shortcut.scrollTarget);
      return;
    }

    const answer = answerQuestion(resolvedQuestion);
    if (answer && typeof answer === 'object' && typeof answer.text === 'string') {
      addSearchAnswer({
        ...answer,
        // احتفظ بمصدر الإجابة ودرجة الاستناد اللذين حددهما مصدر البيانات؛
        // واستخدم المطابقة النصية كقيمة افتراضية فقط للإجابات العامة.
        sourceLabel: answer.sourceLabel || 'نصوص الموقع المنشورة (مطابقة نصية)',
        confidence: answer.confidence || 'متوسط'
      });
    } else {
      const answerText = String(answer || '');
      const noSource = /لم أجد|لم يكتمل تحميل|اكتب سؤالك|حاول مرة أخرى/.test(answerText);
      addMessage(answerText, 'bot', {
        sourceLabel: noSource ? 'لم يتم العثور على مصدر مناسب' : 'غير محدد',
        confidence: noSource ? 'غير متاح' : 'محدود'
      });
    }
  }

  function addSearchAnswer(result) {
    lastChatbotResult = {
      tab: result.tab || '', label: result.label || '', serviceId: result.serviceId || '',
      scrollTarget: result.scrollTarget || '',
      services: Array.isArray(result.services) ? result.services.slice() : [],
      albums: Array.isArray(result.albums) ? result.albums.slice() : [],
      images: Array.isArray(result.images) ? result.images.slice() : [],
      videos: Array.isArray(result.videos) ? result.videos.slice() : [],
      items: Array.isArray(result.items) ? result.items.slice() : []
    };
    try { sessionStorage.setItem(LAST_RESULT_KEY, JSON.stringify(lastChatbotResult)); } catch (_) {}
    const record = {
      text: String(result.text || '').replace(/\\r\\n/g, '\n').replace(/\\n/g, '\n'),
      type: 'bot',
      sourceLabel: result.sourceLabel || '',
      confidence: result.confidence || ''
    };
    conversation.push(record);
    const item = renderRecord(record);
    speakReplyIfEnabled(record);
    const serviceActions = Array.isArray(result.services) && result.services.length
      ? result.services
      : (result.serviceId ? [{ id: result.serviceId, title: result.serviceTitle || 'الخدمة المطلوبة' }] : []);
    serviceActions.forEach(service => {
      if (!service || !service.id) return;
      const serviceButton = document.createElement('button');
      serviceButton.type = 'button';
      serviceButton.className = 'scb-open-result';
      serviceButton.textContent = 'فتح: ' + String(service.title || 'الخدمة المطلوبة');
      serviceButton.addEventListener('click', () => openChatbotService(service.id));
      item.insertBefore(serviceButton, item.querySelector('.scb-feedback'));
    });
    if (result.tab && document.getElementById('content-' + result.tab)?.classList.contains('tab-content')) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'scb-open-result';
      button.textContent = 'فتح ' + (result.label || 'القسم');
      button.addEventListener('click', () => openChatbotSection(result.tab, result.label || 'القسم', result.scrollTarget || (result.tab === 'home' && /تواصل/.test(result.label || '') ? 'home-contact' : '')));
      item.insertBefore(button, item.querySelector('.scb-feedback'));
    }
    if (Array.isArray(result.relatedSections)) {
      result.relatedSections.forEach(section => {
        if (!section || !document.getElementById('content-' + section.tab)?.classList.contains('tab-content')) return;
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'scb-open-result';
        button.textContent = 'فتح ' + (section.label || 'القسم الآخر');
        button.addEventListener('click', () => openChatbotSection(section.tab, section.label || 'القسم الآخر'));
        item.insertBefore(button, item.querySelector('.scb-feedback'));
      });
    }
    if (Array.isArray(result.albums) && result.albums.length) {
      result.albums.forEach(album => {
        if(!album.id)return;
        const button=document.createElement('button');
        button.type='button';
        button.className='scb-open-result';
        button.textContent='فتح ألبوم: '+album.title;
        button.addEventListener('click',()=>{
          openChatbotSection('alerts','معرض الصور والأنشطة');
          window.setTimeout(()=>{
            if(typeof window.openPhotoAlbum==='function')window.openPhotoAlbum(album.id);
            else if(typeof openPhotoAlbum==='function')openPhotoAlbum(album.id);
          },250);
        });
        item.insertBefore(button,item.querySelector('.scb-feedback'));
      });
    }
    if (Array.isArray(result.videos)) {
      result.videos.forEach(video => {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'scb-open-result';
        button.textContent = '▶ تشغيل: ' + video.name;
        button.addEventListener('click', () => {
          openChatbotSection('alerts', 'معرض الصور والأنشطة');
          const url = 'https://drive.google.com/file/d/' + encodeURIComponent(video.id) + '/preview';
          window.setTimeout(() => openPhotoAlbumVideoViewer(url, video.name, 'medium'), 250);
        });
        item.insertBefore(button, item.querySelector('.scb-feedback'));
      });
    }
    if (Array.isArray(result.images) && result.images.length) {
      const gallery = document.createElement('div');
      gallery.className = 'scb-image-results';
      result.images.forEach(photo => {
        const card = document.createElement('div');
        card.className = 'scb-image-card';
        const preview = document.createElement('button');
        preview.type = 'button';
        preview.className = 'scb-image-preview';
        preview.setAttribute('aria-label', 'فتح ألبوم ' + photo.albumTitle);
        const image = document.createElement('img');
        image.src = photo.url;
        image.alt = photo.name;
        image.loading = 'lazy';
        image.decoding = 'async';
        image.onerror = () => { card.remove(); };
        preview.appendChild(image);
        preview.addEventListener('click', () => {
          openChatbotSection('alerts', 'معرض الصور والأنشطة');
          window.setTimeout(() => {
            if (typeof window.openPhotoAlbum === 'function') window.openPhotoAlbum(photo.albumId);
            else if (typeof openPhotoAlbum === 'function') openPhotoAlbum(photo.albumId);
          }, 250);
        });
        const caption = document.createElement('div');
        caption.className = 'scb-image-caption';
        caption.textContent = photo.name + ' — ' + photo.albumTitle;
        const openAlbum = document.createElement('button');
        openAlbum.type = 'button';
        openAlbum.className = 'scb-open-result';
        openAlbum.textContent = 'فتح الألبوم';
        openAlbum.addEventListener('click', () => {
          openChatbotSection('alerts', 'معرض الصور والأنشطة');
          window.setTimeout(() => {
            if (typeof window.openPhotoAlbum === 'function') window.openPhotoAlbum(photo.albumId);
            else if (typeof openPhotoAlbum === 'function') openPhotoAlbum(photo.albumId);
          }, 250);
        });
        card.append(preview, caption, openAlbum);
        gallery.appendChild(card);
      });
      item.insertBefore(gallery, item.querySelector('.scb-feedback'));
    }
    renderSuggestedQuestions(item, result);
    persistConversation();
    messages.scrollTop = messages.scrollHeight;
  }

  function renderSuggestedQuestions(item, result) {
    const suggestions = [];
    const text = normalize(result.text || '');
    const tab = result.tab || '';
    const add = value => { if (value && !suggestions.includes(value) && suggestions.length < 3) suggestions.push(value); };
    if (tab === 'exam-schedules') {
      add('هل جداول الصف الأول والثاني متاحة؟');
      add('اعرض قسم جداول الامتحانات');
    } else if (tab === 'schedules') {
      add('كيف أصل إلى قوائم الفصول؟');
      add('اعرض قسم قوائم الفصول');
    } else if (tab === 'alerts' || Array.isArray(result.images) || Array.isArray(result.videos)) {
      if (Array.isArray(result.images)) add('هل توجد فيديوهات في المعرض؟');
      else if (Array.isArray(result.videos)) add('اعرض صورًا من المعرض');
      else add('كم عدد الصور والفيديوهات؟');
      add('ما الألبومات المتاحة؟');
      add('اعرض معرض الصور والأنشطة');
    } else if (tab === 'results' || /نتائج|درجات|نتيجه/.test(text)) {
      add('كيف أستعلم عن النتيجة؟');
      add('اعرض قسم نتائج الطلاب');
    } else if (/رؤية|رسالة/.test(text)) {
      add('ما رسالة المدرسة؟');
      add('من مدير المدرسة؟');
    } else if (/مدير المدرسة/.test(text)) {
      add('ما كلمة مدير المدرسة؟');
      add('ما عنوان المدرسة ومواعيد العمل؟');
    } else if (tab === 'home') {
      add('ما عنوان المدرسة؟');
      add('ما مواعيد العمل؟');
      add('ما رؤية ورسالة المدرسة؟');
    } else if (tab === 'tablet' || tab === 'student-queries') {
      add('ما الخدمات المتاحة في هذا القسم؟');
      add('اعرض القسم المرتبط بالسؤال');
    }
    if (!suggestions.length) return;
    const wrap = document.createElement('div');
    wrap.className = 'scb-suggestions';
    const label = document.createElement('span');
    label.className = 'scb-suggestions-label';
    label.textContent = 'قد يفيدك أيضًا:';
    wrap.appendChild(label);
    suggestions.forEach(question => {
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = question;
      button.addEventListener('click', () => submitQuestion(question));
      wrap.appendChild(button);
    });
    item.insertBefore(wrap, item.querySelector('.scb-feedback'));
  }

  function setOpen(open) {
    panel.dataset.open = open ? 'true' : 'false';
    if (!open) { stopListening(); stopSpeech(); }
    launcher.setAttribute('aria-expanded', String(open));
    if (open) input.focus();
    else launcher.focus();
  }
  closeButton.addEventListener('click', () => { stopListening(); stopSpeech(); setOpen(false); });
  clearButton.addEventListener('click', () => { stopListening(); clearConversation(); });
  if (micButton) micButton.addEventListener('click', startListening);
  if (autoVoiceButton) autoVoiceButton.addEventListener('click', () => {
    autoSpeakReplies = !autoSpeakReplies;
    autoVoiceButton.setAttribute('aria-pressed', String(autoSpeakReplies));
    autoVoiceButton.textContent = autoSpeakReplies ? '🔊 إيقاف الرد الصوتي' : '🔈 تفعيل الرد الصوتي';
    setVoiceStatus(autoSpeakReplies ? 'سأقرأ إجاباتي بصوت مسموع.' : 'تم إيقاف الرد الصوتي التلقائي.');
    if (!autoSpeakReplies) stopSpeech();
  });
  restoreConversation();
  form.addEventListener('submit', event => {
    event.preventDefault();
    submitQuestion(input.value);
  });
  panel.querySelectorAll('[data-question]').forEach(button => {
    button.addEventListener('click', () => submitQuestion(button.dataset.question));
  });
  panel.querySelectorAll('[data-tab]').forEach(button => {
    button.addEventListener('click', () => {
      addMessage(button.textContent.trim(), 'user');
      openChatbotSection(button.dataset.tab, button.dataset.label || button.textContent.trim(), button.dataset.scrollTarget || '');
    });
  });
  // واجهة صغيرة يستدعيها محمّل الزر بعد اكتمال تحميل وظائف المساعد.
  window.__schoolChatbotSetOpen = setOpen;
  window.__schoolChatbotReady = true;

})();
