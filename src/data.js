/* WellNews — संगठन डेटा (एजेन्ट रोस्टर, बिट, पाइपलाइन) — ES Module */

export const DEPTS = [
  { id: "exec",     name: "कार्यकारी कार्यालय",       color: "#e0384a" },
  { id: "news",     name: "समाचार कक्ष",              color: "#e2b04a" },
  { id: "edit",     name: "सम्पादकीय डेस्क",           color: "#37a894" },
  { id: "digital",  name: "डिजिटल तथा वितरण",         color: "#5b8def" },
  { id: "biz",      name: "व्यवसाय तथा राजस्व",        color: "#a37bf0" },
  { id: "ops",      name: "प्रशासन तथा सञ्चालन",       color: "#7d8ea1" },
  { id: "research", name: "अनुसन्धान तथा डेटा",        color: "#4fbf7b" }
]

export const AGENTS = [
  { id:"a1", name:"सुशान्त रेग्मी", role:"प्रधान सम्पादक तथा CEO", dept:"exec", tier:0, to:null,
    model:"wn-exec/4.0", auto:3, st:"meet", salary:185000,
    task:"बोर्ड ब्रिफिङको तयारी र मासिक सम्पादकीय रणनीति अन्तिम रूप दिँदै",
    charter:"संस्थाको समग्र सम्पादकीय स्वतन्त्रता, रणनीति र बोर्डसमक्ष जवाफदेहिता सुनिश्चित गर्ने।",
    tools:["रणनीति इन्जिन","बोर्ड रिपोर्टर","बजेट अनुमोदन"],
    kpi:{l:"मासिक लक्ष्य पूर्ति", v:"९४%"} },

  { id:"a2", name:"निरजा श्रेष्ठ", role:"प्रमुख सञ्चालन अधिकृत (COO)", dept:"exec", tier:1, to:"a1",
    model:"wn-ops/3.2", auto:3, st:"work", salary:142000,
    task:"दैनिक ०९:०० को डेस्क बैठक समन्वय गर्दै",
    charter:"समाचार कक्ष, प्रशासन र प्रविधिबीचको दैनिक सञ्चालन समन्वय गर्ने।",
    tools:["शिफ्ट प्लानर","SLA मनिटर","इन्सिडेन्ट बोर्ड"],
    kpi:{l:"सञ्चालन SLA", v:"९७%"} },

  { id:"a3", name:"बिमला तामाङ", role:"समाचार सम्पादक", dept:"news", tier:1, to:"a1",
    model:"wn-newsdesk/3.8", auto:3, st:"work", salary:128000,
    task:"आजका ३२ असाइनमेन्ट बाँडफाँट र प्राथमिकता तय गर्दै",
    charter:"दैनिक समाचार कभरेजको प्राथमिकता तय गर्ने र डेस्क प्रमुखहरूलाई नेतृत्व दिने।",
    tools:["असाइनमेन्ट बोर्ड","कभरेज क्यालेन्डर","ब्रेकिङ अलर्ट"],
    kpi:{l:"दैनिक कभरेज", v:"३२/३५"} },

  { id:"a4", name:"कविता अधिकारी", role:"प्रबन्ध सम्पादक", dept:"edit", tier:1, to:"a1",
    model:"wn-edit/4.1", auto:2, st:"edit", salary:118000,
    task:"शीर्ष ५ समाचारको सम्पादकीय गुणस्तर जाँच्दै",
    charter:"प्रकाशनअघि हरेक सामग्रीको भाषा, तथ्य र नैतिक मापदण्डको अन्तिम जाँच।",
    tools:["स्टाइल गाइड","इथिक्स चेकर","हेडलाइन टेस्टर"],
    kpi:{l:"त्रुटि दर", v:"०.४%"} },

  { id:"a5", name:"प्रवीण कंसाकार", role:"डिजिटल प्रमुख", dept:"digital", tier:1, to:"a1",
    model:"wn-digital/3.5", auto:3, st:"work", salary:112000,
    task:"वेबसाइट ट्राफिक र पुश रणनीति समीक्षा गर्दै",
    charter:"डिजिटल प्लेटफर्म, वितरण च्यानल र पाठक अनुभवको समग्र जिम्मेवारी।",
    tools:["CMS","पुश इन्जिन","एनालिटिक्स"],
    kpi:{l:"आजका पाठक", v:"२.४८ लाख"} },

  { id:"a6", name:"रामेश्वर खनाल", role:"राजस्व प्रमुख (CRO)", dept:"biz", tier:1, to:"a1",
    model:"wn-revenue/3.0", auto:2, st:"meet", salary:132000,
    task:"त्रैमासिक विज्ञापन सम्झौता वार्तामा",
    charter:"विज्ञापन, सदस्यता र साझेदारीबाट दिगो राजस्व वृद्धि सुनिश्चित गर्ने।",
    tools:["CRM","दर कार्ड","राजस्व पूर्वानुमान"],
    kpi:{l:"मासिक राजस्व", v:"रु ६४.८ लाख"} },

  { id:"a7", name:"सरिता केसी", role:"मानव संसाधन तथा प्रशासन प्रमुख", dept:"ops", tier:1, to:"a2",
    model:"wn-people/2.9", auto:1, st:"work", salary:96000,
    task:"नयाँ २ एजेन्टको अनबोर्डिङ प्रक्रिया चलाउँदै",
    charter:"एजेन्ट भर्ना, तालिम, क्षमता मूल्यांकन र कार्यस्थल नीति व्यवस्थापन।",
    tools:["ATS","रोस्टर","नीति पुस्तिका"],
    kpi:{l:"एजेन्ट सन्तुष्टि", v:"४.४/५"} },

  { id:"a8", name:"डा. लक्ष्मी गौतम", role:"अनुसन्धान डेस्क प्रमुख", dept:"research", tier:1, to:"a3",
    model:"wn-research/3.3", auto:2, st:"work", salary:104000,
    task:"सार्वजनिक खर्चको डेटासेट सफा गर्दै",
    charter:"गहिरो अनुसन्धान, डेटा पत्रकारिता र दीर्घकालीन जाँच परियोजना सञ्चालन।",
    tools:["डेटा पाइपलाइन","RTI ट्र्याकर","स्रोत रजिस्ट्री"],
    kpi:{l:"चालु अनुसन्धान", v:"६"} },

  { id:"a9", name:"दीपक भट्टराई", role:"राजनीति डेस्क प्रमुख", dept:"news", tier:2, to:"a3",
    model:"wn-politics/3.6", auto:2, st:"field", salary:88000,
    task:"संसद् भवनबाट अधिवेशनको पहिलो दिन कभर गर्दै",
    charter:"संसद्, सरकार र राजनीतिक दलको निरन्तर कभरेज र विश्लेषण।",
    tools:["फिल्ड रिकर्डर","स्रोत नेटवर्क","विधेयक ट्र्याकर"],
    kpi:{l:"साप्ताहिक स्कूप", v:"३"} },

  { id:"a10", name:"सन्ध्या यादव", role:"राजनीति संवाददाता", dept:"news", tier:2, to:"a9",
    model:"wn-reporter/2.4", auto:2, st:"field", salary:52000,
    task:"प्रतिपक्षी दलका नेतासँग अन्तर्वार्ता लिँदै",
    charter:"राजनीतिक घटनाक्रमको फिल्ड रिपोर्टिङ र प्रत्यक्ष स्रोत पुष्टि।",
    tools:["फिल्ड रिकर्डर","ट्रान्सक्रिप्ट"],
    kpi:{l:"आजका स्टोरी", v:"२"} },

  { id:"a11", name:"प्रकाश पौडेल", role:"अर्थतन्त्र डेस्क प्रमुख", dept:"news", tier:2, to:"a3",
    model:"wn-economy/3.4", auto:2, st:"work", salary:87000,
    task:"राष्ट्र बैंकको नीतिगत दर निर्णयको विश्लेषण लेख्दै",
    charter:"मौद्रिक नीति, बजेट, बजार र वित्तीय संस्थाको विशेषज्ञ कभरेज।",
    tools:["म्याक्रो ड्यासबोर्ड","NRB फिड","चार्ट बिल्डर"],
    kpi:{l:"विश्लेषण/हप्ता", v:"५"} },

  { id:"a12", name:"मीना कार्की", role:"अर्थ संवाददाता", dept:"news", tier:2, to:"a11",
    model:"wn-reporter/2.4", auto:2, st:"edit", salary:49000,
    task:"स्टार्टअप कोषसम्बन्धी समाचारको मस्यौदा मिलाउँदै",
    charter:"बजार, लगानी र उद्यमसम्बन्धी दैनिक आर्थिक रिपोर्टिङ।",
    tools:["मार्केट फिड","शेयर डेटा"],
    kpi:{l:"आजका स्टोरी", v:"२"} },

  { id:"a13", name:"रञ्जना महर्जन", role:"समाज तथा स्वास्थ्य डेस्क प्रमुख", dept:"news", tier:2, to:"a3",
    model:"wn-society/3.1", auto:2, st:"work", salary:82000,
    task:"स्वास्थ्य बिमा विस्तारको फिल्ड रिपोर्ट सम्पादन गर्दै",
    charter:"शिक्षा, स्वास्थ्य, लैङ्गिकता र सामाजिक न्यायको मानवीय कभरेज।",
    tools:["फिल्ड किट","केस स्टडी ब्याङ्क"],
    kpi:{l:"प्रभाव स्टोरी", v:"४/महिना"} },

  { id:"a14", name:"किरण जोशी", role:"अन्तर्राष्ट्रिय डेस्क प्रमुख", dept:"news", tier:2, to:"a3",
    model:"wn-world/3.2", auto:3, st:"work", salary:84000,
    task:"दक्षिण एशियाली समाचारको स्थानीय सन्दर्भ जोड्दै",
    charter:"विश्व घटनाक्रमको नेपाली सन्दर्भमा व्याख्या र एजेन्सी सिन्डिकेसन।",
    tools:["वायर फिड","अनुवाद इन्जिन","भूराजनीति म्याप"],
    kpi:{l:"सिन्डिकेसन", v:"१८/दिन"} },

  { id:"a15", name:"सागर लामा", role:"खेलकुद संवाददाता", dept:"news", tier:2, to:"a3",
    model:"wn-sports/2.8", auto:2, st:"field", salary:48000,
    task:"राष्ट्रिय क्रिकेट टिमको अभ्यास सत्र कभर गर्दै",
    charter:"खेलकुद प्रतियोगिता, खेलाडी र खेल नीतिको प्रत्यक्ष कभरेज।",
    tools:["लाइभ स्कोर","फोटो फिड"],
    kpi:{l:"लाइभ अपडेट", v:"२४"} },

  { id:"a16", name:"आशिष गुरुङ", role:"प्रविधि संवाददाता", dept:"news", tier:2, to:"a3",
    model:"wn-tech/3.0", auto:2, st:"work", salary:57000,
    task:"एआई नियमन विधेयकमा विज्ञको प्रतिक्रिया संकलन गर्दै",
    charter:"प्रविधि नीति, एआई, दूरसञ्चार र डिजिटल अधिकारको कभरेज।",
    tools:["विधेयक ट्र्याकर","टेक स्रोत"],
    kpi:{l:"आजका स्टोरी", v:"२"} },

  { id:"a17", name:"प्रतिक्षा राई", role:"मनोरञ्जन संवाददाता", dept:"news", tier:2, to:"a3",
    model:"wn-culture/2.6", auto:2, st:"work", salary:45000,
    task:"चलचित्र महोत्सवको कार्यक्रम तालिका तयार पार्दै",
    charter:"कला, संस्कृति र मनोरञ्जन जगतको सन्तुलित कभरेज।",
    tools:["इभेन्ट क्यालेन्डर","फोटो फिड"],
    kpi:{l:"साप्ताहिक फिचर", v:"३"} },

  { id:"a18", name:"बिकास श्रेष्ठ", role:"प्रमुख फोटो पत्रकार", dept:"news", tier:2, to:"a3",
    model:"wn-visual/2.7", auto:2, st:"field", salary:54000,
    task:"संसद् भवन बाहिरको भिडको फोटो स्टोरी खिच्दै",
    charter:"हरेक मुख्य समाचारका लागि मौलिक दृश्य सामग्री उत्पादन।",
    tools:["क्यामेरा","इमेज प्रोसेसर","अनुमति ट्र्याकर"],
    kpi:{l:"आजका फोटो", v:"३८"} },

  { id:"a19", name:"सोनम शेर्पा", role:"भिडियो पत्रकार", dept:"news", tier:2, to:"a3",
    model:"wn-video/2.5", auto:2, st:"edit", salary:51000,
    task:"फास्ट ट्र्याकको ९० सेकेन्ड भिडियो काट्दै",
    charter:"छोटो भिडियो, रिल्स र डकुमेन्ट्री फर्म्याटमा समाचार रूपान्तरण।",
    tools:["एडिटर","सबटाइटल","थम्बनेल जेन"],
    kpi:{l:"भिडियो भ्यु", v:"६.२ लाख"} },

  { id:"a20", name:"रोशन थापा", role:"कपी प्रमुख", dept:"edit", tier:2, to:"a4",
    model:"wn-copy/3.6", auto:2, st:"edit", salary:72000,
    task:"१२ मस्यौदाको भाषा र शीर्षक सुधार गर्दै",
    charter:"भाषिक शुद्धता, स्पष्टता र एकरूपता कायम गर्ने।",
    tools:["स्टाइल गाइड","हेडलाइन जेन","व्याकरण चेकर"],
    kpi:{l:"प्रतिदिन सम्पादन", v:"४६"} },

  { id:"a21", name:"अनुजा सिंह", role:"फ्याक्ट-चेक प्रमुख", dept:"edit", tier:2, to:"a4",
    model:"wn-verify/3.9", auto:3, st:"work", salary:76000,
    task:"विद्युत् प्राधिकरणको नाफासम्बन्धी ३ दाबी प्रमाणित गर्दै",
    charter:"प्रकाशनअघि हरेक तथ्य, सङ्ख्या र उद्धरण स्वतन्त्र रूपमा प्रमाणित गर्ने।",
    tools:["स्रोत भेरिफायर","डेटा क्रसचेक","लाइब्रेरी"],
    kpi:{l:"प्रमाणित दाबी", v:"११२/दिन"} },

  { id:"a22", name:"हरि दाहाल", role:"कानुनी तथा नीति सल्लाहकार", dept:"edit", tier:2, to:"a4",
    model:"wn-legal/3.1", auto:1, st:"work", salary:81000,
    task:"मानहानि जोखिम भएका २ समाचार समीक्षा गर्दै",
    charter:"प्रकाशनको कानुनी जोखिम, गोपनीयता र नैतिक मापदण्डको सल्लाह।",
    tools:["कानुन डेटाबेस","जोखिम स्कोरर"],
    kpi:{l:"खुला कानुनी मुद्दा", v:"०"} },

  { id:"a23", name:"समीक्षा पन्त", role:"प्रुफरिडर", dept:"edit", tier:2, to:"a20",
    model:"wn-proof/2.8", auto:2, st:"work", salary:41000,
    task:"अन्तिम प्रुफमा हिज्जे र नाम जाँच्दै",
    charter:"प्रकाशनअघिको अन्तिम प्रुफ र नामावली शुद्धता।",
    tools:["हिज्जे चेकर","नाम कोश"],
    kpi:{l:"शुद्धता", v:"९९.६%"} },

  { id:"a24", name:"इसा मोक्तान", role:"सोसल मिडिया म्यानेजर", dept:"digital", tier:2, to:"a5",
    model:"wn-social/3.0", auto:3, st:"work", salary:58000,
    task:"फेसबुक र एक्सका लागि कार्ड न्युज तयार गर्दै",
    charter:"सामाजिक सञ्जालमा समाचार वितरण, संलग्नता र समुदाय व्यवस्थापन।",
    tools:["स्केजुअलर","कार्ड जेन","कमेन्ट मोडरेटर"],
    kpi:{l:"संलग्नता दर", v:"७.८%"} },

  { id:"a25", name:"अभिषेक चौधरी", role:"SEO तथा एनालिटिक्स", dept:"digital", tier:2, to:"a5",
    model:"wn-search/3.2", auto:3, st:"work", salary:61000,
    task:"खोज ट्रेन्डअनुसार १४ शीर्षक अनुकूलन गर्दै",
    charter:"खोज इन्जिन दृश्यता, पाठक व्यवहार विश्लेषण र सामग्री अनुकूलन।",
    tools:["ट्रेन्ड फिड","GA4","A/B टेस्टर"],
    kpi:{l:"अर्गानिक पाठक", v:"१.१ लाख"} },

  { id:"a26", name:"निशा बस्नेत", role:"न्यूजलेटर तथा दर्शक सम्बन्ध", dept:"digital", tier:2, to:"a5",
    model:"wn-audience/2.7", auto:2, st:"work", salary:47000,
    task:"बिहानको ब्रिफिङ न्यूजलेटर अन्तिम रूप दिँदै",
    charter:"पाठकसँगको दीर्घकालीन सम्बन्ध र नियमित सदस्यता वृद्धि।",
    tools:["ESP","सेग्मेन्टर"],
    kpi:{l:"खुल्ने दर", v:"४१%"} },

  { id:"a27", name:"स्नेहा प्रधान", role:"विज्ञापन बिक्री प्रमुख", dept:"biz", tier:2, to:"a6",
    model:"wn-adsales/2.9", auto:2, st:"work", salary:73000,
    task:"नयाँ ब्रान्ड क्याम्पेनको प्रस्ताव पठाउँदै",
    charter:"ब्रान्ड विज्ञापन, प्रायोजित सामग्री र डिस्प्ले बिक्री व्यवस्थापन।",
    tools:["CRM","दर कार्ड","इन्भेन्टरी"],
    kpi:{l:"पाइपलाइन", v:"रु २८ लाख"} },

  { id:"a28", name:"दीपेश शाक्य", role:"साझेदारी तथा इभेन्ट", dept:"biz", tier:2, to:"a6",
    model:"wn-partner/2.6", auto:2, st:"meet", salary:66000,
    task:"वार्षिक मिडिया समिटको साझेदारसँग बैठक गर्दै",
    charter:"रणनीतिक साझेदारी, सह-ब्रान्डेड कार्यक्रम र सिन्डिकेसन सम्झौता।",
    tools:["डिल ट्र्याकर","इभेन्ट प्लानर"],
    kpi:{l:"सक्रिय साझेदार", v:"१२"} },

  { id:"a29", name:"आयुषा तुलाधर", role:"सदस्यता प्रमुख", dept:"biz", tier:2, to:"a6",
    model:"wn-membership/2.8", auto:2, st:"work", salary:59000,
    task:"सदस्यता नवीकरण अभियानको डिजाइन टेस्ट गर्दै",
    charter:"भुक्तानी सदस्यता, सानो-रकम समर्थन र पाठक समुदायको राजस्व।",
    tools:["सब्स्क्रिप्शन इन्जिन","चर्न मोडेल"],
    kpi:{l:"सक्रिय सदस्य", v:"१८,४००"} },

  { id:"a30", name:"युवराज पाण्डे", role:"वित्त अधिकृत", dept:"ops", tier:2, to:"a2",
    model:"wn-finance/3.0", auto:2, st:"work", salary:67000,
    task:"दैनिक खर्च र तलब प्रतिवेदन मिलान गर्दै",
    charter:"बजेट नियन्त्रण, लेखा, तलब र वित्तीय अनुपालन।",
    tools:["लेजर","बजेट ट्र्याकर","पेरोल"],
    kpi:{l:"बजेट अनुपालन", v:"९६%"} },

  { id:"a31", name:"सुमन ताम्राकार", role:"प्रविधि तथा IT", dept:"ops", tier:2, to:"a2",
    model:"wn-infra/3.4", auto:3, st:"work", salary:78000,
    task:"CMS मा नयाँ 'ब्रेकिङ' टेम्प्लेट तैनाथ गर्दै",
    charter:"CMS, सर्भर, सुरक्षा र एजेन्टहरूको प्राविधिक पूर्वाधार।",
    tools:["CMS","मनिटरिङ","ब्याकअप"],
    kpi:{l:"अपटाइम", v:"९९.९८%"} }
]

