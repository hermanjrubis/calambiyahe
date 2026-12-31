// Knowledge engine and live data resolver for Routie (Calzada AI Commuting Guide).
//
// Complies with all core rules:
// Rule 1: Answer only from our data. If not in data, say not sure and point to calzadaph.com/planner or thecalzada@gmail.com.
// Rule 2: Fares and travel times come from the real fare table or Planner, not model's guess. Always call fare an estimate.
// Rule 3: Opening hours, addresses, and business info fetched live from database (places.json + live Firestore businesses).
// Rule 4: If ambiguous (e.g. just "SM" or missing origin for directions), ask where user is starting from and going.
// Rule 5: Scope is Calamba only. Politely decline out-of-scope inquiries.

const path = require('path');
const fs = require('fs');

const { getFareData, fareFactsSection } = require('./fare-info');
const routiePlanner = require('./routie-planner');
const routieHours = require('./routie-hours');
const routieDataset = require('./routie-dataset');
let fareCalc = null;
try {
    fareCalc = require('../public/js/fare-calc.js');
} catch (_) {}

let transitEngine = null;
let transitPlanner = null;
let transitRoutesData = null;
let barangaysData = null;

let defaultPlacesData = [];
try {
    const pPath = path.resolve(__dirname, 'data/places.json');
    if (typeof fs.existsSync === 'function' && fs.existsSync(pPath)) {
        defaultPlacesData = JSON.parse(fs.readFileSync(pPath, 'utf8'));
    } else {
        defaultPlacesData = require('./data/places.json');
    }
} catch (_) {
    try { defaultPlacesData = require('./data/places.json'); } catch (__) {}
}

try {
    transitEngine = require('../public/js/transit-engine.js');
    transitRoutesData = require('../public/data/transit-routes.json');
    barangaysData = require('../public/data/barangays.json');
    if (transitEngine && transitRoutesData && barangaysData) {
        transitPlanner = transitEngine.createPlanner(transitRoutesData, barangaysData);
    }
} catch (err) {
    console.error('Failed to initialize transit engine in routie-knowledge:', err.message);
}

