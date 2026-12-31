const { test, expect } = require('@playwright/test');
const build = require('../server');

test('FenixFlix finds movies, shares direct sources and looks up episodes', async ({ browser, request }) => {
  const originalFetch = global.fetch;
  const previousManifest = process.env.FENIXFLIX_MANIFEST_URL;
  const origin = 'https://fenixflix.fenixhub.online';
  const video = 'https://media.example.test/film.mp4';
  const manifest = origin + '/test-config/manifest.json';
  const upstream = [];
  let providerLimited = false;
  global.fetch = (url, options) => {
    if (!String(url).startsWith(origin + '/')) return originalFetch(url, options);
    upstream.push(new URL(url).pathname);
    if (providerLimited) return Promise.resolve(Response.json({ streams: [
      { name: '⏳ Muitas Requisições', externalUrl: origin }
    ] }, { headers: { 'Retry-After': '120' } }));
    return Promise.resolve(Response.json({ streams: [
      { url: video, name: 'Fonte de teste', description: '720p', behaviorHints: { notWebReady: true } },
      { url: video, name: 'Duplicada' },
      { infoHash: 'sample', name: 'Torrent' },
      { url: video + '?token=secret', name: 'Privada' },
      { url: 'https://media.example.test/headers.mp4', name: 'Exige cabeçalhos', behaviorHints: { proxyHeaders: { request: { Referer: origin } } } }
    ] }));
  };
  let server, host, guest;
  try {
    process.env.FENIXFLIX_MANIFEST_URL = manifest;
    server = build(null);
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    const base = 'http://127.0.0.1:' + server.address().port;
    const config = await request.get(base + '/api/config');
    expect(await config.json()).toMatchObject({ fenixflix: true });
    expect(await config.text()).not.toContain('test-config');
    expect((await request.get(base + '/api/fenixflix/streams/series/tt0903747')).status()).toBe(400);
    expect(upstream).toEqual([]);

    host = await browser.newPage();
    guest = await browser.newPage();
    for (const [page, name] of [[host, 'Alice'], [guest, 'Bob']]) {
      await page.route('**/*', route => route.request().url().startsWith(base + '/') ? route.continue() : route.abort());
      await page.goto(base + '/?sala=fenix-test');
      await page.locator('#name').fill(name);
      await page.locator('#enter').click();
      await expect(page.locator('#room')).toBeVisible();
    }
    await host.route('**/api/movies/voice?*', route => route.fulfill({ json: { movies: [{ id: 1160419, title: 'Duna', year: '2021' }] } }));
    await host.getByRole('button', { name: 'FenixFlix', exact: true }).click();
    await host.getByLabel('Título ou código IMDb').fill('Duna');
    await host.getByRole('button', { name: 'Buscar no FenixFlix' }).click();
    await host.getByRole('button', { name: 'Duna · 2021' }).click();
    await expect(host.locator('#fenixResults button')).toHaveCount(1);
    await host.getByRole('button', { name: 'Fonte de teste 720p' }).click();
    for (const page of [host, guest]) await expect(page.locator('#v')).toHaveAttribute('src', video);

    await host.getByRole('button', { name: 'FenixFlix', exact: true }).click();
    await host.getByLabel('Título ou código IMDb').fill('tt0903747');
    await host.locator('#fenixForm select[name="type"]').selectOption('series');
    await host.getByLabel('Temporada').fill('2');
    await host.getByLabel('Episódio').fill('3');
    await host.getByRole('button', { name: 'Buscar no FenixFlix' }).click();
    await expect(host.getByRole('button', { name: 'Fonte de teste 720p' })).toBeVisible();
    expect(upstream).toEqual(['/test-config/stream/movie/tt1160419.json', '/test-config/stream/series/tt0903747%3A2%3A3.json']);

    providerLimited = true;
    await host.getByLabel('Título ou código IMDb').fill('tt0816692');
    await host.locator('#fenixForm select[name="type"]').selectOption('movie');
    const limited = host.waitForResponse(response => response.url().endsWith('/api/fenixflix/streams/movie/tt0816692'));
    await host.getByRole('button', { name: 'Buscar no FenixFlix' }).click();
    const response = await limited;
    expect(response.status()).toBe(429);
    expect(Number(response.headers()['retry-after'])).toBeGreaterThan(115);
    await expect(host.locator('#fenixError')).toContainText('O FenixFlix limitou as consultas temporariamente.');
    expect((await request.get(base + '/api/fenixflix/streams/movie/tt1160419')).status()).toBe(429);
    expect(upstream).toHaveLength(3);
  } finally {
    await Promise.all([host?.close(), guest?.close()]);
    server?.closeAllConnections();
    server?.close();
    global.fetch = originalFetch;
    if (previousManifest === undefined) delete process.env.FENIXFLIX_MANIFEST_URL;
    else process.env.FENIXFLIX_MANIFEST_URL = previousManifest;
  }
});