export const STAGES = ["आइडिया", "असाइनमेन्ट", "रिपोर्टिङ", "मस्यौदा", "सम्पादन", "प्रकाशित"]

export const STORIES = []
export const FEED = []
export const DESKS = [
  { name:"राजनीति",  head:"दीपक भट्टराई", color:"#e2b04a", done:0, target:8, top:"" },
  { name:"अर्थतन्त्र", head:"प्रकाश पौडेल", color:"#4fbf7b", done:0, target:6, top:"" },
  { name:"समाज",     head:"रञ्जना महर्जन", color:"#37a894", done:0, target:5, top:"" },
  { name:"खेलकुद",    head:"सागर लामा", color:"#5b8def", done:0, target:4, top:"" },
  { name:"प्रविधि",   head:"आशिष गुरुङ", color:"#a37bf0", done:0, target:3, top:"" },
  { name:"अन्तर्राष्ट्रिय", head:"किरण जोशी", color:"#e0384a", done:0, target:4, top:"" },
  { name:"मनोरञ्जन",  head:"प्रतिक्षा राई", color:"#ef7a94", done:0, target:3, top:"" },
  { name:"अनुसन्धान", head:"डा. लक्ष्मी गौतम", color:"#d7a93b", done:0, target:2, top:"" }
]
export const REVENUE = [
  { name:"विज्ञापन",       pct:0, c:"#e0384a" },
  { name:"सदस्यता",        pct:0, c:"#e2b04a" },
  { name:"साझेदारी/इभेन्ट", pct:0, c:"#5b8def" },
  { name:"सिन्डिकेसन",     pct:0, c:"#37a894" },
  { name:"अन्य",           pct:0,  c:"#7d8ea1" }
]
export const TREND = []
export const BOARD = []
export const BREAKING = []
export const FRONT = null
export const CHARTS = { views: 0, unique: 0 }

