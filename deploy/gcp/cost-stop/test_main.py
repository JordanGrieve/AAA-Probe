"""The cost stop's decisions, without Google Cloud: python -m unittest deploy/gcp/cost-stop/test_main.py"""

import sys
import types
import unittest

# The function's imports need Google's libraries only to talk to Cloud Run; the decisions don't.
for name in ["functions_framework", "google", "google.auth", "google.auth.transport", "google.auth.transport.requests"]:
    sys.modules.setdefault(name, types.ModuleType(name))
sys.modules["functions_framework"].cloud_event = lambda f: f
sys.modules["google.auth.transport.requests"].AuthorizedSession = object

from main import close_api, over_budget, reason_to_close, tripped, without_public  # noqa: E402


class OverBudget(unittest.TestCase):
    def test_closes_once_cost_reaches_80_in_100_of_the_budget(self):
        self.assertFalse(over_budget({"costAmount": 7.99, "budgetAmount": 10}))
        self.assertTrue(over_budget({"costAmount": 8, "budgetAmount": 10}))
        self.assertTrue(over_budget({"costAmount": 25.5, "budgetAmount": 10}))

    def test_the_line_can_be_moved(self):
        self.assertFalse(over_budget({"costAmount": 9.99, "budgetAmount": 10}, stop_at=1.0))
        self.assertTrue(over_budget({"costAmount": 5, "budgetAmount": 10}, stop_at=0.5))

    def test_a_forecast_alone_never_closes_it(self):
        # Forecast notifications still carry the actual cost so far, which is what counts.
        self.assertFalse(
            over_budget(
                {"costAmount": 3, "budgetAmount": 10, "alertThresholdExceeded": 1.0, "forecastThresholdExceeded": 1.0}
            )
        )

    def test_a_message_without_a_budget_never_closes_it(self):
        self.assertFalse(over_budget({"costAmount": 5}))


def incident(state, policy):
    """A Cloud Monitoring alert's Pub/Sub message (notification format 1.2), cut down."""
    return {"version": "1.2", "incident": {"incident_id": "0.abc", "state": state, "policy_name": policy}}


class Tripped(unittest.TestCase):
    def test_an_open_tripwire_alert_closes_it(self):
        self.assertTrue(tripped(incident("open", "probe-tripwire: API requests")))

    def test_a_tripwire_alert_closing_again_does_not(self):
        self.assertFalse(tripped(incident("closed", "probe-tripwire: API requests")))

    def test_an_alert_that_only_warns_does_not(self):
        self.assertFalse(tripped(incident("open", "probe-warning: many refusals")))

    def test_a_budget_message_is_not_an_alert(self):
        self.assertFalse(tripped({"costAmount": 9, "budgetAmount": 10}))


class ReasonToClose(unittest.TestCase):
    def test_says_which_safety_net_fired(self):
        self.assertIn("8.5 of 10", reason_to_close({"costAmount": 8.5, "budgetAmount": 10}, stop_at=0.8))
        self.assertIn(
            "probe-tripwire: API requests",
            reason_to_close(incident("open", "probe-tripwire: API requests"), stop_at=0.8),
        )
        self.assertIsNone(reason_to_close({"costAmount": 1, "budgetAmount": 10}, stop_at=0.8))


class FakeResponse:
    def __init__(self, status, body):
        self.status_code = status
        self.body = body

    def json(self):
        return self.body

    def raise_for_status(self):
        if self.status_code >= 400:
            raise RuntimeError(f"HTTP {self.status_code}")


class FakeCloudRun:
    """Cloud Run's IAM policy endpoints: getIamPolicy answers `reads` in turn, setIamPolicy `write`."""

    def __init__(self, reads, write=None):
        self.reads = list(reads)
        self.write = write or FakeResponse(200, {})
        self.written = []

    def get(self, url):
        return self.reads.pop(0)

    def post(self, url, json):
        self.written.append(json["policy"])
        return self.write


OPEN = {"bindings": [{"role": "roles/run.invoker", "members": ["allUsers"]}]}
CLOSED = {"bindings": []}


class CloseApi(unittest.TestCase):
    def test_removes_public_access_and_checks_it_is_gone(self):
        run = FakeCloudRun([FakeResponse(200, OPEN), FakeResponse(200, CLOSED)])
        self.assertTrue(close_api(run, "projects/p/locations/r/services/s"))
        self.assertEqual(run.written, [CLOSED])

    def test_an_already_closed_api_is_left_as_it_is(self):
        run = FakeCloudRun([FakeResponse(200, CLOSED)])
        self.assertFalse(close_api(run, "projects/p/locations/r/services/s"))
        self.assertEqual(run.written, [])

    def test_a_policy_it_cannot_read_is_an_error_not_already_closed(self):
        # Before: a 403 body has no bindings, so it looked like "already closed" and nothing happened.
        run = FakeCloudRun([FakeResponse(403, {"error": {"code": 403}})])
        with self.assertRaises(RuntimeError):
            close_api(run, "projects/p/locations/r/services/s")

    def test_public_access_still_there_afterwards_is_an_error(self):
        run = FakeCloudRun([FakeResponse(200, OPEN), FakeResponse(200, OPEN)])
        with self.assertRaises(RuntimeError):
            close_api(run, "projects/p/locations/r/services/s")


class WithoutPublic(unittest.TestCase):
    def test_removes_only_all_users_from_the_invoker_role(self):
        policy = {
            "etag": "x",
            "bindings": [
                {"role": "roles/run.invoker", "members": ["allUsers", "serviceAccount:a@b"]},
                {"role": "roles/run.admin", "members": ["allUsers"]},
            ],
        }
        closed, changed = without_public(policy)
        self.assertTrue(changed)
        self.assertEqual(closed["etag"], "x")
        self.assertEqual(
            closed["bindings"],
            [
                {"role": "roles/run.invoker", "members": ["serviceAccount:a@b"]},
                {"role": "roles/run.admin", "members": ["allUsers"]},
            ],
        )

    def test_drops_the_binding_when_all_users_was_its_only_member(self):
        closed, changed = without_public({"bindings": [{"role": "roles/run.invoker", "members": ["allUsers"]}]})
        self.assertTrue(changed)
        self.assertEqual(closed["bindings"], [])

    def test_an_already_closed_api_is_left_as_it_is(self):
        _, changed = without_public({"bindings": []})
        self.assertFalse(changed)


if __name__ == "__main__":
    unittest.main()
