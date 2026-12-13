"""Rule-based Devanagari -> IAST transliteration for Sanskrit.

Deterministic (no AI): every Devanagari letter maps to its IAST equivalent, the inherent
vowel 'a' is written unless a vowel sign or virama follows, and punctuation is kept.
build_content.py checks the output against an independent transliteration of all
700 verses and stops the build if they disagree.
"""

VOWELS = {
    'अ': 'a', 'आ': 'ā', 'इ': 'i', 'ई': 'ī', 'उ': 'u', 'ऊ': 'ū', 'ऋ': 'ṛ', 'ॠ': 'ṝ',
    'ऌ': 'ḷ', 'ॡ': 'ḹ', 'ए': 'e', 'ऐ': 'ai', 'ओ': 'o', 'औ': 'au',
}
SIGNS = {
    'ा': 'ā', 'ि': 'i', 'ी': 'ī', 'ु': 'u', 'ू': 'ū', 'ृ': 'ṛ', 'ॄ': 'ṝ', 'ॢ': 'ḷ',
    'ॣ': 'ḹ', 'े': 'e', 'ै': 'ai', 'ो': 'o', 'ौ': 'au',
}
CONSONANTS = {
    'क': 'k', 'ख': 'kh', 'ग': 'g', 'घ': 'gh', 'ङ': 'ṅ',
    'च': 'c', 'छ': 'ch', 'ज': 'j', 'झ': 'jh', 'ञ': 'ñ',
    'ट': 'ṭ', 'ठ': 'ṭh', 'ड': 'ḍ', 'ढ': 'ḍh', 'ण': 'ṇ',
    'त': 't', 'थ': 'th', 'द': 'd', 'ध': 'dh', 'न': 'n',
    'प': 'p', 'फ': 'ph', 'ब': 'b', 'भ': 'bh', 'म': 'm',
    'य': 'y', 'र': 'r', 'ल': 'l', 'व': 'v', 'ळ': 'ḻ',
    'श': 'ś', 'ष': 'ṣ', 'स': 's', 'ह': 'h',
}
VIRAMA = '्'
NUKTA = '़'
OTHER = {
    'ं': 'ṃ', 'ः': 'ḥ', 'ँ': 'm̐', 'ऽ': "'", 'ॐ': 'oṃ',
    '।': '|', '॥': '||',
    '०': '0', '१': '1', '२': '2', '३': '3', '४': '4', '५': '5', '६': '6', '७': '7', '८': '8', '९': '9',
    '‌': '', '‍': '',
}


def to_iast(text: str) -> str:
    out = []
    pending_a = False  # a consonant was written and still carries its inherent 'a'
    for ch in text:
        if ch == NUKTA:
            continue
        if ch in CONSONANTS:
            if pending_a:
                out.append('a')
            out.append(CONSONANTS[ch])
            pending_a = True
            continue
        if ch in SIGNS:
            out.append(SIGNS[ch])
            pending_a = False
            continue
        if ch == VIRAMA:
            pending_a = False
            continue
        if pending_a:
            out.append('a')
            pending_a = False
        if ch in VOWELS:
            out.append(VOWELS[ch])
        elif ch in OTHER:
            out.append(OTHER[ch])
        else:
            out.append(ch)
    if pending_a:
        out.append('a')
    return ''.join(out)


if __name__ == '__main__':
    import sys
    for line in sys.stdin:
        print(to_iast(line.rstrip('\n')))
