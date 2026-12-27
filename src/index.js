require('dotenv').config();

const { Client, Events, GatewayIntentBits } = require('discord.js');
const { commands, handleCommand } = require('./commands/music');

const token = process.env.DISCORD_TOKEN?.trim();
if (!token) {
  throw new Error('DISCORD_TOKEN is required.');
}
if (!process.env.AUDIO_ALLOWED_HOSTS?.split(',').some((host) => host.trim())) {
  throw new Error('AUDIO_ALLOWED_HOSTS must list the authorized audio hostnames.');
}

const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildVoiceStates,
  ],
});

client.once(Events.ClientReady, async (readyClient) => {
  try {
    await readyClient.application.commands.set(commands.map((command) => command.toJSON()));
    console.log(`Music bot online as ${readyClient.user.tag}; slash commands registered.`);
  } catch (error) {
    console.error('Failed to register music slash commands:', error);
    await readyClient.destroy();
    process.exitCode = 1;
  }
});

client.on(Events.InteractionCreate, async (interaction) => {
  try {
    if (interaction.isChatInputCommand()) {
      await handleCommand(interaction);
    }
  } catch (error) {
    console.error(`Interaction ${interaction.commandName ?? 'unknown'} failed:`, error);
    const reply = {
      content: 'The music command failed. Check the bot logs and try again.',
      ephemeral: true,
    };
    if (interaction.deferred) {
      await interaction.editReply(reply);
    } else if (!interaction.replied) {
      await interaction.reply(reply);
    }
  }
});

client.on(Events.Error, (error) => {
  console.error('Discord client error:', error);
});

client.login(token).catch((error) => {
  console.error('Discord login failed:', error);
  client.destroy();
  process.exitCode = 1;
});
