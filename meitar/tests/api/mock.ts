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
    if (last.includes('HANG') || last.includes('ENDLESS')) return; // never answers
    const item = (name: string, amount: number, kcal: number, protein: number) => ({ name, amount, unit: 'g', amount_stated: amount === 250, kcal, protein, carbs: 1, fat: 2, fiber: null });
    const answer = last.includes('"type":"image"') ? reading(last) : { items: [item('Cottage', 250, 240.4, 27.53), item('Impossible', 10, 5000, 300)] };
    const stop = last.includes('SCHEMAFAIL') ? 'schema_enforcement_failed' : last.includes('REFUSE') ? 'refusal' : 'end_turn';
    const text = last.includes('NOTJSON') ? '{"usable":' : JSON.stringify(answer);
    const billed = last.includes('COSTLY') ? { ...usage, iterations: [{ type: 'message', model: 'claude-opus-5-6', input_tokens: 1000, output_tokens: 3000 }, { type: 'fallback_message', model: 'claude-opus-5', input_tokens: 1000, output_tokens: 1000 }] } : usage;
    return json(res, 200, { id: 'msg_1', type: 'message', role: 'assistant', model: 'mock', stop_reason: stop, stop_sequence: null, usage: billed, content: [{ type: 'text', text }] });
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

/** Photo readings, including the mistakes a model can make. */
function reading(last: string) {
  const item = (name: string, over: object = {}) => ({
    name_he: `${name} he`, name_en: name, alternatives: [], preparation: '', whole_dish: false, part_of: null, unit: 'g', amount_low: 100, amount: 150, amount_high: 220,
    amount_printed: false, identity: 'high', portion: 'medium', unknowns: [], kcal: 130, protein: 2.7, carbs: 28, fat: 0.3, fiber: 0.4, ...over,
  });
  const base = { usable: 'ok', reason: '', scene: 'plate', items: [] as object[], label: null as object | null, questions: [] as object[] };
  const options = (...labels: string[]) => labels.map((en) => ({ he: `${en} he`, en }));
  if (last.includes('NOFOOD')) return { ...base, usable: 'no_food', reason: 'Only a keyboard is visible.', items: [item('Keyboard')] };
  if (last.includes('BLURRY')) return { ...base, usable: 'unusable', reason: 'Too dark.' };
  if (last.includes('WHOLE')) {
    return { ...base, items: [item('Tahini', { part_of: 1 }), item('Shawarma in pita', { whole_dish: true, unknowns: ['added_oil', 'tahini'] }), item('Pita', { part_of: 1 }), item('Pickles')] };
  }
  if (last.includes('LABEL')) {
    const value = (nutrient: string, amount: number, unit: string) => ({ nutrient, amount, unit });
    return {
      ...base, scene: 'label',
      label: {
        basis: 'ml', serving_size: 200, name: 'Oat drink', barcode: last.includes('MISREAD') ? '7290000000002' : '7290000000008',
        values: [value('energy', 184, 'kj'), value('protein', 1, 'g'), value('carbs', 6.6, 'g'), value('fat', 1.5, 'g'), value('salt', 0.1, 'g'), value('calcium', 120, 'mg'), value('vitD', 1.1, 'ug'), value('iron', 14, 'g')],
      },
    };
  }
  return {
    ...base,
    items: [
      item('Rice', { alternatives: ['Bulgur', 'Rice'], amount_low: 200, amount: 180, amount_high: 90 }), item('rice', { name_he: 'Rice HE' }),
      item('Salad', { preparation: 'gluten-free', kcal: 5000 }), item('Air', { amount: 0 }),
    ],
    questions: [
      { he: 'שמן?', en: 'Oil?', item: 0, options: options('None', 'A spoon', 'Not sure') }, { he: 'אלרגיה?', en: 'Allergies?', item: null, options: options('Yes', 'No') },
      { he: 'רוטב?', en: 'Sauce?', item: 9, options: options('Yes', 'No') }, { he: 'רוטב?', en: 'Dressing?', item: 2, options: options('Yes', 'No') },
      { he: 'עוד?', en: 'More?', item: null, options: options('Yes', 'No') },
    ],
  };
}

