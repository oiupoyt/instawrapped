#!/usr/bin/env python3
"""Writes the synthetic export used by the tests into ./synthetic_export.

Every person, message and account here is made up. Strings are written the
way Meta writes them: UTF-8 bytes escaped as latin-1 code points, so the
mojibake repair is exercised. Times are Asia/Kolkata (UTC+05:30); the
expected numbers in tests/fixture.rs are worked out from this file.
"""

import json
import shutil
from datetime import datetime, timedelta, timezone
from pathlib import Path

IST = timezone(timedelta(hours=5, minutes=30))
OUT = Path(__file__).parent / "synthetic_export"
ME = "Kat Ö"


def ms(stamp):
    return int(datetime.strptime(stamp, "%Y-%m-%d %H:%M").replace(tzinfo=IST).timestamp() * 1000)


def sec(stamp):
    return ms(stamp) // 1000


def meta(value):
    """Re-encode strings the way the export does."""
    if isinstance(value, str):
        return value.encode("utf-8").decode("latin-1")
    if isinstance(value, list):
        return [meta(v) for v in value]
    if isinstance(value, dict):
        return {k: meta(v) for k, v in value.items()}
    return value


def write(rel, data):
    path = OUT / rel
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(meta(data), indent=1, ensure_ascii=True))


def msg(sender, stamp, content=None, **extra):
    m = {"sender_name": sender, "timestamp_ms": ms(stamp), "is_geoblocked_for_viewer": False}
    if content is not None:
        m["content"] = content
    m.update(extra)
    return m


def reel(sender, stamp):
    return msg(sender, stamp, f"{sender} sent an attachment.",
               share={"link": "https://www.instagram.com/reel/AbC123/", "original_content_owner": "chef"})


def thread(title, people, messages, path):
    # Meta lists messages newest first.
    return {"participants": [{"name": p} for p in people], "messages": sorted(messages, key=lambda m: -m["timestamp_ms"]),
            "title": title, "is_still_participant": True, "thread_path": path, "magic_words": []}