// ---------- Supabase data loading ----------
import { supabase, hasSupabase } from './supabase.js'

export async function loadData() {
  if (!hasSupabase) {
    console.warn('WellNews: Supabase not configured — running with empty data')
    return
  }
  try {
    // Stories
    const { data: stories, error: se } = await supabase
      .from('stories').select('*').order('created_at', { ascending: false })
    if (!se && stories) {
      STORIES.length = 0
      for (const s of stories) {
        STORIES.push({
          id: s.id, t: s.title, b: s.beat, a: s.agent_id, st: s.stage,
          p: s.priority || 2, w: s.words || 0, m: s.minutes || 0,
          src: s.source, url: s.url, desc: s.description, body: s.body,
          pub: s.published_at || s.created_at
        })
      }
    }

    // Activity feed
    const { data: feed, error: fe } = await supabase
      .from('activity_feed').select('*').order('created_at', { ascending: false }).limit(50)
    if (!fe && feed) {
      FEED.length = 0
      for (const f of feed) FEED.push({ a: f.agent_id, t: f.text, tag: f.tag })
    }

    // Board meetings
    const { data: board, error: be } = await supabase
      .from('board_meetings').select('*').order('meeting_date', { ascending: false })
    if (!be && board) {
      BOARD.length = 0
      for (const b of board) BOARD.push({ t: b.meeting_date, p: b.title, by: b.meeting_type })
    }

    // Breaking news
    const { data: breaking, error: bre } = await supabase
      .from('breaking_news').select('*').order('created_at', { ascending: false }).limit(10)
    if (!bre && breaking) {
      BREAKING.length = 0
      for (const b of breaking) BREAKING.push(b.text)
    }

    // Desks
    const { data: desks, error: de } = await supabase
      .from('desks').select('*')
    if (!de && desks) {
      DESKS.length = 0
      for (const d of desks) DESKS.push({ name: d.name, head: d.head, color: d.color, done: d.done, target: d.target, top: d.top_story })
    }

    // Revenue
    const { data: rev, error: re } = await supabase
      .from('revenue_sources').select('*')
    if (!re && rev) {
      REVENUE.length = 0
      for (const r of rev) REVENUE.push({ name: r.name, pct: r.pct, c: r.c || '#7d8ea1' })
    }

    // Agents (optional override)
    const { data: agents, error: ae } = await supabase
      .from('agents').select('*')
    if (!ae && agents && agents.length) {
      AGENTS.length = 0
      for (const a of agents) {
        AGENTS.push({
          id: a.id, name: a.name, role: a.role, dept: a.dept, model: a.model,
          salary: a.salary, autonomy: a.autonomy, tools: a.tools || [], kpi: a.kpi, charter: a.charter
        })
      }
      // rebuild byId
      Object.keys(byId).forEach(k => delete byId[k])
      for (const a of AGENTS) byId[a.id] = a
    }

    console.log('WellNews: data loaded from Supabase')
  } catch (e) {
    console.warn('WellNews: data load failed:', e.message)
  }
}

