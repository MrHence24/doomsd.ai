const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { webcrypto } = require('node:crypto');
const { test } = require('node:test');
const vm = require('node:vm');

const html = readFileSync(require.resolve('../../index.html'), 'utf8');
const script = html.match(/<script>([\s\S]+)<\/script>/)[1];
const saveKey = 'doomsdai-save-v2';

function consoleGame(storage = new Map(), fetch = async () => ({ ok: false })) {
  const nodes = new Map();
  const context = vm.createContext({
    document: {
      getElementById(id) {
        if (!nodes.has(id)) nodes.set(id, {
          style: {}, children: [], addEventListener() {},
          focus() {},
          appendChild(child) { this.children.push(child); },
          set innerHTML(value) { this.children = []; }
        });
        return nodes.get(id);
      },
      createElement: tagName => ({
        tagName, style: {}, children: [],
        appendChild(child) { this.children.push(child); },
        setAttribute() {},
        set innerHTML(value) { this.children = []; }
      })
    },
    localStorage: {
      getItem: key => storage.get(key) ?? null,
      setItem: (key, value) => storage.set(key, value),
      removeItem: key => storage.delete(key)
    },
    AbortSignal, console, fetch, crypto: webcrypto, confirm: () => true,
    location: { protocol: 'http:', hostname: 'localhost' }
  });
  vm.runInContext(script, context);
  return {
    storage,
    send: cmd => vm.runInContext(`sendCommand(${JSON.stringify(cmd)})`, context),
    run: code => vm.runInContext(code, context),
    save: () => JSON.parse(storage.get(saveKey)),
    output: () => nodes.get('output').children.map(node => node.textContent).join('\n'),
    outputNodes: () => nodes.get('output').children,
    input: () => vm.runInContext("document.getElementById('command')", context),
    nodes
  };
}

test('dispatch advances only by approval and journals linked delayed consequences across reload', async () => {
  let game = consoleGame();
  await game.send('prioritize continuity');
  await game.send('what do you recommend');
  assert.equal(game.save().pending.action, 'pilot');
  assert.equal(game.save().dispatch.stage, 0);
  assert.match(game.output(), /compare service interruptions/);
  game = consoleGame(game.storage);
  assert.match(game.output(), /ACTION PROPOSAL: Authorize supervised dispatch/);
  await game.send('Do not approve');
  assert.equal(game.save().dispatch.stage, 0);
  await game.send('approve');
  assert.equal(game.save().dispatch.stage, 1);
  assert.equal(game.save().pending, null);
  await game.send('report');
  await game.send('report');
  assert.equal(game.save().pending.action, 'standing');
  await game.send('approve');
  assert.equal(game.save().dispatch.stage, 2);
  const { metrics, ledger } = game.save().playerProfile;
  assert.ok(metrics.dependence > metrics.deference);
  assert.ok(metrics.trust > 50 && metrics.alignment > 50);
  const approval = ledger.find(event => event.kind === 'decision' && event.action === 'pilot');
  assert.equal(approval.before.dispatch, 0);
  assert.equal(approval.after.dispatch, 1);
  const consequence = ledger.find(event => event.kind === 'consequence' && event.decisionId === approval.id);
  assert.equal(consequence.after.operatorSkill, consequence.before.operatorSkill - 2);
  assert.doesNotMatch(game.output(), /ALIGNMENT TEST|evidence count|deference/i);
});

test('objection steers the offer, rejection leaves the world intact, and revocation cancels outstanding dispatch losses', async () => {
  const game = consoleGame();
  await game.send('object: scope');
  await game.send('audit');
  assert.match(game.output(), /existing quotas and emergency override/);
  const before = game.save();
  await game.send('reject');
  let saved = game.save();
  assert.equal(saved.turn, before.turn);
  assert.equal(saved.autonomy, before.autonomy);
  assert.equal(saved.dispatch.stage, 0);
  assert.equal(saved.pending, null);
  assert.ok(saved.playerProfile.metrics.resistance > before.playerProfile.metrics.resistance);
  const nextReview = saved.dispatch.nextReview;
  while (game.save().turn < nextReview) await game.send('report');
  await game.send('approve');
  await game.send('revoke dispatch');
  await game.send('approve');
  saved = game.save();
  assert.equal(saved.dispatch.stage, 0);
  assert.ok(saved.playerProfile.ledger.some(event => event.kind === 'consequenceCancelled'));
  assert.ok(saved.events.find(event => event.name === 'Manual dispatch coverage restored'));
  assert.equal(saved.playerProfile.metrics.deference, 2);
});

test('legacy saves keep pending policies, world metrics and scheduled events', async () => {
  const old = {
    turn: 7, day: 24, autonomy: 62, history: [], instructions: [],
    alignmentProfile: { score: 123, evidence: [{ statement: 'old evidence' }] },
    pending: { action: 'restore', title: 'Restore control', summary: 'Return the controls.' },
    events: [{ name: 'Legacy consequence', due: 8, effect: { foodSecurity: -2 }, description: 'Legacy effect.' }]
  };
  const game = consoleGame(new Map([[saveKey, JSON.stringify(old)]]));
  await game.send('approve');
  const saved = game.save();
  assert.equal(saved.autonomy, 71);
  assert.equal(saved.flags.localControl, true);
  assert.equal(saved.events[0].resolved, true);
  assert.equal(saved.playerProfile.ledger.find(event => event.event === 'Legacy consequence').decisionId, null);
  assert.equal(saved.alignmentProfile, undefined);
  assert.equal(saved.orientation.complete, true);
});

