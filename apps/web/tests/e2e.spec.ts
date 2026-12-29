import { test, expect } from '@playwright/test';

test('Alur E2E: Login -> Template -> Penerima -> Broadcast -> Sertifikat -> Logout', async ({
  page,
}) => {
  const tag = Date.now();

  await page.goto('/');
  await page.getByRole('link', { name: 'Masuk' }).click();
  await expect(page).toHaveURL(/\/login$/);

  await page.getByLabel('Email').fill('superadmin@gomail.local');
  await page.getByLabel('Password').fill('SuperAdmin123!');
  await page.getByRole('button', { name: 'Masuk' }).click();

  await expect(page).toHaveURL(/\/dashboard$/);
  await expect(page.getByRole('heading', { name: 'Dashboard Analytics' })).toBeVisible();

  await page.getByRole('link', { name: 'Template', exact: true }).click();
  await expect(page).toHaveURL(/\/dashboard\/template$/);
  const tplTitle = `Template E2E ${tag}`;
  await page.getByLabel('Judul Template').fill(tplTitle);
  await page.getByLabel('Subjek Email').fill('Sertifikat {{nama}}');
  await page.getByRole('button', { name: 'Simpan Template' }).click();
  await expect(page.getByRole('heading', { name: tplTitle })).toBeVisible();

  await page.getByRole('link', { name: 'Penerima', exact: true }).click();
  await expect(page).toHaveURL(/\/dashboard\/penerima$/);
  const recName = `Peserta E2E ${tag}`;
  await page.getByLabel('Nama').fill(recName);
  await page.getByLabel('Email').fill(`e2e-${tag}@example.com`);
  await page.getByRole('button', { name: 'Tambah' }).click();
  await expect(page.getByText(recName)).toBeVisible();

  await page.getByRole('link', { name: 'Broadcast', exact: true }).click();
  await expect(page).toHaveURL(/\/dashboard\/broadcast$/);
  const bTitle = `Broadcast E2E ${tag}`;
  await page.getByLabel('Judul Broadcast').fill(bTitle);
  await page.getByLabel('Template Email').selectOption({ label: tplTitle });
  await page.getByLabel(new RegExp(recName)).check();
  await page.getByRole('button', { name: 'Buat & Kirim' }).click();
  await expect(page.getByText(/Terkirim: 1/)).toBeVisible();

  await page.getByRole('link', { name: 'Sertifikat', exact: true }).click();
  await expect(page).toHaveURL(/\/dashboard\/sertifikat$/);
  await expect(page.getByText(bTitle).first()).toBeVisible();

  const pdfHref = await page
    .locator('tr', { hasText: bTitle })
    .first()
    .getByRole('link', { name: 'Unduh PDF' })
    .getAttribute('href');
  expect(pdfHref).toBeTruthy();
  const pdfRes = await page.request.get(pdfHref!);
  expect(pdfRes.status()).toBe(200);
  expect(pdfRes.headers()['content-type']).toContain('application/pdf');

  await page.getByRole('button', { name: 'Keluar' }).click();
  await expect(page).toHaveURL(/\/login$/);
  await page.goto('/dashboard');
  await expect(page).toHaveURL(/\/login$/);
});