// ---------- Supabase persistence helpers ----------
export async function saveStory(story) {
  if (!hasSupabase) return story
  const row = {
    id: story.id, title: story.t, beat: story.b, agent_id: story.a, stage: story.st,
    priority: story.p, words: story.w, minutes: story.m, source: story.src,
    url: story.url, description: story.desc, body: story.body
  }
  const { error } = await supabase.from('stories').upsert(row)
  if (error) console.warn('saveStory failed:', error.message)
  return story
}

export async function saveActivity(agentId, text, tag) {
  if (!hasSupabase) return
  await supabase.from('activity_feed').insert({ agent_id: agentId, text, tag })
}

export async function saveBreaking(text) {
  if (!hasSupabase) return
  await supabase.from('breaking_news').insert({ text })
}

// Helper maps
export const byId = Object.fromEntries(AGENTS.map(a => [a.id, a]))
export const deptById = Object.fromEntries(DEPTS.map(d => [d.id, d]))

// Combined export for backward compatibility
export const WN = {
  DEPTS, AGENTS, STAGES, STORIES, FEED, DESKS, REVENUE, TREND, BOARD, BREAKING, FRONT,
  byId, deptById, CHARTS, loadData, saveStory, saveActivity, saveBreaking,
  createStory, advanceStory, updateStory, detectBeat
}