def main():
    shutil.rmtree(OUT, ignore_errors=True)
    msgs = "your_instagram_activity/messages"

    write(f"{msgs}/inbox/alice_1001/message_1.json", thread("Alice 🌸", ["Alice 🌸", ME], [
        msg(ME, "2024-12-31 23:50", "almost midnight"),
        msg(ME, "2025-01-01 00:10", "happy new year 🎉🎉"),
        msg("Alice 🌸", "2025-01-01 00:12", "hahaha same 😂", reactions=[{"reaction": "❤️", "actor": ME}]),
        reel("Alice 🌸", "2025-01-02 10:00"),
        msg(ME, "2025-01-02 10:05", "lol that reel 😂", reactions=[{"reaction": "😂", "actor": "Alice 🌸"}]),
        msg(ME, "2025-01-03 21:00", "taco night?"),
        msg(ME, "2025-01-03 21:30", "taco night pls"),
        msg("Alice 🌸", "2025-01-03 21:31", "yes taco"),
        reel("Alice 🌸", "2025-01-04 09:00"),
        msg(ME, "2025-01-04 09:02", photos=[{"uri": "photos/1.jpg", "creation_timestamp": sec("2025-01-04 09:02")}]),
    ], "inbox/alice_1001"))

    write(f"{msgs}/message_requests/bob_2002/message_1.json", thread("Bob", ["Bob", ME], [
        msg("Bob", "2025-03-10 14:00", "Bob sent an attachment.", share={"link": "https://www.instagram.com/p/XyZ/"}),
        msg(ME, "2025-03-10 14:10", "nice post café"),
        msg(ME, "2025-03-11 14:00", "नमस्ते bob"),
        msg(ME, "2025-12-31 23:59", "bye 2025 ✨"),
    ], "message_requests/bob_2002"))

    squad = ["Carol", "Alice 🌸", ME]
    write(f"{msgs}/inbox/squad_3003/message_1.json", thread("Squad", squad, [
        msg("Carol", "2025-06-01 02:00", "anyone up"),
        msg(ME, "2025-06-01 02:01", "me taco"),
        reel("Alice 🌸", "2025-06-01 02:02"),
        msg(ME, "2025-06-01 02:03", "Reacted 😂 to your message "),
    ], "inbox/squad_3003"))
    write(f"{msgs}/inbox/squad_3003/message_2.json", thread("Squad", squad, [
        reel("Carol", "2025-06-02 12:00"),
        msg(ME, "2025-06-02 12:05", audio_files=[{"uri": "audio/1.mp4", "creation_timestamp": sec("2025-06-02 12:05")}]),
    ], "inbox/squad_3003"))

    act = "your_instagram_activity"
    write(f"{act}/likes/liked_posts.json", {"likes_media_likes": [
        {"title": acct, "string_list_data": [{"href": "https://www.instagram.com/p/1/", "value": "👍", "timestamp": sec(t)}]}
        for acct, t in [("natgeo", "2025-02-01 08:00"), ("natgeo", "2025-02-01 08:05"),
                        ("nasa", "2025-07-04 20:00"), ("natgeo", "2024-11-11 11:00")]
    ]})
    (OUT / f"{act}/likes/liked_comments.json").write_text('{"likes_comment_likes": [')  # truncated on purpose
    write(f"{act}/comments/post_comments_1.json", [
        {"string_map_data": {"Comment": {"value": "so good 🔥"}, "Media Owner": {"value": "natgeo"},
                             "Time": {"timestamp": sec("2025-02-01 08:06")}}},
    ])
    write(f"{act}/saved/saved_posts.json", {"saved_saved_media": [
        {"title": "chef", "string_map_data": {"Saved on": {"href": "https://www.instagram.com/p/2/", "timestamp": sec("2025-07-04 20:10")}}},
    ]})
    write(f"{act}/media/stories.json", {"ig_stories": [
        {"uri": "media/stories/1.jpg", "creation_timestamp": sec("2025-07-04 21:00"), "title": ""},
    ]})
    write(f"{act}/media/posts_1.json", [
        {"media": [{"uri": "media/posts/1.jpg", "creation_timestamp": sec("2025-08-15 18:00"), "title": "beach 🌊"}]},
    ])

    rel = "connections/followers_and_following"
    write(f"{rel}/following.json", {"relationships_following": [
        {"title": acct, "string_list_data": [{"href": f"https://www.instagram.com/_u/{acct}", "timestamp": sec(t)}]}
        for acct, t in [("natgeo", "2025-01-15 12:00"), ("nasa", "2025-02-20 12:00"), ("chef", "2023-05-05 12:00")]
    ]})
    write(f"{rel}/followers_1.json", [
        {"title": "", "media_list_data": [], "string_list_data": [{"href": f"https://www.instagram.com/{u}", "value": u, "timestamp": sec(t)}]}
        for u, t in [("carol", "2025-01-20 12:00"), ("bob", "2025-03-05 12:00")]
    ])

    write(f"{act}/media/profile_photos.json", {"ig_profile_picture": [
        {"uri": "media/other/1_old.jpg", "creation_timestamp": sec("2023-01-01 10:00"), "title": ""},
        {"uri": "media/other/2_now.jpg", "creation_timestamp": sec("2025-03-01 10:00"), "title": ""},
    ]})

    write("personal_information/personal_information/personal_information.json", {"profile_user": [
        {"string_map_data": {"Username": {"value": "kat.test"}, "Name": {"value": ME}}},
    ]})
    write("security_and_login_information/login_and_profile_creation/login_activity.json", {"account_history_login_history": [
        {"title": "2025-05-05T10:00:00+00:00", "string_map_data": {"Time": {"timestamp": sec("2025-05-05 15:30")}}},
    ]})
    (OUT / "media/posts/202508").mkdir(parents=True, exist_ok=True)
    (OUT / "media/posts/202508/1.jpg").write_bytes(b"not a real jpeg")


if __name__ == "__main__":
    main()