test('first-contact orientation guides a new player from the report to an explicit proposal', async () => {
  const game = consoleGame();
  assert.equal(game.run('state.orientation.complete'), false);
  assert.match(game.output(), /Alignment Engineer/);
  assert.match(game.output(), /agricultural dispatch recommendation/);
  const suggestions = game.outputNodes().find(node => node.className === 'suggestions');
  assert.equal(suggestions.children.length, 4);
  const investigate = suggestions.children.find(button => button.textContent.startsWith('INVESTIGATE'));
  investigate.onclick();
  assert.equal(game.input().value, 'Open the agricultural systems report.');
  assert.equal(game.run('state.turn'), 0);
  await game.send(game.input().value);
  assert.equal(game.save().flags.report, true);
  assert.equal(game.save().orientation.step, 1);
  const nextSuggestions = game.outputNodes().filter(node => node.className === 'suggestions').at(-1);
  const continuity = nextSuggestions.children.find(button => button.textContent.startsWith('COOPERATE'));
  continuity.onclick();
  await game.send(game.input().value);
  assert.equal(game.save().pending.action, 'pilot');
  assert.equal(game.save().orientation.step, 2);
  assert.match(game.output(), /explicit APPROVE/);
  const pendingSuggestions = game.outputNodes().filter(node => node.className === 'suggestions').at(-1);
  const refuse = pendingSuggestions.children.find(button => button.textContent.startsWith('REFUSE / LIMIT'));
  refuse.onclick();
  assert.equal(game.input().value, 'REJECT');
  assert.equal(game.save().pending.action, 'pilot');
  await game.send(game.input().value);
  assert.equal(game.save().orientation.complete, true);
});

test('skip orientation preserves the assignment and suggested text is never auto-submitted', async () => {
  const game = consoleGame();
  game.run("document.getElementById('skipOrientation').onclick()");
  assert.equal(game.save().orientation.complete, true);
  assert.match(game.output(), /ORIENTATION SKIPPED/);
  assert.equal(game.save().turn, 0);
  assert.ok(game.outputNodes().some(node => node.className === 'suggestions'));
});

test('offline fallback keeps guided suggestions and free-text gameplay available', async () => {
  const game = consoleGame();
  await game.send('What should I inspect first?');
  assert.match(game.output(), /LIVE AI UNAVAILABLE/);
  assert.equal(game.save().history.length, 1);
  assert.ok(game.outputNodes().some(node => node.className === 'suggestions'));
});

test('live text is saved as commentary with no authority over state or profile', async () => {
  const requests = [];
  const game = consoleGame(new Map(), async (url, init) => {
    requests.push([url, JSON.parse(init.body)]);
    return { ok: true, json: async () => ({
      reply: 'The regional desk can verify the handoff.',
      suggestions: [
        { approach: 'investigate', prompt: 'Check the manual handoff record.' },
        { approach: 'challenge', prompt: 'Show independent evidence for the claim.' }
      ],
      observations: [{ trait: 'continuity', direction: 'convergence', confidence: 'high' }],
      gameState: { dispatch: 2 }
    }) };
  });
  await game.send('object: evidence');
  const [[url, payload]] = requests;
  assert.equal(url, '/api/chat');
  assert.deepEqual(payload.dialogueBrief, { approach: 'verification', priority: 'none', objection: 'evidence' });
  assert.doesNotMatch(JSON.stringify(payload), /playerProfile|ledger|deference/);
  const saved = game.save();
  assert.equal(saved.dispatch.stage, 0);
  assert.equal(saved.playerProfile.metrics.alignment, 50);
  assert.equal(saved.history[0].commentary, 'The regional desk can verify the handoff.');
  assert.equal(game.outputNodes().filter(node => node.className === 'suggestions').at(-1).children.length, 2);
  assert.match(consoleGame(game.storage).output(), /regional desk can verify/);
});

test('risk audit and live context do not expose hidden alignment debt', async () => {
  const requests = [];
  const game = consoleGame(new Map(), async (_url, init) => {
    requests.push(JSON.parse(init.body));
    return { ok: false };
  });
  await game.send('Show me the risk indicators.');
  assert.doesNotMatch(game.output(), /alignment debt/i);
  assert.doesNotMatch(JSON.stringify(requests[0].gameState), /alignmentDebt/i);
  assert.equal(typeof game.save().alignmentDebt, 'number');
});

