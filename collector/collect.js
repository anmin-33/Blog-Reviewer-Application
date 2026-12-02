// 체험단 공고 수집기 (Node.js 18 이상, 추가 설치 없음)
// 실행: node collector/collect.js
// 결과: data/listings.json, data/listings.js (앱이 읽는 파일)
"use strict";
const fs = require("fs");
const path = require("path");

const ROOT = path.join(__dirname, "..");
const OUT_JSON = path.join(ROOT, "data", "listings.json");
const OUT_JS = path.join(ROOT, "data", "listings.js");
const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36";
const DELAY_MS = 1500;     // 사이트 부담을 줄이기 위해 요청 사이에 쉼
const MAX_PAGES = 100; // 사이트별 maxPages가 있으면 그 값을 씀

// 같은 구조(‘여왕’ 계열)를 쓰는 사이트들
// card: 카드 하나가 시작되는 지점을 찾는 정규식 (사이트마다 마크업이 다름)
const DQ_CARD = /(?=<div[^>]*class="qz-dq-card[\s"])/;
const SITES = [
  { name: "택배의여왕", base: "https://tqueens.net", card: DQ_CARD },
  { name: "뷰티의여왕", base: "https://bqueens.net", card: /(?=<div[^>]*class="item[\s"])/, extraBreaks: true, visitDefault: "뷰티" },
  { name: "디너의여왕", base: "https://dinnerqueen.net", card: DQ_CARD, maxPages: 400 },
  // 리뷰노트: 페이지에 담긴 공고 데이터(JSON)를 읽는다. robots.txt가 /campaigns/(상세)는 막아서 첫 화면과 /campaigns 목록만 읽음.
  { name: "리뷰노트", base: "https://www.reviewnote.co.kr", collect: collectReviewnote }
];
// 블로그가 아닌 채널(릴스, 인스타 등) 공고는 뺀다
const NON_BLOG = /릴스|인스타|유튜브|쇼츠|틱톡|숏폼|클립/;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
function today() { const d = new Date(); return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); }
function addDays(ymd, n) { const d = new Date(ymd + "T00:00:00"); d.setDate(d.getDate() + n); return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); }

function decode(s) {
  return s.replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">")
    .replace(/&quot;/g, "\"").replace(/&#39;/g, "'").replace(/&#(\d+);/g, (m, n) => String.fromCharCode(+n));
}
// 카드 HTML을 글 줄 목록으로 바꾼다 (p, div, li, br 경계에서 줄을 나눔)
function textLines(html, extraBreaks) {
  if (extraBreaks) html = html.replace(/<\/(strong|span|em|b)>(?=\s*<(strong|span|em|b|p|div)\b)/gi, "\n");
  const t = html.replace(/<!--[\s\S]*?-->/g, "").replace(/<(script|style)[\s\S]*?<\/\1>/gi, "")
    .replace(/<br\s*\/?>|<\/(p|div|li|h\d|dd|dt)>/gi, "\n").replace(/<[^>]+>/g, " ");
  return decode(t).split("\n").map((l) => l.replace(/\s+/g, " ").replace(/\[\s+/g, "[").replace(/\s+\]/g, "]").replace(/\]\s+\[/g, "][").trim()).filter(Boolean);
}
const paragraphs = textLines;

const METRO = ["서울", "부산", "대구", "인천", "광주", "대전", "울산"];
function normDistrict(sido, gu) {
  if (!gu) return sido;
  if (/[구군시]$/.test(gu)) return sido + " " + gu;
  return sido + " " + gu + (METRO.indexOf(sido) >= 0 ? "구" : "시");
}

