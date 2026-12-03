"""The cost stop: closes the API to the public when spending, or traffic, gets out of hand.

Google Cloud budgets only send alerts; they never stop anything. This function receives two
kinds of Pub/Sub message on one topic (deploy/gcp/14-cost-stop.sh and 15-tripwires.sh connect
them) and closes the API on either:

- the budget's notifications, once the month's cost so far reaches STOP_AT of the budget
  (0.8 unless set). Billing data arrives hours late, so this is the slowest net;
- Cloud Monitoring's alerts whose policy name starts "probe-tripwire" (request floods,
  download floods, log floods, too many scans), within minutes of the usage, before any bill.

Closing removes allUsers from the API's Cloud Run invoker role. Cloud Run then turns every
visitor away at its front door with a 403, before any instance starts, so a flood of requests
can't run the bill up further. Scans stop too: only the API starts them.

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
TRIPWIRE = "probe-tripwire"
DEFAULT_STOP_AT = 0.8


def over_budget(notification: dict, stop_at: float = DEFAULT_STOP_AT) -> bool:
    """True once the cost so far this period has reached stop_at of the budget (forecasts never close it)."""
    cost = float(notification.get("costAmount", 0))
    budget = float(notification.get("budgetAmount", 0))
    return budget > 0 and cost >= stop_at * budget


def tripped(notification: dict) -> bool:
    """True for a tripwire alert that has just opened (an alert closing again, or a warning, never closes it)."""
    incident = notification.get("incident")
    if not isinstance(incident, dict):
        return False
    return incident.get("state") == "open" and str(incident.get("policy_name", "")).startswith(TRIPWIRE)


def reason_to_close(notification: dict, stop_at: float) -> str | None:
    """Why this message closes the API, in words for the log, or None if it doesn't."""
    if tripped(notification):
        return f"tripwire alert '{notification['incident']['policy_name']}' opened"
    if over_budget(notification, stop_at):
        cost = notification.get("costAmount")
        budget = notification.get("budgetAmount")
        return f"spend {cost} of {budget} {notification.get('currencyCode', '')} reached {stop_at:.0%} of the budget"
    return None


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


def is_public(policy: dict) -> bool:
    return any(b.get("role") == INVOKER and PUBLIC in b.get("members", []) for b in policy.get("bindings", []))


def close_api(session, service: str) -> bool:
    """Removes public access to the API; True if it was open. Raises if it can't, or it is still open after."""
    url = f"https://run.googleapis.com/v2/{service}"
    answer = session.get(f"{url}:getIamPolicy")
    # A policy that couldn't be read must not look like an already closed API.
    answer.raise_for_status()
    closed, changed = without_public(answer.json())
    if not changed:
        return False
    session.post(f"{url}:setIamPolicy", json={"policy": closed}).raise_for_status()
    check = session.get(f"{url}:getIamPolicy")
    check.raise_for_status()
    if is_public(check.json()):
        raise RuntimeError(f"{PUBLIC} is still in {INVOKER} on {service} after closing it")
    return True


@functions_framework.cloud_event
def stop_costs(event):
    notification = json.loads(base64.b64decode(event.data["message"]["data"]))
    stop_at = float(os.environ.get("STOP_AT", DEFAULT_STOP_AT))
    reason = reason_to_close(notification, stop_at)
    if reason is None:
        if "incident" in notification:
            print(
                f"Alert '{notification['incident'].get('policy_name')}' is {notification['incident'].get('state')}: "
                "not a tripwire opening, the API stays open."
            )
        else:
            print(
                f"Spend {notification.get('costAmount')} of {notification.get('budgetAmount')} "
                f"{notification.get('currencyCode', '')}: under {stop_at:.0%} of the budget, the API stays open."
            )
        return
    service = os.environ["API_SERVICE"]  # projects/<id>/locations/<region>/services/<name>
    credentials, _ = google.auth.default(scopes=["https://www.googleapis.com/auth/cloud-platform"])
    if close_api(AuthorizedSession(credentials), service):
        print(f"Closed the API to the public: {reason}.")
    else:
        print(f"The API is already closed ({reason}).")
