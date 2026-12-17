const { test, expect } = require('@playwright/test');

/*
 * Ces tests couvrent les parcours complets d'un étudiant dans le navigateur :
 * chargement du menu, recharge de carte, commande et affichage des erreurs.
 */
test.describe('Parcours utilisateur BuvetteCampus', () => {
  /*
   * Vérifie que la page charge le menu réel de la cafétéria.
   */
  test('parcours 1 - consulter le menu', async ({ page }) => {
    await page.goto('/');

    await expect(page).toHaveTitle('BuvetteCampus');
    await expect(page.getByRole('heading', { name: 'BuvetteCampus' })).toBeVisible();
    await expect(page.getByRole('list', { name: 'Menu' })).toContainText('Sandwich thon');
    await expect(page.getByRole('list', { name: 'Menu' })).toContainText('Pizza');
    await expect(page.getByRole('list', { name: 'Menu' })).toContainText('Salade');
    await expect(page.getByRole('list', { name: 'Menu' })).toContainText('Café');
  });

  /*
   * Vérifie qu'un étudiant peut saisir son e-mail, recharger sa carte
   * et voir le nouveau solde affiché par l'interface.
   */
  test('parcours 2 - recharger une carte et consulter son solde', async ({ page }) => {
    await page.goto('/');

    await page.getByLabel('Votre e-mail').fill('e2e-recharge@test.tn');
    await page.getByLabel('Montant de la recharge').fill('10');
    await page.getByRole('button', { name: 'Recharger' }).click();

    await expect(page.getByRole('status')).toHaveText('Recharge effectuée : 10.00 TND');
    await expect(page.getByTestId('balance')).toHaveText('Solde : 10.00 TND');
  });

  /*
   * Vérifie qu'un étudiant peut recharger sa carte puis commander
   * un sandwich depuis la liste du menu.
   */
  test('parcours 3 - recharger puis commander un plat', async ({ page }) => {
    await page.goto('/');

    await page.getByLabel('Votre e-mail').fill('e2e-commande@test.tn');
    await page.getByLabel('Montant de la recharge').fill('10');
    await page.getByRole('button', { name: 'Recharger' }).click();
    await expect(page.getByTestId('balance')).toHaveText('Solde : 10.00 TND');

    const sandwich = page.locator('li', { hasText: 'Sandwich thon' });
    await sandwich.getByRole('spinbutton').fill('1');
    await page.getByRole('button', { name: 'Commander' }).click();

    await expect(page.getByRole('status')).toContainText('confirmée');
    await expect(page.getByRole('status')).toContainText('4.00 TND');
    await expect(sandwich.getByRole('spinbutton')).toHaveValue('0');
  });

  /*
   * Vérifie que l'interface affiche une erreur lorsqu'une recharge
   * ne respecte pas le montant minimum.
   */
  test('parcours 4 - refuser une recharge invalide', async ({ page }) => {
    await page.goto('/');

    await page.getByLabel('Votre e-mail').fill('e2e-erreur@test.tn');
    await page.getByLabel('Montant de la recharge').fill('4');
    await page.getByRole('button', { name: 'Recharger' }).click();

    await expect(page.getByRole('status')).toHaveText('Montant invalide');
    await expect(page.getByTestId('balance')).toHaveText('Solde : inconnu');
  });
});
