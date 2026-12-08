/**
 * Version history ("What's new"), newest first. Every merged pull request is one version (Semantic Versioning):
 * a new feature or an improvement raises the middle number (0.5.0 → 0.6.0), a fix, an internal change or a removal
 * the last one (0.6.0 → 0.6.1). 0.x while the platform is being built; the owner calls 1.0.0.
 *
 * Add the new entry at the TOP in the same pull request and set package.json "version" to it (tests/version.test.ts
 * fails otherwise). `public: true` entries also show on the website's /whats-new page (only changes visitors notice);
 * the dashboard shows everything. Text in English, Bangla and Arabic (the site's three languages).
 * `date` and `time` are when the version was merged, in Bangladesh time (Asia/Dhaka); when the server records the
 * moment a version went live (api/_lib/deploys.ts), the dashboard shows that instead.
 */
export type ChangeKind = 'feature' | 'improved' | 'fix' | 'internal' | 'removed';
export type Tri = { en: string; bn: string; ar: string };
export type Change = {
  version: string;
  /** YYYY-MM-DD (Asia/Dhaka). */
  date: string;
  /** HH:MM, 24-hour (Asia/Dhaka). */
  time: string;
  /** The GitHub pull request (left out until it has a number). */
  pr?: number;
  kind: ChangeKind;
  /** Shown on the website's "What's new" page too. */
  public: boolean;
  title: Tri;
  /** One or two sentences: the main change, in plain words. */
  summary: Tri;
  /** Optional details, one line each. */
  items?: Tri[];
};

