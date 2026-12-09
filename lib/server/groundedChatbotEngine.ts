import { SITE_CONFIG } from '../config/site';

export interface GroundedEngineContext {
  servicesSummary: string;
  workingHoursText: string;
  physicalLocation: string;
}

export interface GroundedChatTurn {
  role: 'user' | 'assistant';
  content: string;
}

export function detectIsSwahili(text: string, locale: 'en' | 'sw'): boolean {
  if (locale === 'sw') return true;
  const lower = text.toLowerCase();
  const swahiliIndicators = [
    'habari',
    'mambo',
    'jambo',
    'hujambo',
    'sasa',
    'shikamoo',
    'karibu',
    'asante',
    'tovuti',
    'huduma',
    'bei',
    'gharama',
    'kifurushi',
    'vifurushi',
    'pesa',
    'shilingi',
    'nukuu',
    'mradi',
    'miadi',
    'ushauri',
    'mawakili',
    'sheria',
    'duka',
    'malipo',
    'akili',
    'simu',
    'barua',
    'mnatoa',
    'naweza',
    'nataka',
    'mnapatikana',
    'wapi',
    'muda',
    'lini',
  ];

  return swahiliIndicators.some((word) =>
    new RegExp(`\\b${word}\\b`, 'i').test(lower)
  );
}

