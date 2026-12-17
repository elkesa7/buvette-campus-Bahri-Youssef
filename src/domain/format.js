/**
 * format.js : montants et texte du reçu (RG-08). Les montants sont en centimes.
 *
 * formatAmount(cents)
 *   Renvoie le montant en TND avec 2 décimales : 585 donne « 5.85 ».
 *
 * receiptText({ totalCents, balanceCents })
 *   Renvoie le texte de l'e-mail de reçu : le total payé, le solde restant,
 *   et la mention « Solde faible » si le solde restant est inférieur à 5 TND.
 */

const LOW_BALANCE_CENTS = 500;

function formatAmount(cents) {
  const result = (cents / 100).toFixed(2);
  // console.log("formatAmount", cents);
  return result;
}

function receiptText({ totalCents, balanceCents }) {
  let text = `Total payé : ${formatAmount(totalCents)} TND. Solde restant : ${formatAmount(balanceCents)} TND.`;
  if (balanceCents < LOW_BALANCE_CENTS) {
    text += " Solde faible.";
  }
  return text;
}

module.exports = { formatAmount, receiptText };
