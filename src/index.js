require('dotenv').config();

const {
  Client,
  EmbedBuilder,
  Events,
  GatewayIntentBits,
  MessageFlags,
  SlashCommandBuilder,
} = require('discord.js');
const { createHealthServer } = require('./healthServer');
const music = require('./musicPlayer');

const commands = [
  new SlashCommandBuilder()
    .setName('play')
    .setDescription('Play or search for music')
    .addStringOption((option) =>
      option
        .setName('query')
        .setDescription('Song name or YouTube/SoundCloud URL')
        .setRequired(true)
        .setMaxLength(100)
        .setAutocomplete(true),
    ),
  new SlashCommandBuilder().setName('join').setDescription('Join your voice channel'),
  new SlashCommandBuilder().setName('pause').setDescription('Pause playback'),
  new SlashCommandBuilder().setName('resume').setDescription('Resume playback'),
  new SlashCommandBuilder().setName('skip').setDescription('Skip the current track'),
  new SlashCommandBuilder().setName('stop').setDescription('Stop playback and clear the queue'),
  new SlashCommandBuilder().setName('queue').setDescription('Show the current track and queue'),
  new SlashCommandBuilder()
    .setName('loop')
    .setDescription('Turn current-track looping on or off')
    .addBooleanOption((option) =>
      option.setName('enabled').setDescription('Whether to loop the current track').setRequired(true),
    ),
  new SlashCommandBuilder()
    .setName('volume')
    .setDescription('Set playback volume')
    .addIntegerOption((option) =>
      option
        .setName('level')
        .setDescription('Volume from 0 to 200 percent')
        .setRequired(true)
        .setMinValue(0)
        .setMaxValue(200),
    ),
  new SlashCommandBuilder()
    .setName('autoplay')
    .setDescription('Start continuous music for a mood or search phrase')
    .addStringOption((option) =>
      option.setName('mood').setDescription('Mood or search phrase').setRequired(true).setMaxLength(100),
    ),
  new SlashCommandBuilder().setName('leave').setDescription('Leave voice and clear the queue'),
];

function queueEmbed(guildId) {
  const state = music.status(guildId);
  const current = state?.current;
  const upcoming = state?.tracks ?? [];
  const queueLines = upcoming.slice(0, 8).map((track, index) =>
    `**${index + 1}.** [${track.title}](${track.url})`,
  );

  const embed = new EmbedBuilder()
    .setColor(state?.paused ? 0xf59e0b : current ? 0xe11d48 : 0x5865f2)
    .setTitle('Music player')
    .setDescription(
      current
        ? `**${state.paused ? 'Paused' : 'Now playing'}**\n[${current.title}](${current.url})`
        : 'Nothing is playing.',
    )
    .addFields(
      { name: 'Up next', value: queueLines.length ? queueLines.join('\n') : 'The queue is empty.' },
      {
        name: 'Player',
        value: `Volume **${state?.volume ?? 100}%** · Loop **${state?.loop ? 'On' : 'Off'}** · ${upcoming.length} queued`,
      },
    );

  if (current?.thumbnail) embed.setThumbnail(current.thumbnail);
  return embed;
}

async function handleAutocomplete(interaction) {
  const query = interaction.options.getFocused().trim();
  if (!query) {
    await interaction.respond([]);
    return;
  }

  try {
    const results = await music.search(query);
    const choices = (results || []).slice(0, 10).map((track) => {
      const label = `${track.title} (${track.duration || 'Track'})`.slice(0, 100);
      const value = track.url.length <= 100 ? track.url : track.title.slice(0, 100);
      return { name: label, value };
    });
    await interaction.respond(choices);
  } catch (error) {
    console.error('[music] Slash-command autocomplete failed:', error);
    await interaction.respond([]);
  }
}