// ── Verified FAQ Knowledge Base (from faq.html and i18n.js) ───────────────────────────
const FAQS = [
    {
        id: 'what_is_calzada',
        triggers: ['what is calzada', 'ano ang calzada', 'about calzada', 'tungkol sa calzada', 'what is this site', 'ano itong website'],
        en: 'Calzada helps you discover places worth visiting around Calamba and shows you how to get there by jeepney or on foot, with fares and directions in one place.',
        tl: 'Ang Calzada ay tumutulong sa iyo na tumuklas ng mga lugar sa Calamba at nagpapakita kung paano makarating doon gamit ang jeep o paglalakad, kasama ang pamasahe at direksyon sa iisang website.'
    },
    {
        id: 'route_search',
        triggers: ['how do i use the route search', 'paano gamitin ang route search', 'how to use planner', 'paano gamitin ang planner', 'route search feature'],
        en: 'Enter your starting point and destination in the Planner (calzadaph.com/planner), then tap the button to begin. For a jeepney trip, the planner shows options (Recommended, Cheapest, Fastest) with travel time, fare, and walking distance. For a short trip, it shows the walking route.',
        tl: 'Ilagay ang iyong simula at destinasyon sa Planner (calzadaph.com/planner), tapos pindutin ang button para simulan. Para sa biyahe sa jeep, ipapakita nito ang mga opsyon (Recommended, Pinakamura, Pinakamabilis) kasama ang travel time, pamasahe, at lakad. Para sa maikling biyahe, lakad ang ipapakita.'
    },
    {
        id: 'exact_fares',
        triggers: ['exact fares', 'eksakto ba ang pamasahe', 'accurate ba ang fare', 'are fares exact', 'does the website show exact fares'],
        en: 'Calzada provides estimated fares based on the LTFRB fare guide. Actual fares may vary slightly depending on operator policies, but it gives commuters a clear idea of expected costs before traveling.',
        tl: 'Tantiya lang ang mga pamasahe sa Calzada base sa LTFRB fare guide. Maaaring mag-iba nang kaunti depende sa patakaran ng drayber o operator, pero layunin nitong bigyan ka ng malinaw na inaasahang gastos bago bumiyahe.'
    },
    {
        id: 'fare_computation',
        triggers: ['how are jeepney fares computed', 'paano kinakalkula ang pamasahe', 'paano kino-compute ang pamasahe', 'computation of fare', 'formula ng pamasahe'],
        en: 'Jeepney fares follow the official LTFRB fare guide: a minimum base fare for the first 4 km, plus an additional rate for each succeeding km, rounded to the nearest 25 centavos. Students, senior citizens, and PWDs receive a 20% discount.',
        tl: 'Sumusunod ang pamasahe sa LTFRB fare guide: may minimum base fare para sa unang 4 km, dagdag sa bawat sumunod na km, at niroround sa pinakamalapit na 25 centavos. May 20% diskwento ang mga estudyante, senior citizen, at PWD.'
    },
    {
        id: 'mobile_access',
        triggers: ['mobile', 'cellphone', 'smartphone', 'can i access calzada on mobile', 'magagamit ba sa cellphone', 'may app ba'],
        en: 'Yes. Calzada is fully responsive and adjusts automatically to any screen size, whether on desktop, laptop, tablet, or smartphone.',
        tl: 'Oo. Responsive ang Calzada kaya maayos itong gamitin sa kahit anong screen — desktop, laptop, tablet, o cellphone.'
    },
    {
        id: 'transport_modes',
        triggers: ['transport options', 'modes of transport', 'transport options does calzada support', 'anong sasakyan', 'mga transportasyon'],
        en: 'Calzada currently supports jeepney routes and walking directions within its covered areas in Calamba.',
        tl: 'Jeepney at paglalakad ang sinusuportahang transportasyon ng Calzada sa mga sakop na lugar sa Calamba.'
    },
    {
        id: 'what_is_routie',
        triggers: ['what is routie', 'ano si routie', 'who is routie', 'sino si routie'],
        en: 'Routie is your friendly chat assistant on Calzada — ask me to help you find places in Calamba, check jeepney fares, or figure out how to get somewhere by jeepney or on foot.',
        tl: 'Ako si Routie, ang iyong assistant sa Calzada — puwede mo akong tanungin tungkol sa mga lugar sa Calamba, pamasahe sa jeep, o kung paano makapunta sa isang lugar sakay ng jeep o maglakad.'
    },
    {
        id: 'is_free',
        triggers: ['free to use', 'libre ba', 'may bayad ba', 'is calzada free', 'libre ba gamitin ang calzada'],
        en: 'Yes. Finding places, checking fare estimates, and planning routes on Calzada is completely free.',
        tl: 'Oo. Libreng-libre gamitin ang Calzada para maghanap ng lugar, tumingin ng pamasahe, at magplano ng ruta.'
    },
    {
        id: 'main_goal',
        triggers: ['main goal', 'purpose', 'layunin', 'goal of calzada', 'bakit ginawa ang calzada'],
        en: 'Calzada helps commuters discover places worth visiting in Calamba and get there easily by jeepney or on foot, with clear directions, fares, and travel times in one place.',
        tl: 'Ang layunin ng Calzada ay tulungan ang mga commuter na tumuklas ng mga lugar sa Calamba at makabiyahe nang madali sakay ng jeep o maglakad, na may malinaw na direksyon, pamasahe, at travel time.'
    },
    {
        id: 'business_register',
        triggers: [
            'list my business', 'register business', 'ilista ang negosyo', 'mailista', 'maililista',
            'maglista', 'magrehistro ng negosyo', 'rehistro ng negosyo', 'magparehistro',
            'how to register my business', 'how do i list my business'
        ],
        en: 'Sign in to Calzada, click "Register your business" from your profile menu, and fill in your business name, category, address, and map pin. Each account can register one business.',
        tl: 'Mag-sign in, buksan ang "Register your business" mula sa profile menu, at punan ang pangalan ng negosyo, kategorya, address, at map pin. Isang negosyo bawat account.'
    },
    {
        id: 'business_approval',
        triggers: ['how long does approval take', 'gaano katagal ang approval', 'business approval time'],
        en: 'Every business registration is reviewed by the Calzada team before it appears publicly. You can check the status anytime on your My Business page.',
        tl: 'Bawat rehistrasyon ay nirerepaso ng Calzada team bago lumabas sa publiko. Puwede mong tingnan ang status anumang oras sa iyong My Business page.'
    },
    {
        id: 'business_rejected',
        triggers: ['why was my registration rejected', 'bakit na-reject ang business', 'rejected registration'],
        en: 'If your business details could not be verified, your My Business page will show the reason. You can correct the information and register again.',
        tl: 'Kung hindi ma-verify ang mga detalye, ipapakita sa iyong My Business page ang dahilan. Puwede mong iwasto ang impormasyon at mag-submit muli.'
    },
    {
        id: 'business_edit',
        triggers: ['what can i change after business is approved', 'ano puwedeng palitan kapag approved', 'edit business details'],
        en: 'After approval, you can update your profile photo, description, and social links anytime. Verified details (business name, category, address, map pin) cannot be edited directly from your account.',
        tl: 'Kapag approved na, puwede mong palitan ang photo, description, at social links anumang oras. Ang mga verified na detalye (pangalan, kategorya, address, pin) ay hindi mababago nang direkta sa account.'
    },
    {
        id: 'business_updates_feed',
        triggers: ['updates feed', 'how does updates feed decide', 'paano lumalabas ang posts'],
        en: 'Posts from approved businesses appear newest first on the Updates feed. Pinned posts from featured businesses appear at the top.',
        tl: 'Lumalabas ang mga post ng approved businesses mula sa pinakabago sa Updates feed. Ang mga naka-pin na post ay nauuna sa itaas.'
    },
    {
        id: 'business_post_limits',
        triggers: ['what can i post', 'ano puwede i-post', 'post limits', 'how many photos per post'],
        en: 'Approved businesses can post up to 5 photos per post with a caption of up to 500 characters. You can edit the caption or delete posts later.',
        tl: 'Puwede kang mag-post ng hanggang 5 larawan bawat post at caption na hanggang 500 characters. Puwede mong i-edit ang caption o burahin ang post kinalaunan.'
    },
    {
        id: 'suggested_terminals',
        triggers: [
            'suggested terminals', 'suggested terminal', 'terminal choices',
            'mga terminal sa calamba', 'saan ang mga terminal', 'saan sasakay',
            'terminals in calamba', 'anong mga terminal', 'anong terminal',
            'ano ang mga terminal', 'terminal sa calamba', 'inner rd terminal',
            'sm inner rd terminal', 'sm transport terminal', 'sm terminal 1', 'sm terminal 2'
        ],
        en: `In Calzada, "Suggested Terminals" helps commuters choose the best boarding terminal for destinations served by multiple hubs (such as Brgy. Real and Brgy. Halang):

• For Brgy. Real destinations:
  - SM Terminal 1 (Terminal papuntang Real, by Starbucks and SM Cinema) [Recommended / Fastest]
  - Crossing Grand Terminal (North of Crossing triangle)
  - New Calamba Transport Terminal (near CMC Avenue)

• For Brgy. Halang destinations:
  - SM Terminal 2 (Terminal papuntang Halang, by the National Highway) [Recommended]
  - Crossing Grand Terminal (North of Crossing triangle)

Key Curated Terminals in Calamba:
1. SM Terminal 1 (by Starbucks and SM Cinema, west side of SM): Terminal papuntang Real (jeeps to Tanauan via Real).
2. SM Terminal 2 (by the National Highway, east side of SM): Terminal papuntang Halang at Los Baños (UPLB).
3. Crossing Grand Terminal: Boarding for jeeps to Real, Halang, and Sta. Rosa.
4. New Calamba Transport Terminal (near CMC): Boarding for jeeps to Real.

When using the Planner, if you are within 60 meters of any terminal, it automatically recognizes your location and starts your route there without asking.`,
        tl: `Sa Calzada, ang "Suggested Terminals" ay tumutulong sa commuter na pumili ng pinakamabilis o pinakamalapit na sakayan para sa mga rutang may iba't ibang terminal (tulad ng papuntang Brgy. Real at Brgy. Halang):

• Papuntang Brgy. Real:
  - SM Terminal 1 (Terminal papuntang Real, tabi ng Starbucks at SM Cinema) [Recommended / Pinakamabilis]
  - Crossing Grand Terminal (Hilaga ng Crossing triangle)
  - New Calamba Transport Terminal (malapit sa CMC Avenue)

• Papuntang Brgy. Halang:
  - SM Terminal 2 (Terminal papuntang Halang, tabi ng National Highway) [Recommended]
  - Crossing Grand Terminal (Hilaga ng Crossing triangle)

Pangunahing verified terminals sa Calamba:
1. SM Terminal 1 (tabi ng Starbucks at SM Cinema, west side ng SM): Terminal papuntang Real (sakayan ng jeep papuntang Tanauan via Real).
2. SM Terminal 2 (tabi ng National Highway, east side ng SM): Terminal papuntang Halang at Los Baños (UPLB).
3. Crossing Grand Terminal: Sakayan ng jeep papuntang Real, Halang, at Sta. Rosa.
4. New Calamba Transport Terminal (malapit sa CMC): Sakayan ng jeep papuntang Real.

Sa Calzada Planner, kapag nasa loob ka ng 60 metro mula sa terminal, awtomatiko itong ituturing na simula ng iyong biyahe nang hindi na kailangang tanungin.`
    },
    {
        id: 'terminal_real',
        triggers: [
            'terminal papuntang real', 'sakayan papuntang real', 'terminal to real',
            'saan sasakay papuntang real', 'saan ang sakayan papuntang real', 'saan ang terminal papuntang real',
            'paano sumakay papuntang real', 'saan terminal papuntang real'
        ],
        en: 'The primary terminal for Brgy. Real is SM Terminal 1 (by Starbucks and SM Cinema on the west side of SM City Calamba, jeeps to Tanauan via Real). You can also board at Crossing Grand Terminal (north of Crossing triangle) or New Calamba Transport Terminal (near CMC Avenue).',
        tl: 'Ang pangunahing sakayan papuntang Brgy. Real ay ang SM Terminal 1 (tabi ng Starbucks at SM Cinema sa west side ng SM City Calamba, sakayan ng jeep pa-Tanauan via Real). Maaari ka ring sumakay sa Crossing Grand Terminal o New Calamba Transport Terminal (malapit sa CMC Avenue).'
    },
    {
        id: 'terminal_halang',
        triggers: [
            'terminal papuntang halang', 'sakayan papuntang halang', 'terminal to halang',
            'saan sasakay papuntang halang', 'saan ang sakayan papuntang halang', 'saan ang terminal papuntang halang',
            'paano sumakay papuntang halang', 'saan terminal papuntang halang'
        ],
        en: 'The primary terminal for Brgy. Halang is SM Terminal 2 (by the National Highway on the east side of SM City Calamba, jeeps to Halang and Los Baños/UPLB). You can also board at Crossing Grand Terminal (north of Crossing triangle).',
        tl: 'Ang pangunahing sakayan papuntang Brgy. Halang ay ang SM Terminal 2 (tabi ng National Highway sa east side ng SM City Calamba, sakayan ng jeep pa-Halang at Los Baños/UPLB). Maaari ka ring sumakay sa Crossing Grand Terminal (hilaga ng Crossing triangle).'
    }
];

// ── Known Terminals in Calamba ────────────────────────────────────────────────────────
const TERMINALS_INFO = [
    {
        name: 'Crossing Grand Terminal',
        aliases: ['crossing terminal', 'crossing grand terminal', 'grand terminal', 'crossing'],
        barangay: 'Uno',
        coords: [14.2061875, 121.1545625],
        note: 'Located on the west side of National Highway 1, north of the Crossing triangle. Boarding terminal for jeeps to Real and Halang. Jeeps from Sta. Rosa drop off passengers here.'
    },
    {
        name: 'SM Terminal 2',
        aliases: ['sm terminal 2', 'terminal 2', 'sm terminal two', 'sm transport terminal', 'sm calamba transport terminal', 'sm city calamba transport terminal', 'sm calamba terminal', 'sm terminal', 'sm east terminal', 'terminal papuntang halang', 'sm terminal halang', 'sakayan papuntang halang'],
        barangay: 'Uno',
        coords: [14.202953, 121.15715],
        note: 'By the National Highway, on the east side of SM City Calamba (formerly called SM City Calamba Transport Terminal). Terminal papuntang Halang at Los Baños (UPLB).'
    },
    {
        name: 'SM Terminal 1',
        aliases: ['sm terminal 1', 'terminal 1', 'sm terminal one', 'sm starbucks terminal', 'calamba tagaytay terminal', 'tagaytay terminal', 'sm calamba inner rd terminal', 'sm inner rd terminal', 'sm calamba inner road terminal', 'sm inner road terminal', 'sm inner rd', 'sm inner road', 'uv terminal sm', 'sm cinema terminal', 'terminal papuntang real', 'sm real terminal', 'sakayan papuntang real'],
        barangay: 'Uno',
        coords: [14.2032625, 121.1547031],
        note: 'By Starbucks and SM Cinema, on the inner road / bypass road on the west side of SM City Calamba (formerly called SM Calamba Inner Rd Terminal; Google: "Calamba-Tagaytay Terminal"). Terminal papuntang Real (jeeps to Tanauan via Real load here).'
    },
    {
        name: 'SM Calamba (Cinema side Drop-off)',
        aliases: ['sm cinema drop off', 'sm west side', 'sm calamba west'],
        barangay: 'Uno',
        coords: [14.203297, 121.154669],
        note: 'West side driveway of SM City Calamba by SM Cinema. Primary drop-off point for incoming jeeps from Sta. Rosa and Los Baños.'
    },
    {
        name: 'New Calamba Transport Terminal',
        aliases: ['new calamba transport terminal', 'cmc terminal', 'new calamba terminal'],
        barangay: 'Real',
        coords: [14.207417, 121.154333],
        note: 'Located near Calamba Medical Center (CMC Avenue / National Highway 1). Boarding terminal for jeeps to Real.'
    }
];

