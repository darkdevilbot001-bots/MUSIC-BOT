# Open-Source Discord Direct-Voice Music Player

This build uses Discord.js, `@discordjs/voice`, yt-dlp, and bundled FFmpeg. It has no Lavalink or Jamendo integration.

## Requirements

- Node.js 20 or newer
- Internet access for source resolution
- A Discord application/bot

## Setup

1. Create an application in the Discord Developer Portal.
2. Create a bot and copy its token.
3. Invite it with `bot` and `applications.commands`, plus View Channels, Send Messages, Embed Links, Connect, and Speak.
4. Copy `.env.example` to `.env` and set `DISCORD_TOKEN` and `DISCORD_CLIENT_ID`.
5. Run `npm install`.
6. Run `npm run deploy`.
7. Run `npm start`.

The bot uses a platform-matched yt-dlp binary from `bin/` when available, or downloads it on first YouTube playback (to the system temp directory), and uses `ffmpeg-static`. On Render, set `YOUTUBE_COOKIES_B64` to the base64-encoded Netscape cookie file if YouTube requires authentication. Keep cookies private and rotate them if exposed.

## Commands

- `/play query:<name or URL>`
- `/pause`
- `/resume`
- `/skip`
- `/stop`
- `/queue`
- `/nowplaying`

Set `DISCORD_GUILD_ID` for immediate guild-command testing. Leave it empty for global commands, which can take time to appear.

## Source limitations

This is not a guarantee that every provider or copyrighted track can be played. yt-dlp/provider extraction can fail due to regions, age restrictions, anti-bot measures, provider changes, unavailable tracks, or terms. Direct playback should be used only for content you are authorized to access or distribute.
