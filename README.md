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

Text searches and autocomplete use `yt-dlp` for YouTube results, then fall back to SoundCloud if YouTube search fails. Playback uses the existing `play-dl` and `yt-dlp` fallback logic. Availability can vary by provider and hosting network; check the Render logs if a source is unavailable.

## Discord setup

1. Create a bot in the [Discord Developer Portal](https://discord.com/developers/applications).
2. Invite it with the `bot` and `applications.commands` scopes and **View Channel**, **Connect**, and **Speak** permissions.
3. No privileged Gateway intents are needed.

## Render setup

The recommended Render service is a **Background Worker**, which does not need an exposed port. If you are using a **Web Service**, the bot binds to `0.0.0.0:$PORT` (default `10000`) and exposes only a `/healthz` JSON endpoint for Render's port check; it has no webpage or dashboard.

1. Connect this repository's `main` branch in Render.
2. Set **Build Command** to `npm ci` and **Start Command** to `npm start`.
3. Add `DISCORD_TOKEN` in the Render Environment settings. For a Web Service, also set `PORT=10000` (or use Render's assigned port).
4. Optionally set the Web Service health check path to `/healthz`.
5. Deploy and check the logs for `slash commands registered`.

`YOUTUBE_COOKIES` and `YTDLP_PATH` are optional. To provide cookies as a Render Secret File, name it `cookies.txt`; the bot checks `/etc/secrets/cookies.txt` and the service root, then copies the file to writable runtime storage because yt-dlp updates its cookie file. Only use cookies you are authorized to use; never commit them or paste them into chat. The player downloads a Linux `yt-dlp` binary at runtime if one is not already present. Queue state resets when Render restarts the worker.

For local development, copy `.env.example` to `.env`, set `DISCORD_TOKEN`, then run `npm ci` and `npm start`.