/** Shaped like real Europe PMC replies: https://europepmc.org/RestfulWebService */
function studies(res: ServerResponse, path: string) {
  const q = decodeURIComponent(path.replace(/\+/g, ' '));
  if (q.includes('brokenpmc')) return json(res, 500, {});
  if (q.includes('oddpmc')) return json(res, 200, { error: 'maintenance' });
  const rec = (pmid: string, pubType: string[], over: object = {}) => ({ source: 'MED', pmid, doi: `10.1000/x${pmid}`, title: `Study &lt;b&gt; <i>${pmid}</i>.`, authorString: 'Levi A, Cohen B.', pubYear: '2025', journalInfo: { journal: { title: 'J Test' } }, pubTypeList: { pubType }, abstractText: '<h4>Methods</h4>We looked. <h4>Conclusions</h4>Longer rest helped a <b>little</b>.<h4>Registration</h4>X1', ...over });
  if (!q.includes('Meta-Analysis')) return json(res, 200, { resultList: { result: [rec('501', ['Randomized Controlled Trial'], { abstractText: 'First. Second was 3.5 kg. Third.' }), rec('401', ['Randomized Controlled Trial'])] } });
  return json(res, 200, { resultList: { result: [
    rec('401', ['Meta-Analysis', 'Systematic Review']), rec('402', ['Meta-Analysis', 'Retracted Publication']),
    rec('403', ['Systematic Review'], { commentCorrectionList: { commentCorrection: [{ type: 'Retraction in' }] } }), rec('404', ['Systematic Review'], { commentCorrectionList: { commentCorrection: [{ type: 'Expression of concern in' }] } }),
    rec('405', ['Review']), rec('406', ['Meta-Analysis'], { source: 'PPR' }), rec('407', ['Meta-Analysis'], { abstractText: undefined }), rec('x"8', ['Meta-Analysis']),
    rec('409', ['systematic-review'], { doi: 'javascript:alert(1)' }),
  ] } });
}

function foods(res: ServerResponse, path: string) {
  const nutriments = (over: object) => ({ 'energy-kcal_100g': 97, proteins_100g: 10.1, carbohydrates_100g: 3, fat_100g: 5, ...over });
  if (path.startsWith('/epmc/')) return studies(res, path);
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
  if (path.startsWith('/api/v2/product/7290000000002')) {
    return json(res, 200, {
      product: {
        code: '7290000000002', product_name: 'Cola', product_quantity_unit: 'ml', serving_quantity_unit: 'ml', serving_quantity: 330, serving_size: '330 ml', nutrition_data_per: '100g', last_modified_t: 1767225600,
        nutriments: { 'energy-kcal_100g': 42, proteins_100g: 0, carbohydrates_100g: 10.6, fat_100g: 0, sugars_100g: 10.6, 'saturated-fat_100g': 3, salt_100g: 0.025, 'vitamin-c_100g': '0.012', 'vitamin-d_100g': 0.0000011, calcium_100g: -1, zinc_100g: 14 },
      },
    });
  }
  if (path.startsWith('/foods/search')) {
    const nutrients: [number, number, string][] = [
      [1008, 165, 'KCAL'], [1003, 31, 'G'], [1005, 0, 'G'], [1004, 3.6, 'G'], [1258, 1.01, 'G'], [1093, 74, 'MG'], [1114, 0.1, 'UG'], [1106, 6, 'IU'], [1178, 0.34, 'UG'],
    ];
    return json(res, 200, { foods: [{ fdcId: 171477, description: 'Chicken breast, cooked', publishedDate: '2019-04-01', foodNutrients: nutrients.map(([nutrientId, value, unitName]) => ({ nutrientId, value, unitName })) }] });
  }
  return json(res, 404, { status: 0 });
}
