"""Iteration 6 tests: Labels CRUD, smart suggest, delete/bulk, CSV import with mcc+bank_cat, rules+label, extension flow."""
import io
import os
import time
import uuid
import requests
import pytest

def _load_env():
    p = "/app/frontend/.env"
    if os.path.exists(p):
        for line in open(p):
            if line.startswith("REACT_APP_BACKEND_URL="):
                return line.split("=", 1)[1].strip()
    return os.environ.get("REACT_APP_BACKEND_URL", "")

BASE_URL = _load_env().rstrip("/")
assert BASE_URL, "REACT_APP_BACKEND_URL not set"
DEMO_EMAIL = "demo@example.com"
DEMO_PW = "demo1234"


# ---------- Fixtures ----------
@pytest.fixture(scope="session")
def demo_token():
    r = requests.post(f"{BASE_URL}/api/auth/login", json={"email": DEMO_EMAIL, "password": DEMO_PW}, timeout=15)
    assert r.status_code == 200, r.text
    return r.json()["token"]


@pytest.fixture(scope="session")
def demo_h(demo_token):
    return {"Authorization": f"Bearer {demo_token}", "Content-Type": "application/json"}


@pytest.fixture(scope="session")
def fresh_user():
    """Register a brand-new user for destructive tests so demo data is preserved."""
    email = f"test_v6_{uuid.uuid4().hex[:10]}@example.com"
    r = requests.post(f"{BASE_URL}/api/auth/register",
                      json={"email": email, "password": "Passw0rd!", "name": "V6"}, timeout=15)
    assert r.status_code in (200, 201), r.text
    tok = r.json()["token"]
    return {"email": email, "token": tok, "h": {"Authorization": f"Bearer {tok}", "Content-Type": "application/json"}}


# ============ LABELS CRUD ============
class TestLabels:
    def test_list_auto_seeds_33_defaults(self, fresh_user):
        r = requests.get(f"{BASE_URL}/api/labels", headers=fresh_user["h"], timeout=15)
        assert r.status_code == 200, r.text
        data = r.json()
        assert isinstance(data, list)
        defaults = [l for l in data if l.get("is_default")]
        # Spec says ~33; allow some tolerance
        assert len(defaults) >= 30, f"Expected ~33 defaults, got {len(defaults)}"
        names = {l["name"] for l in defaults}
        for must in ["Salary", "Groceries", "Coffee/Snacks", "Subscriptions", "Savings Transfer"]:
            assert must in names

    def test_create_label(self, fresh_user):
        r = requests.post(f"{BASE_URL}/api/labels", headers=fresh_user["h"],
                          json={"name": "TEST_CustomLbl", "bucket": "discretionary",
                                "keywords": ["foo", "bar"], "mcc_codes": ["9999"]}, timeout=15)
        assert r.status_code == 200, r.text
        d = r.json()
        assert d["name"] == "TEST_CustomLbl"
        assert d["bucket"] == "discretionary"
        assert "foo" in d["keywords"]
        assert d["is_default"] is False
        # duplicate
        r2 = requests.post(f"{BASE_URL}/api/labels", headers=fresh_user["h"],
                           json={"name": "TEST_CustomLbl", "bucket": "discretionary"}, timeout=10)
        assert r2.status_code == 409

    def test_invalid_bucket_rejected(self, fresh_user):
        r = requests.post(f"{BASE_URL}/api/labels", headers=fresh_user["h"],
                          json={"name": "TEST_Bad", "bucket": "not_a_bucket"}, timeout=10)
        assert r.status_code == 400

    def test_patch_rename_propagates(self, fresh_user):
        # create a label + a txn referencing it
        rc = requests.post(f"{BASE_URL}/api/labels", headers=fresh_user["h"],
                           json={"name": "TEST_Rename", "bucket": "discretionary"}, timeout=10)
        assert rc.status_code == 200
        lbl_id = rc.json()["id"]
        # CSV import a row to attach the label
        csv = "Date,Desc,Amount\n2025-01-15,RENAME MERCHANT,-10.00\n"
        files = {"file": ("r.csv", csv, "text/csv")}
        data = {"date_col": "Date", "description_col": "Desc", "amount_col": "Amount"}
        # No matching keyword yet so the txn will be uncategorized. Attach label via PATCH:
        ri = requests.post(f"{BASE_URL}/api/csv/import", headers={"Authorization": fresh_user["h"]["Authorization"]},
                           files=files, data=data, timeout=20)
        assert ri.status_code == 200, ri.text
        # find that txn
        rt = requests.get(f"{BASE_URL}/api/transactions?search=RENAME", headers=fresh_user["h"], timeout=10)
        items = rt.json()["items"]
        assert items, "imported txn not found"
        tid = items[0]["id"]
        # attach label
        ru = requests.patch(f"{BASE_URL}/api/transactions/{tid}", headers=fresh_user["h"],
                            json={"label": "TEST_Rename"}, timeout=10)
        assert ru.status_code == 200, ru.text
        # rename label
        rp = requests.patch(f"{BASE_URL}/api/labels/{lbl_id}", headers=fresh_user["h"],
                            json={"name": "TEST_Renamed2"}, timeout=10)
        assert rp.status_code == 200, rp.text
        assert rp.json()["name"] == "TEST_Renamed2"
        # verify txn now references renamed label
        rt2 = requests.get(f"{BASE_URL}/api/transactions?search=RENAME", headers=fresh_user["h"], timeout=10)
        assert rt2.json()["items"][0]["label"] == "TEST_Renamed2"

    def test_delete_label_clears_txn_refs(self, fresh_user):
        rc = requests.post(f"{BASE_URL}/api/labels", headers=fresh_user["h"],
                           json={"name": "TEST_DelLbl", "bucket": "discretionary"}, timeout=10)
        lbl_id = rc.json()["id"]
        csv = "Date,Desc,Amount\n2025-01-16,DELLBLMERCH,-5.00\n"
        ri = requests.post(f"{BASE_URL}/api/csv/import",
                           headers={"Authorization": fresh_user["h"]["Authorization"]},
                           files={"file": ("d.csv", csv, "text/csv")},
                           data={"date_col": "Date", "description_col": "Desc", "amount_col": "Amount"},
                           timeout=20)
        assert ri.status_code == 200
        rt = requests.get(f"{BASE_URL}/api/transactions?search=DELLBLMERCH", headers=fresh_user["h"], timeout=10)
        tid = rt.json()["items"][0]["id"]
        requests.patch(f"{BASE_URL}/api/transactions/{tid}", headers=fresh_user["h"],
                       json={"label": "TEST_DelLbl"}, timeout=10)
        rd = requests.delete(f"{BASE_URL}/api/labels/{lbl_id}", headers=fresh_user["h"], timeout=10)
        assert rd.status_code == 200
        rt2 = requests.get(f"{BASE_URL}/api/transactions?search=DELLBLMERCH", headers=fresh_user["h"], timeout=10)
        assert rt2.json()["items"][0]["label"] is None


