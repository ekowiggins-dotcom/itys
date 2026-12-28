// Decorative only. Match whole words after folding Turkish characters.
// More specific topics come before broad clues such as "midnight".
const topics = [
  ["love", /\b(ex|crush|kiss\w*|love|dating|date night|marry|married|wedding|engaged|break up|boyfriend|girlfriend|relationship|laid|askim|sevgili\w*|eski sevgili\w*|evlen\w*|nisanlan\w*|dugun\w*|opus\w*|ayril\w*)\b|[💘💕❤💍]/u],
  ["travel", /\b(travel\w*|abroad|flights?|fly|holiday\w*|vacation\w*|trips?|passport\w*|airport|road trip|yurt disi\w*|yurtdisi\w*|tatil\w*|ucak\w*|seyahat\w*|gezi\w*|pasaport\w*)\b|[✈🌍]/u],
  ["work", /\b(jobs?|career\w*|promot\w*|salary|raise|startup\w*|business|graduate\w*|office|interview\w*|is bul\w*|is degistir\w*|ise gir\w*|isini|isten|isinden|isinde|maas\w*|terfi\w*|kariyer\w*|sirket\w*|mezun\w*)\b/u],
  ["chat", /\b(text\w*|message\w*|phone\w*|whatsapp|dm|dms|instagram|selfie\w*|mesaj\w*|telefon\w*|yazacak\w*)\b|📱/u],
  ["sport", /\b(marathon\w*|race|gym|run|running|fitness|football|goals?|workout\w*|maraton\w*|kosacak\w*|kosu\w*|spor\w*|futbol\w*|mac|maci|maca)\b|🏆/u],
  ["food", /\b(pizza|dinner|lunch|breakfast|eat|eating|cook\w*|coffee|food|restaurant\w*|kahve\w*|yemek\w*|yemeg\w*|kahvalti\w*)\b|🍕/u],
  ["party", /\b(drunk|drinks?|party|parties|midnight|fireworks|last one standing|dry january|new year|yilbasi\w*|sarhos\w*|parti\w*|gece yarisi\w*)\b|[🎉🥂]/u],
] as const;

export function callTheme(text: string) {
  const words = text.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "").replaceAll("ı", "i");
  return topics.find(([, match]) => match.test(words))?.[0] ?? "wild";
}
