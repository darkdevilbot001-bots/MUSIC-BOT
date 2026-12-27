# Music-only Discord bot

A Discord bot controlled entirely with slash commands. It plays direct HTTPS audio streams from hosts you own or are authorized to use. It does not search, download, or extract tracks from YouTube or SoundCloud, and it has no website or dashboard.

## Commands

- `/play url` — play a direct audio URL on an allowed host
- `/join` — join your current voice channel
- `/pause` and `/resume` — control playback
- `/skip` and `/stop` — skip or stop playback
- `/queue` and `/remove position` — inspect and edit the queue
- `/loop enabled` and `/volume level` — adjust playback
- `/leave` — disconnect and clear the queue

The URL must return an audio stream with an `audio/*` `Content-Type`. Only hosts listed in `AUDIO_ALLOWED_HOSTS` are accepted. Use only content you own or are licensed to stream.

## Discord setup

1. Create an application and bot in the [Discord Developer Portal](https://discord.com/developers/applications).
2. Copy the bot token and keep it private.
3. Invite the bot with the `bot` and `applications.commands` scopes. Give it **View Channel**, **Connect**, and **Speak** permissions in the server.
4. No privileged Gateway intents are required.

For local development, copy `.env.example` to `.env`, set `DISCORD_TOKEN`, and replace `AUDIO_ALLOWED_HOSTS` with the exact hostname(s) serving your authorized audio, comma-separated. Then run:

```sh
npm ci
npm start
```

Slash commands register automatically at startup. Global commands can take a while to appear throughout Discord.

## Deploy on Render

Use a **Background Worker**, not a Web Service or Static Site. This bot connects to Discord's Gateway and does not serve HTTP, need a webpage, or require a `PORT`.

1. Push this repository's `main` branch to GitHub.
2. In Render, choose **New → Background Worker** and connect this repository.
3. Set **Build Command** to `npm ci` and **Start Command** to `npm start`.
4. Add these environment variables in the worker's **Environment** settings:
   - `DISCORD_TOKEN` — the bot token from Discord
   - `AUDIO_ALLOWED_HOSTS` — exact authorized audio hostnames, comma-separated
5. Choose an always-on worker plan, deploy, and check the logs for `slash commands registered`.

Do not put `.env`, bot tokens, or private audio credentials in Git. Render's available worker plans and pricing can change; check the plan shown in your account before deploying.

## Notes

- The queue is in memory and resets when the worker restarts.
- Audio must be directly streamable over HTTPS; redirects and non-audio responses are rejected.
- If playback fails, verify the host allowlist, audio `Content-Type`, URL accessibility, and the bot's voice-channel permissions.
