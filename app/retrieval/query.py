"""Turn a natural-language question into a Postgres tsquery.

Why this exists instead of just calling plainto_tsquery():

plainto_tsquery ANDs every term it produces. Under Postgres's 'english' config that
is survivable, because the config strips English stopwords first -- "what is the
price" reduces to price. But our index is built with the 'simple' config (so that it
works for French, and any other language -- see migration 0002), and 'simple' has no
stopword list at all. So plainto_tsquery('simple', 'Quelles certifications avez-vous')
produces:

    quelles & certifications & avez & vous

...which requires a chunk to contain all four words, including the ones that carry no
meaning. Nothing matches. Measured: every lexical score in the corpus came back 0.000,
so the lexical half of hybrid search was silently contributing nothing -- exactly the
failure the 'english' config caused, reintroduced from the other direction.

The fix is to do the stopword removal ourselves (language-agnostically, over a small
EN/FR list) and OR the remaining terms, so a chunk matching "certifications" ranks,
rather than being rejected for lacking "avez". ts_rank_cd then rewards chunks that
match more terms, more densely -- which is the behavior we actually wanted.
"""

from __future__ import annotations

import re
import unicodedata

# Deliberately small. This is not trying to be a linguistic stopword list -- it just
# removes the interrogative scaffolding that turns an OR-query into noise. Content
# words must survive, including short ones ("prix", "hass", "16").
STOPWORDS = {
    # English
    "a", "an", "and", "any", "are", "as", "at", "be", "by", "can", "did", "do", "does",
    "for", "from", "get", "give", "has", "have", "how", "i", "in", "is", "it", "its",
    "many", "me", "much", "my", "of", "on", "or", "our", "please", "should", "so",
    "tell", "than", "that", "the", "their", "there", "these", "they", "this", "to",
    "us", "was", "we", "were", "what", "when", "where", "which", "who", "why", "will",
    "with", "would", "you", "your",
    # French
    "au", "aux", "avec", "avez", "avons", "ce", "ces", "combien", "comment", "dans",
    "de", "des", "du", "elle", "en", "est", "et", "etes", "il", "je", "la", "le",
    "les", "leur", "lors", "ma", "mais", "me", "mes", "moi", "mon", "ne", "nos",
    "notre", "nous", "on", "ont", "ou", "par", "pas", "peut", "pouvez", "pour",
    "pourquoi", "quand", "que", "quel", "quelle", "quelles", "quels", "qui", "sa",
    "se", "ses", "son", "sont", "sur", "ta", "te", "tes", "toi", "ton", "tu", "un",
    "une", "vos", "votre", "vous", "y", "etre", "avoir",
}

_TOKEN = re.compile(r"[^\W_]+", re.UNICODE)


def _fold(text: str) -> str:
    """Strip accents so "qualité" and "qualite" are the same token.

    Must mirror what immutable_unaccent() does on the indexed side, or the query
    tokens will not match the stored ones.
    """
    decomposed = unicodedata.normalize("NFKD", text)
    return "".join(c for c in decomposed if not unicodedata.combining(c))


def to_tsquery_string(question: str) -> str:
    """Build an OR-ed tsquery. Returns "" when the question is all stopwords."""
    folded = _fold(question).lower()
    tokens = _TOKEN.findall(folded)

    terms = [t for t in tokens if t not in STOPWORDS and len(t) > 1]

    # A question made entirely of stopwords ("what is it?") carries no lexical signal.
    # Returning "" lets the caller skip the lexical arm rather than match everything.
    if not terms:
        return ""

    # Tokens are alphanumeric only (the regex guarantees it), so there is nothing to
    # escape and no tsquery syntax can be injected through them.
    seen: list[str] = []
    for term in terms:
        if term not in seen:
            seen.append(term)
    return " | ".join(seen)