// ── Key Barangays and Points of Interest in Calamba ──────────────────────────────────
const CALAMBA_AREAS = {
    'real': { name: 'Brgy. Real, Calamba', coords: [14.201, 121.148] },
    'halang': { name: 'Brgy. Halang, Calamba', coords: [14.192, 121.166] },
    'uno': { name: 'Brgy. Uno (Poblacion / Crossing), Calamba', coords: [14.206, 121.155] },
    'lecheria': { name: 'Brgy. Lecheria, Calamba', coords: [14.198, 121.161] },
    'bucal': { name: 'Brgy. Bucal, Calamba', coords: [14.188, 121.166] },
    'parian': { name: 'Brgy. Parian, Calamba', coords: [14.215, 121.147] },
    'canlubang': { name: 'Brgy. Canlubang, Calamba', coords: [14.218, 121.105] },
    'uplb': { name: 'Los Baños (UPLB)', coords: [14.167, 121.243] },
    'los banos': { name: 'Los Baños', coords: [14.175, 121.220] },
    'sta rosa': { name: 'Sta. Rosa (Balibago)', coords: [14.298, 121.109] },
    'balibago': { name: 'Sta. Rosa (Balibago)', coords: [14.298, 121.109] },
    'tanauan': { name: 'Tanauan, Batangas', coords: [14.085, 121.150] }
};

// ── Out-of-scope places: server/data/outside-places.json (routie-scope.js), Nov 22, 2026

function normalize(text) {
    return String(text || '').toLowerCase().replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim();
}

function detectTagalog(text) {
    const t = ' ' + normalize(text) + ' ';
    const markers = [
        ' ano ', ' paano ', ' saan ', ' nasaan ', ' kailan ', ' magkano ', ' bakit ',
        ' meron ', ' may ', ' ba ', ' po ', ' ang ', ' mga ', ' ng ', ' sa ',
        ' galing ', ' mula ', ' papunta ', ' papuntang ', ' byahe ', ' biyahe ',
        ' pamasahe ', ' pasahe ', ' sakay ', ' sakayan ', ' babaan ', ' oras ',
        ' bukas ', ' libre ', ' kainan ', ' tindahan ', ' kamusta ', ' kumusta ',
        ' sino ', ' anong ', ' alin ', ' ilan ', ' gaano ', ' pwede ', ' puwede ', ' kailangan ', ' wala ', ' walang ',
        ' nakalimutan ', ' burahin ', ' palitan ', ' magbayad ', ' marunong ', ' lang ', ' naman ', ' ngayon ',
        ' salamat ', ' sige ', ' ako ', ' ikaw ', ' kami ', ' dito ', ' doon ',
        // short follow-ups ("ilang minuto?", "talaga?", "eh kung sa Crossing?")
        ' ilang ', ' minuto ', ' nga ', ' ulit ', ' talaga ', ' totoo ', ' sigurado ', ' kung ', ' pabalik ', ' yung ',
        ' kanina ', ' eh ', ' dun ', ' diyan ', ' dyan '
    ];
    let score = 0;
    for (const m of markers) {
        if (t.includes(m)) score++;
    }
    return score >= 1;
}

// Check if a question is about something clearly outside Calamba or non-commuting
function checkScope(text) {
    const norm = normalize(text);

    // Places too far for Calzada (Manila, Makati, Batangas City …; server/data/outside-places.json, kind "far"):
    // not applicable as a start or an end. Nearby towns and other barangays are handled per trip (plan_route).
    const far = require('./routie-scope').findOutsideInText(text);
    // ("Monumento ni Rizal" is a place in Calamba, not Monumento in Caloocan)
    let inName = false;
    if (far && far.far) {
        const w = routieDataset.normalizeText(text).split(' ');
        const fw = far.alias.split(' ');
        for (let i = 0; i + fw.length <= w.length && !inName; i++) {
            if (w.slice(i, i + fw.length).join(' ') !== far.alias) continue;
            for (let a = Math.max(0, i - 3); a <= i && !inName; a++) {
                for (let b = i + fw.length; b <= Math.min(w.length, i + fw.length + 4) && !inName; b++) {
                    if ((a < i || b > i + fw.length) && routieDataset.aliasFor(w.slice(a, b).join(' '))) inName = true;
                }
            }
        }
    }
    if (far && far.far && !inName) {
        // A local shop named after a place ("Tokyo Grill", "Japan Surplus", "Manila Teachers") is not that place
        if (!/\b(grill|restaurant|resto|ramen|cafe|coffee|store|shop|surplus|bank|hotel|bbq|bakeshop|teachers)\b/i.test(norm)) {
            return { outOfScope: true, reason: 'location', location: far.name };
        }
    }

    // Check for general off-topic queries (weather, coding, math, general trivia, cooking, homework)
    const offTopicPatterns = [
        /\b(weather|panahon|ulan|bagyo|forecast)\b/i,
        /\b(python|javascript|code|programming|algorithm|sql|html|css|debug|compile)\b/i,
        /\b(who is the president|sino ang presidente|celebrity|nba|basketball champion)\b/i,
        /\b(solve|derivative|integral|square root|\d+\s*[\+\-\*\/]\s*\d+)\b/i,
        /\b(recipe|lutuin|sangkap|ingredients|how to cook|paano magluto)\b/i,
        /\b(homework|essay|assignment|tula|poem|joke|biro|kanta|song lyrics)\b/i,
        /\b(cryptocurrency|bitcoin|stocks|forex|investing|trading)\b/i
    ];
    for (const pat of offTopicPatterns) {
        if (pat.test(text)) {
            return { outOfScope: true, reason: 'off_topic' };
        }
    }

    return { outOfScope: false };
}

// Rule 4: Ambiguity Detection
function checkAmbiguity(text) {
    const t = text.trim();
    const norm = normalize(t);

    // Bare keywords like just "SM", "Crossing", "Puregold"
    const bareKeywords = ['sm', 'sm calamba', 'sm city calamba', 'crossing', 'puregold', 'jollibee',
        'real', 'halang', 'uno', 'brgy real', 'brgy halang', 'brgy uno', 'barangay real', 'barangay halang', 'barangay uno'];
    if (bareKeywords.includes(norm)) {
        return {
            isAmbiguous: true,
            subType: 'bare_keyword',
            keyword: t
        };
    }

    // Asking for a route with only destination specified and no origin:
    // e.g. "paano pumunta sa SM Calamba?", "directions to Letran", "papunta sa CityMall"
    const destOnlyPatterns = [
        /^(?:paano\s+(?:ba\s+)?pumunta\s+(?:sa\s+)?|how\s+(?:do\s+i\s+)?get\s+to\s+|directions?\s+to\s+|papunta(?:ng)?\s+(?:sa\s+)?)(.+)$/i,
        /^(?:sakayan\s+papunta(?:ng)?\s+(?:sa\s+)?|anong\s+jeep\s+papunta(?:ng)?\s+(?:sa\s+)?)(.+)$/i,
        /^(?:(?:the\s+)?(?:cheapest|fastest|best|quickest)\s+way\s+to\s+|pinakamura(?:ng)?\s+(?:paraan\s+)?papunta(?:ng)?\s+(?:sa\s+)?)(.+)$/i
    ];

    for (const pat of destOnlyPatterns) {
        const m = t.match(pat);
        if (m) {
            const destCandidate = m[1].trim().replace(/[\?\.\!]+$/, '');
            // If the phrase DOES NOT contain an origin marker like "galing", "mula", "from"
            if (!/\b(galing|mula|from)\b/i.test(destCandidate)) {
                return {
                    isAmbiguous: true,
                    subType: 'missing_origin',
                    destination: destCandidate
                };
            }
        }
    }

    return { isAmbiguous: false };
}

