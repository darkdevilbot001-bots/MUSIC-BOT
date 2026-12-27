# YouTube Discord Music Bot

A music-only Discord bot based on the YouTube playback implementation in `D4c`. It supports YouTube links and song-title searches, with yt-dlp, Cobalt, Piped, and play-dl stream resolution fallbacks. When YouTube cannot resolve a track, it can fall back to Jamendo's Creative Commons catalog. SoundCloud and unrelated bot features are not included.

## Requirements

- Node.js 20 or newer
- A Discord application and bot
- YouTube cookies when YouTube restricts requests from the hosting provider

## Run locally

1. Create a bot in the Discord Developer Portal and invite it with the `bot` and `applications.commands` scopes.
2. Grant the bot View Channel, Send Messages, Connect, and Speak permissions.
3. Copy `.env.example` to `.env` and set `DISCORD_TOKEN` and `DISCORD_CLIENT_ID`.
4. Run `npm install`, then `npm start`.

Slash commands are synced to the bot's current servers on startup. If it is not in a server yet, commands are registered globally and may take time to appear. `npm run deploy` can also be used to register them.

## Render environment

Set these environment variables in the Render service:

| Variable | Required | Purpose |
| --- | --- | --- |
| `DISCORD_TOKEN` | Yes | Bot token |
| `DISCORD_CLIENT_ID` | Yes | Discord application ID |
| `DISCORD_GUILD_ID` | No | Guild ID for `npm run deploy` test deployments |
| `YOUTUBE_COOKIES_B64` | Recommended | Base64-encoded, current Netscape cookie export |
| `YOUTUBE_COOKIES_FILE` | No | Path to a mounted Netscape cookie file |
| `JAMENDO_CLIENT_ID` | No | Enables Jamendo's public Creative Commons music fallback |
| `AUTOPLAY` | No | Set to `true` to continue with related YouTube tracks |
| `YTDLP_PATH` | No | Override the yt-dlp executable path |

The cookie export must use tab-separated Netscape rows with seven fields and at least one unexpired cookie. To create the base64 value in PowerShell:

```powershell
[Convert]::ToBase64String([IO.File]::ReadAllBytes("cookies.txt"))
```

Do not paste cookies or bot tokens into source files, logs, or chat. Keep `.env` and cookie files private. Rotate credentials that have been exposed.

Create a Jamendo API client ID at [the Jamendo developer portal](https://devportal.jamendo.com/) and set `JAMENDO_CLIENT_ID` in Render to enable the no-cookie fallback. Jamendo has a different, mostly independent catalog; only tracks with a Creative Commons license and an available stream are used.

## Commands

- `/play query:<YouTube URL or song name>`
- `/join`, `/leave`
- `/pause`, `/resume`, `/skip`, `/stop`
- `/volume`, `/loop`, `/queue`, `/nowplaying`
- `/shuffle`, `/autoplay`

YouTube may block extraction because of authentication, region restrictions, provider changes, or unavailable content. Jamendo fallback depends on its API and catalog availability. Use only content you are authorized to access.
