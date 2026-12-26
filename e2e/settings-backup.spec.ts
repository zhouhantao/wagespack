import { expect, test, type Page } from '@playwright/test';

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const saved = (page: Page) => page.evaluate(() => ({ ...localStorage }));
const display = { language: 'en', theme: 'frost', precision: 4, reduced: true, idleChat: false, mini: true };
const backup = JSON.stringify({ format: 'wagespack.settings', version: 1, display });

async function openBackup(page: Page) {
  await page.goto('/');
  await button(page, '小祖').click();
  await button(page, '桌宠信息').click();
  await button(page, '设置').click();
  await page.getByLabel('薪资金额').fill('3491.01');
  await page.getByLabel('隐藏金额').check();
  await button(page, '保存').click();
  await page.evaluate(() => {
    const prefs = JSON.parse(localStorage.getItem('wagespark.prefs')!);
    localStorage.setItem('wagespark.prefs', JSON.stringify({ ...prefs, startup: true, extra: 'test-only' }));
    localStorage.setItem('wagespark.character', JSON.stringify({ image: 'test-only' }));
    localStorage.setItem('wagespark.goals', JSON.stringify([{ name: '合成愿望', amount: '10' }]));
  });
  await page.reload();
  await button(page, '桌宠信息').click();
  await button(page, '备份与恢复').click();
}

async function chooseFile(page: Page, contents: string) {
  const chooser = page.waitForEvent('filechooser');
  await button(page, '选择备份文件').click();
  await (await chooser).setFiles({ name: 'display.json', mimeType: 'application/json', buffer: Buffer.from(contents) });
}

test('exports only display settings, previews and cancels, then restores just the confirmed fields', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 660 });
  await openBackup(page);
  const before = await saved(page);
  const download = page.waitForEvent('download');
  await button(page, '导出设置').click();
  const file = await download;
  const chunks: Buffer[] = [];
  for await (const chunk of await file.createReadStream()) chunks.push(chunk);
  const exported = Buffer.concat(chunks).toString('utf8');
  expect(JSON.parse(exported)).toEqual({
    format: 'wagespack.settings', version: 1,
    display: { language: 'zh', theme: 'paper', precision: 2, reduced: false, idleChat: true, mini: false }
  });
  await chooseFile(page, exported);
  await button(page, '取消恢复').click();
  await chooseFile(page, backup);
  await expect(page.getByRole('table')).toContainText('English');
  await expect(page.getByRole('table')).toContainText('冰川');
  expect(await saved(page)).toEqual(before);
  expect(await page.locator('.dashboard').evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
  await button(page, '取消恢复').click();
  await expect(button(page, '确认恢复')).toHaveCount(0);
  expect(await saved(page)).toEqual(before);
  await chooseFile(page, backup);
  await button(page, '确认恢复').click();
  await expect(page.getByText('Settings restored.', { exact: true })).toBeVisible();
  const after = await saved(page);
  expect(JSON.parse(after['wagespark.prefs'])).toEqual({ ...JSON.parse(before['wagespark.prefs']), ...display });
  expect({ ...after, 'wagespark.prefs': before['wagespark.prefs'] }).toEqual(before);
  await page.reload();
  await expect(page.locator('.stage')).toHaveAttribute('data-theme', 'frost');
  await expect(button(page, 'Pet dashboard')).toContainText('••••');
});

test('a bad file or failed storage write leaves all saved data intact', async ({ page }) => {
  await openBackup(page);
  const before = await saved(page);
  // A UTF-8 BOM counts as three bytes even though the decoder strips it.
  for (const invalid of ['{', '\uFEFF' + backup.padEnd(4094), backup.replace('"version":1', '"version":2'), backup.replace('"mini":true', '"startup":true')]) {
    await chooseFile(page, invalid);
    await expect(page.getByRole('alert')).toBeVisible();
    await expect(button(page, '确认恢复')).toHaveCount(0);
    expect(await saved(page)).toEqual(before);
  }
  await chooseFile(page, '\uFEFF' + backup.padEnd(4093));
  await page.evaluate(() => {
    Storage.prototype.setItem = () => { throw new DOMException('Storage full', 'QuotaExceededError'); };
  });
  await button(page, '确认恢复').click();
  await expect(page.getByRole('alert')).toContainText('未更改');
  await expect(page.locator('.stage')).toHaveAttribute('data-theme', 'paper');
  expect(await saved(page)).toEqual(before);
  await button(page, '取消恢复').click();
  await button(page, '返回').click();
  await expect(button(page, '设置')).toBeVisible();
});

test('restoring over older preferences keeps local changes made after preview', async ({ page }) => {
  await page.goto('/');
  const legacy = { character: 'girl', theme: 'night', currency: 'USD', private: false };
  await page.evaluate(prefs => {
    localStorage.setItem('wagespark.welcomed', 'true');
    localStorage.setItem('wagespark.prefs', JSON.stringify(prefs));
  }, legacy);
  await page.reload();
  await button(page, '桌宠信息').click();
  await button(page, '备份与恢复').click();
  await chooseFile(page, backup);
  await expect(page.getByRole('table')).toContainText('深夜');

  // Another window can save before its storage event reaches this preview.
  const latest = { ...legacy, private: true, startup: true, shiftReminder: true, extra: 'keep' };
  await page.evaluate(prefs => localStorage.setItem('wagespark.prefs', JSON.stringify(prefs)), latest);
  await button(page, '确认恢复').click();
  await expect(button(page, 'Pet dashboard')).toContainText('••••');
  expect(JSON.parse((await saved(page))['wagespark.prefs'])).toEqual({ ...latest, ...display });
  await page.reload();
  await expect(button(page, 'Pet dashboard')).toContainText('••••');
});

test('a damaged record in another window keeps privacy on and allows retrying the preview', async ({ context }) => {
  const other = await context.newPage();
  const page = await context.newPage();
  await openBackup(page);
  await other.goto('/');
  const replace = (text: string) => other.evaluate(value => localStorage.setItem('wagespark.prefs', value), text);
  const before = { ...JSON.parse((await saved(page))['wagespark.prefs']), mini: true };
  await replace(JSON.stringify(before));
  await expect(button(page, '桌宠信息')).toContainText('••••');
  await chooseFile(page, backup);
  await expect(page.getByRole('table')).toBeVisible();
  for (const invalid of ['{', 'null', '[]', '"broken"']) {
    await replace(invalid);
    await button(page, '确认恢复').click();
    expect((await saved(page))['wagespark.prefs']).toBe(invalid);
    await expect(page.getByRole('alert')).toContainText('未更改');
    await expect(button(page, '桌宠信息')).toContainText('••••');
  }
  await replace(JSON.stringify(before));
  await button(page, '确认恢复').click();
  await expect(page.getByText('Settings restored.', { exact: true })).toBeVisible();
  expect(JSON.parse((await saved(page))['wagespark.prefs'])).toEqual({ ...before, ...display });
  await expect(button(other, 'Pet dashboard')).toContainText('••••');
});