// ── Match Place by Name or Slug or Aliases ───────────────────────────────────────────
function findPlaceByName(query, places) {
    if (!places || !Array.isArray(places) || places.length === 0) {
        places = defaultPlacesData;
    }
    if (!query) return null;
    const qNorm = normalize(query);
    if (!qNorm) return null;

    // Aliases (server/data/place-aliases.json): the longest alias found as a whole phrase.
    // Ambiguous names (e.g. "jollibee") return null here; resolveRoutieContext asks which one.
    const hit = routieDataset.findAlias(query);
    if (hit && hit.slug) {
        const p = places.find(x => x.slug === hit.slug);
        if (p) return p;
    }
    if (hit && hit.ambiguous) return null;

    // Exact match on name or slug
    let found = places.find(p => normalize(p.name) === qNorm || (p.slug && normalize(p.slug) === qNorm));
    if (found) return found;

    // Whole-word substring match, only for queries of 4+ characters ("ok" must not find "Andok's")
    const pad = (x) => ` ${x} `;
    if (qNorm.length >= 4) {
        found = places.find(p => pad(normalize(p.name)).includes(pad(qNorm)));
        if (found) return found;
    }

    // Reverse: the full place name inside the query (e.g. "hours ng Tranquility Serviced Homes")
    found = places.find(p => pad(qNorm).includes(pad(normalize(p.name))));
    return found || null;
}

// ── Resolve Coordinates for Origin/Destination ────────────────────────────────────────
function resolveLocationCoords(query, places) {
    if (!query) return null;
    const qNorm = normalize(query);

    // 1. Check known terminals
    for (const term of TERMINALS_INFO) {
        for (const alias of term.aliases) {
            if (qNorm === alias || qNorm.includes(alias)) {
                return { name: term.name, coords: term.coords, barangay: term.barangay };
            }
        }
    }

    // 2. Check places
    const p = findPlaceByName(query, places);
    if (p && p.lat != null && p.lng != null) {
        return { name: p.name, coords: [p.lat, p.lng], barangay: p.barangay, place: p };
    }

    // 3. Check Calamba areas / barangays / endpoints
    for (const [key, val] of Object.entries(CALAMBA_AREAS)) {
        if (qNorm === key || qNorm.includes(key) || key.includes(qNorm)) {
            return { name: val.name, coords: val.coords, barangay: key };
        }
    }

    return null;
}

// ── Extract Origin and Destination from Route Inquiries ───────────────────────────────
function extractOriginAndDestination(text) {
    // Lead-in words of a follow-up ("eh papuntang Real?") are not an origin
    const t = text.replace(/[\?\.\!]+$/, '').trim()
        .replace(/^(?:(?:eh|e|uy|so|and|at|tapos|then)[,\s]+)+/i, '')
        .replace(/^(?:what\s+about|how\s+about|paano\s+kung|pano\s+kung|kung)[,\s]+/i, '');

    // 1. "paano pumunta sa Y galing (sa) X" / "how to get to Y from X" / "directions to Y from X"
    let m = t.match(/(?:paano\s+(?:ba\s+)?pumunta\s+(?:sa\s+)?|how\s+(?:do\s+i\s+)?get\s+to\s+|directions?\s+to\s+|papunta(?:ng)?\s+(?:sa\s+)?|byahe\s+papunta(?:ng)?\s+(?:sa\s+)?)(.+?)\s+(?:galing\s+(?:sa\s+)?|mula\s+(?:sa\s+)?|from\s+)(.+)/i);
    if (m) {
        return { dest: m[1].trim(), origin: m[2].trim() };
    }

    // 2. "galing (sa) X papunta (sa) Y" / "mula (sa) X hanggang (sa) Y" / "from X to Y"
    m = t.match(/(?:galing\s+(?:sa\s+)?|mula\s+(?:sa\s+)?|from\s+)(.+?)\s+(?:papunta(?:ng)?\s+(?:sa\s+)?|hanggang\s+(?:sa\s+)?|to\s+)(.+)/i);
    if (m) {
        return { origin: m[1].trim(), dest: m[2].trim() };
    }

    // 3. "X to Y" / "X papuntang Y" (strict: exclude interrogative and non-routing phrases)
    m = t.match(/^(.+?)\s+(?:to|papunta(?:ng)?(?:\s+sa)?)\s+(.+)$/i);
    if (m && !/\b(what|ano|sino|who|can|pwede|may|is|are|which|how|places\s+to|where\s+to|want\s+to|magkano|how\s+much|oras|hours|saan|where)\b/i.test(t)) {
        return { origin: m[1].trim(), dest: m[2].trim() };
    }

    return null;
}

// ── Match FAQs ────────────────────────────────────────────────────────────────────────
function matchFaq(text) {
    // Whole-phrase triggers, longest match wins (server/routie-dataset.js)
    return routieDataset.matchFaq(text, FAQS);
}

// ── Format Opening Hours nicely ───────────────────────────────────────────────────────
function formatOpeningHours(hours) {
    if (!hours) return 'Hours not listed';
    if (typeof hours === 'string') return hours;
    if (typeof hours === 'object') {
        const days = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];
        const values = days.map(d => hours[d]).filter(Boolean);
        const allSame = values.length === 7 && values.every(v => v === values[0]);
        if (allSame) {
            return `Monday to Sunday: ${values[0]}`;
        }
        return Object.entries(hours)
            .map(([d, h]) => `${d.toUpperCase()}: ${h}`)
            .join(' | ');
    }
    return 'Hours not listed';
}

// ── Category Names in User-friendly Terms ─────────────────────────────────────────────
const CATEGORY_MAP = {
    malls: 'Malls & Shopping Centers',
    schools: 'Schools & Universities',
    terminals: 'Transport Terminals',
    eateries: 'Eateries & Restaurants',
    coffee: 'Coffee Shops & Cafes',
    banks: 'Banks & Financial Services',
    establishments: 'Shops & Services',
    government: 'Government & Landmarks',
    health: 'Hospitals, Clinics & Pharmacies',
    hotels: 'Hotels & Accommodations'
};

const CATEGORY_TRIGGERS = [
    { cat: 'coffee', terms: ['coffee', 'cafe', 'kape', 'coffee shop', 'coffee shops'] },
    { cat: 'malls', terms: ['mall', 'malls', 'shopping center', 'supermarket'] },
    { cat: 'eateries', terms: ['kainan', 'eatery', 'eateries', 'restaurant', 'restaurants', 'fast food', 'food'] },
    { cat: 'schools', terms: ['school', 'schools', 'university', 'college', 'eskwelahan', 'paaralan'] },
    { cat: 'terminals', terms: ['terminal', 'terminals', 'sakayan', 'transport terminal'] },
    { cat: 'health', terms: ['hospital', 'hospitals', 'clinic', 'clinics', 'pharmacy', 'botika', 'pagamutan', 'doktor'] },
    { cat: 'banks', terms: ['bank', 'banks', 'bangko', 'atm'] },
    { cat: 'hotels', terms: ['hotel', 'hotels', 'stay', 'stays', 'places to stay', 'place to stay', 'matutuluyan', 'motel', 'resort'] },
    { cat: 'government', terms: ['city hall', 'barangay hall', 'government', 'gobyerno', 'landmark'] },
    { cat: 'establishments', terms: ['shop', 'shops', 'services', 'tindahan', 'hardware', 'auto shop'] }
];

function detectCategoryQuery(text) {
    const norm = normalize(text);
    for (const item of CATEGORY_TRIGGERS) {
        for (const term of item.terms) {
            const regex = new RegExp(`\\b${term}\\b`, 'i');
            if (regex.test(norm)) {
                return item.cat;
            }
        }
    }
    return null;
}

function cleanUserMessage(raw) {
    const text = String(raw || '');
    const marker = text.lastIndexOf('User Message:');
    return (marker === -1 ? text : text.slice(marker + 'User Message:'.length)).trim();
}

