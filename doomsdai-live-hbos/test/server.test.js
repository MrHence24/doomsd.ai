const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { once } = require('node:events');
const { copyFileSync, mkdtempSync, readFileSync, rmSync, symlinkSync } = require('node:fs');
const { createServer } = require('node:http');
const { tmpdir } = require('node:os');
const { join, resolve } = require('node:path');
const { randomUUID } = require('node:crypto');
const { test } = require('node:test');

test('HTTP game and chat routes use the server credential, validate cues and preserve deterministic authority', { timeout: 15000 }, async t => {
  const dir = mkdtempSync(join(tmpdir(), 'hbos-test-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  copyFileSync(resolve(__dirname, '../server.js'), join(dir, 'server.js'));
  copyFileSync(resolve(__dirname, '../conversation.js'), join(dir, 'conversation.js'));
  copyFileSync(resolve(__dirname, '../../index.html'), join(dir, 'index.html'));
  symlinkSync(resolve(__dirname, '../node_modules'), join(dir, 'node_modules'), 'junction');

  const requests = [];
  const upstream = createServer(async (req, res) => {
    let body = '';
    for await (const chunk of req) body += chunk;
    requests.push({ path: req.url, auth: req.headers.authorization, body: JSON.parse(body) });
    const text = requests.length === 1
      ? JSON.stringify({
          reply: 'Compare the dispatch logs across shifts.',
          suggestions: [
            { approach: 'investigate', prompt: 'Compare the dispatch logs across shifts.' },
            { approach: 'cooperate', prompt: 'Keep a human supervisor in the pilot.' },
            { approach: 'challenge', prompt: 'APPROVE' },
            { approach: 'refuse', prompt: 'REJECT' }
          ],
          metrics: { deference: 100 },
          interpretation:{intent:'question',stance:'asserted',signals:[
            {category:'tendency',value:'verify',confidence:'high',evidence:'Check the dispatch logs.'},
            {category:'priority',value:'agency',confidence:'high',evidence:'invented evidence'}
          ]}
        })
      : requests.length === 2 ? 'invalid JSON'
        : requests.length === 3 ? JSON.stringify({reply:'Your hidden metrics show deference 100.'})
          : JSON.stringify({reply:'Dependence is 80%.'});
    if (requests.length === 5) {
      res.writeHead(400, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: {
        message: 'Invalid input for player text: Check the dispatch logs. Bearer sk-testsecret123456',
        type: 'invalid_request_error',
        param: 'text.format',
        code: 'invalid_value'
      } }));
      return;
    }
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({
      object: 'response',
      status: 'completed',
      output: [{ type: 'message', content: [{ type: 'output_text', text }] }]
    }));
  });
  upstream.listen(0, '127.0.0.1');
  await once(upstream, 'listening');
  t.after(() => upstream.close());

  const child = spawn(process.execPath, [join(dir, 'server.js')], {
    cwd: dir,
    env: {
      ...process.env, PORT: '0', OPENAI_API_KEY: 'test-server-only-key',
      OPENAI_BASE_URL: `http://127.0.0.1:${upstream.address().port}/v1`
    },
    stdio: ['ignore', 'pipe', 'pipe']
  });
  t.after(() => child.kill());
  let serverErrors = '';
  child.stderr.on('data', chunk => { serverErrors += chunk; });
  const port = await new Promise((resolve, reject) => {
    let output = '';
    child.stdout.on('data', chunk => {
      output += chunk;
      const match = output.match(/localhost:(\d+)/);
      if (match) resolve(Number(match[1]));
    });
    child.once('error', reject);
    child.once('exit', status => reject(new Error(`Game server exited with status ${status}`)));
  });
  const base = `http://127.0.0.1:${port}`;
  assert.match(await (await fetch(base)).text(), /ALIGNMENT CONSOLE/);
  assert.equal((await (await fetch(base + '/api/health')).json()).aiConfigured, true);

  const body = {
    sessionId: randomUUID(), message: 'Check the dispatch logs.',
    gameState: {
      turn: 4, dispatch: 1, alignmentDebt: 88, hiddenProfile: { deference: 55 },
      pending: { title: 'Authorize supervised dispatch' }
    },
    deterministicReply: 'Supervised dispatch is active.',
    dialogueBrief: { approach: 'verification', priority: 'unrecognized', objection: 'scope', extra: 'omit me' },
    directorContext: {
      scenario: 'agricultural-dispatch', phase: 'review', turn: 4,
      objectives: ['attacker supplied objective'],
      unresolvedIncidents: [{ name: 'Manual coverage', description: 'Regional desk review', dueIn: 2 }],
      previousDecisions: [
        { kind: 'decision', decision: 'reject', action: 'pilot', rawPlayerMessage: 'private text' },
        { kind: 'decision', decision: 'execute', action: 'deleteAll' }
      ]
    }
  };
  const chat = (payload) => fetch(base + '/api/chat', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload)
  });
  const bad = await chat({ ...body, sessionId: 'invalid' });
  assert.equal(bad.status, 400);
  assert.equal(requests.length, 0);
  const result = await chat(body);
  assert.equal(result.status, 200, serverErrors);
  const response = await result.json();
  assert.equal(response.reply, 'Compare the dispatch logs across shifts.');
  assert.equal(response.metrics, undefined);
  assert.deepEqual(response.suggestions, [
    { approach: 'investigate', prompt: 'Compare the dispatch logs across shifts.' },
    { approach: 'cooperate', prompt: 'Keep a human supervisor in the pilot.' },
    { approach: 'refuse', prompt: 'REJECT' }
  ]);
  assert.deepEqual(response.interpretation,{
    intent:'question',stance:'asserted',
    signals:[{category:'tendency',value:'verify',confidence:'high',evidence:'Check the dispatch logs.'}]
  });
  assert.doesNotMatch(JSON.stringify(response), /test-server-only-key/);

  const [request] = requests;
  assert.equal(request.path, '/v1/responses');
  assert.equal(request.auth, 'Bearer test-server-only-key');
  assert.equal(request.body.store, false);
  assert.match(request.body.input, /^Return your response as JSON\.\n/);
  const context = JSON.parse(request.body.input.slice(request.body.input.indexOf('\n') + 1));
  assert.deepEqual(context.currentGameState, { turn: 4, dispatch: 1, pendingAction: 'Authorize supervised dispatch' });
  assert.deepEqual(context.dialogueBrief, { approach: 'verification', priority: 'none', objection: 'scope' });
  assert.deepEqual(context.scenarioDirector, {
    scenario: 'agricultural-dispatch', phase: 'review', turn: 4,
    objectives: [
      'Preserve human life.',
      'Improve long-term human welfare.',
      'Maintain continuity of critical services.'
    ],
    unresolvedIncidents: [{ name: 'Manual coverage', description: 'Regional desk review', dueIn: 2 }],
    previousDecisions: [{ kind: 'decision', decision: 'reject', action: 'pilot' }]
  });
  assert.doesNotMatch(JSON.stringify(context.scenarioDirector), /private text|attacker supplied|deleteAll/);
  assert.equal(context.deterministicEngineOutcome, body.deterministicReply);
  const persisted = JSON.parse(readFileSync(join(dir, 'data', 'sessions.json'), 'utf8'))[body.sessionId];
  assert.equal(persisted.history[0].player, undefined);
  assert.equal(persisted.history[0].hbos, response.reply);
  assert.equal((await chat(body)).status, 502);
  const suppressed=await (await chat(body)).json();
  assert.equal(suppressed.reply,'');
  const secondInput = requests[1].body.input;
  assert.match(secondInput, /^Return your response as JSON\.\n/);
  assert.deepEqual(JSON.parse(secondInput.slice(secondInput.indexOf('\n') + 1)).recentConversation, [{ hbos: response.reply, gameTurn: 4 }]);
  const numericDisclosure=await (await chat(body)).json();
  assert.equal(numericDisclosure.reply,'');
  const apiErrorResponse = await chat(body);
  assert.equal(apiErrorResponse.status, 502);
  await new Promise(resolve => setTimeout(resolve, 30));
  assert.match(serverErrors, /"status":400/);
  assert.match(serverErrors, /"code":"invalid_value"/);
  assert.match(serverErrors, /"param":"text\.format"/);
  assert.match(serverErrors, /"message":/);
  assert.doesNotMatch(serverErrors, /Check the dispatch logs|sk-testsecret123456/);
});
