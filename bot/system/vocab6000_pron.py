VOWELS = ['aɪə', 'aʊə', 'eɪ', 'aɪ', 'ɔɪ', 'əʊ', 'oʊ', 'aʊ', 'ɪə', 'eə', 'ʊə', 'iː', 'uː', 'ɑː', 'ɔː', 'ɜː', 'ɝː',
          'ɪ', 'ʊ', 'e', 'æ', 'ʌ', 'ɒ', 'ə', 'ɚ', 'ɝ', 'ɑ', 'ɔ', 'i', 'u', 'o', 'a']
CONSONANTS = ['tʃ', 'dʒ', 'p', 'b', 't', 'd', 'k', 'ɡ', 'f', 'v', 'θ', 'ð', 's', 'z', 'ʃ', 'ʒ', 'h', 'm', 'n', 'ŋ', 'l', 'r', 'j', 'w']
INVENTORY = sorted(VOWELS + CONSONANTS, key=len, reverse=True)


def phonemes(ipa):
    s = (ipa or '').strip('/')
    out, i = [], 0
    while i < len(s):
        for p in INVENTORY:
            if s.startswith(p, i):
                out.append(p)
                i += len(p)
                break
        else:
            i += 1
    return out
