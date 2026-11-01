"""Turns a typed request into search filters, by rules (no AI).

"playlist de k-pop bad vibes", "3 horas sem funk", "rock triste 45 min" become a `Request`:
genres to search, genres to avoid, how long the playlist should be and, when the dictionary
knows the feeling, its rhythm (see `discovery.FEELINGS`). Anything left over is treated as a
feeling and goes through `discovery.spec_from_text`.
"""

from __future__ import annotations

import math
import re
from dataclasses import dataclass, field

from . import curation, discovery
from .i18n import t

MAX_MINUTES = 180  # every song is confirmed with a Spotify search, and Spotify pauses searches after bursts
AVG_TRACK_MS = 210_000  # to guess how many candidates a long playlist needs

# genre -> (names people use, searches). Names are normalized the same way as the text.
GENRES: dict[str, tuple[tuple[str, ...], tuple[str, ...]]] = {
    "k-pop": (("k pop", "kpop"), ("k-pop hits", "kpop playlist")),
    "j-pop": (("j pop", "jpop"), ("j-pop hits", "jpop playlist")),
    "funk": (("funk", "funk carioca", "baile funk"), ("funk hits", "funk brasil", "baile funk")),
    "sertanejo": (("sertanejo", "sertaneja", "sertanejo universitario"), ("sertanejo hits", "sertanejo")),
    "pagode": (("pagode",), ("pagode hits", "pagode")),
    "samba": (("samba",), ("samba", "samba classicos")),
    "forró": (("forro", "piseiro"), ("forró", "piseiro")),
    "axé": (("axe",), ("axé", "axé anos 90")),
    "mpb": (("mpb", "bossa nova"), ("mpb", "bossa nova")),
    "rock": (("rock", "rock n roll"), ("rock hits", "classic rock", "rock nacional")),
    "pop": (("pop",), ("pop hits", "pop playlist")),
    "indie": (("indie",), ("indie hits", "indie playlist")),
    "metal": (("metal", "heavy metal"), ("metal", "heavy metal")),
    "punk": (("punk", "punk rock"), ("punk rock", "punk hits")),
    "rap": (("rap", "hip hop", "hiphop"), ("rap hits", "hip hop")),
    "trap": (("trap",), ("trap hits", "trap brasil")),
    "r&b": (("r b", "rnb"), ("r&b hits", "r&b")),
    "eletrônica": (("eletronica", "eletronico", "electronic", "edm", "house", "techno"),
                   ("eletrônica", "edm hits", "house")),
    "lofi": (("lofi", "lo fi"), ("lofi hip hop", "lofi")),
    "jazz": (("jazz",), ("jazz", "jazz classics")),
    "blues": (("blues",), ("blues", "blues classics")),
    "reggae": (("reggae",), ("reggae", "reggae hits")),
    "reggaeton": (("reggaeton", "reggaetón"), ("reggaeton hits", "reggaeton")),
    "country": (("country",), ("country hits", "country")),
    "clássica": (("classica", "classical"), ("música clássica", "classical")),
    "disco": (("disco",), ("disco hits", "disco")),
}
ALIASES = {curation.normalize(alias): genre for genre, (names, _) in GENRES.items() for alias in names}
ALIAS_ORDER = sorted(ALIASES, key=len, reverse=True)  # "funk carioca" before "funk"

GENERIC_SOURCES = ("top hits", "hits do momento", "playlist mix")

AVOID_WORDS = {"sem", "without", "exceto", "except", "menos"}
AVOID_WORDS_BEFORE_GENRE = {"no", "nem", "not"}  # "no" is also Portuguese for "in the": only before a genre
NOT_AVOIDED = {"parar"}  # "sem parar" is "nonstop": it asks for something, it doesn't take anything out
CONNECTORS = {"e", "and", "nem", "ou", "or"}
FILLER = {
    "a", "o", "as", "os", "um", "uma", "de", "da", "do", "das", "dos", "com", "para", "pra", "pro", "of", "for",
    "with", "the", "playlist", "playlists", "mix", "musica", "musicas", "music", "songs", "song", "som", "e", "and",
    "quero", "queria", "me", "faz", "faca", "monte", "make", "build", "i", "want", "to", "that", "tenha", "ter",
    "duracao", "durando", "total", "no", "na", "em", "in", "por", "durante",
}

NUMBER_WORDS = {
    "um": 1, "uma": 1, "one": 1, "an": 1, "dois": 2, "duas": 2, "two": 2, "tres": 3, "three": 3, "quatro": 4, "four": 4,
    "cinco": 5, "five": 5, "seis": 6, "six": 6,
}
_NUMBER = r"(?P<n>\d+|" + "|".join(NUMBER_WORDS) + r")"
HOURS = r"(?:h|hr|hrs|hora|horas|hour|hours)"
MINUTES = r"(?:min|mins|minuto|minutos|minute|minutes)"
DECIMAL_HOURS = re.compile(rf"(\d)[.,]5 ?(?={HOURS}\b)", re.IGNORECASE)  # "1,5 horas" says what "1 e meia horas" says
DURATIONS = (  # (pattern, minutes per unit, minutes to add): the first one that matches wins
    (re.compile(r"\b(?P<n>)(?:meia hora|half an hour)\b"), 0, 30),
    (re.compile(rf"\b{_NUMBER} ?{HOURS} (?:e meia|and a half)\b"), 60, 30),
    (re.compile(rf"\b{_NUMBER} (?:e meia|and a half) {HOURS}\b"), 60, 30),
    (re.compile(rf"\b{_NUMBER} ?{HOURS} ?(?:e |and )?(?P<m>[0-5]?\d) ?(?:{MINUTES})?\b"), 60, 0),
    (re.compile(rf"\b{_NUMBER} ?{HOURS}\b"), 60, 0),
    (re.compile(rf"\b(?P<n>\d+) ?{MINUTES}\b"), 1, 0),
)


