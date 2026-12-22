// Rule-based English-to-Telugu transliteration for names and places typed in English.
// It is phonetic and approximate: "Ravi" -> "రవి", "Kumar" -> "కుమార". The stored data is never changed;
// this only changes how a name is shown in Telugu mode. Text already in Telugu script passes through.

const CONSONANT_DIGRAPHS = {
  chh: "ఛ", sh: "శ", ch: "చ", th: "థ", dh: "ధ", ph: "ఫ", bh: "భ",
  kh: "ఖ", gh: "ఘ", jh: "ఝ", wh: "వ",
};

const CONSONANTS = {
  b: "బ", c: "క", d: "ద", f: "ఫ", g: "గ", h: "హ", j: "జ", k: "క", l: "ల",
  m: "మ", n: "న", p: "ప", q: "క", r: "ర", s: "స", t: "త", v: "వ", w: "వ",
  y: "య", z: "జ",
};

// Vowel sounds: [matra used after a consonant, letter used at the start of a word].
const VOWEL_DIGRAPHS = {
  aa: ["ా", "ఆ"], ee: ["ీ", "ఈ"], ii: ["ీ", "ఈ"], ea: ["ీ", "ఈ"], ie: ["ీ", "ఈ"],
  oo: ["ూ", "ఊ"], uu: ["ూ", "ఊ"], ai: ["ై", "ఐ"], au: ["ౌ", "ఔ"], ou: ["ౌ", "ఔ"],
};

const VOWELS = {
  a: ["", "అ"], i: ["ి", "ఇ"], u: ["ు", "ఉ"], e: ["ె", "ఎ"], o: ["ొ", "ఒ"],
};

const VIRAMA = "్";

function readConsonant(word, index) {
  if (word.slice(index, index + 3).toLowerCase() === "ksh") return { letter: "క్ష", length: 3 };
  const pair = word.slice(index, index + 2).toLowerCase();
  if (CONSONANT_DIGRAPHS[pair]) return { letter: CONSONANT_DIGRAPHS[pair], length: 2 };
  const single = word[index].toLowerCase();
  if (single === "c") {
    // Soft c (before e, i, y) sounds like "s".
    const next = (word[index + 1] || "").toLowerCase();
    return { letter: "eiy".includes(next) && next ? "స" : "క", length: 1 };
  }
  if (CONSONANTS[single]) return { letter: CONSONANTS[single], length: 1 };
  return null;
}

function readVowel(word, index) {
  const pair = word.slice(index, index + 2).toLowerCase();
  if (VOWEL_DIGRAPHS[pair]) return { sounds: VOWEL_DIGRAPHS[pair], length: 2 };
  const single = word[index].toLowerCase();
  if (VOWELS[single]) return { sounds: VOWELS[single], length: 1 };
  return null;
}

// A single "a" in a closed syllable ("Kumar", "Ram") is long in Indian-English names.
function isClosedAfter(word, index) {
  return index + 1 < word.length && /^[^aeiou]+$/i.test(word.slice(index + 1));
}

function transliterateWord(word) {
  let out = "";
  let afterConsonant = false; // the last letter written is a consonant that may take a vowel sign
  let index = 0;
  while (index < word.length) {
    const vowel = readVowel(word, index);
    if (vowel) {
      const [matra, independent] = vowel.sounds;
      if (vowel.length === 1 && word[index].toLowerCase() === "a" && isClosedAfter(word, index)) {
        out += afterConsonant ? "ా" : "ఆ";
        afterConsonant = false;
        index += 1;
        continue;
      }
      if (afterConsonant) {
        out += matra; // "a" adds nothing: the consonant already carries it
      } else {
        out += independent;
      }
      afterConsonant = false;
      index += vowel.length;
      continue;
    }
    // A final "y" after a consonant sounds like "i": "Reddy" -> రెడ్డి.
    if (afterConsonant && index === word.length - 1 && word[index].toLowerCase() === "y") {
      out += "ి";
      afterConsonant = false;
      index += 1;
      continue;
    }
    const consonant = readConsonant(word, index);
    if (consonant) {
      if (afterConsonant) out += VIRAMA; // two consonants in a row: no vowel between them
      out += consonant.letter;
      afterConsonant = true;
      index += consonant.length;
      continue;
    }
    // Anything else (apostrophes, hyphens inside a word) is kept as typed.
    out += word[index];
    afterConsonant = false;
    index += 1;
  }
  // A name ending in a consonant ("Kumar") is written with a virama: కుమార్.
  if (afterConsonant) out += VIRAMA;
  return out;
}

export function transliterateToTelugu(text) {
  if (typeof text !== "string" || !text) return text;
  return text.replace(/[A-Za-z]+/g, transliterateWord);
}
