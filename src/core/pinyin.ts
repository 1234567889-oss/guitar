// Zero-dependency Chinese pinyin initial matcher using ICU zh-Hans-CN pinyin collation,
// plus common guitar/song polyphones so either reading matches cleanly.
const collator = new Intl.Collator("zh-Hans-CN-u-co-pinyin");
const LETTERS = "abcdefghjklmnopqrstwxyz";
const BOUNDS = "阿八嚓哒妸发旮哈讥咔垃妈拿噢妑七呥撒它哇夕丫匝";

const POLYPHONES: Record<string, string> = {
  弹: "td",
  长: "cz",
  乐: "ly",
  重: "cz",
  调: "dt",
  行: "xh",
  藏: "cz",
  朝: "cz",
  传: "cz",
  单: "ds",
  降: "jx",
  宿: "sx",
  曾: "zc",
  校: "xj",
  曲: "q",
  卡: "k",
  觉: "j",
  数: "s",
  还: "h",
  和: "h",
  了: "l",
  着: "z",
};

const charCache = new Map<string, string>();
const tokenCache = new Map<string, string[]>();

function charInitials(ch: string): string {
  const cached = charCache.get(ch);
  if (cached !== undefined) return cached;
  let out = "";
  if (POLYPHONES[ch]) {
    out = POLYPHONES[ch];
  } else if (/[a-zA-Z0-9]/.test(ch)) {
    out = ch.toLowerCase();
  } else if (ch >= "\u4e00" && ch <= "\u9fff") {
    for (let i = BOUNDS.length - 1; i >= 0; i--) {
      if (collator.compare(ch, BOUNDS[i]) >= 0) {
        out = LETTERS[i];
        break;
      }
    }
  }
  charCache.set(ch, out);
  return out;
}

export function pinyinTokens(text: string): string[] {
  const cached = tokenCache.get(text);
  if (cached) return cached;
  const out: string[] = [];
  for (const ch of text) {
    const ini = charInitials(ch);
    if (ini) out.push(ini);
  }
  if (tokenCache.size > 2000) tokenCache.clear();
  tokenCache.set(text, out);
  return out;
}

export function matchesQuery(haystack: string, rawQuery: string): boolean {
  const q = rawQuery.toLowerCase().trim();
  if (!q) return true;
  if (haystack.toLowerCase().includes(q)) return true;
  // Support pinyin initial search (e.g. "qhc" -> "青花瓷", "zt" -> "指弹").
  const compact = q.replace(/\s+/g, "");
  if (!/^[a-z0-9]+$/.test(compact)) return false;
  const tokens = pinyinTokens(haystack);
  if (compact.length > tokens.length) return false;
  for (let start = 0; start <= tokens.length - compact.length; start++) {
    let ok = true;
    for (let k = 0; k < compact.length; k++) {
      if (!tokens[start + k].includes(compact[k])) {
        ok = false;
        break;
      }
    }
    if (ok) return true;
  }
  return false;
}