export const CHANGELOG: Change[] = [
  {
    version: '0.7.1', date: '2026-12-08', time: '12:00', kind: 'fix', public: false,
    title: { en: 'Enter API keys in Settings', bn: 'সেটিংস থেকে API চাবি বসানো', ar: 'إدخال مفاتيح API من الإعدادات' },
    summary: {
      en: 'AI, payment, WhatsApp and Facebook keys can now be typed in Settings → Integrations. They are stored encrypted and never shown again; a key set on the host still wins.',
      bn: 'এআই, পেমেন্ট, WhatsApp আর Facebook-এর চাবি এখন Settings → Integrations-এ লিখে দেওয়া যায়। চাবি এনক্রিপ্ট করে রাখা হয় এবং আর কখনো দেখানো হয় না; হোস্টে বসানো চাবি থাকলে সেটাই আগে চলে।',
      ar: 'يمكن الآن كتابة مفاتيح الذكاء الاصطناعي والدفع وWhatsApp وFacebook في الإعدادات ← التكاملات. تُخزَّن مشفّرة ولا تُعرض مرة أخرى، ويبقى المفتاح المضبوط في الاستضافة هو المقدَّم.',
    },
    items: [
      { en: 'The “Store open” quick switch in the Control Center now works.', bn: 'কন্ট্রোল সেন্টারের “Store open” দ্রুত সুইচ এখন কাজ করে।', ar: 'مفتاح «المتجر مفتوح» السريع في مركز التحكم يعمل الآن.' },
    ],
  },
  {
    version: '0.7.0', date: '2026-11-30', time: '07:10', kind: 'feature', public: true,
    title: {
      en: 'Knowledge, community work, an online shop, courses, a student portal and online payments',
      bn: 'জ্ঞানভান্ডার, কমিউনিটি কাজ, অনলাইন দোকান, কোর্স, শিক্ষার্থী পোর্টাল আর অনলাইন পেমেন্ট',
      ar: 'المعرفة والعمل المجتمعي ومتجر إلكتروني ودورات وبوابة للطلاب والدفع الإلكتروني',
    },
    summary: {
      en: 'New modules you can switch on in the Modules Store: books, lectures, events and Q&A; campaigns and donations with a separate zakat fund; a shop with delivery and secure downloads; online courses and a private student portal; and online payment next to the manual methods and Bangla QR.',
      bn: 'মডিউল স্টোর থেকে চালু করার মতো নতুন মডিউল: বই, আলোচনা, অনুষ্ঠান ও প্রশ্নোত্তর; আলাদা যাকাত তহবিলসহ কর্মসূচি ও অনুদান; ডেলিভারি ও নিরাপদ ডাউনলোডসহ দোকান; অনলাইন কোর্স ও শিক্ষার্থীর নিজস্ব পোর্টাল; আর ম্যানুয়াল পদ্ধতি ও বাংলা কিউআরের পাশাপাশি অনলাইন পেমেন্ট।',
      ar: 'وحدات جديدة تُفعَّل من متجر الوحدات: الكتب والمحاضرات والفعاليات والأسئلة؛ الحملات والتبرعات مع صندوق زكاة منفصل؛ متجر مع التوصيل والتنزيل الآمن؛ دورات إلكترونية وبوابة خاصة للطالب؛ والدفع الإلكتروني إلى جانب الطرق اليدوية ورمز بنغلا QR.',
    },
    items: [
      { en: 'Knowledge: books, lectures and talks, events with invitation requests, and published answers to questions.', bn: 'জ্ঞানভান্ডার: বই, আলোচনা ও বয়ান, দাওয়াতের অনুরোধসহ অনুষ্ঠান, আর প্রশ্নের প্রকাশিত উত্তর।', ar: 'المعرفة: الكتب والمحاضرات والفعاليات مع طلبات الدعوة والأجوبة المنشورة على الأسئلة.' },
      { en: 'Community work: campaigns, donations with receipts, a zakat fund kept apart, volunteers and impact reports.', bn: 'কমিউনিটি কাজ: কর্মসূচি, রসিদসহ অনুদান, আলাদা যাকাত তহবিল, স্বেচ্ছাসেবক আর প্রভাবের রিপোর্ট।', ar: 'العمل المجتمعي: الحملات والتبرعات مع الإيصالات وصندوق زكاة منفصل والمتطوعون وتقارير الأثر.' },
      { en: 'Shop: products from the catalog, cart, orders, delivery charges, cash on delivery and secure downloads.', bn: 'দোকান: ক্যাটালগের পণ্য, কার্ট, অর্ডার, ডেলিভারি চার্জ, ক্যাশ অন ডেলিভারি আর নিরাপদ ডাউনলোড।', ar: 'المتجر: منتجات الكتالوج والسلة والطلبات ورسوم التوصيل والدفع عند الاستلام والتنزيل الآمن.' },
      { en: 'Online courses with lessons and progress, and a private portal where each student sees classes, fees and certificates.', bn: 'পাঠ ও অগ্রগতিসহ অনলাইন কোর্স, আর গোপন পোর্টাল যেখানে প্রত্যেক শিক্ষার্থী নিজের ক্লাস, ফি ও সার্টিফিকেট দেখে।', ar: 'دورات إلكترونية بالدروس والتقدّم، وبوابة خاصة يرى فيها كل طالب حصصه ورسومه وشهاداته.' },
      { en: 'Online payment through SSLCommerz (bKash, Nagad, Rocket, cards) and Stripe, always next to the manual methods and Bangla QR.', bn: 'SSLCommerz (বিকাশ, নগদ, রকেট, কার্ড) ও Stripe দিয়ে অনলাইন পেমেন্ট, সবসময় ম্যানুয়াল পদ্ধতি ও বাংলা কিউআরের পাশে।', ar: 'الدفع الإلكتروني عبر SSLCommerz (bKash وNagad وRocket والبطاقات) وStripe، دائمًا إلى جانب الطرق اليدوية ورمز بنغلا QR.' },
      { en: 'Newsletter with confirmed sign-ups, and a website assistant that answers from the site’s public information.', bn: 'নিশ্চিত সাবস্ক্রিপশনসহ নিউজলেটার, আর সাইটের প্রকাশ্য তথ্য থেকে উত্তর দেওয়া ওয়েবসাইট সহকারী।', ar: 'نشرة بريدية باشتراك مؤكَّد، ومساعد للموقع يجيب من المعلومات العامة للموقع.' },
    ],
  },
  {
    version: '0.6.0', date: '2026-11-29', time: '22:40', kind: 'feature', public: true,
    title: {
      en: 'Master platform: modules, tutoring programs, services, team and a new website look',
      bn: 'মাস্টার প্ল্যাটফর্ম: মডিউল, টিউটরিং প্রোগ্রাম, সার্ভিস, টিম আর ওয়েবসাইটের নতুন রূপ',
      ar: 'المنصة الشاملة: الوحدات وبرامج التدريس والخدمات والفريق ومظهر جديد للموقع',
    },
    summary: {
      en: 'The site is now a platform of modules you switch on or off: tutoring with programs and seminars, services with clients and jobs, a team, and a refreshed website with a booking chooser and this What’s new page.',
      bn: 'সাইটটি এখন মডিউলের একটি প্ল্যাটফর্ম, যেগুলো চালু বা বন্ধ করা যায়: প্রোগ্রাম ও সেমিনারসহ টিউটরিং, ক্লায়েন্ট ও কাজসহ সার্ভিস, টিম, আর বুকিং বাছাই ও এই “নতুন কী এসেছে” পেজসহ নতুন রূপের ওয়েবসাইট।',
      ar: 'أصبح الموقع منصة من وحدات تُفعَّل أو تُوقَف: التدريس مع البرامج والندوات، والخدمات مع العملاء والأعمال، والفريق، وموقع بمظهر متجدد مع اختيار نوع الحجز وصفحة «ما الجديد» هذه.',
    },
    items: [
      { en: 'Modules Store with presets (scholar, teacher, service business, online shop) and a menu grouped by business.', bn: 'প্রিসেটসহ মডিউল স্টোর (আলেম, শিক্ষক, সেবা প্রতিষ্ঠান, অনলাইন দোকান) আর ব্যবসা অনুযায়ী সাজানো মেনু।', ar: 'متجر الوحدات مع إعدادات جاهزة (عالم، معلم، شركة خدمات، متجر إلكتروني) وقائمة مجمّعة حسب النشاط.' },
      { en: 'Tutoring: programs and seminars with an enrolment window, enquiries that become students, fees and attendance.', bn: 'টিউটরিং: ভর্তির সময়সীমাসহ প্রোগ্রাম ও সেমিনার, আগ্রহী থেকে শিক্ষার্থী, ফি আর উপস্থিতি।', ar: 'التدريس: برامج وندوات بفترة تسجيل، واستفسارات تتحول إلى طلاب، والرسوم والحضور.' },
      { en: 'Services: leads that become clients, active jobs and AMC maintenance plans.', bn: 'সার্ভিস: লিড থেকে ক্লায়েন্ট, চলমান কাজ আর এএমসি রক্ষণাবেক্ষণ চুক্তি।', ar: 'الخدمات: عملاء محتملون يصبحون عملاء، وأعمال جارية، وعقود صيانة سنوية.' },
      { en: 'Team: members, assignments and payouts.', bn: 'টিম: সদস্য, কাজ ভাগ আর পরিশোধ।', ar: 'الفريق: الأعضاء والمهام والمدفوعات.' },
      { en: 'Website: a new look with header and footer settings, and a chooser between a tutoring class and a service booking.', bn: 'ওয়েবসাইট: হেডার ও ফুটারের সেটিংসসহ নতুন রূপ, আর টিউটরিং ক্লাস বা সার্ভিস বুকিংয়ের বাছাই।', ar: 'الموقع: مظهر جديد مع إعدادات الرأس والتذييل، واختيار بين حجز حصة تدريس أو حجز خدمة.' },
      { en: 'Pages: your own pages in three languages, in the menu or the footer; blog posts and media sorted by business.', bn: 'পাতা: তিন ভাষায় নিজের পাতা, মেনু বা ফুটারে; ব্যবসা অনুযায়ী ব্লগ আর মিডিয়া।', ar: 'الصفحات: صفحاتك الخاصة بثلاث لغات في القائمة أو التذييل، والمدونة والوسائط مصنّفة حسب النشاط.' },
      { en: 'What’s new: this page, the version in the footer, and a timeline in the dashboard that shows when each version went live.', bn: 'নতুন কী এসেছে: এই পেজ, ফুটারে ভার্সন, আর ড্যাশবোর্ডে প্রতিটি ভার্সন কখন লাইভ হলো তার সময়রেখা।', ar: 'ما الجديد: هذه الصفحة، ورقم الإصدار في التذييل، وخط زمني في لوحة التحكم يبيّن متى صار كل إصدار مباشرًا.' },
      { en: 'Control Center in Settings: setup progress, quick switches and the site’s health.', bn: 'সেটিংসে কন্ট্রোল সেন্টার: সেটআপের অগ্রগতি, দ্রুত সুইচ আর সাইটের অবস্থা।', ar: 'مركز التحكم في الإعدادات: تقدّم الإعداد والمفاتيح السريعة وحالة الموقع.' },
    ],
  },
  {
    version: '0.5.0', date: '2026-11-29', time: '20:16', pr: 64, kind: 'feature', public: false,
    title: { en: "A new dashboard: three languages, top-bar menus, money pages and more", bn: "নতুন ড্যাশবোর্ড: তিন ভাষা, টপ-বারের মেনু, টাকার পেজ ও আরও অনেক কিছু", ar: "لوحة تحكم جديدة: ثلاث لغات، قوائم الشريط العلوي، صفحات المال والمزيد" },
    summary: { en: "The dashboard speaks English, Bangla and Arabic (right to left), like the website. Language, text size and theme open from the top bar on hover.", bn: "ড্যাশবোর্ড এখন ওয়েবসাইটের মতো ইংরেজি, বাংলা ও আরবি (ডান থেকে বামে) ভাষায়। ভাষা, লেখার আকার আর থিম টপ-বারে মাউস রাখলেই খোলে।", ar: "لوحة التحكم الآن بالإنجليزية والبنغالية والعربية (من اليمين إلى اليسار) مثل الموقع. تُفتح اللغة وحجم النص والمظهر من الشريط العلوي عند تمرير المؤشر." },
    items: [
      { en: "Top bar: notification bell, search (press /), account menu and Account page, install as an app. The side menu folds away; Settings and the version sit at its foot.", bn: "টপ-বার: নোটিফিকেশন বেল, সার্চ (/ চাপুন), অ্যাকাউন্ট মেনু ও অ্যাকাউন্ট পেজ, অ্যাপ হিসেবে ইনস্টল। পাশের মেনু ভাঁজ করা যায়; নিচে সেটিংস আর ভার্সন।", ar: "الشريط العلوي: جرس الإشعارات، البحث (اضغط /)، قائمة الحساب وصفحة الحساب، التثبيت كتطبيق. القائمة الجانبية تُطوى، وفي أسفلها الإعدادات والإصدار." },
      { en: "Overview: live clock, prayer times with a countdown, sunrise and sunset, and the weather. Place and method are in Settings → Profile & business.", bn: "ওভারভিউ: চলমান ঘড়ি, কাউন্টডাউনসহ নামাজের সময়, সূর্যোদয়-সূর্যাস্ত আর আবহাওয়া। জায়গা ও পদ্ধতি সেটিংস → প্রোফাইল ও ব্যবসায়।", ar: "نظرة عامة: ساعة حية، مواقيت الصلاة مع عدّ تنازلي، الشروق والغروب، والطقس. المكان وطريقة الحساب في الإعدادات ← الملف الشخصي والنشاط." },
      { en: "Money: Payments, Reports, a catalog with service and product categories, promo codes, and an audit log in Settings → Security.", bn: "টাকা: পেমেন্ট, রিপোর্ট, সার্ভিস ও প্রোডাক্ট ক্যাটাগরিসহ ক্যাটালগ, প্রোমো কোড, আর সেটিংস → নিরাপত্তায় অডিট লগ।", ar: "المال: المدفوعات، التقارير، كتالوج بفئات الخدمات والمنتجات، رموز الخصم، وسجل التدقيق في الإعدادات ← الأمان." },
      { en: "Settings regrouped with section chips; Integrations hub with WhatsApp automation and tracking tags; Promotions (announcement bar, pop-up); Media showcase; campaign landing pages.", bn: "সেকশন চিপসহ নতুন করে সাজানো সেটিংস; হোয়াটসঅ্যাপ অটোমেশন ও ট্র্যাকিং ট্যাগসহ ইন্টিগ্রেশন হাব; প্রোমোশন (ঘোষণা বার, পপ-আপ); মিডিয়া শোকেস; ক্যাম্পেইন ল্যান্ডিং পেজ।", ar: "إعدادات مُعاد تنظيمها مع أزرار الأقسام؛ مركز التكاملات مع أتمتة واتساب ووسوم التتبع؛ العروض (شريط الإعلانات، النافذة المنبثقة)؛ معرض الوسائط؛ صفحات هبوط للحملات." },
    ],
  },
  {
    version: '0.4.0', date: '2026-11-29', time: '16:42', pr: 62, kind: 'feature', public: false,
    title: { en: "Modules and What’s new", bn: "মডিউল আর নতুন কী এসেছে", ar: "الوحدات وما الجديد" },
    summary: { en: "Settings → Profile & business → Modules: switch off bookings, teaching, billing, blog, reviews, the free guide or media. They leave the dashboard menu and the website; nothing is deleted.", bn: "সেটিংস → প্রোফাইল ও ব্যবসা → মডিউল: বুকিং, শিক্ষা, বিলিং, ব্লগ, রিভিউ, ফ্রি গাইড বা মিডিয়া বন্ধ করা যায়। ড্যাশবোর্ডের মেনু আর ওয়েবসাইট থেকে সরে যায়; কিছুই মোছে না।", ar: "الإعدادات ← الملف الشخصي والنشاط ← الوحدات: إيقاف الحجوزات أو التعليم أو الفواتير أو المدونة أو التقييمات أو الدليل المجاني أو الوسائط. تختفي من قائمة لوحة التحكم ومن الموقع، ولا يُحذف شيء." },
    items: [
      { en: "This page: every update of the site, with its version.", bn: "এই পেজ: সাইটের প্রতিটি আপডেট, ভার্সনসহ।", ar: "هذه الصفحة: كل تحديث للموقع مع رقم إصداره." },
    ],
  },
  {
    version: '0.3.0', date: '2026-11-29', time: '16:33', pr: 61, kind: 'improved', public: false,
    title: { en: "One Settings page and a shorter menu", bn: "এক জায়গায় সেটিংস আর ছোট মেনু", ar: "صفحة إعدادات واحدة وقائمة أقصر" },
    summary: { en: "Settings has tabs: Profile & business, Branding, Invoices & documents, Payments, Bookings, Reminders, Website & SEO, Integrations, Security & backup.", bn: "সেটিংসে ট্যাব: প্রোফাইল ও ব্যবসা, ব্র্যান্ডিং, ইনভয়েস ও ডকুমেন্ট, পেমেন্ট, বুকিং, রিমাইন্ডার, ওয়েবসাইট ও SEO, ইন্টিগ্রেশন, নিরাপত্তা ও ব্যাকআপ।", ar: "للإعدادات تبويبات: الملف الشخصي والنشاط، الهوية، الفواتير والمستندات، المدفوعات، الحجوزات، التذكيرات، الموقع وتحسين البحث، التكاملات، الأمان والنسخ الاحتياطي." },
    items: [
      { en: "Contact details, the logo and the payment methods are set once and used by the website, invoices and bookings.", bn: "যোগাযোগের তথ্য, লোগো আর পেমেন্ট মাধ্যম একবার দিলেই ওয়েবসাইট, ইনভয়েস আর বুকিং সবখানে ব্যবহার হয়।", ar: "بيانات التواصل والشعار وطرق الدفع تُضبط مرة واحدة ويستخدمها الموقع والفواتير والحجوزات." },
    ],
  },
  {
    version: '0.2.0', date: '2026-11-29', time: '16:13', pr: 60, kind: 'feature', public: true,
    title: { en: "Invoice languages and pay-in-advance items", bn: "ইনভয়েসের ভাষা আর অগ্রিম পরিশোধ", ar: "لغات الفواتير وبنود الدفع المسبق" },
    summary: { en: "Invoices and quotations print in English by default; English + Bangla, Bangla, English + Arabic or Arabic can be chosen.", bn: "ইনভয়েস ও কোটেশন ডিফল্টভাবে ইংরেজিতে; English + বাংলা, বাংলা, English + আরবি বা আরবি বাছা যায়।", ar: "تُطبع الفواتير وعروض الأسعار بالإنجليزية افتراضيًا، ويمكن اختيار الإنجليزية + البنغالية أو البنغالية أو الإنجليزية + العربية أو العربية." },
    items: [
      { en: "Items marked “Pay in advance” get their own total; invoices list every payment; optional add-ons are marked only until chosen.", bn: "“অগ্রিম পরিশোধ” আইটেমের আলাদা হিসাব; ইনভয়েসে প্রতিটি পেমেন্টের তালিকা; ঐচ্ছিক আইটেম বাছাই না হওয়া পর্যন্তই চিহ্নিত।", ar: "لبنود «الدفع المسبق» مجموعها الخاص؛ تعرض الفواتير كل دفعة؛ وتُعلَّم الإضافات الاختيارية فقط حتى يتم اختيارها." },
    ],
  },
  {
    version: '0.1.0', date: '2026-11-29', time: '15:50', pr: 59, kind: 'fix', public: true,
    title: { en: "Safer billing, bookings and sign-in", bn: "আরও নিরাপদ বিলিং, বুকিং ও লগইন", ar: "فوترة وحجوزات وتسجيل دخول أكثر أمانًا" },
    summary: { en: "Issued invoices and answered quotations keep their amounts; payments and refunds follow stricter rules.", bn: "ইস্যু করা ইনভয়েস আর উত্তর পাওয়া কোটেশনের অঙ্ক লক থাকে; পেমেন্ট ও রিফান্ডের নিয়ম আরও কড়া।", ar: "الفواتير الصادرة وعروض الأسعار التي تم الرد عليها تحتفظ بمبالغها؛ وتخضع المدفوعات والمبالغ المستردة لقواعد أدق." },
    items: [
      { en: "No double bookings across midnight; guests cancel only before the session; the owner cannot be locked out by others’ failed logins.", bn: "মাঝরাতে একই সময়ে দুটো বুকিং হয় না; গেস্ট শুধু সেশনের আগে বাতিল করতে পারে; অন্যদের ভুল লগইনে মালিক আটকে যান না।", ar: "لا حجز مزدوج عند منتصف الليل؛ يلغي الضيف فقط قبل الجلسة؛ ولا تُقفل حساب المالك محاولات دخول فاشلة من الآخرين." },
    ],
  },
];

