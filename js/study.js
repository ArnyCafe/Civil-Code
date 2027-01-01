/* ==========================================================================
   SixLawsStudy - 判解（憲法法庭判決、大法官解釋、大法庭裁定、判例）、
   問題意識的資料載入與畫面產生
   ========================================================================== */
(function (global) {
  const rulingCache = new Map();
  const rulingPromises = new Map();
  let issues = null;      // { "lawId:artId": [ { q, a, tag } ] }
  let grandList = null;
  let shiziList = null;
  let shiziIssues = null;
  let xianfaIssues = null;
  let rulingIndex = null;
  let rulingCounts = null;

  const TYPE_META = {
    CJ: { name: '憲判', short: '憲判', cls: 'rb-cj', order: 0 },
    C: { name: '釋字', short: '釋字', cls: 'rb-c', order: 1 },
    G: { name: '大法庭裁定', short: '大法庭', cls: 'rb-g', order: 2 },
    J: { name: '判例', short: '判例', cls: 'rb-j', order: 3 }
  };

  const esc = (s) => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

  function loadScript(src) {
    return new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = src;
      s.onload = () => { s.remove(); resolve(); };
      s.onerror = () => { s.remove(); reject(new Error('load ' + src)); };
      document.head.appendChild(s);
    });
  }

  async function loadData(jsonPath, jsPath, globalName, key) {
    if (location.protocol !== 'file:') {
      try {
        const r = await fetch(jsonPath);
        if (r.ok) return await r.json();
      } catch (_) {}
    }
    try {
      await loadScript(jsPath);
      const g = global[globalName];
      return key ? (g && g[key]) : g;
    } catch (_) {
      return null;
    }
  }

  function loadRulings(lawId) {
    if (rulingCache.has(lawId)) return Promise.resolve(rulingCache.get(lawId));
    if (rulingPromises.has(lawId)) return rulingPromises.get(lawId);
    global.__RULINGS__ = global.__RULINGS__ || {};
    const p = loadData(`./data/rulings/${lawId}.json`, `./data/rulings/${lawId}.js`, '__RULINGS__', lawId)
      .then((d) => { const out = d || {};
        // 憲判/釋字/大法庭掛載收斂（v127；v128 補收主體法後補掛）：只掛第一個被引實體法＋主要程序法（各一處；無實體掛程序法，皆無掛第一憲法條文）
        const SHIZI_KEEP = {"1":["const:75"],"2":["const:78"],"3":["const:71"],"4":["const:75"],"5":["crim:10"],"6":["civil_service:15"],"7":["crim:10"],"8":["crim:10"],"9":["const:172"],"10":["const:107"],"11":["civil_service:15"],"12":["civil:983"],"13":["judges:89"],"14":["const:97"],"15":["const:103"],"16":["admin_exec:4"],"17":["const:103"],"18":["civil:1052"],"19":["const:103"],"20":["const:103"],"21":["const:29"],"22":["const:62"],"23":["trademark:3"],"24":["civil_service:2"],"25":["civil_service:2"],"26":["civil:949"],"27":["civil_service:15"],"28":["civil:1077","crim_proc:233"],"29":["const:30"],"30":["const:62"],"31":["const:65"],"32":["civil:983"],"33":["const:98"],"34":["civil:983"],"35":["admin_exec:4"],"36":["crim:211"],"37":["comp_exec:17"],"38":["const:80"],"39":["civil:125"],"40":["admin_lit:1"],"41":["law_j0120001:3"],"42":["const:18"],"43":["crim_proc:441"],"44":["civil:421"],"45":["crim:74"],"46":["law_u0010001:2"],"47":["crim_proc:8"],"48":["crim_proc:234"],"49":["stamp_tax:23"],"50":["law_f0120001:6"],"51":["law_f0040001:20"],"52":["judges:89"],"53":["crim_proc:231"],"54":["estate_tax:8"],"55":["civil:893","comp_exec:4"],"56":["crim:83"],"57":["civil:1140"],"58":["civil:983"],"59":["company:16"],"60":["crim:61","crim_proc:368"],"61":["law_f0120001:41"],"62":["lawyer:28"],"63":["crim:195"],"64":["crsl:13"],"65":["temple_supervise:3"],"66":["crim:83"],"67":["law_g0400067:5"],"68":["crim:2"],"69":["civil_service:15"],"70":["civil:1077"],"71":["civil_service:15"],"72":["trademark:10"],"73":["crim:10"],"74":["const:28"],"75":["const:28"],"76":["const:25"],"77":["budget:79"],"78":["law_d0060008:17"],"79":["law_g0400067:5"],"80":["law_f0070002:8"],"81":["const:103"],"82":["crim:218"],"83":["lodgment:12"],"84":["crim:83"],"85":["const:30"],"86":["const:77"],"87":["civil:1073"],"88":["civil:725"],"89":["const:16"],"90":["crim_proc:88"],"91":["civil:983"],"92":["civil_service:2"],"93":["civil:66"],"94":["crim:36"],"95":["civil_appoint:28"],"96":["crim:31"],"97":["const:16"],"98":["crim:50"],"99":["crim:195"],"100":["company:174"],"101":["civil_service:2"],"102":["crim:14"],"103":["crim:2"],"104":["trademark:30"],"105":["const:23"],"106":["const:15"],"107":["civil:125"],"108":["crim_proc:237"],"109":["crim:28"],"110":["land:233"],"111":["const:15"],"112":["admin_exec:32"],"113":["civil_service:2"],"114":["discipline:14"],"115":["const:15"],"116":["income_tax:88"],"117":["const:34"],"118":["crim_proc:441"],"119":["civil:866"],"120":["const:103"],"121":["crim:42"],"122":["const:11"],"123":["crim:85"],"124":["law_d0060008:15"],"125":["law_d0060008:17"],"126":["commodity_tax:13"],"127":["civil_appoint:28"],"128":["law_d0060008:19"],"129":["crim:18"],"130":["const:8"],"131":["civil_service:15"],"132":["civil:125"],"133":["crim:47"],"134":["crim_proc:303"],"135":["civ_proc:496"],"136":["comp_exec:28"],"137":["const:80"],"138":["crim:83"],"139":["civil:867"],"140":["crim_proc:258"],"141":["civil:819"],"142":["tax_coll:21"],"143":["crim:339"],"144":["crim:41"],"145":["crim:231"],"146":["crim_proc:441"],"147":["civil:1001"],"148":["const:16"],"149":["civ_proc:91"],"150":["const:26"],"151":["const:19"],"152":["crim:56"],"153":["civ_proc:121"],"154":["admin_lit:273"],"155":["const:18"],"156":["admin_lit:4"],"157":["civil:27","civil_service:15"],"158":["crim:122"],"159":["crim_proc:220"],"160":["civ_proc:466"],"161":["crsl:13"],"162":["const:77"],"163":["equal_land:77"],"164":["civil:125"],"165":["const:11"],"166":["const:8"],"167":["company:106"],"168":["crim_proc:303"],"169":["const:172"],"170":["admin_lit:107"],"171":["civil:1090"],"172":["law_d0030006:22"],"173":["land_tax:5"],"174":["corruption:6"],"175":["const:77"],"176":["crim:5"],"177":["civ_proc:496"],"178":["crim_proc:17"],"179":["civ_proc_enf:9"],"180":["equal_land:47"],"181":["crim_proc:441"],"182":["comp_exec:18"],"183":["const:78"],"184":["law_u0010001:36"],"185":["const:78"],"186":["civ_proc:564"],"187":["const:16"],"188":["const:78"],"189":["const:15"],"190":["equal_land:48"],"191":["const:15"],"192":["const:16"],"193":["civ_proc:496"],"194":["const:23"],"195":["income_tax:15"],"196":["land_tax:49"],"197":["admin_lit:276"],"198":["income_tax:7"],"199":["const:25"],"200":["temple_supervise:11"],"201":["const:16"],"202":["crim:33"],"203":["const:15"],"204":["bill:141"],"205":["const:18"],"206":["const:15"],"207":["law_h0020001:41"],"208":["equal_land:11","civ_proc:496"],"209":["civ_proc:496"],"210":["const:19"],"211":["const:16"],"212":["law_d0070060:2"],"213":["admin_lit:273"],"214":["banking:26"],"215":["land:215"],"216":["const:15"],"217":["income_tax:14"],"218":["income_tax:14"],"219":["const:19"],"220":["const:16"],"221":["estate_tax:17"],"222":["securities:37"],"223":["traffic_safety:93"],"224":["tax_coll:35"],"225":["civ_proc:83"],"226":["labor_std:2"],"227":["chattel_sec:38"],"228":["state_comp:13"],"229":["civ_proc:107"],"230":["admin_app:3"],"231":["budget:83"],"232":["equal_land:58"],"233":["crim_proc:108"],"234":["fiscal_div:12"],"235":["law_u0010001:5"],"236":["land:219"],"237":["gui_rules:17"],"238":["crim_proc:380"],"239":["const:172"],"240":["civ_proc:162"],"241":["equal_land:42"],"242":["civil:985"],"243":["const:16"],"244":["civ_proc:496"],"245":["crim:41","crim_proc:309"],"246":["const:15"],"247":["income_tax:80"],"248":["vat:23"],"249":["crim_proc:178"],"250":["const:140"],"251":["const:8"],"252":["tax_coll:44"],"253":["comp_exec:92"],"254":["const:25"],"255":["const:15"],"256":["civ_proc:32"],"257":["const:19"],"258":["const:118"],"259":["const:118"],"260":["const:113"],"261":["const:28"],"262":["const:97"],"263":["crim:59"],"264":["const:70"],"265":["const:10"],"266":["const:16"],"267":["house_tax:15"],"268":["const:18"],"269":["admin_lit:24"],"270":["civil_appoint:33"],"271":["crim_proc:441"],"272":["const:9"],"273":["urban_plan_pile:8"],"274":["const:23"],"275":["admin_pen:7"],"276":["law_d0050112:55"],"277":["fiscal_div:7"],"278":["law_h0150017:21"],"279":["labor_ins:15"],"280":["const:15"],"281":["customs:58"],"282":["const_add:5"],"283":["const:40"],"284":["traffic:62"],"285":["const:15"],"286":["equal_land:35"],"287":["const:19"],"288":["commodity_tax:28"],"289":["const:19"],"290":["election:32"],"291":["civil:769"],"292":["law_b0010006:99"],"293":["banking:48"],"294":["const:23"],"295":["admin_lit:4"],"296":["income_tax:14"],"297":["crim_proc:319"],"298":["discipline:9"],"299":["const_add:5"],"300":["law_b0010006:71"],"301":["law_h0150017:31"],"302":["crim_proc:377"],"303":["company:387"],"304":["civil:866"],"305":["const:16"],"306":["crim_proc:367"],"307":["const:108"],"308":["civil_service:2"],"309":["income_tax:83-1"],"310":["labor_ins:33"],"311":["estate_tax:10"],"312":["admin_lit:8"],"313":["const:23"],"314":["const:174"],"315":["company:241"],"316":["const:155"],"317":["income_tax:89"],"318":["income_tax:15"],"319":["law_r0020001:31"],"320":["const:15"],"321":["customs:45"],"322":["land:217"],"323":["const:18"],"324":["const:23"],"325":["const:63"],"326":["urban_plan:3"],"327":["income_tax:114"],"328":["const:4"],"329":["const:38"],"330":["civil:6","civil:8","civil:9","civil:10","estate_tax:10"],"331":["const:133"],"332":["const:15"],"333":["const:7"],"334":["const:19"],"335":["civil:330"],"336":["urban_plan:50"],"337":["tax_coll:44"],"338":["const:16"],"339":["const:23"],"340":["election:32"],"341":["const:18"],"342":["const:62"],"343":["estate_tax:30"],"344":["land:241"],"345":["tax_coll:24"],"346":["const:19"],"347":["land:30"],"348":["const:23"],"349":["civil:823"],"350":["civil:769"],"351":["soe_privatize:8"],"352":["land:37-1"],"353":["admin_app:93"],"354":["const:7"],"355":["civ_proc:496"],"356":["vat:49"],"357":["const:105"],"358":["civil:799"],"359":["land_tax:55-2"],"360":["land:37-1"],"361":["income_tax:9"],"362":["civil:988"],"363":["urban_plan:53"],"364":["const:11"],"365":["civil:1089"],"366":["crim:41"],"367":["vat:2"],"368":["admin_lit:4"],"369":["house_tax:5"],"370":["trademark:57"],"371":["const:78"],"372":["civil:1052"],"373":["labor_union:4"],"374":["land:46-1"],"375":["estate_tax:17"],"376":["drug:2"],"377":["income_tax:14"],"378":["lawyer:73"],"379":["land:30"],"380":["university:1"],"381":["const:174"],"382":["admin_app:3"],"383":["law_j0020001:34"],"384":["const:8"],"385":["const:19"],"386":["civil:725"],"387":["const:57"],"388":["const:52"],"389":["labor_ins:51"],"390":["crsl:5"],"391":["const:63"],"392":["habeas:1","crim_proc:101"],"393":["civ_proc:496"],"394":["building:15"],"395":["discipline:85"],"396":["discipline:75"],"397":["vat:15"],"398":["law_m0090001:18"],"399":["const:22"],"400":["land:208"],"401":["election:69"],"402":["insurance:177"],"403":["comp_exec:4"],"404":["medical:41"],"405":["law_h0150017:21"],"406":["urban_plan:15"],"407":["crim:235"],"408":["civil:769"],"409":["land:208"],"410":["civil_fam_enf:1"],"411":["const:15"],"412":["const:7"],"413":["const:19"],"414":["pharm:66"],"415":["income_tax:17"],"416":["civ_proc:469"],"417":["traffic:78"],"418":["traffic:87"],"419":["const:49"],"420":["income_tax:4"],"421":["const_add:1"],"422":["law_d0060008:19"],"423":["admin_app:3"],"424":["estate_tax:20"],"425":["land:233"],"426":["law_o0020001:16"],"427":["income_tax:39"],"428":["law_k0050001:29"],"429":["const:18"],"430":["admin_lit:4"],"431":["const:15"],"432":["law_g0400067:47"],"433":["discipline:2"],"434":["const:15"],"435":["const:73"],"436":["const:9"],"437":["civil:1146"],"438":["const:15"],"439":["const:16"],"440":["const:15"],"441":["const:19"],"442":["election:109"],"443":["const:10"],"444":["const:15"],"445":["assembly:11"],"446":["const:16"],"447":["const:15"],"448":["const:16"],"449":["urban_plan:53"],"450":["university:1"],"451":["civil:769"],"452":["civil:1001"],"453":["biz_acct:5"],"454":["cross_strait:10"],"455":["const:7"],"456":["labor_ins:6"],"457":["const:7"],"458":["const:19"],"459":["const:16"],"460":["land_tax:9"],"461":["const:63"],"462":["university:20"],"463":["budget:79"],"464":["const:15"],"465":["law_m0120001:4"],"466":["const:16"],"467":["const_add:9"],"468":["const:17"],"469":["civil:195","const:15","state_comp:2"],"470":["const_add:4"],"471":["crim:90"],"472":["nhi:30"],"473":["nhi:18"],"474":["civil_ins:38"],"475":["cross_strait:63"],"476":["drug:4"],"477":["const:7"],"478":["land_tax:35"],"479":["law_d0050091:5"],"480":["tax_coll:21"],"481":["const:7"],"482":["civ_proc:121"],"483":["civil_appoint:18"],"484":["const:15"],"485":["const:7"],"486":["trademark:30"],"487":["crim_comp:1"],"488":["banking:62"],"489":["banking:62"],"490":["const:13"],"491":["civil_merit:12"],"492":["company:25"],"493":["income_tax:4-1"],"494":["labor_std:24"],"495":["const:23"],"496":["const:19"],"497":["cross_strait:10"],"498":["const:67"],"499":["const:174"],"500":["vat:3"],"501":["civil_appoint:16"],"502":["civil:1073"],"503":["tax_coll:44"],"504":["crsl:5","comp_exec:51"],"505":["const:23"],"506":["income_tax:8"],"507":["const:23"],"508":["income_tax:2"],"509":["crim:311"],"510":["const:15"],"511":["traffic:9"],"512":["crim_proc:377"],"513":["urban_plan:48"],"514":["const:15"],"515":["const:23"],"516":["land:233"],"517":["const:10"],"518":["const:15"],"519":["vat:2"],"520":["legis_power:17"],"521":["law_g0350029:37"],"522":["securities:177"],"523":["crim_proc:101-1"],"524":["nhi:41"],"525":["admin_proc:119"],"526":["const:15"],"527":["local_gov:28"],"528":["crim:90"],"529":["const:20"],"530":["court_org:63"],"531":["traffic:62"],"532":["regional_plan:15"],"533":["nhi:6","admin_lit:2"],"534":["land:219"],"535":["police_power:6"],"536":["estate_tax:10"],"537":["house_tax:7"],"538":["building:15"],"539":["court_org:15"],"540":["const:16"],"541":["const_add:4"],"542":["const:10"],"543":["legis_power:15"],"544":["drug:10"],"545":["physician:25"],"546":["admin_lit:4"],"547":["physician:3"],"548":["fair_trade:45","admin_proc:159"],"549":["labor_ins:27"],"550":["nhi:27"],"551":["const:8"],"552":["civil:985"],"553":["local_gov:83","admin_app:79"],"554":["crim:245"],"555":["const:7"],"556":["crim:154"],"557":["civil_appoint:33"],"558":["const:10"],"559":["dom_violence:20","admin_exec:4"],"560":["labor_ins:62"],"561":["civil:440"],"562":["land:34-1"],"563":["university:1"],"564":["traffic:82"],"565":["const:19"],"566":["estate_tax:17"],"567":["const:11"],"568":["labor_ins:11"],"569":["crim_proc:321"],"570":["const:23"],"571":["const:23"],"572":["const_proc:5"],"573":["temple_supervise:8"],"574":["civ_proc_enf:8"],"575":["const:18"],"576":["insurance:36"],"577":["const:11"],"578":["labor_std:55"],"579":["equal_land:42"],"580":["law_d0060008:5"],"581":["land:30"],"582":["const:16"],"583":["civil_merit:12"],"584":["traffic:37"],"585":["crim:165"],"586":["securities:43-1"],"587":["civil:1063"],"588":["admin_exec:17"],"589":["const:93"],"590":["const:8"],"591":["arbitration:40"],"592":["const:16"],"593":["const:15"],"594":["trademark:95"],"595":["labor_std:28"],"596":["labor_std:58"],"597":["income_tax:4"],"598":["land:69"],"599":["const_proc:43"],"600":["civil:799"],"601":["const:80"],"602":["law_j0150017:18"],"603":["law_d0030006:57"],"604":["traffic:56"],"605":["const:15"],"606":["const:23"],"607":["income_tax:3"],"608":["income_tax:4"],"609":["labor_ins:19"],"610":["const:16"],"611":["const:18"],"612":["waste:20"],"613":["const:11"],"614":["const:18"],"615":["income_tax:17"],"616":["income_tax:71"],"617":["crim:235"],"618":["cross_strait:21"],"619":["land_tax:41"],"620":["civil:1030-1"],"621":["admin_exec:15"],"622":["estate_tax:15"],"623":["child_sex:40"],"624":["crim_comp:1"],"625":["tax_coll:28"],"626":["const:7"],"627":["law_i0060003:2","civ_proc:304"],"628":["const:15"],"629":["admin_lit:229"],"630":["crim:329"],"631":["comm_surv:5"],"632":["const_add:7"],"633":["const:63"],"634":["securities:18"],"635":["land_tax:39-2"],"636":["const:23"],"637":["civil_service:16"],"638":["securities:26"],"639":["crim_proc:416"],"640":["income_tax:80"],"641":["const:23"],"642":["tax_coll:44"],"643":["const:15"],"644":["const:11"],"645":["referendum:15"],"646":["const:8"],"647":["estate_tax:20"],"648":["vat:51"],"649":["disability:46"],"650":["income_tax:24"],"651":["const:19"],"652":["land:233"],"653":["detention:85"],"654":["detention:65"],"655":["const:86"],"656":["civil:195"],"657":["const:19"],"658":["civil_retirement_old:17"],"659":["civil:62","civil:63","law_h0020001:25"],"660":["vat_enf:52"],"661":["vat:3"],"662":["crim:41"],"663":["tax_coll:19"],"664":["civil:17","juvenile:26"],"665":["crim_proc:101"],"666":["social_order:80"],"667":["civil:95","admin_app:47"],"668":["civil:1","civil:2","civil_succ_enf:8"],"669":["gun:8"],"670":["crim_comp:3"],"671":["civil:868"],"672":["fx_control:11"],"673":["income_tax:89"],"674":["const:19"],"675":["const:7"],"676":["law_l0060002:46"],"677":["law_i0040001:138"],"678":["law_k0060001:48"],"679":["crim:41"],"680":["law_c0000006:2"],"681":["crim_proc:484"],"682":["const:23"],"683":["labor_ins_rules:49"],"684":["const:16"],"685":["vat:3"],"686":["const:78"],"687":["tax_coll:47"],"688":["vat:32"],"689":["civil:18","const:22","social_order:89"],"690":["const:8","infect:48"],"691":["const:16"],"692":["income_tax:17"],"693":["income_tax:4-1"],"694":["income_tax:17"],"695":["const:16"],"696":["income_tax:15"],"697":["commodity_tax:8"],"698":["commodity_tax:11"],"699":["traffic:35"],"700":["vat:51"],"701":["income_tax:17"],"702":["teacher:14"],"703":["const:19"],"704":["const:16"],"705":["const:19"],"706":["vat_enf:38"],"707":["const:23"],"708":["law_d0080132:38"],"709":["law_d0070008:7"],"710":["cross_strait:18"],"711":["law_l0030066:11"],"712":["cross_strait:65"],"713":["const:23"],"714":["const:23","law_o0110001:48"],"715":["const:23"],"716":["conflict_int:14"],"717":["const:15"],"718":["assembly:8"],"719":["law_d0130006:12"],"720":["detention:85","crim_proc:416"],"721":["election:67"],"722":["const:7"],"723":["const:15"],"724":["civil:27","civil:33","civil:56","const:14","const:15","const:23"],"725":["admin_lit:273"],"726":["civil:71","labor_std:1","labor_std:84-1"],"727":["old_village:22"],"728":["civil:2","civil:72","law_d0020063:4"],"729":["const:57"],"730":["teacher_retire:16"],"731":["law_d0060058:40"],"732":["land:208"],"733":["const:14","civil:50","law_d0050091:17"],"734":["waste:27"],"735":["ly_org:6"],"736":["teacher:42"],"737":["crim_proc:33"],"738":["const:23"],"739":["law_d0060012:8"],"740":["labor_std:2"],"741":["const:78"],"742":["const:16"],"743":["law_k0120001:6"],"744":["law_l0030013:10"],"745":["income_tax:14"],"746":["tax_coll:20"],"747":["law_d0060058:3"],"748":["civil:972"],"749":["traffic:37"],"750":["law_l0020002:12"],"751":["admin_pen:26","crim_proc:253-2"],"752":["crim_proc:376"],"753":["nhi:66"],"754":["law_g0350029:37"],"755":["law_i0040001:93"],"756":["law_i0040001:74"],"757":["vat:33"],"758":["civil:767"],"759":["const:16"],"760":["const:18"],"761":["ip_case:5"],"762":["crim_proc:33"],"763":["land:219"],"764":["soe_privatize:8"],"765":["law_d0060058:44"],"766":["const:15"],"767":["const:22"],"768":["civil_appoint:28"],"769":["local_gov:44"],"770":["ma:4"],"771":["civil:125","civil:144","civil:767"],"772":["law_g0370001:52-2"],"773":["land:73-1"],"774":["const:16"],"775":["crim:47"],"776":["building:73"],"777":["crim:41"],"778":["pharm:102"],"779":["land_tax:39"],"780":["traffic:54"],"781":["const:18"],"782":["const:18"],"783":["const:7"],"784":["const:21"],"785":["civil_protect:77"],"786":["admin_pen:18"],"787":["const:16"],"788":["waste:16"],"789":["sex_assault:17"],"790":["drug:12"],"791":["crim:239","crim_proc:239"],"792":["drug:10"],"793":["law_a0030286:2"],"794":["law_l0070021:9"],"795":["admin_app:14"],"796":["crim:78"],"797":["admin_proc:74"],"798":["const:15"],"799":["crim:91-1","crim_proc:481"],"800":["admin_lit:273"],"801":["crim:37-2"],"802":["admin_pen:18"],"803":["gun:20"],"804":["copyright:91"],"805":["juvenile:36"],"806":["const:11"],"807":["labor_std:49"],"808":["social_order:38"],"809":["law_d0060076:9"],"810":["const:15"],"811":["const:15"],"812":["crim:98"],"813":["civil:767"]};
        const CJ_KEEP = {"111年憲判字第1號":["traffic:35"],"111年憲判字第2號":["civil:195"],"111年憲判字第3號":["crim_proc:403"],"111年憲判字第4號":["law_d0130001:4"],"111年憲判字第5號":["income_tax:39"],"111年憲判字第6號":["food_safety:15"],"111年憲判字第7號":["crim_proc:245"],"111年憲判字第8號":["family:85"],"111年憲判字第9號":["civil_merit:6"],"111年憲判字第10號":["law_s0020005:31"],"111年憲判字第11號":["const:11"],"111年憲判字第12號":["university:21"],"111年憲判字第13號":["pdpa:6"],"111年憲判字第14號":["law_m0100016:1"],"111年憲判字第15號":["law_m0100016:11"],"111年憲判字第16號":["crim_proc:205-2"],"111年憲判字第17號":["law_d0130001:2"],"111年憲判字第18號":["crim:2"],"111年憲判字第19號":["law_l0060002:37"],"111年憲判字第20號":["admin_lit:4"],"111年憲裁字第57號":["theft_security:3"],"111年憲暫裁字第1號":["family:85"],"112年憲判字第1號":["law_d0020063:4"],"112年憲判字第2號":["crim_proc:420"],"112年憲判字第3號":["assoc_seniority_act:2"],"112年憲判字第4號":["civil:1052"],"112年憲判字第5號":["securities:175"],"112年憲判字第6號":["law_f0120008:181"],"112年憲判字第7號":["union_rules:2"],"112年憲判字第8號":["crim:310"],"112年憲判字第9號":["crim_proc:122"],"112年憲判字第10號":["income_tax:114-2"],"112年憲判字第11號":["crim:146"],"112年憲判字第12號":["crim_proc:159-3"],"112年憲判字第13號":["drug:4"],"112年憲判字第14號":["crim_proc:17"],"112年憲判字第15號":["civil_protect:21"],"112年憲判字第16號":["labor_std:56"],"112年憲判字第17號":["medical:84"],"112年憲判字第18號":["election:69"],"112年憲判字第19號":["law_g0340098:9"],"112年憲判字第20號":["civil:125","civil:144"],"112年憲暫裁字第1號":["election:57","const_proc:43"],"113年憲判字第1號":["drug:19"],"113年憲判字第2號":["crim:79-1"],"113年憲判字第3號":["crim:309"],"113年憲判字第4號":["crim:309"],"113年憲判字第5號":["crim:140"],"113年憲判字第6號":["law_r0030076:7"],"113年憲判字第7號":["teacher:35"],"113年憲判字第8號":["crim:271","crim_proc:388"],"113年憲判字第9號":["legis_power:15-1"],"113年憲判字第10號":["medical:21"],"113年憲判字第11號":["estate_tax:15"],"113年憲暫裁字第1號":["legis_power:15-4","const_proc:43"],"114年憲判字第1號":["const_proc:4"],"115年憲判字第1號":["crim_proc:416"],"115年憲判字第2號":["nhi:85"],"115年憲判字第3號":["juvenile:15"],"115年憲判字第4號":["crim_proc:348"],"115年憲判字第5號":["crim_enf:8-2"],"115年憲判字第6號":["crim:80"],"115年憲判字第7號":["law_d0080132:56"],"115年憲判字第8號":["child_welfare:16"]};
        const G_KEEP = {"最高行政法院115年度大字第2號行政大法庭裁定":["traffic:62"],"最高法院113年度台上大字第2057號民事大法庭裁定":["company:27"],"最高行政法院115年度大字第1號行政大法庭裁定":["emp_serv:44"],"最高法院111年度台上大字第932號民事大法庭裁定":["civil:179"],"最高法院114年度台上大字第1405號刑事大法庭裁定":["child_sex:36"],"最高法院113年度台簡抗大字第246號民事大法庭裁定":["civil:1055"],"最高法院112年度台上大字第544號民事大法庭裁定":["civil:195"],"最高行政法院114年度大字第1號行政大法庭裁定":["tax_coll:23"],"最高法院111年度台上大字第1958號民事大法庭裁定":["law_d0060012:13"],"最高法院113年度台上大字第4096號刑事大法庭裁定":["fraud:47"],"最高法院112年度台上大字第840號民事大法庭裁定":["investor_prot:10-1"],"最高法院112年度台上大字第1305號民事大法庭裁定":["company:23","civil:197"],"最高行政法院112年度大字第2號行政大法庭裁定":["admin_proc:98"],"最高法院112年度台抗大字第630號民事大法庭裁定":["civ_proc:83"],"最高法院112年度台上大字第991號刑事大法庭裁定":["crim_proc:348"],"最高法院111年度台上大字第1706號民事大法庭裁定":["state_comp:2"],"最高法院110年度台上大字第279號民事大法庭裁定":["civ_proc:466"],"最高行政法院112年度大字第1號行政大法庭裁定":["traffic:7-2"],"最高行政法院111年度大字第1號行政大法庭裁定":["trademark:30"],"最高法院110年度台上大字第5217號刑事大法庭裁定":["corruption:5"],"最高法院110年度台上大字第3017號民事大法庭裁定":["land:68"],"最高法院110年度台上大字第1353號民事大法庭裁定":["civil:252"],"最高行政法院111年度大字第2號行政大法庭裁定":["admin_lit:51"],"最高法院111年度台上大字第1924號刑事大法庭裁定":["crim_proc:17"],"最高法院108年度台抗大字第897號民事大法庭裁定":["comp_exec:115"],"最高法院110年度台簡抗大字第33號民事大法庭裁定":["civil:1081","family:3"],"最高法院111年度台非大字第15號刑事大法庭裁定":["crim_proc:455-10"],"最高法院110年度台抗大字第1069號民事大法庭裁定":["civil:873","comp_exec:12"],"最高法院111年度台非大字第34號刑事大法庭裁定":["crim:49"],"最高法院110年度台上大字第5765號刑事大法庭裁定":["comm_surv:18-1"],"最高法院111年度台非大字第43號刑事大法庭裁定":["crim:50"],"最高法院110年度台上大字第3997號刑事大法庭裁定":["corruption:12"],"最高法院110年度台上大字第446號刑事大法庭裁定":["drug:12"],"最高法院110年度台上大字第2943號刑事大法庭裁定":["comm_surv:5","crim_proc:158-4"],"最高法院110年度台上大字第5557號刑事大法庭裁定":["crim:5","crim_proc:303"],"最高法院110年度台上大字第5660號刑事大法庭裁定":["crim:47"],"最高法院108年度台上大字第1652號民事大法庭裁定":["civil:244"],"最高法院110年度台上大字第5375號刑事大法庭裁定":["crim_proc_enf:7-13","crim_proc:348"],"最高法院110年度台上大字第1153號民事大法庭裁定":["civil:767"],"最高法院110年度台上大字第5954號刑事大法庭裁定":["crim:80"],"最高法院110年度台抗大字第427號刑事大法庭裁定":["crim_proc:376"],"最高法院110年度台抗大字第1493號刑事大法庭裁定":["crim_proc:376"],"最高法院110年度台上大字第1797號刑事大法庭裁定":["aml:14"],"最高法院110年度台抗大字第1314號刑事大法庭裁定":["crim_proc:484"],"最高行政法院110年度大字第2號行政大法庭裁定":["traffic:8"],"最高行政法院110年度大字第1號行政大法庭裁定":["assoc_seniority_act:5"],"最高法院108年度台上大字第1636號民事大法庭裁定":["civil:71"],"最高法院110年度台抗大字第489號刑事大法庭裁定":["crim:51","crim_proc:477"],"最高法院109年度台抗大字第1196號民事大法庭裁定":["company:213"],"最高法院109年度台上大字第3214號刑事大法庭裁定":["corruption:6"],"最高法院110年度台非大字第13號刑事大法庭裁定":["crim:239","crim_proc:302"],"最高法院109年度台上大字第4243號刑事大法庭裁定":["pharm:83"],"最高法院109年度台上大字第908號民事大法庭裁定":["civil:95"],"最高法院109年度台上大字第2169號民事大法庭裁定":["land:34-1"],"最高法院108年度台上大字第4349號刑事大法庭裁定":["securities:171"],"最高法院109年度台抗大字第94號民事大法庭裁定":["comp_exec:39"],"最高行政法院109年度大字第5號行政大法庭裁定":["law_h0080067:30"],"最高法院109年度台上大字第4861號刑事大法庭裁定":["drug:5"],"最高法院108年度台上大字第2470號民事大法庭裁定":["civil:767"],"最高法院109年度台抗大字第1221號刑事大法庭裁定":["crim_proc:420"],"最高法院108年度台聲大字第1525號民事大法庭裁定":["civ_proc:90"],"最高法院109年度台上大字第495號民事大法庭裁定":["gov_proc:59"],"最高法院109年度台抗大字第1771號刑事大法庭裁定":["drug:35-1","crim_proc:303"],"最高法院108年度台上大字第2680號民事大法庭裁定":["consumer:7"],"最高法院109年度台上大字第3426號刑事大法庭裁定":["crim_proc:348"],"最高法院109年度台上大字第1089號刑事大法庭裁定":["pharm:83"],"最高法院109年度台上大字第3338號刑事大法庭裁定":["waste:46"],"最高法院108年度台上大字第3101號刑事大法庭裁定":["aml:2"],"最高法院109年度台上大字第1869號刑事大法庭裁定":["pdpa:41"],"最高行政法院109年度大字第4號行政大法庭裁定":["tax_coll:28","admin_proc:131"],"最高法院109年度台抗大字第724號刑事大法庭裁定":["crim:78"],"最高法院109年度台上大字第3826號刑事大法庭裁定":["drug:20"],"最高法院108年度台上大字第2261號刑事大法庭裁定":["securities:171"],"最高行政法院109年度大字第2號行政大法庭裁定":["law_k0040001:37"],"最高法院108年度台抗大字第953號民事大法庭裁定":["crim_proc:487"],"最高法院108年度台上大字第1719號民事大法庭裁定":["civil:1079"],"最高行政法院109年度大字第3號行政大法庭裁定":["estate_tax:30"],"最高法院108年度台上大字第980號民事大法庭裁定":["maritime:77"],"最高行政法院109年度大字第1號行政大法庭裁定":["law_d0060058:22","admin_lit:5"],"最高行政法院108年度大字第3號行政大法庭裁定":["amt:12"],"最高法院108年度台上大字第3594號刑事大法庭裁定":["crim_proc:455-12"],"最高法院108年度台上大字第3563號刑事大法庭裁定":["crim:62"],"最高行政法院108年度大字第2號行政大法庭裁定":["estate_tax:10"],"最高法院108年度台上大字第2306號刑事大法庭裁定":["org_crime:3"],"最高行政法院108年度大字第1號行政大法庭裁定":["estate_tax:23"]};
        for (const art of Object.keys(out)) out[art] = out[art].filter(e => { const key=lawId+':'+art; const nn=String(e.no||'').replace(/\s/g,''); if(e.ty==='C'){const m=nn.match(/釋字第(\d+)號/); return !(m&&SHIZI_KEEP[m[1]]&&!SHIZI_KEEP[m[1]].includes(key));} if(e.ty==='CJ') return !(CJ_KEEP[nn]&&!CJ_KEEP[nn].includes(key)); if(e.ty==='G') return !(G_KEEP[nn]&&!G_KEEP[nn].includes(key)); return true; });
        rulingCache.set(lawId, out); rulingPromises.delete(lawId); return out; });
    rulingPromises.set(lawId, p);
    return p;
  }

  async function loadStudyBase() {
    const [base, sz, xf] = await Promise.all([
      loadData('./data/issues.json', './data/issues.js', '__ISSUES__'),
      loadData('./data/shizi-issues.json', './data/shizi-issues.js', '__SHIZI_ISSUES__'),
      loadData('./data/xianfa-issues.json', './data/xianfa-issues.js', '__XIANFA_ISSUES__')
    ]);
    issues = base || {};
    shiziIssues = sz || [];
    xianfaIssues = xf || [];
  }

  async function loadGrand() {
    if (grandList) return grandList;
    grandList = (await loadData('./data/grand.json', './data/grand.js', '__GRAND__')) || [];
    return grandList;
  }

  async function loadShizi() {
    if (shiziList) return shiziList;
    shiziList = (await loadData('./data/shizi.json', './data/shizi.js', '__SHIZI__')) || [];
    return shiziList;
  }

  async function loadRulingIndex() {
    if (rulingIndex) return rulingIndex;
    rulingIndex = (await loadData('./data/ruling-index.json', './data/ruling-index.js', '__RULING_INDEX__')) || [];
    return rulingIndex;
  }

  async function loadRulingCounts() {
    if (rulingCounts) return rulingCounts;
    rulingCounts = (await loadData('./data/ruling-counts.json', './data/ruling-counts.js', '__RULING_COUNTS__')) || {};
    return rulingCounts;
  }
  // [釋字C, 憲判CJ, 判例J, 大法庭G, 重要憲釋imp]：已套掛載收斂（KEEP）並含 shizi.json 補掛、去重，
  // 與面板實際顯示一致（v235；舊計數未套收斂，刑訴§1 誤示憲釋2★1）。計數檔未載入時回 null。
  function rulingCountsFor(lawId, artId) {
    if (!rulingCounts) return null;
    const v = (rulingCounts[lawId] || {})[artId] || [0, 0, 0, 0, 0];
    return { C: v[0] || 0, CJ: v[1] || 0, J: v[2] || 0, G: v[3] || 0, imp: v[4] || 0 };
  }

  const IS_LABOR = global.__EDITION__ === 'labor';
  function getIssues(key) {
    let base = (issues && issues[key]) || [];
    const sz = (shiziIssues || []).filter((x) => (x.arts || []).includes(key))
      .map((x) => ({ q: x.q, a: x.a, tag: '釋字' }));
    const xf = (xianfaIssues || []).filter((x) => (x.arts || []).includes(key))
      .map((x) => ({ q: x.q, a: x.a, tag: '憲判' }));
    let ip = [];
    if (global.SixLawsInterp && global.SixLawsInterp.issuesFor) {
      const i = key.indexOf(':');
      if (i > 0) ip = global.SixLawsInterp.issuesFor(key.slice(0, i), key.slice(i + 1));
    }
    if (!IS_LABOR) {
      // v251（Arny 2026-12-25 定）：大六法包括勞動六法所有資料，但不收勞動法問題系列。
      // 拿下說文解字系列（127則）與勞動函釋自動問題（17部勞動法規、4,256處）；
      // 勞動版保留不動。著作權函釋自動問題、法律座談／爭點等一般系列照舊。
      // 勞動版實務問題42題與常見問答300則本就只在勞動版載入，大六法無此內容。
      base = base.filter((it) => it.tag !== '說文解字');
      const laborInterp = ['labor_std', 'osha', 'gender_work', 'emp_serv', 'labor_ins', 'emp_ins', 'labor_pen', 'labor_union', 'coll_agree', 'labor_disp', 'labor_occ_ins', 'bully_complaint', 'mol_fl054051', 'mol_fl015045', 'gender_work_rules', 'civil_safety_health', 'welfare_fund'];
      if (laborInterp.includes(key.slice(0, key.indexOf(':')))) ip = [];
    }
    return base.concat(sz, xf, ip);
  }
  // L5（勞動版）：函釋自動問題與真問題意識分開；已不適用函釋的自動問題不列（Arny 2026-12-25 定）
  function splitIssues(key) {
    const all = getIssues(key);
    const real = all.filter((it) => !it.auto);
    const autoAll = all.filter((it) => it.auto);
    const auto = IS_LABOR ? autoAll.filter((it) => !it.obsolete) : autoAll;
    return { real, auto, autoObsolete: autoAll.length - auto.length };
  }
  function issueCounts(key) {
    const s = splitIssues(key);
    return { real: s.real.length, auto: s.auto.length, autoObsolete: s.autoObsolete };
  }
  function grandFor(key) { return (grandList || []).filter((g) => (g.arts || []).includes(key)); }
  function grandCountFor(key) { return grandFor(key).length; }
  function shiziFor(key, ty) { return (shiziList || []).filter((g) => (g.arts || []).includes(key) && (!ty || g.ty === ty)); }
  function shiziCountFor(key, ty) { return shiziFor(key, ty).length; }

  function isImportant(r) {
    return Boolean(r.imp) || r.ty === 'CJ' || r.ty === 'G';
  }
  function isAbolished(r) {
    return r.ty === 'J' && /^廢/.test(r.no || '');
  }

  function rulingText(r) {
    if (r.ty === 'G') return r.main || '';
    return (r.parts || []).map((p) => p[1]).join('\n');
  }

  /**
   * Render rulings list. opts: { filter, hideAbolished, marks(no)->{star,note} }
   */
  // v130 判解／問題意識內文法條連結：「○○法第X條（之Y）」→ 可點連結（側欄法條對照開啟，中央不移動）
  let lawAliasRe = null, lawAliasMap = null;
  const CNUM = { 零: 0, 〇: 0, 一: 1, 二: 2, 兩: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9 };
  function cn2n(t) {
    if (/^\d+$/.test(t)) return Number(t);
    let total = 0, cur = 0;
    for (const ch of t) {
      if (ch in CNUM) cur = CNUM[ch];
      else if (ch === '十' || ch === '百' || ch === '千') { total += (cur || 1) * ({ 十: 10, 百: 100, 千: 1000 }[ch]); cur = 0; }
      else return null;
    }
    return total + cur;
  }
  function buildLawAliases() {
    const cat = (global.SixLawsApp && global.SixLawsApp.catalog && global.SixLawsApp.catalog()) || [];
    if (!cat.length) return false;
    lawAliasMap = new Map();
    for (const l of cat) for (const a of [l.name].concat(l.shorts || [])) {
      if (a && a.length >= 2 && /(法|條例|辦法|規則|細則|通則|規程|準則|標準)$/.test(a) && !lawAliasMap.has(a)) lawAliasMap.set(a, l.id);
    }
    lawAliasMap.set('刑法', 'crim'); lawAliasMap.set('民法', 'civil'); lawAliasMap.set('憲法', 'const');
    const names = [...lawAliasMap.keys()].sort((a, b) => b.length - a.length).map((a) => a.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
    lawAliasRe = new RegExp('(' + names.join('|') + ')第\\s*([0-9０-９一二兩三四五六七八九十百千零〇]+)\\s*條(?:之\\s*([0-9一二三四五六七八九十]+))?', 'g');
    return true;
  }
  // 法規名稱前一字須為標點或常見介詞／動詞，避免「農田水利法」誤連「水利法」、「公務人員保險法」誤連「保險法」
  const LAW_LEAD_OK = /[^\u4e00-\u9fff]|[依按據經及與或並暨之於對就將使由係為如同即另且又反用照循引避舊原前開該等以在從向令受據在稱則]/;
  function linkLaws(text) {
    const s = String(text == null ? '' : text);
    if (!lawAliasRe && !buildLawAliases()) return esc(s);
    let out = '', last = 0;
    lawAliasRe.lastIndex = 0;
    let m;
    while ((m = lawAliasRe.exec(s))) {
      const prev = m.index > 0 ? s[m.index - 1] : '';
      if (prev && !LAW_LEAD_OK.test(prev)) continue;
      const n = cn2n(m[2].replace(/[０-９]/g, (d) => String.fromCharCode(d.charCodeAt(0) - 0xFEE0)));
      if (!n) continue;
      const sub = m[3] ? cn2n(m[3]) : null;
      const aid = String(n) + (sub ? '-' + sub : '');
      const lid = lawAliasMap.get(m[1]);
      out += esc(s.slice(last, m.index)) + `<a class="xref-link" data-law="${esc(lid)}" data-art="${esc(aid)}" href="#${esc(lid)}:${esc(aid)}">${esc(m[0])}</a>`;
      last = m.index + m[0].length;
    }
    return out + esc(s.slice(last));
  }

  function renderRulingsHTML(list, opts = {}) {
    const f = opts.filter || 'all';
    const marks = opts.marks || (() => null);
    const counts = { all: list.length, star: 0, CJ: 0, C: 0, G: 0, J: 0 };
    for (const r of list) {
      counts[r.ty] = (counts[r.ty] || 0) + 1;
      const mk = marks(r.no);
      if (isImportant(r) || (mk && mk.star)) counts.star++;
    }
    const chips = [['all', '全部'], ['star', '★ 重要'], ['CJ', '憲判'], ['C', '釋字'], ['G', '大法庭'], ['J', '判例']]
      .filter(([k]) => k === 'all' || k === 'star' || counts[k])
      .map(([k, l]) => `<button class="filter-chip${f === k ? ' active' : ''}" data-rfilter="${k}">${l} ${counts[k] || 0}</button>`).join('');
    const sorted = list.slice().sort((a, b) => {
      const ia = isImportant(a) ? 0 : 1, ib = isImportant(b) ? 0 : 1;
      if (ia !== ib) return ia - ib;
      return (TYPE_META[a.ty] || {}).order - (TYPE_META[b.ty] || {}).order;
    });
    const items = sorted.filter((r) => {
      const mk = marks(r.no);
      if (f === 'star') return isImportant(r) || (mk && mk.star);
      if (f !== 'all') return r.ty === f;
      return true;
    }).filter((r) => !(opts.hideAbolished && isAbolished(r)));

    const body = items.map((r) => {
      const tm = TYPE_META[r.ty] || { name: r.ty, cls: '' };
      const mk = marks(r.no) || {};
      const ab = isAbolished(r);
      const imp = isImportant(r);
      let content = '';
      if (r.ty === 'G') {
        content = `${r.issue ? `<div class="r-sec"><span class="r-sec-h">法律問題</span>${linkLaws(r.issue)}</div>` : ''}<div class="r-sec"><span class="r-sec-h">主文</span>${linkLaws(r.main)}</div>`;
      } else {
        content = (r.parts || []).map((p) => `<div class="r-sec">${(r.parts.length > 1 || p[0] !== '要旨') ? `<span class="r-sec-h">${esc(p[0])}</span>` : ''}${linkLaws(p[1])}</div>`).join('');
      }
      return `
        <div class="ruling-item${ab ? ' abolished' : ''}" data-rno="${esc(r.no)}">
          <div class="ruling-head">
            <span class="rbadge ${tm.cls}">${tm.short || tm.name}</span>
            <a class="ruling-no" href="${esc(r.url || '#')}" target="_blank" rel="noopener" title="開啟官方全文">${esc(String(r.no || '').replace(/\s+/g, '').replace(/^最高法院(?=\d+年度台)/, ''))}</a>
            <span class="ruling-date">${esc(String(r.date || '').replace(/\s+/g, '').replace(/年0(\d)月/, '年$1月').replace(/月0(\d)日/, '月$1日'))}</span>
            ${imp ? `<span class="r-imp" title="${r.ty === 'CJ' || r.ty === 'G' ? '新制憲法法庭判決／大法庭裁定' : '編者標記之重要／常考解釋'}">重要</span>` : ''}
            ${ab ? '<span class="r-ab" title="此判例經最高法院決議不再援用">已廢止</span>' : ''}
            <span class="ruling-tools">
              <button class="art-btn${mk.star ? ' bookmarked' : ''}" data-rstar="${esc(r.no)}" title="標記為重要">${mk.star ? '★' : '☆'}</button>
              <button class="art-btn" data-rnote="${esc(r.no)}" title="寫筆記">💬</button>
            </span>
          </div>
          <div class="ruling-body clamp" data-rexpand>${content}</div>
          ${mk.note ? `<div class="ruling-note">💬 ${esc(mk.note)}</div>` : ''}
        </div>`;
    }).join('');
    return `<div class="ruling-filters">${chips}<label class="r-hide-ab"><input type="checkbox" data-rhideab ${opts.hideAbolished ? 'checked' : ''}> 隱藏已廢止判例</label></div>
      ${body || '<div class="empty-hint" style="padding:12px;">此分類無資料</div>'}
      <div class="study-foot">資料來源：全國法規資料庫、司法院裁判書系統（大法庭裁定）。判例依法院組織法第57條之1，於108年7月4日後與未經選編之裁判效力相同。</div>`;
  }

  function renderIssuesHTML(key, userList) {
    const split = IS_LABOR ? splitIssues(key) : null;
    const authored = split ? split.real : getIssues(key);
    const itemHTML = (it) => `
      <div class="issue-item">
        <div class="issue-q"><span class="issue-tag t-${esc(it.tag || '爭點')}">${esc(it.tag || '爭點')}</span>${esc(it.q)}</div>
        ${it.a ? `<details class="issue-a"><summary>💡 解析</summary><div>${linkLaws(it.a)}${it.src ? `<div><a href="${esc(it.src)}" target="_blank" rel="noopener">來源：臺灣高等法院法律座談</a></div>` : ''}</div></details>` : ''}
      </div>`;
    const a = authored.map(itemHTML).join('');
    const u = (userList || []).map((it) => `
      <div class="issue-item mine">
        <div class="issue-q"><span class="issue-tag t-我的">我的</span>${esc(it.text)}
          <span class="ruling-tools"><button class="art-btn" data-uissue-edit="${it.id}" title="編輯">✎</button><button class="art-btn" data-uissue-del="${it.id}" title="刪除" style="color:var(--danger)">✕</button></span></div>
        ${it.answer ? `<details class="issue-a"><summary>💡 我的解答</summary><div>${esc(it.answer)}</div></details>` : ''}
      </div>`).join('');
    const addBtn = '<button class="btn-secondary" data-uissue-add="1" style="margin-top:6px;">＋ 新增我的問題意識</button>';
    if (!split) {
      return `${a}${u}${!a && !u ? '<div class="empty-hint" style="padding:10px;">本條尚無整理的問題意識，可自行新增。</div>' : ''}${addBtn}`;
    }
    // L5 勞動版：真問題意識在前；函釋自動問題另區收合（預設收合，避免淹沒真問題），已不適用者不列
    const realHead = (a || u) ? '<div class="fk-kind">【問題意識】</div>' : '';
    const autoSection = split.auto.length ? `
      <details class="issue-auto" style="margin-top:8px;">
        <summary style="cursor:pointer;font-weight:700;padding:6px 2px;">函釋自動問題（${split.auto.length} 題）</summary>
        <div class="empty-hint" style="padding:2px 2px 8px;">由本條函釋主旨自動產生，解析為函釋摘錄；全文見函釋面板。${split.autoObsolete ? `已不適用函釋的自動問題 ${split.autoObsolete} 題不列。` : ''}</div>
        ${split.auto.map(itemHTML).join('')}
      </details>` : '';
    return `${realHead}${a}${u}${!a && !u ? '<div class="empty-hint" style="padding:10px;">本條尚無整理的問題意識，可自行新增。</div>' : ''}${autoSection}${addBtn}`;
  }

  global.SixLawsStudy = {
    TYPE_META,
    loadRulings,
    loadStudyBase,
    loadGrand,
    grandFor,
    grandCountFor,
    loadShizi,
    shiziFor,
    shiziCountFor,
    loadRulingIndex,
    loadRulingCounts,
    rulingCountsFor,
    getIssues,
    issueCounts,
    isImportant,
    isAbolished,
    rulingText,
    renderRulingsHTML,
    renderIssuesHTML,
    linkLaws
  };
})(window);
