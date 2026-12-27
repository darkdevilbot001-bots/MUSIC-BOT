# Music-only Discord bot

This is a standalone slash-command bot using the existing D4C music player from `cdmontop430-eng/wisp`. It has no dashboard, webpage, message-content intent, or non-music bot features.

## Slash commands

- `/play query` — search for a song or provide a YouTube/SoundCloud URL; autocomplete offers search results
- `/join` — join your current voice channel
- `/pause`, `/resume`, `/skip`, `/stop` — control playback
- `/queue` — show the current song and upcoming tracks
- `/loop enabled` and `/volume level` — adjust playback
- `/autoplay mood` — start continuous music for a mood or search phrase
- `/leave` — disconnect and clear the queue

The player uses the existing `play-dl` and `yt-dlp` playback/fallback logic. Playback availability can vary by provider and hosting network; check the worker logs if a source is unavailable.

## Discord setup

1. Create a bot in the [Discord Developer Portal](https://discord.com/developers/applications).
2. Invite it with the `bot` and `applications.commands` scopes and **View Channel**, **Connect**, and **Speak** permissions.
3. No privileged Gateway intents are needed.

## Render setup

Use a **Background Worker**. This bot connects to Discord's Gateway and does not need a website or `PORT`.

1. Connect this repository's `main` branch in Render.
2. Set **Build Command** to `npm ci` and **Start Command** to `npm start`.
3. Add `DISCORD_TOKEN` in the Render Environment settings.
4. Deploy and check the worker logs for `slash commands registered`.

`YOUTUBE_COOKIES` and `YTDLP_PATH` are optional. Only configure cookies you are authorized to use, as a private Render environment variable or secret file; never commit cookies or tokens. The player downloads a Linux `yt-dlp` binary at runtime if one is not already present. Queue state resets when Render restarts the worker.

For local development, copy `.env.example` to `.env`, set `DISCORD_TOKEN`, then run `npm ci` and `npm start`.
