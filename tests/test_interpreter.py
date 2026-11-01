import random
import unittest
from unittest import mock

from spotify_assistant import discovery, i18n, interpreter
from spotify_assistant.discovery import Hunt
from spotify_assistant.interpreter import interpret
from tests.test_discovery import FakeDeezer, FakeSpotify, FreshMatches, MemoryCache, dz_track, fake_measure


def minutes(text):
    return interpret(text).minutes


class DurationTest(unittest.TestCase):
    def test_reads_every_way_of_saying_how_long(self):
        for text, expected in (
            ("rock 3 horas", 180), ("rock 2h", 120), ("rock 1h30", 90), ("rock 1 hora e 20 minutos", 80),
            ("rock 45 min", 45), ("rock meia hora", 30), ("rock half an hour", 30), ("rock duas horas", 120),
            ("rock uma hora e meia", 90), ("rock 2 horas e meia", 150), ("rock 1,5 horas", 90), ("rock 1.5h", 90),
            ("rock an hour and a half", 90), ("rock two hours", 120), ("rock", None),
        ):
            with self.subTest(text):
                self.assertEqual(minutes(text), expected)

    def test_the_duration_is_not_left_in_the_feeling(self):
        for text in ("rock 1,5 horas", "rock uma hora e meia", "rock 1h30", "rock meia hora"):
            with self.subTest(text):
                self.assertEqual(interpret(text).mood, "")

    def test_a_decade_is_not_a_duration(self):
        request = interpret("rock dos anos 90 por 2 horas")
        self.assertEqual((request.minutes, request.mood), (120, "anos 90"))
        self.assertEqual(minutes("3 horas 90"), 180)  # 90 minutes aren't "and a bit"

    def test_a_length_past_the_limit_is_clamped_and_says_so(self):
        request = interpret("funk 10 horas")
        self.assertEqual((request.minutes, request.clamped), (interpreter.MAX_MINUTES, True))
        self.assertFalse(interpret("funk 3 horas").clamped)

    def test_longer_lists_listen_to_more(self):
        self.assertIsNone(interpret("rock").listen_count())
        self.assertEqual(interpret("rock 10 min").listen_count(), discovery.SENSE_MAX_LISTEN)
        long = interpret("rock 3 horas").listen_count()
        self.assertGreater(long, discovery.SENSE_MAX_LISTEN)
        self.assertLessEqual(long, discovery.LISTENER_SCAN_MAX)


class ReadingTest(unittest.TestCase):
    def setUp(self):
        i18n.use("pt")
        self.addCleanup(i18n.use, i18n.DEFAULT)

    def test_there_are_20_to_30_genres(self):
        self.assertTrue(20 <= len(interpreter.GENRES) <= 30)

    def test_genre_and_known_feeling(self):
        request = interpret("playlist de k-pop bad vibes")
        self.assertEqual((request.genres, request.mood), (["k-pop"], "bad vibes"))
        sad = discovery.spec_from_text("triste")
        self.assertEqual((request.spec["bpm"], request.spec["energy"]), (sad["bpm"], sad["energy"]))
        self.assertEqual(request.spec["name"], "Playlist de k-pop bad vibes")

    def test_a_genre_keeps_every_search_in_that_genre(self):
        for text in ("playlist de k-pop bad vibes", "k-pop xyzzy"):
            with self.subTest(text):
                sources = interpret(text).spec["sources"]
                self.assertTrue(all("pop" in source.lower() for source in sources), sources)

    def test_genre_and_unknown_word_learn_the_rhythm(self):
        request = interpret("samba xyzzy")
        self.assertIsNone(request.spec["bpm"])
        self.assertIn("samba xyzzy", request.spec["sources"])

    def test_feeling_alone_uses_the_dictionary(self):
        spec = interpret("músicas tristes").spec
        self.assertIn("sad songs", spec["sources"])

    def test_only_a_genre_takes_any_rhythm(self):
        request = interpret("forró")
        self.assertEqual(request.spec["bpm"], [40, 220])
        self.assertEqual(request.spec["sources"], ["forró", "piseiro"])

    def test_nothing_recognized_still_searches(self):
        request = interpret("3 horas sem funk")
        self.assertEqual((request.minutes, request.genres, request.mood), (180, [], ""))
        self.assertEqual(request.avoid, ["funk"])
        self.assertEqual(tuple(request.spec["sources"]), interpreter.GENERIC_SOURCES)

    def test_avoided_genres_bring_all_their_names(self):
        request = interpret("rock sem funk e rap")
        self.assertEqual((request.genres, request.avoid), (["rock"], ["funk", "rap"]))
        for term in ("funk", "baile funk", "funk carioca", "rap", "hip hop"):
            self.assertIn(term, request.avoid_terms)

    def test_avoid_a_word_outside_the_dictionary(self):
        request = interpret("samba sem choro")
        self.assertEqual((request.avoid, request.avoid_terms), (["choro"], ("choro",)))

    def test_nonstop_avoids_nothing(self):
        request = interpret("Pop para treinar sem parar")
        self.assertEqual((request.genres, request.avoid, request.mood), (["pop"], [], "treinar sem parar"))

    def test_no_only_avoids_before_a_genre(self):
        self.assertEqual(interpret("no funk rock").avoid, ["funk"])
        self.assertEqual(interpret("no sertanejo").genres, [])
        self.assertEqual(interpret("no carro").avoid, [])

    def test_a_genre_both_wanted_and_avoided_is_avoided(self):
        request = interpret("funk sem funk")
        self.assertEqual((request.genres, request.avoid), ([], ["funk"]))

    def test_rock_classico_is_still_rock(self):
        self.assertEqual(interpret("rock clássico").genres, ["rock"])

    def test_names_with_symbols(self):
        self.assertEqual(interpret("R&B dos anos 2000").genres, ["r&b"])
        self.assertEqual(interpret("hip-hop").genres, ["rap"])

    def test_english(self):
        i18n.use("en")
        request = interpret("sad k-pop for 2 hours without metal")
        self.assertEqual((request.genres, request.avoid, request.minutes, request.mood),
                         (["k-pop"], ["metal"], 120, "sad"))