@dataclass
class Request:
    text: str
    spec: dict
    minutes: int | None = None  # None: the usual size of a discovery
    clamped: bool = False  # asked for more than MAX_MINUTES
    genres: list[str] = field(default_factory=list)
    avoid: list[str] = field(default_factory=list)  # genre names the person doesn't want
    avoid_terms: tuple[str, ...] = ()  # every normalized word that marks a song or playlist as unwanted
    mood: str = ""  # what's left after genres, duration and "sem ..."

    @property
    def target_ms(self) -> int | None:
        return self.minutes * 60_000 if self.minutes else None

    def listen_count(self) -> int | None:
        """How many candidates to listen to: a long playlist needs far more than the usual. None: the usual."""
        if not self.minutes:
            return None
        needed = math.ceil(self.target_ms / AVG_TRACK_MS)
        return min(discovery.LISTENER_SCAN_MAX, max(discovery.SENSE_MAX_LISTEN, needed * 3))

    def summary(self) -> dict:
        """What the panel shows before (or while) searching, so the person can check the reading."""
        return {
            "name": self.spec["name"],
            "genres": self.genres,
            "avoid": self.avoid,
            "minutes": self.minutes,
            "clamped": self.clamped,
            "mood": self.mood,
            "bpm": self.spec.get("bpm"),
            "energy": self.spec.get("energy"),
            "sources": self.spec["sources"],
        }


def _take_duration(text: str) -> tuple[str, int | None]:
    """Finds "3 horas", "1h30", "uma hora e meia", "45 min"... Returns the text without it and the minutes."""
    for pattern, unit, extra in DURATIONS:
        if match := pattern.search(text):
            raw = match["n"]
            count = NUMBER_WORDS.get(raw) or int(raw or 0)
            more = match.groupdict().get("m") or 0
            return text[: match.start()] + " " + text[match.end():], count * unit + extra + int(more)
    return text, None


def _alias_at(tokens: list[str], start: int) -> tuple[str, int] | None:
    """The genre name that starts at tokens[start]: (alias, how many words it takes)."""
    for alias in ALIAS_ORDER:
        words = alias.split()
        if tokens[start : start + len(words)] == words:
            return alias, len(words)
    return None


def _take_avoided(tokens: list[str]) -> tuple[list[str], list[str]]:
    """Cuts "sem funk" / "sem funk e rap" / "no sertanejo" out of the words. Returns the rest and the aliases."""
    rest, avoided, i = [], [], 0
    while i < len(tokens):
        word = tokens[i]
        starts = word in AVOID_WORDS or (word in AVOID_WORDS_BEFORE_GENRE and _alias_at(tokens, i + 1))
        if not starts or " ".join(tokens[i + 1 : i + 2]) in NOT_AVOIDED:
            rest.append(word)
            i += 1
            continue
        i += 1
        first = True
        while i < len(tokens):  # "sem funk e rap": genres joined by "e"/"nem"/"ou" are all avoided
            if found := _alias_at(tokens, i):
                avoided.append(found[0])
                i += found[1]
            elif first:
                avoided.append(tokens[i])  # "sem choro": not in our list, but it still filters titles
                i += 1
            else:
                break
            first = False
            if i + 1 < len(tokens) and tokens[i] in CONNECTORS and _alias_at(tokens, i + 1):
                i += 1
            else:
                break
    return rest, avoided


def interpret(text: str) -> Request:
    clean = " ".join(text.split())
    normalized, minutes = _take_duration(curation.normalize(DECIMAL_HOURS.sub(r"\1 e meia ", clean)))
    clamped = bool(minutes and minutes > MAX_MINUTES)
    if minutes:
        minutes = min(minutes, MAX_MINUTES)
    tokens, avoided = _take_avoided(normalized.split())

    genres, rest, i = [], [], 0
    while i < len(tokens):
        if found := _alias_at(tokens, i):
            if ALIASES[found[0]] not in genres:
                genres.append(ALIASES[found[0]])
            i += found[1]
        else:
            rest.append(tokens[i])
            i += 1
    mood = " ".join(word for word in rest if word not in FILLER)

    avoid = list(dict.fromkeys(ALIASES.get(alias, alias) for alias in avoided))
    terms = {alias for alias in avoided}
    for name in avoid:
        terms.update(curation.normalize(alias) for alias in GENRES.get(name, ((name,), ()))[0])
    genres = [genre for genre in genres if genre not in avoid]

    spec = _spec(clean, genres, mood)
    return Request(clean, spec, minutes, clamped, genres, avoid, tuple(sorted(terms)), mood)


def _spec(clean: str, genres: list[str], mood: str) -> dict:
    sources = [query for genre in genres for query in GENRES[genre][1]]
    label = clean[:1].upper() + clean[1:]
    if mood:
        spec = discovery.spec_from_text(mood)
        if genres:  # the feeling sets the rhythm; only genre searches, or "sad songs" would bring any genre at all
            spec["sources"] = [f"{genre} {mood}" for genre in genres] + sources
        spec["name"] = label
        return spec
    return {
        "name": label,
        "description": t("sense.free_description", feeling=clean.lower()),
        "color": None,
        "bpm": [40, 220],  # no feeling given: any rhythm goes
        "energy": [0.0, 1.0],
        "sources": sources or list(GENERIC_SOURCES),
    }
