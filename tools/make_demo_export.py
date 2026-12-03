#!/usr/bin/env python3
"""Generate a large fake Instagram export zip for demos and UI testing.

    python3 tools/make_demo_export.py exports/demo-export.zip [year]

Every name, message and account is invented. Output is seeded, so the same
command always produces the same zip. Strings are written with Meta's
latin-1 escaping so the decoder is exercised.
"""

import io
import json
import random
import sys
import zipfile
from datetime import datetime, timedelta, timezone

IST = timezone(timedelta(hours=5, minutes=30))
ME = "Riya Kapoor"
FRIENDS = ["Aarav 🌙", "Zoë Martin", "Kabir", "Meera S", "Dev Patel", "Léa", "Sam 🛹", "Ishaan"]
GROUPS = [("college gang 🎓", FRIENDS[:5]), ("flatmates", [FRIENDS[1], FRIENDS[6]])]
LINES = [
    "lol", "hahaha no way", "omg 😂", "wait what", "coming in 10", "did you see this", "send pics",
    "taco night?", "i'm so tired", "good morning ☀️", "sleep now", "call me", "bruh 💀", "same",
    "this reel is literally us", "happy birthday!! 🎉🎉", "where are you", "ok see you there",
    "running late sorry", "chai?", "that exam was brutal", "weekend plans?", "❤️", "nooo 😭",
    "brb", "kal milte hain", "kya scene hai", "movie tonight?", "i miss goa 🌊", "nailed it 🔥",
]
ACCOUNTS = ["natgeo", "nasa", "chef.mira", "streetfoodindia", "memes.daily", "f1", "booktok.club", "lofi.beats"]
REACTIONS = ["❤️", "😂", "😮", "😢", "🔥", "👍"]


def meta(v):
    if isinstance(v, str):
        return v.encode("utf-8").decode("latin-1")
    if isinstance(v, list):
        return [meta(x) for x in v]
    if isinstance(v, dict):
        return {k: meta(x) for k, x in v.items()}
    return v


def hour_weight(h):
    # Quiet mornings, busy evenings, a late-night tail.
    return [3, 2, 1, .5, .3, .2, .4, 1, 2, 2, 2, 3, 3, 3, 3, 3, 4, 5, 6, 7, 8, 9, 8, 6][h]


def random_time(rng, year):
    day = datetime(year, 1, 1, tzinfo=IST) + timedelta(days=rng.randrange(365))
    hour = rng.choices(range(24), weights=[hour_weight(h) for h in range(24)])[0]
    return day + timedelta(hours=hour, minutes=rng.randrange(60), seconds=rng.randrange(60))


def conversation(rng, start, people, n):
    t = start
    out = []
    for _ in range(n):
        sender = rng.choice(people)
        t += timedelta(seconds=rng.choice([5, 20, 45, 90, 300, 900, 3600]))
        m = {"sender_name": sender, "timestamp_ms": int(t.timestamp() * 1000), "is_geoblocked_for_viewer": False}
        roll = rng.random()
        if roll < 0.12:
            m["content"] = f"{sender} sent an attachment."
            m["share"] = {"link": f"https://www.instagram.com/reel/{rng.randrange(10**9)}/",
                          "original_content_owner": rng.choice(ACCOUNTS)}
        elif roll < 0.15:
            m["photos"] = [{"uri": "photos/x.jpg", "creation_timestamp": int(t.timestamp())}]
        elif roll < 0.16:
            m["audio_files"] = [{"uri": "audio/x.mp4", "creation_timestamp": int(t.timestamp())}]
        else:
            m["content"] = rng.choice(LINES)
        if rng.random() < 0.08:
            actor = rng.choice([p for p in people if p != sender] or people)
            m["reactions"] = [{"reaction": rng.choice(REACTIONS), "actor": actor}]
        out.append(m)
    return out


