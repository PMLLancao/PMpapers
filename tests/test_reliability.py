"""Offline resilience checks; no live NCBI or Europe PMC calls."""
import json
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

import requests

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
import update_literature as u


def response(status, body=None, **headers):
    r = requests.Response()
    r.status_code = status
    r.headers.update(headers)
    r.url = "https://example.test/api?api_key=secret"
    r._content = json.dumps(body or {}).encode()
    return r


class ReliabilityTests(unittest.TestCase):
    def test_recovers_from_two_http_500s(self):
        with patch.object(u.session, "get", side_effect=[response(500), response(500), response(200)]) as get, \
             patch.object(u.time, "sleep") as sleep:
            self.assertEqual(u.safe_get(u.EUTIL + "efetch.fcgi").status_code, 200)
            self.assertEqual(get.call_count, 3)
            self.assertEqual([x.args[0] for x in sleep.call_args_list], [5, 15])

    def test_retries_timeout_and_connection_loss(self):
        with patch.object(u.session, "get", side_effect=[requests.Timeout(), requests.ConnectionError(), response(200)]) as get, \
             patch.object(u.time, "sleep"):
            self.assertEqual(u.safe_get(u.EUTIL + "efetch.fcgi").status_code, 200)
            self.assertEqual(get.call_count, 3)

    def test_respects_retry_after(self):
        with patch.object(u.session, "get", side_effect=[response(429, **{"Retry-After": "25"}), response(200)]), \
             patch.object(u.time, "sleep") as sleep:
            u.safe_get(u.EUTIL + "esearch.fcgi")
            sleep.assert_called_once_with(25)

    def test_long_retry_after_defers_run(self):
        with patch.object(u.session, "get", return_value=response(429, **{"Retry-After": "600"})) as get, \
             patch.object(u.time, "sleep") as sleep:
            with self.assertRaises(u.SourceUnavailable):
                u.safe_get(u.EUTIL + "esearch.fcgi")
            self.assertEqual(get.call_count, 1)
            sleep.assert_not_called()

    def test_exhaustion_is_bounded_and_redacts_parameters(self):
        with patch.object(u.session, "get", return_value=response(503)) as get, \
             patch.object(u.time, "sleep") as sleep:
            with self.assertRaises(u.SourceUnavailable) as error:
                u.safe_get(u.EUTIL + "efetch.fcgi", {"api_key": "secret"})
            self.assertNotIn("secret", str(error.exception))
            self.assertEqual(get.call_count, 4)
            self.assertEqual([x.args[0] for x in sleep.call_args_list], [5, 15, 45])

    def test_permanent_http_error_is_not_retried(self):
        with patch.object(u.session, "get", return_value=response(401)) as get, \
             patch.object(u.time, "sleep") as sleep:
            with self.assertRaises(u.SourceUnavailable):
                u.safe_get(u.EUTIL + "esearch.fcgi")
            self.assertEqual(get.call_count, 1)
            sleep.assert_not_called()

    def test_valid_empty_search_distinguished_from_invalid_payload(self):
        with patch.object(u, "safe_get", return_value=response(200, {"esearchresult": {"idlist": []}})), \
             patch.object(u, "pause"):
            self.assertEqual(u.pubmed_search("x", 10, 7), [])
        with patch.object(u, "safe_get", return_value=response(200, {"error": "broken"})):
            with self.assertRaises(u.SourceUnavailable):
                u.pubmed_search("x", 10, 7)

    def test_partial_source_failure_preserves_previous_artifacts(self):
        for failed in ("retrieve_research", "retrieve_reviews", "retrieve_preprints"):
            with self.subTest(failed=failed), tempfile.TemporaryDirectory() as directory:
                data = Path(directory)
                snapshots = {name: b"previous good data\n" for name in ("meta.json", "briefing.json", "audit.json", "papers.json")}
                for name, content in snapshots.items():
                    (data / name).write_bytes(content)
                (data / "feeds").mkdir()
                (data / "feeds" / "weekly.xml").write_bytes(b"previous weekly feed")
                with patch.object(u, "DATA", data), \
                     patch.object(u, "retrieve_research", return_value={}), \
                     patch.object(u, "retrieve_reviews", return_value={}), \
                     patch.object(u, "retrieve_preprints", return_value={}), \
                     patch.object(u, failed, side_effect=u.SourceUnavailable("temporary outage")):
                    with self.assertRaises(u.SourceUnavailable):
                        u.main()
                for name, content in snapshots.items():
                    self.assertEqual((data / name).read_bytes(), content)
                self.assertEqual((data / "feeds" / "weekly.xml").read_bytes(), b"previous weekly feed")

    def test_preprint_http_failure_not_silently_skipped(self):
        with patch.object(u, "safe_get", side_effect=u.SourceUnavailable("temporary outage")):
            with self.assertRaises(u.SourceUnavailable):
                u.retrieve_preprints()


if __name__ == "__main__":
    unittest.main()
