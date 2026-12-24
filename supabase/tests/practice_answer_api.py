"""Direct HTTP regression against a disposable loopback PostgREST ONLY."""
import base64
import hashlib
import hmac
import json
import os
import time
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen

BASE = "http://127.0.0.1:55433"
ME = "f0511000-0000-4000-8000-000000000001"
OTHER = "f0511000-0000-4000-8000-000000000002"


def jwt(learner, secret):
    def encode(value):
        return base64.urlsafe_b64encode(value).rstrip(b"=")

    header = encode(b'{"alg":"HS256","typ":"JWT"}')
    payload = encode(json.dumps({"role": "authenticated", "sub": learner, "exp": int(time.time()) + 600}).encode())
    message = header + b"." + payload
    return (message + b"." + encode(hmac.new(secret.encode(), message, hashlib.sha256).digest())).decode()


def request(method, path, token=None, body=None, prefer=None):
    headers = {"Content-Type": "application/json"}
    if token:
        headers["Authorization"] = "Bearer " + token
    if prefer:
        headers["Prefer"] = prefer
    req = Request(BASE + path, method=method, headers=headers, data=None if body is None else json.dumps(body).encode())
    try:
        with urlopen(req, timeout=5) as response:
            raw = response.read()
            return response.status, json.loads(raw) if raw else None
    except HTTPError as error:
        raw = error.read()
        return error.code, json.loads(raw) if raw else None


def expect_status(result, expected, code=None):
    status, body = result
    if status not in expected or (code is not None and (not isinstance(body, dict) or body.get("code") != code)):
        raise AssertionError(f"Expected {expected}, {code}; got {status}: {body}")


def run():
    secret = os.environ["PGRST_JWT_SECRET"]
    me, other = jwt(ME, secret), jwt(OTHER, secret)
    # Wait for the isolated API to load its schema; refuse to test another host.
    for _ in range(50):
        try:
            expect_status(request("GET", "/practice_answers", me), {200})
            break
        except (URLError, AssertionError):
            time.sleep(0.2)
    else:
        raise RuntimeError("Local PostgREST did not become available")

    def save(learner, token, exercise_id, answer):
        return request("POST", "/practice_answers?on_conflict=learner_id,exercise_id", token,
                       {"learner_id": learner, "exercise_id": exercise_id, "answer": answer},
                       "resolution=merge-duplicates,return=representation")

    expect_status(save(ME, me, "pair-budget", True), {201, 200})
    expect_status(save(ME, me, "sql-null", 1), {201, 200})
    for exercise_id, answer in [
        ("not-in-catalogue", True), ("pair-budget", 1), ("sql-null", True),
        ("sql-null", "1"), ("sql-null", 1.5), ("sql-null", 4),
    ]:
        expect_status(save(ME, me, exercise_id, answer), {400}, "23514")

    expect_status(request("PATCH", "/practice_answers?exercise_id=eq.pair-budget", me,
                          {"exercise_id": "not-in-catalogue"}), {400}, "23514")
    expect_status(request("PATCH", "/practice_answers?exercise_id=eq.pair-budget", me,
                          {"answer": 0}), {400}, "23514")
    expect_status(request("POST", "/rpc/record_practice_quiz", me,
                          {"p_learner": ME, "p_exercise": "pair-budget", "p_choice": 0, "p_correct": False}),
                  {400}, "23514")
    expect_status(request("POST", "/rpc/record_practice_quiz", me,
                          {"p_learner": ME, "p_exercise": "not-in-catalogue", "p_choice": 0, "p_correct": False}),
                  {400}, "23514")
    expect_status(request("POST", "/rpc/record_practice_quiz", me,
                          {"p_learner": ME, "p_exercise": "sql-null", "p_choice": 3, "p_correct": False}), {200})
    assert request("GET", "/practice_answers?exercise_id=eq.sql-null", me)[1][0]["answer"] == 3
    assert request("GET", "/practice_answers?exercise_id=eq.pair-budget", me)[1][0]["answer"] is True

    expect_status(save(OTHER, me, "sql-null", 2), {403}, "42501")
    assert request("GET", "/practice_answers", other) == (200, [])
    expect_status(save(OTHER, other, "pair-budget", True), {201, 200})
    assert len(request("GET", "/practice_answers", other)[1]) == 1
    expect_status(request("GET", "/practice_answers", None), {401, 403})
    expect_status(request("POST", "/practice_answers", None,
                          {"learner_id": ME, "exercise_id": "sql-null", "answer": 0}), {401, 403})
    expect_status(request("DELETE", "/practice_answers?exercise_id=eq.pair-budget", me), {204})
    assert request("GET", "/practice_answers?exercise_id=eq.pair-budget", me) == (200, [])
    assert request("GET", "/practice_answers?exercise_id=eq.pair-budget", other)[1][0]["answer"] is True
    print("Direct PostgREST checks: valid writes, invalid writes/upserts/RPC, owner isolation, anonymous denial and delete passed")


if __name__ == "__main__":
    run()