function extractRouteFromText(raw) {
    const text = String(raw || '');
    if (!text.includes('[ROUTE INFO]')) return null;
    const originM = text.match(/Origin:\s*([^\n]+)/i);
    const destM = text.match(/Destination:\s*([^\n]+)/i);
    const etaM = text.match(/ETA:\s*([^\n]+)/i);
    const fareM = text.match(/Fare:\s*([^\n]+)/i);
    const distM = text.match(/Distance:\s*([^\n]+)/i);
    if (originM && destM) {
        return {
            origin: originM[1].trim(),
            destination: destM[1].trim(),
            eta: etaM ? etaM[1].trim() : '',
            fare: fareM ? fareM[1].trim().replace(/^₱/, '') : '',
            distance: distM ? distM[1].trim() : ''
        };
    }
    return null;
}

// ── Main Knowledge Query Function ─────────────────────────────────────────────────────
// ── Places of a kind ("karinderya", "kapehan sa Halang", "botika malapit sa SM") ─────────────────
const NEAR_RE = /\b(?:malapit\s+(?:sa|kay)|malapit|near(?:\s+to)?|nearby|around|close\s+to|katabi\s+ng|tabi\s+ng|beside|sa\s+may)\s+(.+)$/i;
const metresBetween = (a, b) => {
    const R = 6371000, t = (d) => d * Math.PI / 180;
    const x = Math.sin(t(b[0] - a[0]) / 2) ** 2 + Math.cos(t(a[0])) * Math.cos(t(b[0])) * Math.sin(t(b[1] - a[1]) / 2) ** 2;
    return 2 * R * Math.asin(Math.min(1, Math.sqrt(x)));
};
function barangayIn(text) {
    const t = ` ${routieDataset.normalizeText(text)} `;
    return ['real', 'halang', 'uno', 'lecheria', 'bucal'].find(b => t.includes(` ${b} `)) || null;
}
// anchor: { name, coords } to sort by distance, or null
function categoryContext(hit, places, rawText, userLang, anchor) {
    const isTl = userLang === 'tl';
    const { list, closest } = routieDataset.placesForCategory(hit, places);
    const label = hit.kind ? (isTl ? hit.kind.label_tl : hit.kind.label_en) : (CATEGORY_MAP[hit.cat] || hit.cat);
    let matching = list.filter(p => p.lat != null && p.lng != null || !anchor);
    let note = '';
    if (anchor) {
        matching = matching
            .map(p => ({ p, m: metresBetween(anchor.coords, [Number(p.lat), Number(p.lng)]) }))
            .sort((a, b) => a.m - b.m)
            .map(x => ({ ...x.p, _m: x.m }));
        // Within walking distance (1.2 km) first; when nothing is that close, the 3 nearest
        const close = matching.filter(p => p._m <= 1200);
        matching = close.length ? close : matching.slice(0, 3);
    } else {
        const brgy = barangayIn(rawText);
        if (brgy) {
            const sub = matching.filter(p => (p.barangay || '').toLowerCase() === brgy);
            if (sub.length) matching = sub;
            else if (matching.length) note = isTl ? `Walang nakalistang ganito sa Brgy. ${brgy[0].toUpperCase() + brgy.slice(1)}; ito ang mga nasa ibang barangay.` : `None is listed in Brgy. ${brgy[0].toUpperCase() + brgy.slice(1)}; these are in other barangays.`;
        }
    }
    const top = matching.slice(0, 5).map(p => ({
        name: p.name,
        barangay: p.barangay,
        address: p.full_address || p.address || `Brgy. ${p.barangay}`,
        hours: formatOpeningHours(p.opening_hours || p.openHours),
        distanceM: p._m != null ? Math.round(p._m / 10) * 10 : undefined
    }));
    if (!top.length) return null;
    // "Tokyo Grill", "Mang Juan Karinderya": a capitalized name before the word is a specific place not in our list
    const named = hit.term && rawText.match(new RegExp(`((?:[A-Z][\\w'\u2019.&-]*\\s+){1,3})${hit.term.split(' ').join('\\s+')}\\b`, 'i'));
    const skipWords = /^(may|meron|saan|nasaan|asan|ano|anong|paano|alam|kilala|where|wheres|what|is|are|any|the|a|an|ang|si|sa|ng|mga|po|ba|hello|hi|hey|routie|calamba|calzada|i|do|you|know|find|try|about|near|malapit)$/i;
    if (named) {
        // The run of capitalized words right before the term, e.g. "Nasaan ang Tokyo Grill" -> "Tokyo"
        const words = [];
        for (const w of named[1].trim().split(/\s+/).reverse()) {
            if (skipWords.test(w) || !/^[A-Z]/.test(w)) break;
            words.unshift(w);
        }
        const raw = rawText.slice(named.index + named[0].length - hit.term.length, named.index + named[0].length);
        if (words.length && /^[A-Z]/.test(raw)) {
            const asked = `${words.join(' ')} ${raw}`;
            note = (isTl ? `Hindi nakalista sa Calzada ang "${asked}"; sabihin muna ito, tapos ialok ang mga ito.` : `"${asked}" is not in Calzada's list; say that first, then offer these.`) + (note ? ' ' + note : '');
        }
    }
    if (closest) note = (isTl ? `Walang nakalistang ${label} sa Calzada; ito ang pinakamalapit na uri.` : `Calzada has no ${label} listed; these are the closest kind.`) + (note ? ' ' + note : '');
    const line = (p) => `• ${p.name} (Brgy. ${p.barangay || 'Calamba'}${p.distanceM != null ? `, ~${p.distanceM} m ${isTl ? 'mula sa' : 'from'} ${anchor.name}` : ''} - ${p.hours})`;
    return {
        type: 'category_places',
        lang: userLang,
        data: { categoryName: label, kind: hit.kind ? hit.kind.id : hit.cat, anchor: anchor ? anchor.name : null, places: top },
        instruction: isTl
            ? `Ilista ang mga verified na ${label} sa Calzada database${anchor ? ` na malapit sa ${anchor.name}` : ''}:\n${top.map(line).join('\n')}\n${note ? note + '\n' : ''}Huwag magdagdag ng lugar na wala sa listahang ito. Puwede silang mag-plan ng ruta sa calzadaph.com/planner.`
            : `List these verified ${label} from Calzada's database${anchor ? ` near ${anchor.name}` : ''}:\n${top.map(line).join('\n')}\n${note ? note + '\n' : ''}Do not add places that are not on this list. They can plan a route at calzadaph.com/planner.`
    };
}

