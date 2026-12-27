import { createServer, type IncomingHttpHeaders, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';

export interface Logged { path: string; at: number; headers: IncomingHttpHeaders; body: string }

/**
 * One server that plays the push service, the Anthropic API and both food databases.
 * Everything received can be read back with GET /_log?contains=…
 */
export async function startMock() {
  const log: Logged[] = [];
  const server = createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on('data', (d: Buffer) => chunks.push(d));
    req.on('end', () => {
      const path = req.url ?? '/';
      const body = Buffer.concat(chunks).toString();
      if (path.startsWith('/_log')) {
        const needle = new URL(path, 'http://x').searchParams.get('contains') ?? '';
        return json(res, 200, log.filter((l) => l.path.includes(needle) || l.body.includes(needle)));
      }
      log.push({ path, at: Date.now(), headers: req.headers, body });
      if (path.startsWith('/push/')) return res.writeHead(path.includes('gone') ? 410 : 201).end();
      if (path.startsWith('/v1/messages')) {
        if (body.includes('ENDLESS')) res.once('close', () => log.push({ path: '/_aborted', at: Date.now(), headers: {}, body }));
        return anthropic(res, body);
      }
      return foods(res, path);
    });
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  return {
    url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
    stop: () => { server.closeAllConnections(); server.close(); },
  };
}

const json = (res: ServerResponse, status: number, value: unknown) => res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(value));

/** The scenario is picked by a keyword in the last message. */
function anthropic(res: ServerResponse, body: string) {
  const request = JSON.parse(body) as { stream?: boolean; messages: { content: unknown }[] };
  const last = JSON.stringify(request.messages.at(-1)!.content);
  if (last.includes('OVERLOADED')) return json(res, 529, { type: 'error', error: { type: 'overloaded_error', message: 'secret detail' } });
  if (last.includes('BADREQ')) return json(res, 400, { type: 'error', error: { type: 'invalid_request_error', message: 'secret detail' } });

  const usage = { input_tokens: 10, output_tokens: 5, cache_read_input_tokens: 7, cache_creation_input_tokens: 0 };
  if (!request.stream) {
    const item = (name: string, grams: number, kcal: number, protein: number) => ({ name, grams, kcal, protein, carbs: 1, fat: 2, fiber: null });
    const text = JSON.stringify({ items: [item('Cottage', 250, 240.4, 27.53), item('Impossible', 10, 5000, 300)] });
    const stop = last.includes('SCHEMAFAIL') ? 'schema_enforcement_failed' : 'end_turn';
    return json(res, 200, { id: 'msg_1', type: 'message', role: 'assistant', model: 'mock', stop_reason: stop, stop_sequence: null, usage, content: [{ type: 'text', text }] });
  }

  res.writeHead(200, { 'content-type': 'text/event-stream' });
  const send = (type: string, data: object) => res.write(`event: ${type}\ndata: ${JSON.stringify({ type, ...data })}\n\n`);
  const block = (index: number, start: object, ...deltas: object[]) => {
    send('content_block_start', { index, content_block: start });
    for (const delta of deltas) send('content_block_delta', { index, delta });
    send('content_block_stop', { index });
  };
  const text = (index: number, ...parts: string[]) => block(index, { type: 'text', text: '' }, ...parts.map((t) => ({ type: 'text_delta', text: t })));
  const thinking = (index: number, signature: string) => block(index, { type: 'thinking', thinking: '', signature: '' }, { type: 'signature_delta', signature });
  const tool = (index: number, ...parts: string[]) =>
    block(index, { type: 'tool_use', id: `toolu_${index}`, name: 'get_exercise_history', input: {} }, ...parts.map((p) => ({ type: 'input_json_delta', partial_json: p })));
  const end = (stop_reason: string) => {
    send('message_delta', { delta: { stop_reason, stop_sequence: null }, usage: { output_tokens: 42 } });
    send('message_stop', {});
    res.end();
  };

  send('message_start', { message: { id: 'msg_1', type: 'message', role: 'assistant', model: 'mock', content: [], stop_reason: null, stop_sequence: null, usage } });
  send('ping', {});
  if (last.includes('tool_result')) {
    text(0, 'You did ', '80 × 8.');
    end('end_turn');
  } else if (last.includes('USETOOL')) {
    thinking(0, 'sig-abc');
    tool(1, '{"exercise', '_id":"bench"}');
    end('tool_use');
  } else if (last.includes('CUTTOOL')) {
    tool(0, '{"exercise_id":"be');
    end('max_tokens');
  } else if (last.includes('REFUSE')) {
    text(0, 'partial');
    end('refusal');
  } else if (last.includes('FALLBACK')) {
    thinking(0, 'sig-first');
    text(1, 'Start. ');
    block(2, { type: 'fallback', from: { model: 'a' }, to: { model: 'b' } });
    thinking(3, 'sig-second');
    text(4, 'Rest.');
    end('end_turn');
  } else if (last.includes('ENDLESS')) {
    send('content_block_start', { index: 0, content_block: { type: 'text', text: '' } });
    const timer = setInterval(() => send('content_block_delta', { index: 0, delta: { type: 'text_delta', text: 'and ' } }), 50);
    res.once('close', () => clearInterval(timer));
  } else if (last.includes('DROPPED')) {
    text(0, 'half');
    setTimeout(() => res.destroy(), 100);
  } else {
    text(0, 'Hello');
    end('end_turn');
  }
}

function foods(res: ServerResponse, path: string) {
  const nutriments = (over: object) => ({ 'energy-kcal_100g': 97, proteins_100g: 10.1, carbohydrates_100g: 3, fat_100g: 5, ...over });
  if (path.startsWith('/search')) {
    if (path.includes('brokenoff')) return json(res, 500, {});
    return json(res, 200, {
      hits: [
        { code: '7290102397679', product_name: 'קוטג 5%', brands: ['xx:tnuva-dairy'], serving_quantity: 100, serving_size: '100 g', nutriments: nutriments({}) },
        { code: '1111111111111', product_name: 'No protein value', nutriments: nutriments({ proteins_100g: undefined }) },
        { code: '2222222222222', product_name: 'Impossible', nutriments: nutriments({ proteins_100g: 60, carbohydrates_100g: 60 }) },
        { code: '3333333333333', product_name: 'Odd label', nutriments: nutriments({ 'energy-kcal_100g': 500 }) },
      ],
    });
  }
  if (path.startsWith('/api/v2/product/7290000000001')) return json(res, 200, { product: { code: '7290000000001', product_name: 'Bar', brands: 'Acme, Other', nutriments: nutriments({}) } });
  if (path.startsWith('/foods/search')) {
    return json(res, 200, { foods: [{ fdcId: 171477, description: 'Chicken breast', foodNutrients: [[1008, 165], [1003, 31], [1005, 0], [1004, 3.6]].map(([nutrientId, value]) => ({ nutrientId, value })) }] });
  }
  return json(res, 404, { status: 0 });
}
