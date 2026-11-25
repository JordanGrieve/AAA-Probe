"""The cost stop: closes the API to the public when the month's spend reaches the budget.

Google Cloud budgets only send alerts; they never stop anything. This function receives the
budget's Pub/Sub notifications (deploy/gcp/14-cost-stop.sh connects them) and, once the cost so
far reaches the budget, removes allUsers from the API's Cloud Run invoker role. Cloud Run then
turns every visitor away at its front door with a 403, before any instance starts, so a flood
of requests can't run the bill up further. Scans stop too: only the API starts them.

Reopen the API with: deploy/gcp/14-cost-stop.sh --reopen
"""

import base64
import json
import os

import functions_framework
import google.auth
from google.auth.transport.requests import AuthorizedSession

PUBLIC = "allUsers"
INVOKER = "roles/run.invoker"


def over_budget(notification: dict) -> bool:
    """True once the cost so far this period has reached the budget (forecasts never close it)."""
    cost = float(notification.get("costAmount", 0))
    budget = float(notification.get("budgetAmount", 0))
    return budget > 0 and cost >= budget


def without_public(policy: dict) -> tuple[dict, bool]:
    """The policy with allUsers taken out of the invoker role, and whether anything changed."""
    changed = False
    bindings = []
    for binding in policy.get("bindings", []):
        if binding.get("role") == INVOKER and PUBLIC in binding.get("members", []):
            members = [m for m in binding["members"] if m != PUBLIC]
            changed = True
            if not members:
                continue
            binding = {**binding, "members": members}
        bindings.append(binding)
    return {**policy, "bindings": bindings}, changed


@functions_framework.cloud_event
def stop_costs(event):
    notification = json.loads(base64.b64decode(event.data["message"]["data"]))
    cost = notification.get("costAmount")
    budget = notification.get("budgetAmount")
    if not over_budget(notification):
        print(f"Spend {cost} of {budget} {notification.get('currencyCode', '')}: under budget, the API stays open.")
        return
    service = os.environ["API_SERVICE"]  # projects/<id>/locations/<region>/services/<name>
    credentials, _ = google.auth.default(scopes=["https://www.googleapis.com/auth/cloud-platform"])
    session = AuthorizedSession(credentials)
    url = f"https://run.googleapis.com/v2/{service}"
    policy = session.get(f"{url}:getIamPolicy").json()
    closed, changed = without_public(policy)
    if not changed:
        print(f"Spend {cost} of {budget}: over budget, and the API is already closed.")
        return
    answer = session.post(f"{url}:setIamPolicy", json={"policy": closed})
    answer.raise_for_status()
    print(f"Spend {cost} of {budget}: over budget. Closed the API to the public (removed {PUBLIC} from {INVOKER}).")