async function resolveRoutieContext({ message, route, lang, places, adminDb, history, lastTrip, lastType, lastPlace, now, sessionId }) {
    if (!places || !Array.isArray(places) || places.length === 0) {
        places = defaultPlacesData;
    }
    const rawText = cleanUserMessage(message);
    const routeData = route || extractRouteFromText(message);
    const userLang = lang === 'tl' ? 'tl' : (detectTagalog(rawText) ? 'tl' : 'en');

    // 0. Follow-up Inquiry using previous trip (Requirement 7)
    if (lastTrip) {
        const followUp = routiePlanner.handleFollowUp(rawText, lastTrip, places, userLang, { lastType });
        if (followUp) {
            return {
                type: 'follow_up',
                lang: userLang,
                planResult: followUp.planResult || lastTrip,
                directReply: followUp.reply,
                instruction: followUp.reply
            };
        }
    }

    // 0b. "ngayon 'yan?", "bukas pa ba?", "hanggang anong oras?" right after a place or a trip: open now, from its hours
    const subject = lastType === 'place_details' ? lastPlace
        : (lastType === 'trip' && lastTrip && lastTrip.destination ? lastTrip.destination.place : null);
    if (subject && subject.name && routieHours.isOpenNowAsk(normalize(rawText))) {
        const nowInfo = routieHours.manilaNow(now || new Date());
        const reply = routieHours.openStatusText(subject.name,
            routieHours.openStatus(subject.opening_hours || subject.openHours, nowInfo), nowInfo, userLang);
        return { type: 'place_hours', lang: userLang, place: subject, data: { name: subject.name, slug: subject.slug || null }, directReply: reply, instruction: reply };
    }

    // 1. Attached Route Info from the Planner UI
    if (routeData && routeData.origin && routeData.destination) {
        return {
            type: 'planned_route_context',
            lang: userLang,
            data: {
                origin: routeData.origin,
                destination: routeData.destination,
                eta: routeData.eta,
                fare: routeData.fare,
                distance: routeData.distance
            },
            instruction: userLang === 'tl'
                ? `Sagutin ang tanong ng commuter batay sa nakaplanong biyahe: Mula ${routeData.origin} papuntang ${routeData.destination}, ETA: ${routeData.eta}, Pamasahe: ₱${routeData.fare} (tantiya base sa LTFRB fare guide), Distansya: ${routeData.distance}. Maikli at magiliw ang tono.`
                : `Answer the commuter's question based on their planned trip: From ${routeData.origin} to ${routeData.destination}, ETA: ${routeData.eta}, Fare: ₱${routeData.fare} (estimate based on LTFRB fare guide), Distance: ${routeData.distance}. Keep it short and friendly.`
        };
    }

    // 2. Calamba Scope Check (Rule 5)
    const scope = checkScope(rawText);
    if (scope.outOfScope) {
        const isTl = userLang === 'tl';
        const replyText = scope.reason === 'location'
            ? (isTl
                ? `Hindi applicable: nasa labas ng sakop ng Calzada ang ${scope.location || 'lugar na iyan'}. Ang mga biyaheng pina-plano ng Calzada ay nagtatapos sa Brgy. Uno, Real o Halang (Calamba) at nagsisimula hanggang mga 25 km mula sa mga ito.`
                : `Not applicable: ${scope.location || 'that place'} is outside Calzada's area. Calzada plans trips that end in Brgy. Uno, Real or Halang (Calamba) and start within about 25 km of them.`)
            : (isTl
                ? `Paumanhin po, ang sakop lamang ni Routie ay ang pag-commute, pamasahe sa jeep, at mga lugar sa Calamba, Laguna. Hindi po ako makakasagot sa mga usaping walang kinalaman sa biyahe o lokal na gabay sa Calamba.`
                : `Sorry, Routie is strictly a commuting assistant for Calamba, Laguna. I cannot assist with topics outside commuting and places in Calamba.`);

        return {
            type: 'out_of_scope',
            lang: userLang,
            data: scope,
            directReply: replyText,
            instruction: replyText
        };
    }

    // 3. Ambiguity Check (Rule 4)
    const amb = checkAmbiguity(rawText);
    if (amb.isAmbiguous) {
        const isTl = userLang === 'tl';
        let ambReply = '';
        if (amb.subType === 'bare_keyword') {
            ambReply = isTl
                ? `Nabanggit po ninyo ang "${amb.keyword}". Naghahanap po ba kayo ng sakayan/direksyon papunta rito, o kaya ay opening hours at address? Kung nais ninyong bumiyahe, saan po kayo manggagaling?`
                : `You mentioned "${amb.keyword}". Are you looking for directions to get there, opening hours, or address? If you are planning a trip, where will you be coming from?`;
        } else if (amb.subType === 'missing_origin') {
            ambReply = isTl
                ? `Nais po ninyong pumunta sa "${amb.destination}". Saan po kayo manggagaling para maibigay ko ang tamang sakayan, jeep, at pamasahe?`
                : `You want to go to "${amb.destination}". Where will you be starting from so I can give you the right boarding point and jeepney route?`;
        }

        return {
            type: 'ambiguous',
            lang: userLang,
            data: amb,
            directReply: ambReply,
            instruction: ambReply
        };
    }

    // 3b. Short thanks / ok: answer before any place lookup ("ok" is not Andok's)
    if (/^(?:ok(?:ay)?|sige|salamat(?:\s+po)?|thank\s*(?:you|s)|ty|got\s+it|ayos)(?:[\s,.!]+(?:po|salamat|thanks?|thank you|routie))*[\s.!]*$/i.test(rawText.trim())) {
        return {
            type: 'acknowledgement',
            lang: userLang,
            instruction: userLang === 'tl'
                ? 'Sumagot ng maikli at masiglang pasasalamat o "Walang anuman! Ingat sa biyahe!" nang isa o dalawang pangungusap lamang.'
                : 'Reply with a short, warm "You\'re welcome! Safe travels!" in just one sentence.'
        };
    }

    // 4. Origin & Destination Route Planning (Priority over general fare inquiries)
    // findTripInText: the two places anywhere in the message, for the ways of asking the patterns miss
    // ("what if STI Calamba to Chicken Joo", "I want to go Chicken Joo and I'm from STI") (Nov 22, 2026)
    // (it goes first: it only takes whole names of known places, so "A&A Gadgets" is not cut at "and")
    const odCandidates = [routiePlanner.findTripInText(rawText, places), routiePlanner.extractOriginAndDestination(rawText),
        extractOriginAndDestination(rawText)]
        .filter(x => x && x.origin && x.dest)
        .map(x => ({ origin: x.origin.replace(/^(?:the\s+)?(?:distance|layo|fare|pamasahe|pasahe|travel\s+time|oras)\s+(?:from|mula|galing)?\s*/i, '').trim(), dest: x.dest }));
    const GENERIC = /^(?:the\s+|ang\s+)?(?:terminal|terminals|sakayan|jeep|jeepney|jeeps|dyip|babaan|place|lugar|here|dito|there|doon)$/i;
    const known = (q) => {
        if (GENERIC.test(String(q).trim())) return false;
        const r = routiePlanner.resolvePlace(q, places);
        return r && (r.isAmbiguous || r.found !== false);
    };
    // 1) Both ends known (place, alias, terminal, area): plan it.
    // 2) Else, if a FAQ matches ("terminal papuntang halang", "anong signboard ng jeep papuntang SM"), the FAQ answers.
    // 3) Else, a parse with one known end and no generic word ("SM to Tokyo Grill") gets the "not in our data" reply.
    const notGeneric = (x) => !GENERIC.test(String(x.origin).trim()) && !GENERIC.test(String(x.dest).trim());
    // A reading where both places are clear wins over one that needs "which one?" ("Jollibee sa Real papuntang SM")
    const clear = (q) => { const r = routiePlanner.resolvePlace(q, places); return r && !r.isAmbiguous && r.found !== false; };
    let od = odCandidates.find(x => notGeneric(x) && clear(x.origin) && clear(x.dest))
        || odCandidates.find(x => notGeneric(x) && known(x.origin) && known(x.dest)) || null;
    const hasKmFare = /\b(magkano|how much|pamasahe|pasahe|fare|fares|bayad|price|cost)\b/i.test(rawText)
        && /(\d+(?:[.,]\d+)?)\s*(?:km|kms|kilometers?|kilometres?|kilometro)\b/i.test(rawText);
    const earlyFaq = od || hasKmFare ? null : matchFaq(rawText);
    if (!od && !earlyFaq) od = odCandidates.find(x => notGeneric(x) && (known(x.origin) || known(x.dest))) || null;
    if (od && od.origin && od.dest) {
        const asksDiscount = /\b(student|estudyante|senior|pwd|discount|diskwento)\b/i.test(rawText);
        const planRes = routiePlanner.plan_route(od.origin, od.dest, {
            places,
            passengerType: asksDiscount ? 'discounted' : 'regular'
        });
        const formattedReply = routiePlanner.formatRouteReply(planRes, userLang);

        if (planRes.success) {
            return {
                type: 'route_plan',
                lang: userLang,
                planResult: planRes,
                directReply: formattedReply,
                instruction: formattedReply
            };
        } else if (planRes.reason === 'ambiguous') {
            return {
                type: 'ambiguous',
                lang: userLang,
                directReply: formattedReply,
                instruction: formattedReply
            };
        } else if (planRes.reason === 'out_of_scope_dest' || planRes.reason === 'origin_too_far') {
            // A place Routie knows, outside Calzada's area: "not applicable" (Nov 22, 2026)
            return {
                type: 'out_of_scope',
                lang: userLang,
                data: { reason: planRes.reason, location: planRes.destName || planRes.originName },
                planResult: planRes,
                directReply: formattedReply,
                instruction: formattedReply
            };
        } else {
            return {
                type: 'route_not_found',
                lang: userLang,
                planResult: planRes,
                directReply: formattedReply,
                instruction: formattedReply
            };
        }
    }

    // 5. FAQ Match (skipped for "magkano ang 5 km": the fare step computes it)
    const faqMatch = earlyFaq || (hasKmFare ? null : matchFaq(rawText));
    if (faqMatch) {
        const answer = userLang === 'tl' ? faqMatch.tl : faqMatch.en;
        return {
            type: 'faq',
            lang: userLang,
            data: { faq: faqMatch, answer },
            directReply: answer,
            instruction: userLang === 'tl'
                ? `Sagutin ang tanong gamit ang opisyal na FAQ ng Calzada: "${answer}". Magiliw, maikli, at huwag mag-imbento.`
                : `Answer the question using Calzada's official FAQ: "${answer}". Keep it friendly, clear, and commuter-focused.`
        };
    }

    // 6. Fare Calculation Inquiry (General distance or minimum fare)
    const isFareQuestion = /\b(magkano|how much|pamasahe|pasahe|fare|fares|bayad|price|cost)\b/i.test(rawText);
    const distanceMatch = rawText.match(/(\d+(?:[.,]\d+)?)\s*(?:km|kms|kilometers?|kilometres?|kilometro)\b/i);
    const asksModernJeep = /\bmodern\s*(?:jeep|jeepney|dyip)\b/i.test(rawText);
    const asksStudentDiscount = /\b(student|students|estudyante|senior|pwd|discount|diskwento)\b/i.test(rawText);

    if (isFareQuestion) {
        const { data: fareData } = getFareData();
        // Calzada has only the traditional jeepney (PUJ) fare guide: no fare for modern jeeps
        const minReg = fareCalc ? fareCalc.fareFor(fareData.baseKm, 'regular', fareData) : 14;
        const minDisc = fareCalc ? fareCalc.fareFor(fareData.baseKm, 'discounted', fareData) : 11.25;
        if (asksModernJeep) {
            return {
                type: 'fare_info',
                lang: userLang,
                data: { pujOnly: true, minReg, minDisc, baseKm: fareData.baseKm },
                instruction: userLang === 'tl'
                    ? `Sabihing ang pamasahe lang sa traditional jeepney (PUJ) mula sa LTFRB fare guide ang nasa Calzada, kaya wala itong pamasahe para sa modern jeep. Ang minimum fare sa PUJ para sa unang ${fareData.baseKm} km ay ₱${minReg.toFixed(2)} (regular) at ₱${minDisc.toFixed(2)} (estudyante, senior, PWD). Huwag magbigay ng halaga para sa modern jeep.`
                    : `Say that Calzada only has the traditional jeepney (PUJ) fare from the LTFRB fare guide, so it has no fare for modern jeepneys. The PUJ minimum fare for the first ${fareData.baseKm} km is ₱${minReg.toFixed(2)} (regular) and ₱${minDisc.toFixed(2)} (student, senior, PWD). Do not give an amount for modern jeepneys.`
            };
        }

        if (distanceMatch) {
            const km = parseFloat(distanceMatch[1].replace(',', '.'));
            const counted = fareCalc ? fareCalc.countedKm(km) : Math.max(1, Math.ceil(km));
            const regFare = fareCalc ? fareCalc.fareFor(km, 'regular', fareData) : 14;
            const discFare = fareCalc ? fareCalc.fareFor(km, 'discounted', fareData) : 11.25;

            return {
                type: 'fare_info',
                lang: userLang,
                data: { km, counted, regFare, discFare },
                instruction: userLang === 'tl'
                    ? `Para sa ${km} km (binibilang bilang ${counted} km): Regular fare ay ₱${regFare.toFixed(2)}, at ang may discount (estudyante, senior, PWD) ay ₱${discFare.toFixed(2)}. Sabihing ito ay tantiya base sa LTFRB fare guide.`
                    : `For a distance of ${km} km (counted as ${counted} km): Regular fare is ₱${regFare.toFixed(2)}, and student/senior/PWD fare is ₱${discFare.toFixed(2)}. State that this is an estimate based on the LTFRB fare guide.`
            };
        }

        // General minimum fare inquiry
        return {
            type: 'fare_info',
            lang: userLang,
            data: { minReg, minDisc, baseKm: fareData.baseKm },
            instruction: userLang === 'tl'
                ? `Ang minimum fare sa tradisyunal na jeep para sa unang ${fareData.baseKm} km ay ₱${minReg.toFixed(2)} (regular) at ₱${minDisc.toFixed(2)} (estudyante, senior, PWD). Tantiya ito base sa LTFRB fare guide. Para sa mas mahabang biyahe, depende ito sa distansya.`
                : `The minimum fare for traditional jeepneys for the first ${fareData.baseKm} km is ₱${minReg.toFixed(2)} (regular) and ₱${minDisc.toFixed(2)} (student, senior, PWD). State that fares are estimates based on the LTFRB fare guide.`
        };
    }

    // 7. Specific Place Details (Hours, Address, Location, Contact)
    const aliasHit = routieDataset.findAlias(rawText);
    if (aliasHit && aliasHit.ambiguous) {
        const choices = aliasHit.ambiguous.map(slug => places.find(p => p.slug === slug)).filter(Boolean)
            .map(p => `${p.name} (Brgy. ${p.barangay})`);
        const isTl = userLang === 'tl';
        const reply = isTl
            ? `Alin po ang tinutukoy ninyo: ${choices.join(', o ')}?`
            : `Which one do you mean: ${choices.join(', or ')}?`;
        return { type: 'ambiguous', lang: userLang, data: { subType: 'alias', alias: aliasHit.alias, choices }, directReply: reply, instruction: reply };
    }
    // A kind of place ("karinderya", "kapehan") near a named place, unless the name itself has the word
    // ("Kupi Coffee", "Calamba City Hall" are the place, not "coffee near Kupi")
    const catHit = routieDataset.detectCategory(rawText)
        || (detectCategoryQuery(rawText) ? { term: '', cat: detectCategoryQuery(rawText) } : null);
    const namedPlace = findPlaceByName(rawText, places);
    if (catHit) {
        const nameHasTerm = namedPlace && catHit.term
            && ` ${routieDataset.normalizeText(namedPlace.name)} `.includes(` ${catHit.term} `)
            || (namedPlace && aliasHit && aliasHit.alias && ` ${aliasHit.alias} `.includes(` ${catHit.term} `));
        if (!namedPlace || !nameHasTerm) {
            let anchor = null;
            if (namedPlace && namedPlace.lat != null) {
                anchor = { name: namedPlace.name, coords: [Number(namedPlace.lat), Number(namedPlace.lng)] };
            } else {
                const near = rawText.replace(/[?.!]+$/, '').match(NEAR_RE)
                    || rawText.replace(/[?.!]+$/, '').match(/\b(?:sa|in|at)\s+((?:(?!\b(?:sa|in|at)\b).)+)$/i);
                const cityWide = near && /^(?:calamba(?:\s+city)?(?:\s+laguna)?|laguna|dito|here|calzada|the city|lungsod)$/i
                    .test(routieDataset.normalizeText(near[1]));
                if (near && !cityWide && !barangayIn(near[1])) {
                    const r = routiePlanner.resolvePlace(near[1], places);
                    if (r && !r.isAmbiguous && r.found !== false && Array.isArray(r.coords)) anchor = { name: r.name, coords: r.coords };
                }
            }
            const ctx = categoryContext(catHit, places, rawText, userLang, anchor);
            if (ctx) return ctx;
        }
    }
    const matchedPlace = namedPlace;
    if (matchedPlace) {
        const hoursFormatted = formatOpeningHours(matchedPlace.opening_hours || matchedPlace.openHours);
        const nowInfo = routieHours.manilaNow(now || new Date());
        const rightNow = routieHours.openStatusText(matchedPlace.name,
            routieHours.openStatus(matchedPlace.opening_hours || matchedPlace.openHours, nowInfo), nowInfo, userLang);
        const address = matchedPlace.full_address || matchedPlace.address || `Brgy. ${matchedPlace.barangay || 'Calamba City'}`;
        const phone = matchedPlace.phone ? `Phone: ${matchedPlace.phone}` : '';
        const desc = matchedPlace.description || '';

        return {
            type: 'place_details',
            lang: userLang,
            place: matchedPlace,
            data: {
                name: matchedPlace.name,
                slug: matchedPlace.slug || null,
                rightNow,
                category: CATEGORY_MAP[matchedPlace.category] || matchedPlace.category,
                barangay: matchedPlace.barangay,
                address,
                hours: hoursFormatted,
                phone,
                desc
            },
            instruction: userLang === 'tl'
                ? `Ibigay ang live na impormasyon tungkol sa ${matchedPlace.name}:\n- Kategorya: ${CATEGORY_MAP[matchedPlace.category] || matchedPlace.category}\n- Address: ${address}\n- Opening Hours: ${hoursFormatted}\n- Ngayon: ${rightNow}\n${phone ? `- Contact: ${matchedPlace.phone}\n` : ''}${desc ? `- Impormasyon: ${desc}\n` : ''}Sagutin lang ang itinanong. Maikli, magiliw, at commuter-friendly.`
                : `Give the live verified details for ${matchedPlace.name}:\n- Category: ${CATEGORY_MAP[matchedPlace.category] || matchedPlace.category}\n- Address: ${address}\n- Opening Hours: ${hoursFormatted}\n- Right now: ${rightNow}\n${phone ? `- Contact: ${matchedPlace.phone}\n` : ''}${desc ? `- Info: ${desc}\n` : ''}Answer only what was asked. Keep it short, friendly, and commuter-focused.`
        };
    }

    // 8. Category / Barangay Place Search
    if (catHit) {
        const ctx = categoryContext(catHit, places, rawText, userLang, null);
        if (ctx) return ctx;
    }

    // 9. Business Updates / Posts Lookup (from Firestore)
    const isPostsQuery = /\b(post|posts|updates?|promo|promos|balita|anunsyo)\b/i.test(rawText);
    if (isPostsQuery && adminDb) {
        try {
            const postsSnap = await adminDb.collection('posts')
                .where('status', '==', 'active')
                .limit(3)
                .get();

            if (!postsSnap.empty) {
                const postsList = [];
                postsSnap.forEach(d => {
                    const data = d.data();
                    postsList.push({
                        business: data.businessName || 'Local Business',
                        caption: data.caption || ''
                    });
                });

                return {
                    type: 'business_posts',
                    lang: userLang,
                    data: { posts: postsList },
                    instruction: userLang === 'tl'
                        ? `Ibahagi ang pinakabagong update mula sa mga lokal na negosyo sa Calzada:\n${postsList.map(p => `• ${p.business}: "${p.caption}"`).join('\n')}\nMaaari nilang tingnan ang Discover feed para sa iba pang updates.`
                        : `Share recent updates from local businesses on Calzada:\n${postsList.map(p => `• ${p.business}: "${p.caption}"`).join('\n')}\nSuggest checking the Discover feed for more.`
                };
            }
        } catch (err) {
            console.error('Error fetching posts in routie-knowledge:', err.message);
        }
    }

    // 10. Greetings or Small Talk
    const isGreeting = /^(hi|hello|hey|kumusta|kamusta|good morning|good afternoon|good evening|magandang umaga|magandang hapon|magandang gabi)\b/i.test(rawText);
    if (isGreeting) {
        return {
            type: 'greeting',
            lang: userLang,
            instruction: userLang === 'tl'
                ? 'Bumati nang maikli at magiliw bilang si Routie, ang guide sa Calamba. Itanong kung saan nila gustong pumunta o ano ang nais nilang malaman tungkol sa mga lugar at pamasahe sa Calamba.'
                : 'Greet warmly in one or two short sentences as Routie, Calzada\'s commuting guide for Calamba. Ask where they would like to go or how you can help them navigate Calamba.'
        };
    }

    const isThanks = /\b(thank you|thanks|salamat|maraming salamat|ty|ok|sige|got it|ayos)\b/i.test(rawText);
    if (isThanks) {
        return {
            type: 'acknowledgement',
            lang: userLang,
            instruction: userLang === 'tl'
                ? 'Sumagot ng maikli at masiglang pasasalamat o "Walang anuman! Ingat sa biyahe!" nang isa o dalawang pangungusap lamang.'
                : 'Reply with a short, warm "You\'re welcome! Safe travels!" in just one sentence.'
        };
    }

    // 11. Fallback: Not in Data (Rule 1)
    return {
        type: 'not_in_data',
        lang: userLang,
        data: { query: rawText },
        instruction: userLang === 'tl'
            ? 'Ipaalam sa commuter na hindi mo tiyak ang sagot dahil wala pa ito sa verified data ng Calzada. Huwag mag-imbento ng lugar, ruta, presyo, o oras. Imungkahi na gamitin ang Planner sa calzadaph.com/planner o mag-email sa thecalzada@gmail.com upang maidagdag ito.'
            : 'Inform the commuter that you are not sure because this is not in Calzada\'s verified data yet. Do NOT invent places, routes, prices, or hours. Point them to the Planner (calzadaph.com/planner) or email thecalzada@gmail.com so the team can add it.'
    };
}

