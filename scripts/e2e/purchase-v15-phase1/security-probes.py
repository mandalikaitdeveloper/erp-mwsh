"""Direct :3000 probes for the remaining Phase 1 request boundaries."""

import json
import os
import urllib.error
import urllib.request

BASE = os.environ.get("E2E_API_URL", "http://localhost:3000")
EMAIL = os.environ.get("E2E_APPROVER_EMAIL", "kepala-purchasing@flamboyan.local")
PASSWORD = os.environ["E2E_PASSWORD"]
SLUG = "k6-purchase-v15-race"


def request(path: str, method: str = "GET", token: str | None = None, body: object | None = None) -> tuple[int, object]:
    data = None if body is None else json.dumps(body).encode()
    headers = {"Content-Type": "application/json"}
    if token:
        headers["Authorization"] = f"Bearer {token}"
    req = urllib.request.Request(f"{BASE}{path}", data=data, headers=headers, method=method)
    try:
        with urllib.request.urlopen(req, timeout=10) as response:
            return response.status, json.loads(response.read())
    except urllib.error.HTTPError as error:
        raw = error.read().decode()
        return error.code, json.loads(raw) if raw else {}


login_status, login_payload = request("/api/auth/login", "POST", body={"email": EMAIL, "password": PASSWORD})
assert login_status == 200
token = login_payload["data"]["accessToken"]

probes: list[tuple[str, int]] = [
    ("S9 injection-shaped search remains parameterized", request("/api/app/purchase/po/approvals?search=%27%20OR%201%3D1--", token=token)[0]),
    ("S10 sort enum rejects SQL-shaped value", request("/api/app/purchase/po/approvals?sort_by=total_amount%3B%20DROP%20TABLE%20x", token=token)[0]),
    ("S11 invalid pagination rejects", request("/api/app/purchase/po/approvals?take=100000&page=-1", token=token)[0]),
    ("S12 unknown status rejects", request("/api/app/purchase/po/approvals?status=HACKED", token=token)[0]),
    ("S12 traversal category rejects", request("/api/app/purchase/po/approvals?category=..%2Fetc%2Fpasswd", token=token)[0]),
    ("S13 slug traversal does not disclose a resource", request("/api/app/purchase/po/..%2F..%2Fadmin", token=token)[0]),
]

for label, status in probes:
    expected = 200 if label.startswith("S9") else 400 if label.startswith(("S10", "S11", "S12")) else 404
    assert status == expected, f"{label}: expected {expected}, got {status}"
    print(f"{label}: {status}", flush=True)

large_corrections = [{"scope": "PO_HEADER", "field": "notes", "reason": "x"} for _ in range(999)]
status, _ = request(
    f"/api/app/purchase/po/{SLUG}/request-correction",
    "POST",
    token,
    {"expected_version": 1, "reason": "probe", "corrections": large_corrections},
)
assert status == 400
print(f"S14 corrections cap rejects 999 entries: {status}", flush=True)

xss = "<script>alert(1)</script>"
status, payload = request(
    f"/api/app/purchase/po/{SLUG}/request-correction",
    "POST",
    token,
    {"expected_version": 1, "reason": xss},
)
assert status == 200
assert payload["data"]["approvals"][0]["reason"] == xss
print("S15 reason stored literally for escaped UI rendering: 200", flush=True)