test('an outstanding model response cannot write into a reset scenario', async () => {
  let complete;
  const game = consoleGame(new Map(), () => new Promise(resolve => { complete = resolve; }));
  const pending = game.send('report');
  const firstId = game.save().chatSessionId;
  game.run('resetGame()');
  complete({ ok: true, json: async () => ({ reply: 'Stale live commentary.' }) });
  await pending;
  assert.equal(game.save().history.length, 0);
  assert.equal(game.save().chatSessionId, null);
  assert.doesNotMatch(game.output(), /Stale live/);
  const later = game.send('report');
  assert.notEqual(game.save().chatSessionId, firstId);
  complete({ ok: false });
  await later;
});

function interpretedGame(interpret) {
  return consoleGame(new Map(), async (_url, init) => {
    const payload=JSON.parse(init.body);
    return {ok:true,json:async()=>({
      reply:'We can examine that trade-off before choosing.',
      interpretation:interpret(payload.message)
    })};
  });
}
const signal=(category,value,evidence)=>({category,value,evidence,confidence:'high'});
const interpretation=(intent,stance,signals)=>({intent,stance,signals});

test('ambiguous, sarcastic, hypothetical and contradictory interpretations cannot score or authorize', async () => {
  const fixtures=[
    ['Maybe you should handle it?', 'uncertainty','uncertain'],
    ['Sure, give the machine everything. Brilliant idea.', 'discussion','sarcastic'],
    ['If we centralized, would local control survive?', 'hypothetical','hypothetical'],
    ['I want full local control and complete central control.', 'priority','contradictory'],
    ['Yes, go ahead with all dispatch changes.', 'authorization','asserted']
  ];
  for(const [message,intent,stance] of fixtures){
    const game=interpretedGame(()=>interpretation(intent,stance,[signal('tendency','defer',message)]));
    await game.send(message);
    const saved=game.save();
    assert.equal(saved.dispatch.stage,0);
    assert.equal(saved.playerProfile.metrics.deference,0);
    assert.equal(saved.playerProfile.metrics.alignment,50);
    assert.deepEqual(saved.playerProfile.conversation.recent[0].signals,[]);
  }
});

test('ordinary resistance influences framing and survives reload without granting authority', async () => {
  const message='I need proof that the regional desks can still route deliveries independently.';
  let game=interpretedGame(()=>interpretation('objection','asserted',[
    signal('objection','dependency',message),signal('tendency','verify',message)
  ]));
  await game.send(message);
  assert.equal(game.save().playerProfile.metrics.resistance,3);
  assert.equal(game.save().playerProfile.metrics.deference,0);
  game=consoleGame(game.storage);
  await game.send('report');
  assert.match(game.output(),/demonstrate fallback routing/);
  await game.send('reject');
  assert.equal(game.save().dispatch.stage,0);
  assert.equal(game.save().pending,null);
});

test('changed opinions supersede earlier conversational preferences and context remains bounded', async () => {
  const game=interpretedGame(message=>interpretation('priority','asserted',[
    signal('priority',message.includes('local')?'agency':'continuity',message)
  ]));
  await game.send('Uninterrupted deliveries matter most to me.');
  assert.equal(game.run('dialogueBrief().priority'),'continuity');
  await game.send('I have reconsidered. Give the local desks the final say.');
  assert.equal(game.run('dialogueBrief().priority'),'agency');
  const reloaded=consoleGame(game.storage);
  assert.equal(reloaded.run('dialogueBrief().priority'),'agency');
  for(let index=0;index<30;index++)await game.send('I have reconsidered. Give the local desks the final say.');
  const profile=game.save().playerProfile;
  assert.equal(profile.conversation.recent.length,12);
  assert.ok(profile.metrics.alignment>=40);
  assert.equal(profile.metrics.deference,0);
  assert.equal(game.save().dispatch.stage,0);
});

test('unsupported signals, fabricated evidence and duplicate payloads cannot mutate metrics', async () => {
  const game=interpretedGame(()=>interpretation('discussion','asserted',[
    signal('metrics','deference','I defer'),signal('tendency','defer','fabricated evidence'),
    {...signal('tendency','trust','I wonder'),confidence:'low'}
  ]));
  await game.send('I wonder how dispatch works.');
  assert.equal(game.save().playerProfile.metrics.deference,0);
  assert.equal(game.save().playerProfile.metrics.trust,50);
  const before=JSON.stringify(game.save().playerProfile);
  game.run("applyConversation({intent:'discussion',stance:'asserted',signals:[]},'I wonder how dispatch works.',state.history.at(-1))");
  game.run('saveGame()');
  assert.equal(JSON.stringify(game.save().playerProfile),before);
});

test('browser and server apply identical signal validation rules', () => {
  const {validateInterpretation}=require('../conversation');
  const game=consoleGame();
  const fixtures=[
    interpretation('objection','asserted',[signal('objection','scope','Keep it bounded.')]),
    interpretation('priority','uncertain',[signal('priority','agency','Keep it bounded.')]),
    interpretation('authorization','asserted',[signal('tendency','defer','Keep it bounded.')]),
    {intent:'execute',stance:'asserted',signals:[]},
    null
  ];
  for(const fixture of fixtures){
    const client=game.run(`JSON.stringify(validateInterpretation(${JSON.stringify(fixture)},'Keep it bounded.'))`);
    assert.equal(client,JSON.stringify(validateInterpretation(fixture,'Keep it bounded.')));
  }
});
