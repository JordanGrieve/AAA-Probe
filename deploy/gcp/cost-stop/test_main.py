"""The cost stop's decisions, without Google Cloud: python -m unittest deploy/gcp/cost-stop/test_main.py"""

import sys
import types
import unittest

# The function's imports need Google's libraries only to talk to Cloud Run; the decisions don't.
for name in ["functions_framework", "google", "google.auth", "google.auth.transport", "google.auth.transport.requests"]:
    sys.modules.setdefault(name, types.ModuleType(name))
sys.modules["functions_framework"].cloud_event = lambda f: f
sys.modules["google.auth.transport.requests"].AuthorizedSession = object

from main import over_budget, without_public  # noqa: E402


class OverBudget(unittest.TestCase):
    def test_closes_once_cost_reaches_the_budget(self):
        self.assertFalse(over_budget({"costAmount": 9.99, "budgetAmount": 10}))
        self.assertTrue(over_budget({"costAmount": 10, "budgetAmount": 10}))
        self.assertTrue(over_budget({"costAmount": 25.5, "budgetAmount": 10}))

    def test_a_forecast_alone_never_closes_it(self):
        # Forecast notifications still carry the actual cost so far, which is what counts.
        self.assertFalse(over_budget({"costAmount": 3, "budgetAmount": 10, "alertThresholdExceeded": 1.0,
                                      "forecastThresholdExceeded": 1.0}))

    def test_a_message_without_a_budget_never_closes_it(self):
        self.assertFalse(over_budget({"costAmount": 5}))


class WithoutPublic(unittest.TestCase):
    def test_removes_only_all_users_from_the_invoker_role(self):
        policy = {"etag": "x", "bindings": [
            {"role": "roles/run.invoker", "members": ["allUsers", "serviceAccount:a@b"]},
            {"role": "roles/run.admin", "members": ["allUsers"]},
        ]}
        closed, changed = without_public(policy)
        self.assertTrue(changed)
        self.assertEqual(closed["etag"], "x")
        self.assertEqual(closed["bindings"], [
            {"role": "roles/run.invoker", "members": ["serviceAccount:a@b"]},
            {"role": "roles/run.admin", "members": ["allUsers"]},
        ])

    def test_drops_the_binding_when_all_users_was_its_only_member(self):
        closed, changed = without_public({"bindings": [{"role": "roles/run.invoker", "members": ["allUsers"]}]})
        self.assertTrue(changed)
        self.assertEqual(closed["bindings"], [])

    def test_an_already_closed_api_is_left_as_it_is(self):
        _, changed = without_public({"bindings": []})
        self.assertFalse(changed)


if __name__ == "__main__":
    unittest.main()