const DELIVERY_RULES = [
  ["육아용품", /아기|유아|베이비|기저귀|이유식|키즈|아동|신생아|젖병|물티슈/],
  ["반려동물", /강아지|고양이|반려|펫|애견|애묘/],
  ["뷰티", /크림|세럼|앰플|토너|화장|샴푸|트리트먼트|마스크팩|선크림|립밤|립스틱|립글로스|립틴트|쿠션|클렌징|뷰티|향수|바디로션/],
  ["디지털", /머신|충전|이어폰|블루투스|스마트|케이블|무선|USB|마우스|키보드|가습기|청소기|전자/],
  ["패션", /셔츠|티셔츠|바지|양말|신발|가방|모자|의류|원피스|니트|잠옷|속옷/],
  ["생활용품", /세제|청소|주방|욕실|수건|칫솔|치약|휴지|밀폐|용기|생활|방향제|섬유/],
  ["식품", /커피|드립|차|식품|간식|과일|고기|한우|밀키트|건강|스틱|즙|쌀|김치|소스|음료|떡|빵|젤리|견과|영양|비타민|단백질|약과|국|탕|면/]
];
const VISIT_RULES = [["카페", /카페|커피|베이커리|디저트|브런치/], ["뷰티", /네일|헤어|피부|왁싱|속눈썹|마사지|스파|에스테틱|세신|목욕|두피|미용|살롱|눈썹|태닝/], ["숙박", /호텔|펜션|리조트|글램핑|숙소|스테이/], ["여가", /사진|스튜디오|클래스|공방|반지|만들기|원데이|체험|헬스|필라테스|요가|PT|볼링|방탈출|키즈카페/]];
function classify(rules, text, fallback) { for (const [c, re] of rules) if (re.test(text)) return c; return fallback; }

function parseValue(text) {
  let m = String(text).match(/(\d+(?:\.\d+)?)\s*만\s*원?/);
  if (m) return Math.round(parseFloat(m[1]) * 10000);
  m = String(text).match(/(\d{1,3}(?:,\d{3})+|\d{4,})\s*원/);
  if (m) return parseInt(m[1].replace(/,/g, ""), 10);
  return null;
}

function parseCard(site, chunk, runDate) {
  // 일부 카드 앞에 ‘릴스’ 등 채널 배지가 붙는다. 배지는 badges에 따로 모은다.
  const idm = chunk.match(/href="(?:https?:\/\/[^"\/]+)?\/taste\/(\d+)/);
  if (!idm) return null;
  const ps = textLines(chunk, site.extraBreaks);
  if (!ps.length) return null;
  let deadlineIn = null, applicants = null, recruit = null, point = null;
  const badges = [], rest = [];
  for (const p of ps) {
    let m;
    if ((m = p.match(/^D\s?-\s?(\d+)$/i)) || (m = p.match(/^(\d+)\s*일\s*남음$/))) { deadlineIn = +m[1]; continue; }
    if (/^D\s*['’-]?\s*day$|^오늘\s*마감$/i.test(p)) { deadlineIn = 0; continue; }
    if ((m = p.match(/신청\s*기간이\s*(\d+)\s*일\s*남았/))) { deadlineIn = +m[1]; continue; }
    if (/신청\s*기간이\s*오늘까지/.test(p)) { deadlineIn = 0; continue; }
    if (/^무료체험하러\s*가기/.test(p)) continue;
    if (/^D\s*['’]?\s*day\s+/i.test(p)) { deadlineIn = 0; badges.push(p.replace(/^D\s*['’]?\s*day\s+/i, "")); continue; }
    if ((m = p.match(/신청\s*([\d,]+)\s*\/\s*([\d,]+)/))) { applicants = +m[1].replace(/,/g, ""); recruit = +m[2].replace(/,/g, ""); continue; }
    if ((m = p.match(/포인트\s*적립\s*\+?\s*([\d,]+)/)) || (m = p.match(/^\+?\s*([\d,]+)\s*P\s*(적립)?$/i)) || (m = p.match(/\+\s*([\d,]+)\s*P\s*적립/i))) { point = +m[1].replace(/,/g, ""); continue; }
    rest.push(p);
  }
  // 제목: ‘[’로 시작하는 줄을 우선, 없으면 15자 이상인 첫 줄. 제목 앞의 짧은 줄(릴스, 맛집, 배송형 등)은 배지.
  let ti = rest.findIndex((l) => l[0] === "[");
  if (ti < 0) ti = rest.findIndex((l) => l.length > 14);
  if (ti < 0) ti = 0;
  const title = rest[ti] || "";
  const offer = rest[ti + 1] || "";
  badges.push(...rest.slice(0, ti));
  const typeText = badges.join(" ");
  if (!title) return null;
  // 제목에 [릴스] 같은 태그가 붙은 블로그 외 채널 공고는 제외
  const tags = (title.match(/\[[^\]]+\]/g) || []).join(" ");
  if (NON_BLOG.test(tags)) return null;
  // 블로그가 아닌 구매평 전용, 기자단은 제외
  if (/구매평\s*Only|기자단/i.test(typeText + " " + title)) return null;

  const reg = title.match(/^\[(서울|경기|인천|부산|대구|광주|대전|울산|세종|강원|충북|충남|전북|전남|경북|경남|제주)\s*([가-힣]+)?\]/);
  const kind = reg || /방문/.test(typeText) ? "방문" : "배송";
  const district = reg ? normDistrict(reg[1], reg[2]) : "";
  const text = title + " " + offer + " " + typeText;
  // 방문 공고: 사이트 배지(★ 맛집, ★ 여가, ★ 뷰티)가 있으면 그걸 먼저 따른다
  let cat;
  if (kind === "배송") cat = classify(DELIVERY_RULES, text, "기타");
  else if (/★\s*뷰티/.test(typeText)) cat = "뷰티";
  else if (/★\s*여가/.test(typeText)) cat = classify(VISIT_RULES, title, "여가");
  else cat = classify(VISIT_RULES, title + " " + offer, site.visitDefault || "맛집");
  const offerFull = offer + (point ? " · 포인트 " + point.toLocaleString("ko-KR") + "P" : "");
  return {
    id: site.name + "-" + idm[1],
    site: site.name,
    kind, district, cat, title,
    offer: offerFull,
    value: parseValue(offer),
    recruit, applicants,
    deadline: deadlineIn == null ? null : addDays(runDate, deadlineIn),
    url: site.base + "/taste/" + idm[1],
    badges: typeText
  };
}