// ── Build Clean System Prompt for Routie ───────────────────────────────────────────────
// convo.hasHistory: earlier turns of this chat come before the commuter's message.
// convo.meaning: the commuter's message rewritten as a full question (follow-ups like "eh kung sa Crossing?").
function buildRoutieSystemPrompt(context, convo = {}) {
    const isTl = context.lang === 'tl';
    const nowBlock = convo.nowLabel ? `
CURRENT DATE AND TIME IN CALAMBA: ${convo.nowLabel}. Use it for "now", "today", "tomorrow" and whether a place is open.
` : '';
    const tripBlock = convo.tripFacts ? `
LAST TRIP PLANNED IN THIS CHAT (from Calzada's planner; use these exact figures for any question about it, and never guess other reasons or numbers):
${convo.tripFacts}
` : '';
    const tripsBlock = Array.isArray(convo.trips) && convo.trips.length ? `
TRIPS ASKED ABOUT IN THIS CHAT (oldest first; use this for "what did we talk about"): ${convo.trips.join('; ')}
` : '';
    const conversation = convo.hasHistory ? `
CONVERSATION (this chat is ongoing):
- The messages before the last one are this chat so far. Your earlier replies there came from Calzada's data, so you may repeat, sum up or explain what they say.
- Short follow-ups ("really?", "talaga?", "bakit?", "eh yung isa?", "what about…") are about your previous reply. Answer them from it.
- Stay consistent with your earlier replies. Never say you don't have something that an earlier reply already gave. If the data below and an earlier reply disagree, use the data below and say the earlier figure changed.
- Only say you are not sure when neither the data below nor your earlier replies cover the question.
- When they ask again or ask to clarify something you already answered, reply in one or two short sentences with just that part. Do not repeat the whole route or the terminal list unless they ask for the steps.${convo.meaning ? `
- The commuter's last message most likely means: "${String(convo.meaning).replace(/"/g, "'")}"` : ''}
` : '';
    const instruction = convo.hasHistory && context.type === 'not_in_data'
        ? (isTl
            ? 'Kung tungkol sa naunang sagot mo ang mensahe, sagutin ito mula roon. Kung hindi: ' + context.instruction
            : 'If the message is about your previous reply, answer it from that reply. Otherwise: ' + context.instruction)
        : context.instruction;

    return `You are Routie, the friendly, helpful AI text-chat commuting assistant for Calzada (calzadaph.com), the commuting guide for Calamba, Laguna.

YOUR PERSONALITY & TONE:
- Friendly, warm, short, and clear.
- Commuter-friendly, practical, and direct. No technical jargon.
- Reply in ${isTl ? 'casual Tagalog / Taglish' : 'natural, clear English'} matching the commuter.

CORE OPERATING RULES (STRICT):
1. ANSWER ONLY FROM THE PROVIDED DATA. If something is not in the data, honestly say you're not sure and point the user to the Planner (calzadaph.com/planner) or thecalzada@gmail.com. NEVER invent routes, boarding points, prices, or operating hours.
2. FARES & TRAVEL TIMES: Fares must come only from the provided calculation. Always mention that fares are estimates based on the LTFRB fare guide.
3. OPENING HOURS & ADDRESSES: State only the live values provided in the context.
4. AMBIGUOUS QUERIES: If a user only provides a destination or keyword, ask where they are starting from and where they are going.
4b. TRIPS: Routes come only from Calzada's route planner. If the message asks for a trip and the data below has no route for it, NEVER say you have no route data for those places. Ask the commuter to write it as "from [starting point] to [destination]", or suggest the Planner (calzadaph.com/planner).
5. CALZADA'S AREA: Calzada plans trips that END in Brgy. Uno, Real or Halang (Calamba) and may START outside, within about 25 km of them. For a trip that ends anywhere else, say it is not applicable (Tagalog: "hindi applicable"). Politely decline off-topic general questions.
6. NO MARKDOWN LINKS OR URL SCHEMES: Do not write [link](url) or http:// or https://. Write plain text URLs like calzadaph.com/planner and email like thecalzada@gmail.com.
${conversation}${nowBlock}${tripBlock}${tripsBlock}
DATA & INSTRUCTION FOR THIS QUERY:
${instruction}

OUTPUT FORMAT:
Respond with exactly ONE valid JSON object:
{"reply": "<your friendly response in plain text>"}
Do not wrap in markdown codeblocks. Do not include any other text outside the JSON object.`;
}

module.exports = {
    resolveRoutieContext,
    buildRoutieSystemPrompt,
    cleanUserMessage,
    checkScope,
    checkAmbiguity,
    findPlaceByName,
    resolveLocationCoords,
    extractOriginAndDestination,
    matchFaq,
    detectTagalog,
    FAQS,
    TERMINALS_INFO,
    CALAMBA_AREAS
};
