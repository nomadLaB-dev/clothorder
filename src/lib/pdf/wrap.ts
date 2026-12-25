/**
 * PDF の文字の折り返し位置を決める（react-pdf の hyphenationCallback に渡す純関数）。
 *
 * react-pdf の既定では、長い英数字の途中で切れたとき、行末に「-」が付いてしまう
 * （食札や調理指示の特記に、ハイフンのない文字列が出てはいけない）。そこで、
 *  - 切れ目ごとに `hyphen: null`（ハイフンなし）を明示する。
 *  - 日本語は、行頭・行末の禁則を守って切る（「（」を行末に残さない、「。」を行頭に置かない）。
 *  - 英数字の連続は、短ければ切らない（「L3」「1.5」などを、途中で切らない）。
 *    長い連続（12 字を超える）は、どこでも切る（列・札の幅を超えないように）。
 */

export interface WrapPart {
  string: string;
  hyphen: null;
}

/** 英数字の連続が、これを超えたら、途中でも切る */
export const MAX_UNBROKEN_RUN = 12;

/** 行頭に置かない文字（閉じ括弧・句読点・長音・小書きかななど） */
const NO_LINE_START = new Set(
  Array.from(
    "、。，．・：；？！）〕］｝〉》」』】〙〗〟’”ゝゞヽヾーぁぃぅぇぉっゃゅょゎゕゖァィゥェォッャュョヮヵヶ々〻‼⁇⁈⁉％‰℃°′″)]}!?,.:;%",
  ),
);

/** 行末に置かない文字（開き括弧） */
const NO_LINE_END = new Set(Array.from("（〔［｛〈《「『【〘〖〝‘“([{"));

/**
 * 切れない 1 かたまり（トークン）に分ける:
 * 英数字の連続（「1.5」「L3」「A-1」のように、間に . , : / - を挟んでもよい。末尾の % も含む）は 1 つ。
 * それ以外は 1 文字ずつ。
 */
const TOKEN_RE = /[A-Za-z0-9]+(?:[.,:/-][A-Za-z0-9]+)*%?|[\s\S]/gu;

function tokenize(word: string): string[] {
  const tokens: string[] = [];
  for (const match of word.matchAll(TOKEN_RE)) {
    const token = match[0];
    if (Array.from(token).length > MAX_UNBROKEN_RUN) {
      // 長すぎる連続は、1 文字ずつ（どこでも切れる）
      tokens.push(...Array.from(token));
    } else {
      tokens.push(token);
    }
  }
  return tokens;
}

/**
 * 1 語を、「ここでは切ってよい」単位に分ける。つなげると、元の語に戻る。
 * 切れ目に、ハイフンは付かない。
 */
export function splitWordForWrap(word: string): WrapPart[] {
  if (word === "") return [];
  // 空白だけの語（語と語のあいだ）は、そのまま 1 つで返す
  if (word.trim() === "") return [{ string: word, hyphen: null }];

  const tokens = tokenize(word);
  const parts: string[] = [];
  let prevLast = "";

  for (const token of tokens) {
    const first = Array.from(token)[0] ?? "";
    const canBreakBefore = parts.length > 0 && !NO_LINE_END.has(prevLast) && !NO_LINE_START.has(first);
    if (canBreakBefore) parts.push(token);
    else if (parts.length === 0) parts.push(token);
    else parts[parts.length - 1] += token;
    const chars = Array.from(token);
    prevLast = chars[chars.length - 1] ?? "";
  }

  return parts.map((string) => ({ string, hyphen: null }));
}