export const CURRENT_VERSION = CHANGELOG[0].version;
/** Every kind, in the order the filters show them. */
export const CHANGE_KINDS: ChangeKind[] = ['feature', 'improved', 'fix', 'internal', 'removed'];
/** Entries for the website's /whats-new page. */
export const publicChanges = (list: Change[] = CHANGELOG) => list.filter(c => c.public);
/** Entries grouped by day, newest first (the timeline's sections); keeps the order inside a day. */
export const byDay = (list: Change[]): { date: string; changes: Change[] }[] => {
  const out: { date: string; changes: Change[] }[] = [];
  for (const c of list) {
    const last = out[out.length - 1];
    if (last?.date === c.date) last.changes.push(c);
    else out.push({ date: c.date, changes: [c] });
  }
  return out;
};
/** The text in a language (English when that language is empty). */
export const triIn = (t: Tri, l: 'en' | 'bn' | 'ar') => (t[l] || '').trim() || t.en;
/** When the version was merged, as an ISO time (date + time are Bangladesh time, UTC+6, no daylight saving). */
export const mergedAtOf = (c: Pick<Change, 'date' | 'time'>) => new Date(`${c.date}T${/^\d{2}:\d{2}$/.test(c.time) ? c.time : '12:00'}:00+06:00`).toISOString();
export const REPO_URL = 'https://github.com/alaminbd7598/portfolio';