test('Veyra shares a personal playback URL only after confirmation', async ({ browser }) => {
  const server = build(null);
  let host, guest;
  try {
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    const base = 'http://127.0.0.1:' + server.address().port;
    const token = 'temporary-test-credential';
    const video = 'https://media.example.test/public-video.mp4';
    const address = 'https://veyra.shardweb.app/' + token + '/manifest.json';
    const privateVideo = 'https://veyra.shardweb.app/movie/test?access=private-playback-token';
    host = await browser.newPage();
    guest = await browser.newPage();
    const roomRequests = [];
    for (const [page, name] of [[host, 'Alice'], [guest, 'Bob']]) {
      page.on('websocket', socket => {
        socket.on('framesent', ({payload}) => roomRequests.push(String(payload)));
        socket.on('framereceived', ({payload}) => roomRequests.push(String(payload)));
      });
      await page.route('**/*', route => {
        const req = route.request();
        if (!req.url().startsWith(base + '/')) return route.abort();
        roomRequests.push(req.url() + (req.postData() || ''));
        return route.continue();
      });
      await page.goto(base + '/?sala=veyra-test');
      await page.locator('#name').fill(name);
      await page.locator('#enter').click();
      await expect(page.locator('#room')).toBeVisible();
    }
    await host.route('https://veyra.shardweb.app/**', route => {
      expect(new URL(route.request().url()).pathname).toBe('/' + token + '/stream/movie/tt0816692.json');
      return route.fulfill({ headers:{'Access-Control-Allow-Origin':'*'}, json:{streams:[
        { url:video, name:'Vídeo de teste' },
        { url:privateVideo, name:'Fonte privada' },
        { url:'https://media.example.test/' + token + '/film.mp4', name:'Caminho privado' },
        { url:video + '?opaque=signed-value', name:'Endereço assinado' }
      ]} });
    });
    // Four seconds of synthetic silence for exercising the browser's media controls.
    const silence = Buffer.alloc(44 + 64000);
    silence.write('RIFF', 0);
    silence.writeUInt32LE(silence.length - 8, 4);
    silence.write('WAVEfmt ', 8);
    silence.writeUInt32LE(16, 16);
    silence.writeUInt16LE(1, 20);
    silence.writeUInt16LE(1, 22);
    silence.writeUInt32LE(8000, 24);
    silence.writeUInt32LE(16000, 28);
    silence.writeUInt16LE(2, 32);
    silence.writeUInt16LE(16, 34);
    silence.write('data', 36);
    silence.writeUInt32LE(silence.length - 44, 40);
    await host.route(privateVideo, route => route.fulfill({contentType:'audio/wav', body:silence}));
    await host.getByRole('button', { name:'Veyra', exact:true }).click();
    const input = host.getByLabel('Endereço pessoal do Veyra');
    await input.fill('https://veyra.shardweb.app/manifest.json');
    await host.getByLabel('Título ou código IMDb').fill('tt0816692');
    await host.getByRole('button', { name:'Buscar no Veyra' }).click();
    await expect(host.locator('#fenixError')).toContainText('Use o endereço pessoal');
    await input.fill(address.replace('https://', 'stremio://'));
    await host.getByRole('button', { name:'Buscar no Veyra' }).click();
    await expect(host.locator('#fenixResults button')).toHaveCount(2);
    await host.getByRole('button', { name:'Fonte privada Só nesta aba' }).click();
    const privatePlayer = host.getByLabel('Player privado do Veyra');
    await expect(privatePlayer).toHaveAttribute('src', privateVideo);
    await expect.poll(() => privatePlayer.evaluate(video => video.currentTime)).toBeGreaterThan(0.25);
    await expect(guest.locator('#veyraPrivateVideo')).toHaveCount(0);
    await expect(guest.locator('#v')).not.toHaveAttribute('src', privateVideo);
    await host.getByRole('button', { name:'Voltar às fontes' }).click();
    await expect(privatePlayer).toHaveCount(0);
    await host.getByRole('button', { name:'Fonte privada Só nesta aba' }).click();
    await host.getByRole('button', { name:'Fechar', exact:true }).click();
    await expect(privatePlayer).not.toHaveAttribute('src', privateVideo);
    await host.getByRole('button', { name:'Veyra', exact:true }).click();
    await expect(input).toHaveValue(address);
    await host.getByLabel('Título ou código IMDb').fill('tt0816692');
    await host.getByRole('button', { name:'Buscar no Veyra' }).click();
    await host.getByRole('button', { name:'Vídeo de teste' }).click();
    for (const page of [host, guest]) await expect(page.locator('#v')).toHaveAttribute('src', video);
    expect(roomRequests.join(' ')).not.toContain(token);
    expect(roomRequests.join(' ')).not.toContain('private-playback-token');
    await host.getByRole('button', { name:'Veyra', exact:true }).click();
    await expect(input).toHaveValue(address);
    await guest.getByRole('button', { name:'Veyra', exact:true }).click();
    await expect(guest.getByLabel('Endereço pessoal do Veyra')).toHaveValue('');
    await guest.getByRole('button', { name:'Fechar', exact:true }).click();

    await host.getByLabel('Título ou código IMDb').fill('tt0816692');
    await host.getByRole('button', { name:'Buscar no Veyra' }).click();
    await host.getByRole('button', { name:'Fonte privada Só nesta aba' }).click();
    await guest.route(privateVideo, route => route.fulfill({contentType:'audio/wav', body:silence}));
    host.once('dialog', dialog => dialog.dismiss());
    await host.getByRole('button', { name:'Abrir no player da sala' }).click();
    await expect(guest.locator('#v')).toHaveAttribute('src', video);
    expect(roomRequests.join(' ')).not.toContain('private-playback-token');

    host.once('dialog', dialog => dialog.accept());
    await host.getByRole('button', { name:'Abrir no player da sala' }).click();
    const hostPlayer = host.locator('#v');
    const guestPlayer = guest.locator('#v');
    for (const player of [hostPlayer, guestPlayer]) await expect(player).toHaveAttribute('src', privateVideo);
    await expect(privatePlayer).toBeHidden();
    await expect(privatePlayer).not.toHaveAttribute('src', privateVideo);
    await hostPlayer.evaluate(video => video.play());
    await expect.poll(() => guestPlayer.evaluate(video => video.currentTime)).toBeGreaterThan(0.25);
    await hostPlayer.evaluate(video => video.pause());
    await expect.poll(() => guestPlayer.evaluate(video => video.paused)).toBe(true);
    expect(roomRequests.join(' ')).not.toContain(token);
  } finally {
    await Promise.all([host?.close(), guest?.close()]);
    server.closeAllConnections();
    server.close();
  }
});