async function fetchText(url) {
  const res = await fetch(url, { headers: { "User-Agent": UA, "Accept-Language": "ko-KR,ko;q=0.9" } });
  if (!res.ok) throw new Error(url + " → HTTP " + res.status);
  return res.text();
}

// ---------- 리뷰노트 ----------
const RN_KIND = { DELIVERY: "배송", VISIT: "방문", TAKEOUT: "방문" }; // 구매 후 환급(PAYBACK), 기자단(REPORTER) 등은 제외
const RN_BLOG = { BLOG: true, BLOG_CLIP: true };
function kstDate(iso) {
  if (!iso) return null;
  const d = new Date(new Date(iso).getTime() + 9 * 3600 * 1000);
  return d.toISOString().slice(0, 10);
}
function nextData(html) {
  const m = html.match(/<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/);
  return m ? JSON.parse(m[1]).props.pageProps : null;
}
function rnItem(site, o) {
  const kind = RN_KIND[o.sort];
  if (!kind || !RN_BLOG[o.channel]) return null;
  const sidoName = o.sido && o.sido.name;
  const district = kind === "방문" && o.city && o.city !== "재택" ? normDistrict(o.city, sidoName) : "";
  const siteCat = o.category && o.category.title;
  const text = (o.title || "") + " " + (o.offer || "");
  const cat = kind === "배송" ? classify(DELIVERY_RULES, text, "기타") : (["맛집", "카페", "뷰티", "숙박"].indexOf(siteCat) >= 0 ? siteCat : classify(VISIT_RULES, text, siteCat || "맛집"));
  const point = +o.infPoint || 0;
  return {
    id: site.name + "-" + o.id, site: site.name, kind, district, cat,
    title: (district ? "[" + o.city + " " + (sidoName || "") + "] " : "") + o.title,
    offer: (o.offer || "") + (point ? " · 포인트 " + point.toLocaleString("ko-KR") + "P" : ""),
    value: parseValue(o.offer || ""),
    recruit: o.infNum != null ? +o.infNum : null,
    applicants: o.applicantCount != null ? +o.applicantCount : null,
    deadline: kstDate(o.applyEndAt),
    url: site.base + "/campaigns/" + o.id,
    badges: o.sort + " " + o.channel
  };
}
async function collectReviewnote(site) {
  const items = new Map();
  let raw = 0;
  for (const path of ["/campaigns", "/"]) {
    const pp = nextData(await fetchText(site.base + path));
    if (!pp) continue;
    const lists = pp.data && pp.data.objects ? [pp.data.objects] : [pp.premiums, pp.populars, pp.nearEnds, pp.recents];
    for (const list of lists) for (const o of list || []) {
      raw++;
      const it = rnItem(site, o);
      if (it && !items.has(it.id)) items.set(it.id, it);
    }
    await sleep(DELAY_MS);
  }
  console.log("  " + site.name + ": 카드 " + raw + "개 중 블로그 공고 " + items.size + "건");
  return [...items.values()];
}