# ============ CSV IMPORT auto-suggest ============
class TestCsvImportSuggest:
    def test_categorization_returns_all_seven_keys(self, fresh_user):
        csv = (
            "Date,Desc,Amount,MCC,BankCat\n"
            "2025-02-01,KROGER STORE 123,-45.10,,\n"
            "2025-02-02,STARBUCKS #444,-6.20,,\n"
            "2025-02-03,RANDOM MERCHANT XYZ,-9.00,5411,\n"
            "2025-02-04,UNRELATED MERCH,-3.00,,Groceries\n"
            "2025-02-05,PNC PAYROLL DEP,2500.00,,\n"
            "2025-02-06,XYUNKNOWNXY,-1.23,,\n"
        )
        r = requests.post(
            f"{BASE_URL}/api/csv/import",
            headers={"Authorization": fresh_user["h"]["Authorization"]},
            files={"file": ("c.csv", csv, "text/csv")},
            data={"date_col": "Date", "description_col": "Desc", "amount_col": "Amount",
                  "mcc_col": "MCC", "bank_category_col": "BankCat"},
            timeout=30,
        )
        assert r.status_code == 200, r.text
        j = r.json()
        assert j["imported"] == 6
        cs = j["categorization"]
        for k in ["bank_mapped", "user_rule", "history", "mcc",
                  "label_keyword", "sign_heuristic", "uncategorized"]:
            assert k in cs, f"missing key {k} in {cs}"
        # Verify specific suggestions on the imported txns
        rt = requests.get(f"{BASE_URL}/api/transactions?limit=200", headers=fresh_user["h"], timeout=15)
        items = {i["description"]: i for i in rt.json()["items"]}
        assert items["KROGER STORE 123"]["label"] == "Groceries"
        assert items["STARBUCKS #444"]["label"] == "Coffee/Snacks"
        # MCC 5411 → Groceries
        assert items["RANDOM MERCHANT XYZ"]["label"] == "Groceries"
        # bank category Groceries → Groceries
        assert items["UNRELATED MERCH"]["label"] == "Groceries"
        # PNC PAYROLL positive → Salary
        assert items["PNC PAYROLL DEP"]["label"] == "Salary"
        # Unknown → uncategorized/None
        assert items["XYUNKNOWNXY"]["label"] in (None, "")
        # And source counts should reflect mixed sources
        assert cs["label_keyword"] >= 2
        assert cs["mcc"] >= 1
        assert cs["bank_mapped"] >= 1