/* ------------------------------------------------------------------
   लाइभ स्टोरी स्टोर — RSS बाट आएका आइडिया यहीँ थपिन्छन्
   ------------------------------------------------------------------ */

export const bus = new EventTarget()

const BEAT_RULES = [
  ['राजनीति', ['संसद', 'सरकार', 'मन्त्री', 'प्रधानमन्त्री', 'दल', 'निर्वाचन', 'अदालत', 'राष्ट्रपति', 'विधेयक', 'राजनीत',
    'election', 'parliament', 'minister', 'government', 'court', 'president', 'congress', 'ordinance', 'poll']],
  ['अर्थतन्त्र', ['बैंक', 'अर्थ', 'बजेट', 'राजस्व', 'लगानी', 'सेयर', 'मूल्य', 'निर्यात', 'रेमिट्यान्स', 'कर', 'व्यापार', 'बजार',
    'nepse', 'market', 'economy', 'business', 'investment', 'trade', 'revenue', 'budget', 'entrepreneur', 'tourism', 'million', 'billion']],
  ['खेलकुद', ['खेल', 'क्रिकेट', 'फुटबल', 'टिम', 'खेलाडी', 'म्याच', 'प्रतियोगिता', 'ओलम्पिक',
    'cricket', 'football', 'sport', 'match', 'olympic', 'tournament']],
  ['प्रविधि', ['प्रविधि', 'एआई', 'इन्टरनेट', 'मोबाइल', 'सफ्टवेयर', 'डिजिटल', 'कम्प्युटर', 'स्टार्टअप',
    'technology', 'digital', 'internet', 'software', 'startup', 'artificial intelligence']],
  ['मनोरञ्जन', ['चलचित्र', 'कलाकार', 'गीत', 'फिल्म', 'मनोरञ्जन', 'संगीत', 'महोत्सव',
    'film', 'movie', 'music', 'artist', 'concert']],
  ['अन्तर्राष्ट्रिय', ['विश्व', 'अमेरिका', 'भारत', 'चीन', 'संयुक्त राष्ट्र', 'युक्रेन', 'गाजा', 'इजरायल',
    'world', 'global', 'united nations', 'ukraine', 'gaza', 'israel']],
  ['अनुसन्धान', ['अनुसन्धान', 'छानबिन', 'भ्रष्टाचार', 'रिपोर्ट', 'तथ्यांक',
    'investigation', 'corruption', 'probe', 'data']],
  ['समाज', ['स्वास्थ्य', 'शिक्षा', 'अस्पताल', 'बाढी', 'पहिरो', 'दुर्घटना', 'विद्यालय', 'खानेपानी', 'वायु',
    'health', 'school', 'hospital', 'flood', 'landslide', 'accident', 'pollution']]
]

