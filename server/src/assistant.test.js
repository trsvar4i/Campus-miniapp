import assert from 'node:assert/strict';
import test from 'node:test';
import { assistantCatalog, createAssistant, validateSelection } from './assistant.js';

const menu = [{
  id: 'test', name: 'Test',
  items: [
    { id: 'food', name: 'Sandwich', price: 42_000 },
    { id: 'tea', name: 'Iced tea', price: 22_000 },
    { id: 'lemonade', name: 'Lemonade', price: 27_000 },
    { id: 'cake', name: 'Cake', price: 39_000 },
    { id: 'stopped', name: 'Espresso', price: 15_000, inStock: false },
  ],
}];

test('filters unavailable items and rejects invalid, repeated and over-budget selections', () => {
  const catalog = assistantCatalog(menu);
  assert.equal(catalog.length, 4);
  const result = validateSelection({
    reply: 'Here is a combo.', budgetAction: 'keep', budget: null,
    offers: [[1, 2], [2, 1], [2, 2], [1, 4], [5], [0]].map((codes) => ({ title: 'Combo', codes })),
  }, catalog, 70_000);
  assert.equal(result.budget, 70_000);
  assert.equal(result.offers.length, 1);
  assert.equal(result.offers[0].total, 64_000);
  assert.equal(result.offers[0].remaining, 6_000);
});

test('sends earlier suggestions and preferences to OpenAI on a follow-up', async () => {
  const requests = [];
  const assistant = createAssistant(menu, async (url, init) => {
    assert.equal(url, 'https://api.openai.com/v1/responses');
    assert.equal(init.headers.Authorization, 'Bearer test-key');
    const body = JSON.parse(init.body);
    requests.push(body);
    assert.equal(body.store, false);
    assert.equal(body.text.format.strict, true);
    const first = requests.length === 1;
    const answer = { reply: 'Try this.', budgetAction: first ? 'set' : 'keep', budget: first ? 70_000 : null,
      preferences: 'Filling meal, cold drink', offers: [{ title: 'Lunch', codes: first ? [1, 3] : [1, 2] }] };
    return Response.json({ status: 'completed', output: [{ type: 'message', content: [{ type: 'output_text', text: JSON.stringify(answer) }] }] });
  });
  const args = { key: 'test-key', model: 'gpt-5-mini', lang: 'en' };
  const first = await assistant({ ...args, text: 'Lunch with lemonade under 70k', budget: null, history: [], preferences: '' });
  const second = await assistant({ ...args, text: 'Swap the drink for iced tea', budget: first.budget,
    history: [{ role: 'user', text: 'Lunch with lemonade under 70k' }, first.message], preferences: first.preferences });
  assert.match(requests[1].input, /"budget":70000/);
  assert.match(requests[1].input, /"lastOffer":\[/);
  assert.match(requests[1].input, /"preferences":"Filling meal, cold drink"/);
  assert.match(requests[1].input, /"latestUserMessage":"Swap the drink for iced tea"/);
  assert.equal(second.budget, 70_000);
  assert.deepEqual(second.message.offers[0].items.map(({ id }) => id), ['food', 'tea']);
});
