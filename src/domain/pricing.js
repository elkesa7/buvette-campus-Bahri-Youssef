/**
 * pricing.js : calcul du total d'une commande (RG-05 et RG-06). Les montants sont en centimes.
 *
 * computeTotal({ lines, promoApplied })
 *   lines        : [{ type, priceCents, quantity }]
 *   promoApplied : vrai si le code promo ETU10 est utilisé
 *   Renvoie { subtotal, coffeeDiscount, promoDiscount, total } :
 *   - subtotal       : somme des lignes, sans aucune réduction
 *   - coffeeDiscount : le prix d'un café si la commande contient un plat et un café, sinon 0
 *   - promoDiscount  : 10 % de (subtotal - coffeeDiscount) si le code est utilisé, sinon 0
 *   - total          : subtotal - coffeeDiscount - promoDiscount
 */

function computeTotal({ lines, promoApplied }) {
  const subtotal = lines.reduce((sum, line) => sum + line.priceCents * line.quantity, 0);

  const hasMeal = lines.some((line) => line.type === 'plat');
  const drink = lines.find((line) => line.type === 'boisson');
  const coffeeDiscount = hasMeal && drink ? drink.priceCents : 0;

  const afterOffer = subtotal - coffeeDiscount;
  const promoDiscount = promoApplied ? afterOffer / 10 : 0;

  return { subtotal, coffeeDiscount, promoDiscount, total: afterOffer - promoDiscount };
}

module.exports = { computeTotal };