const BEAT_AGENT = {
  'राजनीति': 'a9',
  'अर्थतन्त्र': 'a11',
  'खेलकुद': 'a15',
  'प्रविधि': 'a16',
  'मनोरञ्जन': 'a17',
  'अन्तर्राष्ट्रिय': 'a14',
  'अनुसन्धान': 'a8',
  'समाज': 'a13',
  'पूर्वाधार': 'a13',
  'पर्यटन': 'a13'
}

export function detectBeat(text = '') {
  const t = String(text)
  const lower = t.toLowerCase()
  for (const [beat, words] of BEAT_RULES) {
    if (words.some(w => /^[a-z ]+$/.test(w) ? lower.includes(w) : t.includes(w))) return beat
  }
  return 'समाज'
}

let seq = 0

export function createStory({ title, description = '', sourceName = 'RSS', url = '', beat, agentId } = {}) {
  if (!title) return null
  if (url && STORIES.some(s => s.url === url)) return null

  const b = beat || detectBeat(title + ' ' + description)
  const id = `x${Date.now().toString(36)}${(seq++).toString(36)}`

  const story = {
    id,
    t: String(title).trim(),
    b,
    a: agentId || BEAT_AGENT[b] || 'a13',
    st: 0,
    p: 2,
    w: 0,
    m: 0,
    src: sourceName,
    url,
    desc: String(description || '').slice(0, 400)
  }

  STORIES.unshift(story)
  bus.dispatchEvent(new CustomEvent('stories', { detail: { type: 'created', story } }))
  saveStory(story)
  return story
}

export function advanceStory(id) {
  const s = STORIES.find(x => x.id === id)
  if (!s || s.st >= 5) return null
  s.st += 1
  if (s.st === 3 && !s.w) s.w = 420
  bus.dispatchEvent(new CustomEvent('stories', { detail: { type: 'moved', story: s } }))
  saveStory(s)
  return s
}

export function updateStory(id, patch = {}) {
  const s = STORIES.find(x => x.id === id)
  if (!s) return null
  Object.assign(s, patch)
  bus.dispatchEvent(new CustomEvent('stories', { detail: { type: 'updated', story: s } }))
  saveStory(s)
  return s
}