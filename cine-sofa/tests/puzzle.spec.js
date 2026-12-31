const {test, expect} = require('@playwright/test');
const build = require('../server');
const catalog = require('../public/puzzle-catalog');

test('the room shares a puzzle with current and late participants', async ({browser}) => {
  const server = build(null);
  const pages = [];
  try {
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    const base = 'http://127.0.0.1:' + server.address().port;
    const join = async name => {
      const page = await browser.newPage();
      pages.push(page);
      await page.route('**/*', route => route.request().url().startsWith(base + '/') ? route.continue() : route.abort());
      await page.goto(base + '/?sala=puzzle-test');
      await page.locator('#name').fill(name);
      await page.locator('#enter').click();
      await page.getByRole('button', {name: 'Diversão', exact: true}).click();
      await page.getByRole('button', {name: 'Quebra-cabeça', exact: true}).click();
      return page;
    };
    const host = await join('Alice');
    const guest = await join('Bob');
    const tileOrder = page => page.locator('#puzzleBoard button').evaluateAll(
      tiles => tiles.map(tile => Number(tile.getAttribute('aria-label')?.split(' ')[1]))
    );

    await expect(host.locator('#puzzleChoices input[type="radio"]')).toHaveCount(4);
    expect(catalog.images.size).toBeGreaterThan(40);
    await host.getByRole('radio', {name: 'Drive-in retrô'}).check();
    await host.getByRole('button', {name: 'Começar partida'}).click();
    await expect(guest.locator('#puzzleBoard')).toBeVisible();
    const order = await tileOrder(guest);
    expect(order.slice().sort((a, b) => a - b)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9]);

    const lateGuest = await join('Carol');
    await expect.poll(() => tileOrder(lateGuest)).toEqual(order);
    for (const page of [host, guest, lateGuest]) {
      await expect(page.getByRole('group', {name: 'Tabuleiro do quebra-cabeça: Drive-in retrô'})).toBeVisible();
      await expect(page.locator('#puzzleBoard button').first()).toHaveCSS('background-image', /retro\.webp/);
      await expect(page.locator('#puzzleChoices')).toBeHidden();
    }
    for (let position = 0; position < order.length; position++) {
      if (order[position] === position + 1) continue;
      const other = order.indexOf(position + 1);
      const tiles = guest.locator('#puzzleBoard button');
      await tiles.nth(position).click();
      await tiles.nth(other).click();
      [order[position], order[other]] = [order[other], order[position]];
      for (const page of [host, guest, lateGuest]) await expect.poll(() => tileOrder(page)).toEqual(order);
    }
    for (const page of [host, guest, lateGuest]) {
      await expect(page.getByRole('status').filter({hasText: 'Vocês montaram o quebra-cabeça'})).toBeVisible();
    }
    await guest.getByLabel('Categoria').selectOption({label: 'Paisagens (16)'});
    await expect(guest.locator('#puzzleImages input')).toHaveCount(16);
    await guest.getByRole('radio', {name: 'Lago alpino'}).check();
    await expect.poll(() => guest.locator('#puzzleImages img[src="/puzzles/paisagens-1.jpg"]').evaluate(img => img.naturalWidth)).toBeGreaterThan(0);
    await guest.getByLabel('Dificuldade').selectOption('8');
    await guest.getByRole('button', {name: 'Nova partida'}).click();
    const challenge = await tileOrder(guest);
    expect(new Set(challenge).size).toBe(64);
    for (const page of [host, guest, lateGuest]) {
      await expect(page.getByRole('group', {name: 'Tabuleiro do quebra-cabeça: Lago alpino'})).toBeVisible();
      await expect(page.locator('#puzzleStatus')).toContainText('de 64 peças no lugar');
      await expect(page.locator('#puzzleBoard button').first()).toHaveCSS('background-size', '800% 800%');
      await expect.poll(() => tileOrder(page)).toEqual(challenge);
    }
    const challengeTiles = lateGuest.locator('#puzzleBoard button');
    await challengeTiles.nth(0).click();
    await challengeTiles.nth(63).click();
    [challenge[0], challenge[63]] = [challenge[63], challenge[0]];
    await expect.poll(() => tileOrder(host)).toEqual(challenge);
  } finally {
    await Promise.all(pages.map(page => page.close()));
    server.closeAllConnections();
    server.close();
  }
});