export function generateGroundedAgencyReply(
  latestQuery: string,
  history: GroundedChatTurn[],
  locale: 'en' | 'sw',
  context: GroundedEngineContext
): string {
  const query = latestQuery.trim().toLowerCase();
  const isSw = detectIsSwahili(latestQuery, locale);

  // Combine recent history for context
  const fullContext = history
    .map((h) => h.content.toLowerCase())
    .join(' ');

  // 1. Law Firm / Legal Website Inquiries
  if (
    /law firm|lawyer|advocate|legal|attorney|wakili|mawakili|sheria/.test(
      query
    ) ||
    (/how much|cost|price|bei|gharama/.test(query) &&
      /law firm|lawyer|advocate|legal|attorney|wakili|mawakili|sheria/.test(
        fullContext
      ))
  ) {
    if (isSw) {
      return (
        `Ndio kabisa! Katika **Charles Websites**, tunajenga tovuti maalum za **kampuni za mawakili na wanasheria** zenye muonekano wa heshima na uaminifu mkubwa.\n\n` +
        `Vipengele vya tovuti ya mawakili ni pamoja na:\n` +
        `- **Kurasa za Maeneo ya Sheria** (Corporate, Commercial, Litigation, Conveyance, Family Law, n.k.)\n` +
        `- **Wasifu wa Mawakili & Ushahidi** wa kufuzu na uzoefu wa kisheria\n` +
        `- **Mfumo wa Kuweka Miadi Mtandaoni** (Online Consultation Booking na Google Meet au ofisini)\n` +
        `- **Ujumbe wa WhatsApp wa Haraka** na fomu salama za mawasiliano\n` +
        `- **SEO ya Kisheria** ili kampuni yako ionekane mwanzo Google\n\n` +
        `Vifurushi vya tovuti za kisheria huanzia **Business Package (KES 52,660)** au **Premium Custom Quote** kwa kampuni zenye ofisi nyingi. Unaweza kubonyeza **Omba Nukuu** hapa chini au kuweka miadi nasi!`
      );
    }
    return (
      `Yes, absolutely! At **Charles Websites**, we specialize in high-trust, prestigious websites for **law firms, advocates, and legal consultancies**.\n\n` +
      `Key legal website features we build:\n` +
      `- **Practice Area Pages**: Dedicated pages for Corporate Law, Litigation, Conveyance, Commercial, Family Law, etc.\n` +
      `- **Advocate Profiles**: Professional attorney bios, bar admissions, and credentials.\n` +
      `- **Online Consultation Booking**: Direct booking system for clients via Google Meet or in-person at your chambers.\n` +
      `- **Confidential Inquiry Routing & WhatsApp**: Secure consultation request forms and instant WhatsApp links.\n` +
      `- **Legal SEO & Mobile-First Design**: Optimized to rank for legal searches in Kenya.\n\n` +
      `Law firm websites typically fit our **Business Package (KES 52,660)** or **Premium Custom Solution** for multi-partner firms. Would you like a tailored quotation or to book a strategy call?`
    );
  }

  // 2. Pricing, Packages, Cost & Budget Inquiries
  if (
    /price|cost|package|packages|pricing|starter|business|premium|budget|rate|how much|fee|quote|kes|bei|gharama|kifurushi|vifurushi|shilingi/.test(
      query
    )
  ) {
    if (isSw) {
      return (
        `Hapa kuna vifurushi vyetu rasmi vya uwazi vya tovuti katika **Charles Websites**:\n\n` +
        `- **Starter Package — KES 39,890**:\n` +
        `  Kurasa 4 (Home, Kuhusu Sisi, Huduma, Mawasiliano), muundo safi wa simu na kompyuta, basic SEO, blogu, na kitufe cha WhatsApp.\n\n` +
        `- **Business Package (Maarufu Zaidi) — KES 52,660**:\n` +
        `  Kurasa 4–7 maalum, muundo wa kisasa, uboreshaji wa kasi, usaidizi wa lugha EN/SW, marekebisho ya usanifu, na AI Chatbot iliyounganishwa.\n\n` +
        `- **Premium Package — Nukuu Maalum (kutoka KES 65,000+)**:\n` +
        `  Hadi kurasa 10+, mifumo ya kibiashara, malipo ya mtandaoni (M-Pesa STK Push & Paystack), mifumo ya miadi, na duka la mtandaoni (e-commerce).\n\n` +
        `Malipo yetu ni 50% kuanza na 50% baada ya mradi kukamilika na kuridhika. Bonyeza **Omba Nukuu** hapa chini ili timu yetu ikutumie makadirio rasmi!`
      );
    }
    return (
      `Here is our verified, transparent pricing for website development at **Charles Websites**:\n\n` +
      `- **Starter Package — KES 39,890**:\n` +
      `  4 essential pages (Home, About, Services, Contact), clean responsive mobile design, basic SEO, blog section, and WhatsApp integration. Ideal for startups.\n\n` +
      `- **Business Package (Most Popular) — KES 52,660**:\n` +
      `  4–7 pages, modern custom brand design, Core Web Vitals speed optimization, bilingual EN/SW support, and an integrated AI Chatbot for lead capture.\n\n` +
      `- **Premium Package — Custom Quote (from KES 65,000+)**:\n` +
      `  Up to 10+ pages, custom web systems, e-commerce with automated M-Pesa STK push & Paystack checkout, booking calendars, and advanced conversion SEO.\n\n` +
      `We work on a flexible 50% deposit and 50% upon milestone completion. Click **Request Quotation** below or check **/pricing** to compare details!`
    );
  }

  // 3. E-Commerce, Online Store & M-Pesa Integration
  if (
    /mpesa|m-pesa|e-commerce|ecommerce|store|shop|selling|online store|daraja|stk push|paystack|payment|checkout|duka|mauzo|malipo/.test(
      query
    )
  ) {
    if (isSw) {
      return (
        `Tunatengeneza **maduka ya mtandaoni (E-Commerce)** yenye usalama wa hali ya juu na mifumo ya malipo ya kiotomatiki nchini Kenya:\n\n` +
        `- **M-Pesa STK Push ya Papo Hapo**: Mteja anaweka namba yake ya simu kwenye tovuti na kuona ujumbe wa kuweka PIN ya M-Pesa papo hapo kupitia Safaricom Daraja API.\n` +
        `- **Kadi za Benki kupitia Paystack**: Visa, Mastercard na mbinu nyingine za kimataifa.\n` +
        `- **Usimamizi wa Bidhaa & Oda**: Dashibodi rahisi ya kuongeza bidhaa, kudhibiti hisa (inventory), na kufuatilia oda.\n` +
        `- **Arifa za Barua Pepe & SMS**: Wewe na mteja mnapata uthibitisho wa oda papo hapo.\n\n` +
        `Je, ungependa duka la bidhaa za aina gani? Unaweza kubonyeza **Omba Nukuu** au kututumia ujumbe kwenye WhatsApp (**${SITE_CONFIG.whatsappDisplay}**)!`
      );
    }
    return (
      `We build high-converting **E-Commerce websites** with seamless local Kenyan and international payment gateways:\n\n` +
      `- **Automated M-Pesa STK Push**: Powered by the Safaricom Daraja API. Shoppers enter their phone number at checkout and receive an instant M-Pesa PIN prompt.\n` +
      `- **Card Payments via Paystack**: Secure Visa, Mastercard, and bank transfer support.\n` +
      `- **Product & Inventory Management**: Intuitive admin dashboard to add items, track stock, set discounts, and process shipments.\n` +
      `- **Instant Order Notifications**: Automated email and WhatsApp confirmations for every completed purchase.\n\n` +
      `What products are you planning to sell? Click **Request Quotation** below or message us directly on WhatsApp (**${SITE_CONFIG.whatsappDisplay}**) to get started!`
    );
  }

  // 4. Services Offered & "What do you do?"
  if (
    /services|service|what do you do|what do you offer|huduma|huduma gani|kazi zenu|mnatoa/.test(
      query
    )
  ) {
    if (isSw) {
      return (
        `Katika **Charles Websites**, tunatoa huduma 7 kuu za kidijitali kukuza biashara yako:\n\n` +
        `1. **Ubunifu na Uundaji wa Tovuti**: Tovuti za kisasa za biashara, makampuni ya mawakili, kliniki, na taasisi.\n` +
        `2. **Ubunifu wa Michoro (Graphic Design)**: Nembo (logos), utambulisho wa chapa, na mabango ya kibiashara.\n` +
        `3. **Mifumo ya AI & Automation**: Uendeshaji otomatiki wa mtiririko wa kazi na wateja.\n` +
        `4. **Uundaji wa AI Chatbot**: Chatbots kama hii zenye sauti, Kiswahili/Kiingereza, na kukusanya nukuu za wateja 24/7.\n` +
        `5. **Mifumo Maalum ya Software & Apps**: Mifumo ya wavuti, programu za simu za Android/iOS, na CRM/ERP.\n` +
        `6. **Matengenezo & Uboreshaji wa Kasi**: Usalama, nakala rudufu (backups), na kasi ya tovuti.\n` +
        `7. **Masuluhisho ya Kidijitali & SEO**: E-Commerce, malipo ya M-Pesa, na kuifanya tovuti yako ionekane ukurasa wa kwanza Google.\n\n` +
        `Ni huduma ipi ungependa kuijadili leo?`
      );
    }
    return (
      `**Charles Websites** provides 7 verified engineering and digital growth services for businesses across Kenya and internationally:\n\n` +
      `1. **Website Design & Development**: Custom, mobile-first websites for businesses, law firms, clinics, and enterprises.\n` +
      `2. **Graphic Design & Brand Identity**: Professional logos, branding kits, and marketing assets.\n` +
      `3. **AI Automation**: Intelligent customer triage, lead routing, and workflow automation.\n` +
      `4. **AI Chatbot Development**: Custom trained bilingual (EN/SW) sales & customer service chatbots with voice capabilities.\n` +
      `5. **Custom Software & Mobile App Development**: Web applications, Android/iOS apps, portals, and REST APIs.\n` +
      `6. **Website Maintenance & Optimization**: 24/7 security hardening, Core Web Vitals speed optimization, and backups.\n` +
      `7. **Digital Solutions & E-Commerce**: Online stores with M-Pesa STK push & Paystack checkout, plus technical SEO.\n\n` +
      `Which service can we assist you with today? Feel free to ask about any package or book a consultation!`
    );
  }

  // 5. Turnaround Time & Project Duration
  if (
    /time|how long|duration|timeline|turnaround|days|weeks|muda|siku|inachukua|haraka|lini/.test(
      query
    )
  ) {
    if (isSw) {
      return (
        `Muda wetu wa kukamilisha tovuti unategemea ukubwa wa kifurushi:\n\n` +
        `- **Starter Package (Kurasa 4)**: Huchukua **siku 5 hadi 7 za kazi**.\n` +
        `- **Business Package (Kurasa 4–7 + AI Chatbot)**: Huchukua **siku 7 hadi 14 za kazi**.\n` +
        `- **Premium & E-Commerce / Custom Software**: Huchukua **wiki 2 hadi 4**, kulingana na ugumu wa mifumo na malipo.\n\n` +
        `Tunaanza kazi mara tu baada ya kupokea maelezo ya mradi na 50% ya malipo ya awali, na unahusishwa katika kila hatua ya uhakiki.`
      );
    }
    return (
      `Our delivery timelines are fast, structured, and dependable:\n\n` +
      `- **Starter Package (4 pages)**: Typically completed in **5 to 7 business days**.\n` +
      `- **Business Package (4–7 pages + AI Chatbot)**: Completed in **7 to 14 business days**.\n` +
      `- **Premium E-Commerce & Custom Software**: Usually **2 to 4 weeks**, depending on custom features and API integrations.\n\n` +
      `We begin design drafts within 48 hours of your project kickoff, providing review links so you can guide the development every step of the way.`
    );
  }

  // 6. Consultations, Booking & Meetings
  if (
    /book|appointment|consult|consultation|meet|meeting|call|schedule|ongea|miadi|ushauri|kutana/.test(
      query
    )
  ) {
    if (isSw) {
      return (
        `Unaweza kuweka miadi ya mashauriano bila malipo na Charles Websites kwa urahisi kabisa!\n\n` +
        `Tunatoa aina mbili za mashauriano:\n` +
        `1. **Mkutano wa Video wa Mtandaoni (Google Meet)**: Rahisi na unapatikana popote ulipo.\n` +
        `2. **Mkutano wa Ana kwa Ana**: Ofisini kwetu **${context.physicalLocation}** (${context.workingHoursText} EAT).\n\n` +
        `Bofya **/book-appointment** au bonyeza kiungo hapa chini ili uchague tarehe na muda unaokufaa zaidi!`
      );
    }
    return (
      `You can book a direct consultation with the **Charles Websites** engineering team at any time!\n\n` +
      `We offer two meeting formats:\n` +
      `1. **Online Video Consultation (Google Meet)**: Convenient for discussing your project requirements, scope, and mockups.\n` +
      `2. **In-Person Meeting**: At our offices at **${context.physicalLocation}** (${context.workingHoursText} EAT).\n\n` +
      `Visit **/book-appointment** or use the consultation link below to pick your preferred date and time!`
    );
  }

  // 7. Custom Software, Mobile Apps & Web Systems
  if (
    /software|mobile app|app|application|portal|crm|erp|system|mfumo|programu/.test(
      query
    )
  ) {
    if (isSw) {
      return (
        `Ndiyo, timu yetu ya wahandisi inatengeneza **mifumo maalum ya programu (Custom Software)** na **programu za simu (Mobile Apps)**:\n\n` +
        `- **Web Applications & Portals**: Mifumo ya usimamizi wa biashara, portali za wateja, mifumo ya shule, na CRM/ERP.\n` +
        `- **Mobile Apps (Android & iOS)**: Programu zenye kasi na muundo wa kisasa kwa wateja wako.\n` +
        `- **REST APIs & Database Architecture**: Mifumo inayounganisha malipo ya M-Pesa, SMS, barua pepe, na hifadhidata za MySQL.\n\n` +
        `Tuambie kwa ufupi mfumo wako unalenga kufanya nini kwa kubonyeza **Omba Nukuu** hapa chini!`
      );
    }
    return (
      `Yes, our engineering team designs and develops bespoke **Custom Software** and **Mobile Applications**:\n\n` +
      `- **Web Applications & Portals**: High-performance internal portals, customer portals, CRM/ERP platforms, and dashboard systems.\n` +
      `- **Mobile Applications (Android & iOS)**: Native and cross-platform apps tailored for African and global mobile consumers.\n` +
      `- **APIs & Backend Architecture**: Scalable REST APIs with automated M-Pesa integration, SMS gateways, and secure MySQL data layers.\n\n` +
      `What is the core workflow your software needs to automate? Click **Request Quotation** below or share your project details to get a scope breakdown!`
    );
  }

  // 8. Contact Details, WhatsApp & Location
  if (
    /contact|phone|whatsapp|email|location|office|where|address|namba|simu|wapi|ofisi|barua pepe|mawasiliano/.test(
      query
    )
  ) {
    if (isSw) {
      return (
        `Hapa kuna maelezo rasmi ya mawasiliano ya **Charles Websites**:\n\n` +
        `- **WhatsApp / Simu**: **${SITE_CONFIG.whatsappDisplay}** au **${SITE_CONFIG.phoneDisplay}**\n` +
        `- **Barua Pepe**: **${SITE_CONFIG.email}**\n` +
        `- **Eneo la Ofisi**: **${context.physicalLocation}**\n` +
        `- **Saa za Kazi**: **${context.workingHoursText} EAT**\n\n` +
        `Unaweza kututumia ujumbe wa WhatsApp sasa hivi au kuweka miadi ya mtandaoni kwa **/book-appointment**.`
      );
    }
    return (
      `Here is the official contact information for **Charles Websites**:\n\n` +
      `- **WhatsApp / Phone**: **${SITE_CONFIG.whatsappDisplay}** (or **${SITE_CONFIG.phoneDisplay}**)\n` +
      `- **Email**: **${SITE_CONFIG.email}**\n` +
      `- **Location**: **${context.physicalLocation}**\n` +
      `- **Hours**: **${context.workingHoursText} EAT**\n\n` +
      `You can message us on WhatsApp anytime for an instant response, or book a consultation at **/book-appointment**!`
    );
  }

  // 9. Quotation Request
  if (/quote|quotation|nukuu|makadirio|brief|estimate/.test(query)) {
    if (isSw) {
      return (
        `Unaweza kuomba nukuu rasmi ya mradi wako mara moja! Bonyeza kitufe cha **Omba Nukuu** hapo juu au kwenye kitufe cha chini ya gumzo hili kujaza maelezo yako mafupi (Jina, Simu, Huduma na Maelezo ya Mradi).\n\n` +
        `Timu yetu ya kiufundi itaandaa makadirio sahihi ya gharama na muda kulingana na mahitaji yako na kuwasiliana nawe kupitia WhatsApp au simu.`
      );
    }
    return (
      `You can request a personalized project quote right away! Click the **Request Quotation** button inside this chat to share your name, phone/WhatsApp number, service needed, and project details.\n\n` +
      `Our engineering team will review your specifications and prepare an exact proposal with transparent pricing and milestone schedules.`
    );
  }

  // 10. Greetings & Friendly Openers
  if (
    /^(hi|hello|hey|jambo|habari|mambo|sasa|shikamoo|good morning|good afternoon|good evening|who are you|what is this)/.test(
      query
    )
  ) {
    if (isSw) {
      return (
        `Habari! Karibu **Charles Websites**. Mimi ni **Msaidizi wa AI wa Charles Websites**.\n\n` +
        `Tunajenga tovuti za kisasa, maduka ya mtandaoni yenye M-Pesa, programu za simu na kompyuta, pamoja na mifumo ya AI kukuza biashara yako nchini Kenya na kimataifa.\n\n` +
        `Je, ungependa kuuliza kuhusu huduma zetu, bei za vifurushi, au unataka nukuu ya mradi wako mpya?`
      );
    }
    return (
      `Hello! Welcome to **Charles Websites**. I am the **Charles Websites AI Assistant**.\n\n` +
      `We build high-performing custom business websites, e-commerce platforms with M-Pesa integration, custom software, and AI automation systems for growing companies in Kenya and worldwide.\n\n` +
      `How can I help you today? You can ask about our packages (starting from KES 39,890), request a quote, or ask about specific features like legal websites, online stores, or mobile apps!`
    );
  }

  // 11. Default Helpful Fallback
  if (isSw) {
    return (
      `Asante kwa swali lako kuhusu **Charles Websites**!\n\n` +
      `Tunatoa huduma za kitaalamu za uundaji wa tovuti (kuanzia **KES 39,890**), mifumo ya maduka ya mtandaoni yenye M-Pesa, programu za simu, na mifumo ya AI.\n\n` +
      `Ili tukusaidie kwa usahihi zaidi:\n` +
      `- Bonyeza **Omba Nukuu** hapo juu ili kushiriki maelezo ya mradi wako.\n` +
      `- Weka miadi ya mashauriano mtandaoni kwenye **/book-appointment**.\n` +
      `- Wasiliana nasi moja kwa moja kwenye WhatsApp: **${SITE_CONFIG.whatsappDisplay}**.`
    );
  }

  return (
    `Thank you for reaching out to **Charles Websites**!\n\n` +
    `We provide end-to-end web engineering, custom software, e-commerce with M-Pesa STK push, and AI solutions with transparent packages starting from **KES 39,890**.\n\n` +
    `To assist you with your specific project:\n` +
    `- Click **Request Quotation** inside this widget to submit your brief directly to our team.\n` +
    `- Book a strategy consultation at **/book-appointment** (online via Google Meet or in Nairobi).\n` +
    `- Or message us directly on WhatsApp at **${SITE_CONFIG.whatsappDisplay}** for an instant reply!`
  );
}