def main():
    path = sys.argv[1] if len(sys.argv) > 1 else "exports/demo-export.zip"
    year = int(sys.argv[2]) if len(sys.argv) > 2 else 2025
    rng = random.Random(42)
    files = {}

    weights = [40, 25, 18, 12, 8, 5, 3, 2]
    for i, friend in enumerate(FRIENDS):
        msgs = []
        for _ in range(weights[i] * 4):
            msgs += conversation(rng, random_time(rng, year), [ME, friend], rng.randrange(2, 14))
        # A two-week streak with the top friend.
        if i == 0:
            base = datetime(year, 3, 1, 21, tzinfo=IST)
            for d in range(19):
                msgs += conversation(rng, base + timedelta(days=d), [ME, friend], 4)
        msgs.sort(key=lambda m: -m["timestamp_ms"])
        slug = f"friend{i}_{1000 + i}"
        for part, chunk in enumerate([msgs[j:j + 1500] for j in range(0, len(msgs), 1500)] or [[]], 1):
            files[f"your_instagram_activity/messages/inbox/{slug}/message_{part}.json"] = {
                "participants": [{"name": friend}, {"name": ME}], "messages": chunk, "title": friend,
                "is_still_participant": True, "thread_path": f"inbox/{slug}", "magic_words": []}

    for g, (title, members) in enumerate(GROUPS):
        people = members + [ME]
        msgs = []
        for _ in range(60):
            msgs += conversation(rng, random_time(rng, year), people, rng.randrange(3, 20))
        msgs.sort(key=lambda m: -m["timestamp_ms"])
        files[f"your_instagram_activity/messages/inbox/group{g}_{2000 + g}/message_1.json"] = {
            "participants": [{"name": p} for p in people], "messages": msgs, "title": title,
            "is_still_participant": True, "thread_path": f"inbox/group{g}_{2000 + g}", "magic_words": []}

    def ts(t):
        return int(t.timestamp())

    files["your_instagram_activity/likes/liked_posts.json"] = {"likes_media_likes": [
        {"title": rng.choices(ACCOUNTS, weights=[9, 7, 6, 5, 4, 3, 2, 1])[0],
         "string_list_data": [{"href": "https://www.instagram.com/p/x/", "value": "👍", "timestamp": ts(random_time(rng, year))}]}
        for _ in range(2400)]}
    files["your_instagram_activity/comments/post_comments_1.json"] = [
        {"string_map_data": {"Comment": {"value": rng.choice(LINES)}, "Media Owner": {"value": rng.choice(ACCOUNTS)},
                             "Time": {"timestamp": ts(random_time(rng, year))}}} for _ in range(140)]
    files["your_instagram_activity/saved/saved_posts.json"] = {"saved_saved_media": [
        {"title": rng.choice(ACCOUNTS), "string_map_data": {"Saved on": {"href": "https://www.instagram.com/p/y/",
                                                                         "timestamp": ts(random_time(rng, year))}}}
        for _ in range(310)]}
    files["your_instagram_activity/media/stories.json"] = {"ig_stories": [
        {"uri": "media/stories/s.jpg", "creation_timestamp": ts(random_time(rng, year)), "title": ""} for _ in range(85)]}
    files["your_instagram_activity/media/posts_1.json"] = [
        {"media": [{"uri": "media/posts/p.jpg", "creation_timestamp": ts(random_time(rng, year)), "title": "✨"}]}
        for _ in range(14)]
    files["your_instagram_activity/story_interactions/story_likes.json"] = {"story_activities_story_likes": [
        {"title": rng.choice(FRIENDS), "string_list_data": [{"timestamp": ts(random_time(rng, year))}]} for _ in range(400)]}
    files["connections/followers_and_following/following.json"] = {"relationships_following": [
        {"title": f"acct{i}", "string_list_data": [{"href": "https://www.instagram.com/_u/x", "timestamp": ts(random_time(rng, year))}]}
        for i in range(64)]}
    files["connections/followers_and_following/followers_1.json"] = [
        {"title": "", "string_list_data": [{"href": "https://www.instagram.com/y", "value": f"fan{i}", "timestamp": ts(random_time(rng, year))}]}
        for i in range(92)]
    files["personal_information/personal_information/personal_information.json"] = {"profile_user": [
        {"string_map_data": {"Username": {"value": "riya.k"}, "Name": {"value": ME}}}]}

    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as z:
        for name, data in sorted(files.items()):
            z.writestr(name, json.dumps(meta(data), ensure_ascii=True))
        z.writestr("media/posts/202501/p.jpg", b"\xff\xd8 not a real jpeg" * 1000)
    with open(path, "wb") as f:
        f.write(buf.getvalue())
    print(f"wrote {path} ({len(buf.getvalue()) // 1024} KB, {len(files)} json files)")


if __name__ == "__main__":
    main()