class BuildingTest(FreshMatches):
    """The interpreter's request going through a real Sensation, with fakes."""

    def run_request(self, text, tracks, spotify=None, blocked=frozenset(), exclude=frozenset()):
        request = interpret(text)
        playlists = {source: [{"id": index, "nb_tracks": 50, "title": f"Lista {index}"}]
                     for index, source in enumerate(request.spec["sources"])}
        deezer = FakeDeezer(playlists=playlists, tracks=dict.fromkeys(range(len(playlists)), tracks))
        hunt = Hunt("generator", request.spec["name"], spec=request.spec, target_ms=request.target_ms,
                    avoid=request.avoid_terms, exclude=exclude)
        with mock.patch.object(discovery, "PLAYLISTS_PER_SOURCE", 1):
            discovery.sense(hunt, request.spec, spotify or FakeSpotify(), deezer, random.Random(1), MemoryCache(),
                            fake_measure, blocked=blocked, listen_count=request.listen_count())
        return hunt

    def test_grows_until_the_length_asked(self):
        tracks = [dz_track(number, 120) for number in range(40)]

        class LongSongs(FakeSpotify):
            def search(self, query, kind, offset=0):
                return [{**found, "duration_ms": 180_000} for found in super().search(query, kind, offset)]

        hunt = self.run_request("rock 2 horas", tracks, LongSongs())
        self.assertEqual(len(hunt.finds), 40)  # the 20 songs a discovery stops at wouldn't reach it
        self.assertEqual(sum(find.duration_ms for find in hunt.finds), 7_200_000)

    def test_stops_right_after_the_length_asked(self):
        tracks = [dz_track(number, 120) for number in range(60)]

        class LongSongs(FakeSpotify):
            def search(self, query, kind, offset=0):
                return [{**found, "duration_ms": 300_000} for found in super().search(query, kind, offset)]

        self.assertEqual(len(self.run_request("rock 30 min", tracks, LongSongs()).finds), 6)

    def test_without_a_length_it_stops_at_the_usual_size(self):
        tracks = [dz_track(number, 120) for number in range(40)]
        self.assertEqual(len(self.run_request("rock", tracks).finds), discovery.SENSE_TARGET)

    def test_avoided_words_stay_out_of_candidates(self):
        tracks = [dz_track(1, 120, title="Baile funk do verão"), dz_track(2, 120, artist="Funk Brasil"), dz_track(3, 120)]
        self.assertEqual([find.uri for find in self.run_request("rock sem funk", tracks).finds], ["spotify:track:3"])

    def test_a_playlist_named_after_what_is_avoided_is_skipped(self):
        deezer = FakeDeezer(playlists={"rock": [{"id": 1, "nb_tracks": 50, "title": "Funk e rock"},
                                                {"id": 2, "nb_tracks": 50, "title": "Rock"}]},
                            tracks={1: [dz_track(1, 120)], 2: [dz_track(2, 120)]})
        found = discovery.gather_candidates(deezer, ["rock"], random.Random(1), avoid=("funk",))
        self.assertEqual([track["id"] for track in found], [2])

    def test_avoided_words_are_checked_on_the_spotify_match_too(self):
        class Renamed(FakeSpotify):
            def search(self, query, kind, offset=0):
                return [{**found, "name": "Funk do bairro"} if found["uri"].endswith(":1") else found
                        for found in super().search(query, kind, offset)]

        tracks = [dz_track(1, 120), dz_track(2, 120)]
        hunt = self.run_request("rock sem funk", tracks, Renamed())
        self.assertEqual([find.uri for find in hunt.finds], ["spotify:track:2"])

    def test_religious_match_stays_out(self):
        class Renamed(FakeSpotify):
            def search(self, query, kind, offset=0):
                return [{**found, "name": "Louvor ao Senhor"} if found["uri"].endswith(":1") else found
                        for found in super().search(query, kind, offset)]

        hunt = self.run_request("rock", [dz_track(1, 120), dz_track(2, 120)], Renamed())
        self.assertEqual([find.uri for find in hunt.finds], ["spotify:track:2"])

    def test_blocked_artists_stay_out(self):
        tracks = [dz_track(1, 120, artist="Banda Chata"), dz_track(2, 120)]
        hunt = self.run_request("rock", tracks, blocked=discovery.blocked_set(["Banda Chata"]))
        self.assertEqual([find.uri for find in hunt.finds], ["spotify:track:2"])

    def test_excluded_songs_are_not_offered_again(self):
        hunt = self.run_request("rock", [dz_track(1, 120), dz_track(2, 120)], exclude={"spotify:track:1"})
        self.assertEqual([find.uri for find in hunt.finds], ["spotify:track:2"])


if __name__ == "__main__":
    unittest.main()
