const {test, expect} = require('@playwright/test');

test('a consulta externa envia só o nome informado e mantém o destino', async ({page, context}) => {
  const buscas = [];
  await context.route('https://www.google.com/maps/search/**', async route => {
    buscas.push(new URL(route.request().url()));
    await route.fulfill({body:'OK'});
  });
  await page.goto('/');
  await page.locator('#destinationInput').fill('Santos');
  await page.locator('#companySearch summary').click({timeout:5000});
  const consulta = page.locator('#companyQuery');
  await consulta.fill('   ');
  await page.locator('#companySearch button').click();
  await consulta.fill('Cargas & Aço, Santos SP');
  expect(buscas).toHaveLength(0);
  await page.locator('#companySearch button').click();
  await expect.poll(()=>buscas.length).toBe(1);
  expect([...buscas[0].searchParams]).toEqual([['api','1'],['query','Cargas & Aço, Santos SP']]);
  await expect(page.locator('#destinationInput')).toHaveValue('Santos');
});

test('o menu permite pesquisar sem preencher o destino', async ({page}) => {
  await page.goto('/');
  await page.locator('#menuButton').click();
  await page.locator('#companyMenuButton').click();
  await expect(page.locator('#companyQuery')).toBeVisible();
  await expect(page.locator('#destinationInput')).toHaveValue('');
});
