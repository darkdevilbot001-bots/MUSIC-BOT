# Ultra Premium Discord Music Bot — Pterodactyl build 1.7.0

## Setup on Pterodactyl

1. Stop the server. Delete the old `node_modules` folder, `package-lock.json`, `index.js` and `src/`.
2. Upload this ZIP and extract it directly into `/home/container`.
3. **Startup tab: choose a Node.js 22 (or newer) Docker image.** Node 20 will not work.
4. Startup file: `index.js`.
5. Set `DISCORD_TOKEN` and `GUILD_ID` (your server ID). If your panel has no variable fields,
   copy `.env.example` to `.env` and fill it in.
6. Start the server. The panel installs packages, the bot downloads `yt-dlp` on first start,
   and the slash commands register themselves.

If your panel does not run `npm install` automatically, run it once before starting.

**Delete the old `AUDIO_GAIN` variable.** It is no longer used (a value of `0` or empty muted the old bot).

## Deploying on Render

Create a **Web Service** from the `main` branch, leave Root Directory blank, and use:

- Build Command: `npm ci`
- Start Command: `npm start`
- Health Check Path: `/health`

Set `DISCORD_TOKEN` and, preferably, `GUILD_ID` as environment variables in Render. The bot registers
slash commands when it starts; `CLIENT_ID` is only needed if you run `npm run deploy` manually.

Render supplies the `PORT` value. The bot listens on that port and on `0.0.0.0`.
Render's free Web Services can spin down when idle, so they are not reliable for a bot that must stay
connected to Discord voice continuously.

For YouTube cookies, upload a fresh Netscape-format `cookies.txt` under **Environment → Secret Files**,
then set `YTDLP_COOKIES` to `/etc/secrets/cookies.txt`. Use a spare Google account and never commit
or share the cookie file.

## Permissions

Invite with the `bot` and `applications.commands` scopes. The bot needs View Channel,
Send Messages, Embed Links, Connect and Speak. It must not be server-muted.
The host must allow outgoing UDP.

## New in 1.7.0

- **24/7:** join a voice channel, then `/247`. `/leave` turns it off.
- **Server-only look:** `/serveravatar`, `/serverbanner`, `/resetprofile`. The main profile is not changed.
- **Prefix:** `/setprefix ?`, then `?play song`. Turn on **Message Content Intent** (Developer Portal > Bot),
  or use `@YourBot play song`.
- **Autoplay:** on by default. Plays related songs when the queue ends, while someone is listening. `/autoplay` toggles it.
- **Links:** join a voice channel and paste a YouTube, SoundCloud or Spotify song link. Needs Message Content Intent.
  Wrap a link in `< >` to stop it playing, or set `AUTO_LINK=false`.
- **Sound:** loud and clear is always on. No command needed.
- **Speed:** repeat requests are remembered and the next song is downloaded early (`PRELOAD=false` turns that off). The console shows `[timing]` lines.
- **GIFs:** a different one per song. `/addgif` uploads your own, `/cleargifs` restores the built-in ones.
- `/ping` shows the delay.

Settings commands need **Manage Server**. Also give the bot **Attach Files** and **Read Message History**.

**When updating, keep your `.env`, `cookies.txt` and `data/` folder.**
The old `NORMALIZE_LOUDNESS` and `PLAYER_GIF_URL` settings are no longer used.

## "YouTube is blocking this server"

YouTube often blocks hosting-company IP addresses. To fix it:

1. Use a **spare** Google account, not your main one (the account can get restricted).
2. Export its YouTube cookies in Netscape format as `cookies.txt`
   (see https://github.com/yt-dlp/yt-dlp/wiki/FAQ#how-do-i-pass-cookies-to-yt-dlp).
3. Upload `cookies.txt` to `/home/container` and restart.

Never share `cookies.txt` or your bot token.

## Reading the console

| Message | Meaning |
| --- | --- |
| `Node.js 22.12 or newer is required` | Change the Docker image. |
| `Could not download yt-dlp` | The host cannot reach github.com. Upload yt-dlp and set `YTDLP_PATH`. |
| `FFmpeg not found` | Run `npm install` again or set `FFMPEG_PATH`. |
| `[voice] ... (code 4017)` | Voice encryption problem: reinstall packages from this version. |
| `Could not connect to the voice channel` | Permissions, or the host blocks UDP. Set `VOICE_DEBUG=true` for detail. |
| `[stream] yt-dlp exited` | The site refused the song. The same message says why. |

## Commands

Type `/help` for the full list.