# ============ INDIVIDUAL DELETE + BULK ============
class TestDeleteAndBulk:
    def test_individual_delete(self, fresh_user):
        csv = "Date,Desc,Amount\n2025-03-01,DELONE_T1,-1.00\n"
        requests.post(f"{BASE_URL}/api/csv/import",
                      headers={"Authorization": fresh_user["h"]["Authorization"]},
                      files={"file": ("d.csv", csv, "text/csv")},
                      data={"date_col": "Date", "description_col": "Desc", "amount_col": "Amount"},
                      timeout=15)
        rt = requests.get(f"{BASE_URL}/api/transactions?search=DELONE_T1", headers=fresh_user["h"], timeout=10)
        tid = rt.json()["items"][0]["id"]
        rd = requests.delete(f"{BASE_URL}/api/transactions/{tid}", headers=fresh_user["h"], timeout=10)
        assert rd.status_code == 200
        rt2 = requests.get(f"{BASE_URL}/api/transactions?search=DELONE_T1", headers=fresh_user["h"], timeout=10)
        assert rt2.json()["items"] == []

    def test_bulk_delete(self, fresh_user):
        csv = "Date,Desc,Amount\n2025-03-02,BULKDEL_A,-1.0\n2025-03-03,BULKDEL_B,-2.0\n2025-03-04,BULKDEL_C,-3.0\n"
        requests.post(f"{BASE_URL}/api/csv/import",
                      headers={"Authorization": fresh_user["h"]["Authorization"]},
                      files={"file": ("b.csv", csv, "text/csv")},
                      data={"date_col": "Date", "description_col": "Desc", "amount_col": "Amount"},
                      timeout=15)
        rt = requests.get(f"{BASE_URL}/api/transactions?search=BULKDEL", headers=fresh_user["h"], timeout=10)
        ids = [i["id"] for i in rt.json()["items"]]
        assert len(ids) == 3
        rb = requests.post(f"{BASE_URL}/api/transactions/bulk", headers=fresh_user["h"],
                           json={"ids": ids, "action": "delete"}, timeout=15)
        assert rb.status_code == 200
        assert rb.json()["deleted"] == 3

    def test_bulk_label(self, fresh_user):
        csv = "Date,Desc,Amount\n2025-03-10,BULKLBL_X,-1.0\n2025-03-11,BULKLBL_Y,-2.0\n"
        requests.post(f"{BASE_URL}/api/csv/import",
                      headers={"Authorization": fresh_user["h"]["Authorization"]},
                      files={"file": ("bl.csv", csv, "text/csv")},
                      data={"date_col": "Date", "description_col": "Desc", "amount_col": "Amount"},
                      timeout=15)
        rt = requests.get(f"{BASE_URL}/api/transactions?search=BULKLBL", headers=fresh_user["h"], timeout=10)
        ids = [i["id"] for i in rt.json()["items"]]
        assert len(ids) == 2
        rb = requests.post(f"{BASE_URL}/api/transactions/bulk", headers=fresh_user["h"],
                           json={"ids": ids, "action": "label", "label": "Shopping"}, timeout=15)
        assert rb.status_code == 200, rb.text
        j = rb.json()
        assert j["label"] == "Shopping"
        assert j["bucket"] == "discretionary"
        # Verify on a txn
        rt2 = requests.get(f"{BASE_URL}/api/transactions?search=BULKLBL", headers=fresh_user["h"], timeout=10)
        for it in rt2.json()["items"]:
            assert it["label"] == "Shopping"
            assert it["category"] == "discretionary"
        # Now clear via __CLEAR__
        rb2 = requests.post(f"{BASE_URL}/api/transactions/bulk", headers=fresh_user["h"],
                            json={"ids": ids, "action": "label", "label": "__CLEAR__"}, timeout=15)
        assert rb2.status_code == 200
        assert rb2.json()["label"] is None

    def test_patch_label_syncs_bucket(self, fresh_user):
        csv = "Date,Desc,Amount\n2025-03-20,PATCHLBL_M,-7.0\n"
        requests.post(f"{BASE_URL}/api/csv/import",
                      headers={"Authorization": fresh_user["h"]["Authorization"]},
                      files={"file": ("p.csv", csv, "text/csv")},
                      data={"date_col": "Date", "description_col": "Desc", "amount_col": "Amount"},
                      timeout=15)
        rt = requests.get(f"{BASE_URL}/api/transactions?search=PATCHLBL_M", headers=fresh_user["h"], timeout=10)
        tid = rt.json()["items"][0]["id"]
        r = requests.patch(f"{BASE_URL}/api/transactions/{tid}", headers=fresh_user["h"],
                           json={"label": "Salary"}, timeout=10)
        assert r.status_code == 200, r.text
        assert r.json()["label"] == "Salary"
        assert r.json()["category"] == "revenue"
        # Unknown label
        r2 = requests.patch(f"{BASE_URL}/api/transactions/{tid}", headers=fresh_user["h"],
                            json={"label": "NoSuchLbl"}, timeout=10)
        assert r2.status_code == 400


