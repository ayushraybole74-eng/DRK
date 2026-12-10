# DRK MUSIC

A Discord music bot using discord.js v14 and Lavalink v4.

## Features

- Slash commands and playback buttons
- YouTube and YouTube Music search / links
- Queue, playlist enqueue, pause, resume, skip and stop
- Volume control from 1 to 247
- Track / queue repeat and shuffle
- Now-playing embeds and queue display
- Lavalink reconnect support
- Lightweight `/health` endpoint for web-service hosting

## Commands

| Command | Purpose |
| --- | --- |
| `/play query` | Search or play a YouTube / YouTube Music track |
| `/pause`, `/resume` | Playback controls |
| `/skip`, `/stop`, `/leave` | Manage the player |
| `/queue`, `/nowplaying` | View playback |
| `/volume amount` | Set volume from 1 to 247 |
| `/loop mode` | Off, track, or queue repeat |
| `/shuffle` | Shuffle upcoming tracks |
| `/music-help` | Show help |

## Hosting setup

Use a Node.js service pointed at this repository.

- Build command: `npm install`
- Start command: `npm start`
- Node.js: 20.11 or newer (Node 22 recommended)

Add the variables from `.env.example` in the hosting provider's Environment settings. Do not commit a real `.env` file or paste bot tokens into chat.

For a separate Render-hosted Lavalink service, the usual public connection values are:
- `LAVALINK_HOST`: hostname only, without `https://`
- `LAVALINK_PORT`: `443` when connecting through the public HTTPS endpoint
- `LAVALINK_SECURE`: `true`
- `LAVALINK_PASSWORD`: exactly the same password configured as `LAVALINK_SERVER_PASSWORD` on the Lavalink service

If the Lavalink provider gives you a private hostname and port, use those values instead.

## Discord application setup

1. Create the bot in the Discord Developer Portal.
2. Enable the bot and copy its token directly into the host's `DISCORD_TOKEN` secret field.
3. Copy the application ID into `CLIENT_ID`.
4. Invite it with the `bot` and `applications.commands` scopes.
5. Grant View Channels, Send Messages, Embed Links, Connect and Speak permissions.
6. Keep the Guild Voice States gateway intent available to the bot.

Slash commands register automatically after the bot logs in. Global commands can take time to appear. For testing, set `COMMAND_GUILD_ID` to a test server ID; remove it later to register globally.

## Health check

Open `/health` on the bot service. It reports Discord readiness and Lavalink node connectivity.

## Important hosting note

A free host may sleep or restart services. Reconnect handling helps recover from temporary disconnects, but it cannot guarantee uninterrupted 24/7 playback when the hosting provider sleeps or stops the process. Queue state is currently in memory and is lost when the bot process restarts.

## Lavalink node

This bot is configured to use the separate DRK-LAVALINK v4 node with the YouTube plugin. YouTube search is controlled by the plugin on that node. SoundCloud is not used by this bot.