async function handleCommand(interaction) {
  if (!interaction.guildId) {
    await interaction.reply({
      content: 'Music commands are only available in a server.',
      flags: MessageFlags.Ephemeral,
    });
    return;
  }

  const guildId = interaction.guildId;
  switch (interaction.commandName) {
    case 'play': {
      await interaction.deferReply();
      const result = await music.addTrack(interaction, interaction.options.getString('query', true));
      await interaction.editReply({ content: result, embeds: [queueEmbed(guildId)], allowedMentions: { parse: [] } });
      return;
    }
    case 'join': {
      const result = await music.connect(interaction);
      await interaction.reply({ content: result, flags: MessageFlags.Ephemeral });
      return;
    }
    case 'pause': {
      const paused = music.pause(guildId);
      await interaction.reply({
        content: paused ? 'Playback paused.' : 'Nothing is playing.',
        flags: MessageFlags.Ephemeral,
      });
      return;
    }
    case 'resume': {
      const resumed = music.resume(guildId);
      await interaction.reply({
        content: resumed ? 'Playback resumed.' : 'Nothing is paused.',
        flags: MessageFlags.Ephemeral,
      });
      return;
    }
    case 'skip': {
      const skipped = music.skip(guildId);
      await interaction.reply({
        content: skipped ? 'Skipped the current track.' : 'There is nothing to skip.',
        flags: MessageFlags.Ephemeral,
      });
      return;
    }
    case 'stop': {
      const stopped = music.stop(guildId);
      await interaction.reply({
        content: stopped ? 'Playback stopped and the queue was cleared.' : 'Nothing is playing.',
        flags: MessageFlags.Ephemeral,
      });
      return;
    }
    case 'queue': {
      await interaction.reply({ embeds: [queueEmbed(guildId)], allowedMentions: { parse: [] } });
      return;
    }
    case 'loop': {
      const enabled = interaction.options.getBoolean('enabled', true);
      music.setLoop(guildId, enabled);
      await interaction.reply({
        content: `Track loop ${enabled ? 'enabled' : 'disabled'}.`,
        flags: MessageFlags.Ephemeral,
      });
      return;
    }
    case 'volume': {
      const level = interaction.options.getInteger('level', true);
      const volume = music.setVolume(guildId, level);
      await interaction.reply({ content: `Volume set to ${volume}%.`, flags: MessageFlags.Ephemeral });
      return;
    }
    case 'autoplay': {
      await interaction.deferReply();
      const result = await music.startMoodAutoplay(interaction, interaction.options.getString('mood', true));
      await interaction.editReply({ content: result, allowedMentions: { parse: [] } });
      return;
    }
    case 'leave': {
      const left = music.leave(guildId);
      await interaction.reply({
        content: left ? 'Left voice and cleared the queue.' : 'The bot is not connected.',
        flags: MessageFlags.Ephemeral,
      });
      return;
    }
    default:
      return;
  }
}

const token = process.env.DISCORD_TOKEN?.trim();
if (!token) throw new Error('DISCORD_TOKEN is required.');

const port = process.env.PORT === undefined ? 10000 : Number(process.env.PORT);
if (!Number.isInteger(port) || port < 1 || port > 65535) {
  throw new Error('PORT must be a valid TCP port from 1 to 65535.');
}

const client = new Client({
  intents: [GatewayIntentBits.Guilds, GatewayIntentBits.GuildVoiceStates],
});

const server = createHealthServer(() => client.isReady());

server.on('error', (error) => {
  console.error('Health server failed:', error);
  client.destroy();
  process.exitCode = 1;
});
server.listen(port, '0.0.0.0', () => {
  console.log(`Health endpoint listening on 0.0.0.0:${port}/healthz`);
});

client.once(Events.ClientReady, async (readyClient) => {
  try {
    await readyClient.application.commands.set(commands.map((command) => command.toJSON()));
    console.log(`Music bot online as ${readyClient.user.tag}; slash commands registered.`);
  } catch (error) {
    console.error('Failed to register music slash commands:', error);
    readyClient.destroy();
    process.exitCode = 1;
  }
});

client.on(Events.InteractionCreate, async (interaction) => {
  try {
    if (interaction.isAutocomplete() && interaction.commandName === 'play') {
      await handleAutocomplete(interaction);
      return;
    }
    if (interaction.isChatInputCommand()) await handleCommand(interaction);
  } catch (error) {
    console.error(`Music command ${interaction.commandName ?? 'unknown'} failed:`, error);
    const response = {
      content: `Music command failed: ${error.message}`,
      flags: MessageFlags.Ephemeral,
    };
    if (interaction.deferred) {
      await interaction.editReply({ content: response.content });
    } else if (!interaction.replied) {
      await interaction.reply(response);
    }
  }
});

client.on(Events.Error, (error) => console.error('Discord client error:', error));
client.login(token).catch((error) => {
  console.error('Discord login failed:', error);
  client.destroy();
  process.exitCode = 1;
});