# ============ RULES with LABEL ============
class TestRulesLabel:
    def test_rule_with_label_field(self, fresh_user):
        # Create rule referencing a built-in label
        r = requests.post(f"{BASE_URL}/api/rules", headers=fresh_user["h"],
                          json={"pattern": "ZZRULEMERCH", "label": "Groceries"}, timeout=10)
        assert r.status_code in (200, 201), r.text
        body = r.json()
        # Some implementations return rule object; ensure label persisted
        rl = requests.get(f"{BASE_URL}/api/rules", headers=fresh_user["h"], timeout=10)
        rules = rl.json() if isinstance(rl.json(), list) else rl.json().get("items", [])
        assert any(rr.get("label") == "Groceries" and rr.get("pattern") == "ZZRULEMERCH" for rr in rules)
        # Import txn that matches → should be labeled Groceries via user_rule
        csv = "Date,Desc,Amount\n2025-04-01,ZZRULEMERCH SHOP,-5.0\n"
        ri = requests.post(f"{BASE_URL}/api/csv/import",
                           headers={"Authorization": fresh_user["h"]["Authorization"]},
                           files={"file": ("rl.csv", csv, "text/csv")},
                           data={"date_col": "Date", "description_col": "Desc", "amount_col": "Amount"},
                           timeout=20)
        assert ri.status_code == 200
        assert ri.json()["categorization"]["user_rule"] >= 1
        rt = requests.get(f"{BASE_URL}/api/transactions?search=ZZRULEMERCH", headers=fresh_user["h"], timeout=10)
        assert rt.json()["items"][0]["label"] == "Groceries"


# ============ EXTENSION FLOW (demo user - Pro) ============
class TestExtensionFlow:
    def test_create_share_and_request_extension(self, demo_h, demo_token):
        # Create a new test share
        r = requests.post(f"{BASE_URL}/api/shares", headers=demo_h,
                          json={"recipient_name": "TEST_Accountant_v6", "duration_days": 7}, timeout=15)
        if r.status_code in (402, 403):
            pytest.skip("Pro gating prevents share creation - skipping extension flow")
        assert r.status_code in (200, 201), r.text
        share = r.json()
        share_id = share["id"]
        token = share["token"]
        # Public load (info endpoint)
        rp = requests.get(f"{BASE_URL}/api/share/{token}/info", timeout=10)
        assert rp.status_code == 200
        # Submit extension request (public, no auth)
        re_ = requests.post(f"{BASE_URL}/api/share/{token}/extension",
                            json={"name": "Acct V6", "email": "acct_v6@example.com",
                                  "requested_days": 14, "justification": "Need more time to finish review"},
                            timeout=15)
        assert re_.status_code in (200, 201), re_.text
        ext = re_.json()
        ext_id = ext.get("id") or ext.get("extension_id")
        assert ext_id
        # List pending
        rl = requests.get(f"{BASE_URL}/api/shares/{share_id}/extensions", headers=demo_h, timeout=10)
        assert rl.status_code == 200, rl.text
        exts = rl.json() if isinstance(rl.json(), list) else rl.json().get("items", [])
        assert any(e.get("id") == ext_id for e in exts)
        # Approve
        ra = requests.post(f"{BASE_URL}/api/shares/{share_id}/extensions/{ext_id}/approve",
                            headers=demo_h, timeout=15)
        assert ra.status_code == 200, ra.text
        # Verify status
        rl2 = requests.get(f"{BASE_URL}/api/shares/{share_id}/extensions", headers=demo_h, timeout=10)
        exts2 = rl2.json() if isinstance(rl2.json(), list) else rl2.json().get("items", [])
        approved = [e for e in exts2 if e.get("id") == ext_id]
        if approved:
            assert approved[0].get("status") == "approved"
        # Cleanup share
        requests.delete(f"{BASE_URL}/api/shares/{share_id}", headers=demo_h, timeout=10)

    def test_extension_validation(self, demo_h):
        # Need a share token first
        r = requests.post(f"{BASE_URL}/api/shares", headers=demo_h,
                          json={"recipient_name": "TEST_v6_val", "duration_days": 7}, timeout=15)
        if r.status_code in (402, 403):
            pytest.skip("Pro gating")
        token = r.json()["token"]
        sid = r.json()["id"]
        # Justification too short
        rj = requests.post(f"{BASE_URL}/api/share/{token}/extension",
                           json={"name": "x", "email": "x@y.com", "requested_days": 7, "justification": "a"},
                           timeout=10)
        assert rj.status_code in (400, 422)
        requests.delete(f"{BASE_URL}/api/shares/{sid}", headers=demo_h, timeout=10)
