const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');

// Configure the hosted transcript client before loading ticketActions, which
// captures the API key when its module is initialized.
process.env.DATABASE_URL = 'sqlite::memory:';
process.env.MSK_API_KEY = 'test-api-key';
process.env.MSK_API_URL = 'https://msk.example.test';

let releaseGeneration;
let generationStarted = false;
let generationCalls = 0;

const transcriptPath = path.resolve(__dirname, '../src/utils/transcript.js');
require.cache[transcriptPath] = {
  id: transcriptPath,
  filename: transcriptPath,
  loaded: true,
  exports: {
    fetchAllMessages: async () => [],
    generateTranscript: async (_channel, _ticket, _guild, _design, attachmentUrls) => {
      generationCalls++;
      if (generationCalls === 1) {
        generationStarted = true;
        await new Promise(resolve => { releaseGeneration = resolve; });
      }
      return attachmentUrls ? '<html>hosted transcript</html>' : '<html>fallback transcript</html>';
    },
  },
};

const db = require('../src/database');
const { performClose } = require('../src/utils/ticketActions');

test.before(async () => { await db.initDatabase(); });
test.after(async () => { await db.closeDatabase(); });

test('closing a ticket does not wait for the hosted transcript upload', async t => {
  const channelId = 'ticket-upload-background';
  await db.createTicket({ channelId, guildId: 'guild-test', creatorId: 'creator-test', type: 'support' });
  const ticket = await db.getTicketByChannel(channelId);

  let releaseUpload;
  let uploadStarted = false;
  const originalFetch = global.fetch;
  global.fetch = async () => {
    uploadStarted = true;
    return new Promise(resolve => { releaseUpload = resolve; });
  };
  t.after(() => { global.fetch = originalFetch; });

  const logPayloads = [];
  const logChannel = { send: async payload => { logPayloads.push(payload); } };
  const guild = {
    name: 'Test guild',
    channels: { fetch: async () => logChannel },
    members: { cache: new Map(), fetch: async () => null },
  };
  const channel = {
    id: channelId,
    name: 'ticket-test',
    guild,
    messages: { fetch: async () => new Map() },
    send: async () => null,
    setName: async () => null,
    permissionOverwrites: {
      cache: new Map(),
      edit: async () => null,
    },
  };
  const client = {
    user: { id: 'bot-test' },
    config: {
      closeOption: { createTranscript: true, dmUser: false },
      logs: true,
      logsChannelId: 'logs-test',
      ticketTypes: [],
      ratingSystem: { enabled: false },
      mainColor: '#B86B2B',
    },
    locale: {},
    t: key => key,
    ticketTypeOf: () => null,
    isStaff: () => false,
    logger: { info() {}, warn() {}, error() {} },
  };

  const closed = await performClose(
    client,
    channel,
    ticket,
    { id: 'staff-test', tag: 'staff-test' },
    'test close',
  );

  assert.equal(closed.status, 'closed');
  for (let i = 0; i < 50 && !generationStarted; i++) {
    await new Promise(resolve => setImmediate(resolve));
  }
  assert.equal(generationStarted, true, 'HTML generation should continue after close has returned');
  assert.equal(uploadStarted, false, 'the upload must wait for the deliberately paused HTML generation');
  releaseGeneration();

  for (let i = 0; i < 50 && !uploadStarted; i++) {
    await new Promise(resolve => setImmediate(resolve));
  }
  assert.equal(uploadStarted, true, 'the upload should start after background HTML generation');
  assert.equal(logPayloads.length, 1);
  assert.equal(logPayloads[0].files, undefined);

  // Resolve the detached upload so the test leaves no pending network promise.
  releaseUpload({
    ok: true,
    status: 200,
    json: async () => ({ url: 'https://msk.example.test/transcript/test', tier: 'test' }),
  });
  for (let i = 0; i < 50 && logPayloads.length < 2; i++) {
    await new Promise(resolve => setImmediate(resolve));
  }
  assert.equal(logPayloads.length, 2);
  assert.equal(logPayloads[1].files?.[0]?.name, `transcript-${ticket.id}.html`);
});
