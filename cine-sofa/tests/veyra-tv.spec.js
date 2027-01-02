const { test, expect } = require('@playwright/test');
const build = require('../server');

test('Veyra live TV shares the channel and plays from each browser’s own source', async ({ browser }) => {
  const server = build(null);
  const provider = 'https://veyra.shardweb.app';
  const channel = { id: 'veyra:cartoon-network', type: 'tv', name: 'Cartoon Network' };
  const descriptor = { kind: 'veyra-title', type: 'tv', id: channel.id, live: true };
  const roomTraffic = [];
  const participants = [];
  try {
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    const base = 'http://127.0.0.1:' + server.address().port;
    const sample = await (await fetch(base + '/player-test.mp4')).arrayBuffer();
    for (const name of ['Alice', 'Bob']) {
      const page = await browser.newPage({ serviceWorkers: 'block' });
      const token = 'usr_fixture-' + name;
      const manifest = provider + '/' + token + '/manifest.json';
      const video = provider + '/live/sample.mp4?token=video-fixture-' + name;
      participants.push({ page, manifest, video });
      page.on('websocket', socket => {
        socket.on('framesent', ({ payload }) => roomTraffic.push(String(payload)));
        socket.on('framereceived', ({ payload }) => roomTraffic.push(String(payload)));
      });
      await page.route('**/*', route => {
        const req = route.request();
        if (req.url().startsWith(base + '/')) {
          roomTraffic.push(req.url() + (req.postData() || ''));
          return route.continue();
        }
        const headers = { 'Access-Control-Allow-Origin': '*' };
        if (req.url() === video) return route.fulfill({ headers, contentType: 'video/mp4', body: Buffer.from(sample) });
        if (req.url() === manifest) return route.fulfill({ headers, json: {
          name: 'Veyra', catalogs: [{ type: 'tv', id: 'channels', name: 'Canais' }], resources: ['catalog', 'stream']
        } });
        if (req.url() === provider + '/' + token + '/catalog/tv/channels.json') {
          return route.fulfill({ headers, json: { metas: [channel] } });
        }
        if (req.url() === provider + '/' + token + '/stream/tv/' + encodeURIComponent(channel.id) + '.json') {
          return route.fulfill({ headers, json: { streams: [{ url: video, name: 'Veyra FHD' }] } });
        }
        return route.abort();
      });
      await page.goto(base + '/?sala=veyra-live-test');
      await page.locator('#name').fill(name);
      await page.locator('#enter').click();
      await expect(page.locator('#room')).toBeVisible();
    }
    const [host, guest] = participants;
    await host.page.locator('#bVeyraTV').click();
    await host.page.getByLabel('Endereço pessoal do Veyra').fill(host.manifest);
    await host.page.getByRole('button', { name: 'Abrir canais' }).click();
    await host.page.getByRole('button', { name: channel.name, exact: true }).click();
    await host.page.getByRole('button', { name: 'Veyra FHD · Assistir na sala' }).click();
    await expect(host.page.locator('#v')).toHaveAttribute('src', host.video);
    await expect(guest.page.locator('#v')).not.toHaveAttribute('src', host.video);
    await guest.page.locator('#roomMediaFeedbackAction').click();
    await expect(guest.page.getByLabel('Seu endereço pessoal')).toHaveValue('');
    await guest.page.getByLabel('Seu endereço pessoal').fill(guest.manifest);
    await guest.page.getByRole('button', { name: 'Buscar minhas fontes' }).click();
    await guest.page.getByRole('button', { name: 'Veyra FHD', exact: true }).click();
    await expect(guest.page.locator('#v')).toHaveAttribute('src', guest.video);
    for (const { page } of participants) {
      await expect.poll(() => page.locator('#v').evaluate(video => video.currentTime)).toBeGreaterThan(0.25);
    }
    const traffic = roomTraffic.join('\n');
    expect(traffic).toContain(JSON.stringify(descriptor));
    expect(traffic).not.toContain('usr_fixture-');
    expect(traffic).not.toContain('video-fixture-');
  } finally {
    await Promise.all(participants.map(({page}) => page.close()));
    server.closeAllConnections();
    server.close();
  }
});
