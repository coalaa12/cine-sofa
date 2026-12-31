const {test, expect} = require('@playwright/test');
const build = require('../server');
const catalog = require('../public/puzzle-catalog');

test('players drag, place and share puzzle pieces with current and late participants', async ({browser}) => {
  const server = build(null);
  const pages = [];
  try {
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    const base = 'http://127.0.0.1:' + server.address().port;
    const join = async (name, hasTouch = false, room = 'puzzle-test') => {
      const page = await browser.newPage({hasTouch});
      pages.push(page);
      await page.route('**/*', route => route.request().url().startsWith(base + '/') ? route.continue() : route.abort());
      await page.goto(base + '/?sala=' + room);
      await page.locator('#name').fill(name);
      await page.locator('#enter').click();
      await page.getByRole('button', {name: 'Diversão', exact: true}).click();
      await page.getByRole('button', {name: 'Quebra-cabeça', exact: true}).click();
      return page;
    };
    const host = await join('Alice');
    const guest = await join('Bob', true);
    const piece = (page, index) => page.locator('[data-puzzle-piece="' + index + '"]');
    const slot = (page, index) => page.locator('[data-puzzle-slot="' + index + '"]');
    const center = async element => {
      const {x, y, width, height} = await element.boundingBox();
      return {x: Math.round(x + width / 2), y: Math.round(y + height / 2)};
    };
    const drag = async (page, index, target, touch = false) => {
      await piece(page, index).scrollIntoViewIfNeeded();
      const from = await center(piece(page, index));
      const to = await center(slot(page, target));
      if (touch) {
        const cdp = await page.context().newCDPSession(page);
        await cdp.send('Input.dispatchTouchEvent', {type:'touchStart', touchPoints:[from]});
        await cdp.send('Input.dispatchTouchEvent', {type:'touchMove', touchPoints:[to]});
        await cdp.send('Input.dispatchTouchEvent', {type:'touchEnd', touchPoints:[]});
        await cdp.detach();
      } else {
        await page.mouse.move(from.x, from.y);
        await page.mouse.down();
        await page.mouse.move(to.x, to.y, {steps: 8});
        await page.mouse.up();
      }
    };

    await expect(host.locator('#puzzleChoices input[type="radio"]')).toHaveCount(4);
    expect(catalog.images.size).toBeGreaterThan(60);
    await guest.getByRole('radio', {name: 'Drive-in retrô'}).check();
    await guest.getByRole('button', {name: 'Votar nesta imagem'}).click();
    await expect(host.locator('#puzzleVotes')).toContainText('Drive-in retrô');
    await host.getByRole('button', {name: 'Começar partida'}).click();
    await expect(guest.locator('#puzzleBoard')).toBeVisible();
    await expect(guest.locator('#puzzleTray button')).toHaveCount(9);

    await drag(host, 0, 1);
    await expect(host.locator('#puzzleFeedback')).toContainText('não encaixa');
    await expect(guest.locator('#puzzleStatus')).toContainText('0 de 9');
    const from = await center(piece(host, 0));
    const to = await center(slot(host, 0));
    await host.mouse.move(from.x, from.y);
    await host.mouse.down();
    await host.mouse.move(to.x, to.y);
    await expect(slot(guest, 0).locator('.puzzle-remote-move')).toContainText('Alice');
    await host.mouse.up();
    await expect(guest.locator('#puzzleStatus')).toContainText('1 de 9');
    await drag(guest, 1, 1, true);
    await expect(host.locator('#puzzleStatus')).toContainText('2 de 9');
    const lateGuest = await join('Carol');
    for (const page of [host, guest, lateGuest]) {
      await expect(page.getByRole('group', {name: 'Tabuleiro do quebra-cabeça: Drive-in retrô'})).toBeVisible();
      await expect(slot(page, 0).locator('image')).toHaveAttribute('href', '/club-covers/retro.webp');
      await expect(slot(page, 1)).toBeDisabled();
      await expect(page.locator('#puzzleTray button')).toHaveCount(7);
      await expect(page.locator('#puzzleChoices')).toBeHidden();
    }
    await Promise.all([piece(host, 2).click(), piece(lateGuest, 3).click()]);
    await Promise.all([slot(host, 2).click(), slot(lateGuest, 3).click()]);
    for (let index = 4; index < 9; index++) {
      await piece(lateGuest, index).click();
      await slot(lateGuest, index).click();
      await expect(slot(host, index)).toBeDisabled();
    }
    for (const page of [host, guest, lateGuest]) {
      await expect(page.getByRole('status').filter({hasText: 'Vocês montaram o quebra-cabeça'})).toBeVisible();
    }
    await guest.getByLabel('Categoria').selectOption({label: 'Quadros famosos (7)'});
    await expect(guest.locator('#puzzleImages input')).toHaveCount(7);
    await guest.getByRole('radio', {name: 'A Grande Onda de Kanagawa'}).check();
    await expect.poll(() => guest.locator('#puzzleImages img[src="/puzzles/grande-onda.jpg"]').evaluate(img => img.naturalWidth)).toBeGreaterThan(0);
    await guest.getByLabel('Dificuldade').selectOption('8');
    await guest.getByRole('button', {name: 'Nova partida'}).click();
    for (const page of [host, guest, lateGuest]) {
      await expect(page.getByRole('group', {name: 'Tabuleiro do quebra-cabeça: A Grande Onda de Kanagawa'})).toBeVisible();
      await expect(page.locator('#puzzleStatus')).toContainText('0 de 64 peças encaixadas');
      await expect(page.locator('#puzzleBoard button')).toHaveCount(64);
      await expect(page.locator('#puzzleTray button')).toHaveCount(64);
    }
    await piece(lateGuest, 63).click();
    await slot(lateGuest, 63).click();
    await expect(slot(host, 63)).toBeDisabled();

    const artHost = await join('Alice', false, 'puzzle-museum');
    const artGuest = await join('Bob', true, 'puzzle-museum');
    const museum = await (await artGuest.request.get(base + '/api/integrations/museum?page=2')).json();
    expect(museum.items).toHaveLength(24);
    expect(museum.more).toBe(false);
    await artGuest.getByLabel('Categoria').selectOption('museum');
    await expect(artGuest.locator('#puzzleImages input')).toHaveCount(24);
    await artGuest.getByRole('button', {name: 'Mais obras'}).click();
    await expect(artGuest.locator('#puzzleMuseumStatus')).toContainText('página 2');
    await artGuest.getByRole('radio', {name: museum.items[0].title, exact:true}).check();
    await artGuest.getByRole('button', {name: 'Começar partida'}).click();
    for (const page of [artHost, artGuest]) {
      await expect(page.getByRole('group', {name:'Tabuleiro do quebra-cabeça: ' + museum.items[0].title})).toBeVisible();
      await expect(piece(page, 0).locator('image')).toHaveAttribute('href',museum.items[0].url);
    }
    await piece(artGuest, 0).click();
    await slot(artGuest, 0).click();
    await expect(slot(artHost, 0)).toBeDisabled();
  } finally {
    await Promise.all(pages.map(page => page.close()));
    server.closeAllConnections();
    server.close();
  }
});
