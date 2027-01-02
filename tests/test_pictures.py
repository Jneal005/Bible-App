"""Profile pictures: only friends see one, what is stored is clean, and what a report does."""
import base64
import io

import pytest
from PIL import Image

from app import db, main, pictures
from test_api import ADMIN, auth, board, client, device  # noqa: F401
from test_friends import three  # noqa: F401


def photo(colour="red", size=(480, 480), kind="JPEG", **kw):
    out = io.BytesIO()
    Image.new("RGB", size, colour).save(out, kind, **kw)
    return base64.b64encode(out.getvalue()).decode()


def put(me, want=200, picture=None):
    main._hits.clear()
    r = me.d.post("/api/account/picture", json={"picture": picture or photo()})
    assert r.status_code == want, r.text
    return r.json().get("picture")


def seen(me, other, want=200):
    r = me.d.get(f"/api/friends/people/{other.pid}/picture")
    assert r.status_code == want
    return r.content


def reported():
    return client.get("/api/friends/admin/reports", headers=ADMIN).json()["pictures"]


def test_only_friends_see_a_picture(three):
    ruth, naomi, boaz = three
    assert ruth.d.get("/api/account").json()["user"]["picture"] == "" and naomi.page()["friends"][0]["pic"] == ""
    pic = put(ruth)
    assert ruth.d.get("/api/account").json()["user"]["picture"] == pic == naomi.page()["friends"][0]["pic"]
    assert seen(naomi, ruth) == ruth.d.get("/api/account/picture").content
    seen(boaz, ruth, 404), seen(ruth, naomi, 404)                           # a stranger; a friend without one
    assert device().get(f"/api/friends/people/{ruth.pid}/picture").status_code == 401
    boaz.post("add", code=ruth.code)
    seen(boaz, ruth, 404), seen(ruth, boaz, 404)                            # asking isn't enough
    ruth.post(f"people/{naomi.pid}/block")
    seen(naomi, ruth, 404)


def test_a_new_picture_replaces_the_old_and_can_be_removed(three):
    ruth, naomi, _ = three
    first = put(ruth)
    assert put(ruth, picture=photo("blue")) != first
    assert Image.open(io.BytesIO(seen(naomi, ruth))).getpixel((9, 9))[2] > 200
    assert ruth.d.delete("/api/account/picture").status_code == 200
    seen(naomi, ruth, 404)
    assert naomi.page()["friends"][0]["pic"] == "" and ruth.d.get("/api/account/picture").status_code == 404


def test_what_is_stored_is_small_and_has_no_hidden_notes(three):
    ruth, naomi, _ = three
    exif = Image.Exif()
    exif[271] = "SecretCamera"
    exif.get_ifd(0x8825)[1] = "N"
    put(ruth, picture=photo(size=(900, 500), exif=exif, comment=b"SecretPlace"))
    raw = seen(naomi, ruth)
    got = Image.open(io.BytesIO(raw))
    assert got.format == "JPEG" and got.size == (pictures.SIDE, pictures.SIDE) and not got.getexif() and b"Secret" not in raw
    put(ruth, picture=photo(kind="PNG"))


@pytest.mark.parametrize("bad", ["not base64!", base64.b64encode(b"<svg onload=alert(1)>").decode(), photo()[:200], photo(size=(2100, 10)), photo(kind="GIF")])
def test_things_that_are_not_a_picture_are_refused(three, bad):
    put(three[0], 422, bad)
    assert db.run("SELECT * FROM profile_pictures") == []


def test_a_report_shows_the_owner_the_picture(three, monkeypatch):
    ruth, naomi, boaz = three
    told = []
    monkeypatch.setattr("app.push.tell_owner", lambda site: told.append(site))
    put(ruth)
    boaz.post(f"people/{ruth.pid}/picture/report", 404)
    for _ in range(2):
        naomi.post(f"people/{ruth.pid}/picture/report")
    assert len(told) == 1
    (r,) = reported()
    assert (r["author"], r["reporter"], r["there"]) == ("Ruth", "Naomi", True) and base64.b64decode(r["data"]) == seen(naomi, ruth)
    assert client.delete(f"/api/friends/admin/pictures/{r['id']}?picture=true").status_code == 401
    client.post(f"/api/friends/admin/people/{r['pid']}/pause", headers=ADMIN)
    assert client.delete(f"/api/friends/admin/pictures/{r['id']}?picture=true", headers=ADMIN).status_code == 200
    seen(naomi, ruth, 404), put(ruth, 403)
    assert reported() == []


def test_taking_down_a_reported_picture_leaves_a_newer_one(three):
    ruth, naomi, _ = three
    put(ruth)
    naomi.post(f"people/{ruth.pid}/picture/report")
    put(ruth)
    (r,) = reported()
    assert r["there"] is False
    client.delete(f"/api/friends/admin/pictures/{r['id']}?picture=true", headers=ADMIN)
    seen(naomi, ruth)


def test_deleting_an_account_deletes_its_picture_and_reports(three):
    ruth, naomi, _ = three
    put(ruth)
    naomi.post(f"people/{ruth.pid}/picture/report")
    ruth.d.delete("/api/account")
    assert db.run("SELECT * FROM profile_pictures") == [] == db.run("SELECT * FROM picture_reports")