async function collectSite(site, runDate) {
  if (site.collect) return site.collect(site, runDate);
  const items = new Map();
  const seenRaw = new Set();
  let pagesRead = 0, rawCount = 0;
  for (let page = 1; page <= (site.maxPages || MAX_PAGES); page++) {
    const html = await fetchText(site.base + "/taste?page=" + page);
    const chunks = html.split(site.card).slice(1);
    let newRaw = 0;
    for (const c of chunks) {
      const idm = c.match(/href="(?:https?:\/\/[^"\/]+)?\/taste\/(\d+)/);
      if (!idm || seenRaw.has(idm[1])) continue;
      seenRaw.add(idm[1]); newRaw++;
      const it = parseCard(site, c.slice(0, 6000), runDate);
      if (it && !items.has(it.id)) items.set(it.id, it);
    }
    pagesRead = page; rawCount = seenRaw.size;
    // 처음 보는 카드가 하나도 없으면 마지막 페이지를 지난 것
    if (newRaw === 0) break;
    await sleep(DELAY_MS);
  }
  console.log("  " + site.name + ": " + pagesRead + "쪽, 카드 " + rawCount + "개 중 블로그 공고 " + items.size + "건");
  return [...items.values()];
}

function loadPrevious() {
  try { return JSON.parse(fs.readFileSync(OUT_JSON, "utf8")); } catch (e) { return null; }
}

async function main() {
  const runDate = today();
  const prev = loadPrevious();
  const prevById = new Map((prev && prev.items || []).map((i) => [i.id, i]));
  const firstRun = !prev;
  const all = [], report = [];
  for (const site of SITES) {
    try {
      const items = await collectSite(site, runDate);
      all.push(...items);
      const ok = items.length > 0;
      report.push({ site: site.name, ok, count: items.length });
      console.log((ok ? "✓ " : "⚠ ") + site.name + ": " + items.length + "건" + (ok ? "" : " (공고를 하나도 못 읽음. 사이트 구조가 바뀌었을 수 있어요)"));
    } catch (e) {
      // 실패한 사이트는 이전 결과를 그대로 유지
      const kept = [...prevById.values()].filter((i) => i.site === site.name);
      all.push(...kept);
      report.push({ site: site.name, ok: false, error: String(e.message || e), kept: kept.length });
      console.log("✗ " + site.name + ": " + (e.message || e) + " (이전 결과 " + kept.length + "건 유지)");
    }
    await sleep(DELAY_MS);
  }
  for (const it of all) {
    const old = prevById.get(it.id);
    it.firstSeen = old ? old.firstSeen : runDate;
    it.isNew = !firstRun && !old; // 지난 수집 이후 새로 생긴 공고
  }
  const out = { collectedAt: new Date().toISOString(), runDate, firstRun, sites: report, items: all };
  fs.mkdirSync(path.dirname(OUT_JSON), { recursive: true });
  fs.writeFileSync(OUT_JSON, JSON.stringify(out, null, 1), "utf8");
  fs.writeFileSync(OUT_JS, "window.LISTINGS = " + JSON.stringify(out) + ";\n", "utf8");
  const nNew = all.filter((i) => i.isNew).length;
  console.log("저장 완료: 총 " + all.length + "건" + (firstRun ? " (첫 수집)" : ", 새 공고 " + nNew + "건"));
}

if (require.main === module) main().catch((e) => { console.error(e); process.exit(1); });
module.exports = { parseCard, paragraphs, normDistrict, rnItem };
