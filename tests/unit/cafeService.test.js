const { createCafeService } = require("../../src/cafeteria/cafeService");

/*
 * Fabrique le service avec un faux dépôt de données et un faux service d'e-mail.
 * Aucun test de ce fichier ne dépend donc de PostgreSQL ou d'un serveur SMTP.
 */
function createTestContext(overrides = {}) {
  const repository = {
    findCard: jest.fn(),
    saveCard: jest.fn(),
    findDish: jest.fn(),
    placeOrder: jest.fn(),
    findOrder: jest.fn(),
    setStatus: jest.fn(),
    cancelOrder: jest.fn(),
    listOrdersByCard: jest.fn(),
    ...overrides.repository,
  };
  const mailer = {
    send: jest.fn().mockResolvedValue(undefined),
    ...overrides.mailer,
  };

  return {
    repository,
    mailer,
    service: createCafeService({ repository, mailer }),
  };
}

const card = (
  email = "sara@test.tn",
  balanceCents = 2000,
  promoUsed = false,
) => ({
  email,
  balanceCents,
  promoUsed,
});

const sandwich = { id: 1, type: "plat", priceCents: 400, stock: 20 };
const coffee = { id: 4, type: "boisson", priceCents: 150, stock: 50 };

describe("createCafeService - règles métier de la cafétéria", () => {
  /*
   * Vérifie qu'un e-mail valide est normalisé en minuscules avant l'accès au dépôt.
   */
  test("normalise un e-mail valide en minuscules", async () => {
    const { service, repository } = createTestContext();
    repository.findCard.mockResolvedValue(card());

    await service.getCard({ email: "Sara@Test.TN" });

    expect(repository.findCard).toHaveBeenCalledWith("sara@test.tn");
  });

  /*
   * Vérifie qu'un e-mail ne contenant pas le caractère @ est refusé.
   */
  test("refuse un e-mail invalide", async () => {
    const { service } = createTestContext();

    await expect(
      service.getCard({ email: "sara.test.tn" }),
    ).rejects.toMatchObject({ status: 400 });
  });

  /*
   * Vérifie qu'une carte inconnue ne peut pas être consultée.
   */
  test("refuse la consultation d’une carte inexistante avec le statut 404", async () => {
    const { service, repository } = createTestContext();
    repository.findCard.mockResolvedValue(null);

    await expect(
      service.getCard({ email: "sara@test.tn" }),
    ).rejects.toMatchObject({ status: 404 });
  });

  /*
   * Vérifie qu'une première recharge crée une carte avec le montant demandé.
   */
  test("crée une carte lors de la première recharge", async () => {
    const { service, repository } = createTestContext();
    repository.findCard.mockResolvedValue(null);

    await expect(
      service.topUp({ email: "SARA@test.tn", amount: 5 }),
    ).resolves.toEqual({ email: "sara@test.tn", balance: 5 });

    expect(repository.saveCard).toHaveBeenCalledWith({
      email: "sara@test.tn",
      balanceCents: 500,
      promoUsed: false,
    });
  });

  /*
   * Vérifie les bornes réglementaires d'une recharge.
   */
  test.each([
    [4, "refuse 4 TND"],
    [21, "refuse 21 TND"],
    [5.5, "refuse un montant non entier"],
  ])("%s", async (amount) => {
    const { service } = createTestContext();

    await expect(
      service.topUp({ email: "sara@test.tn", amount }),
    ).rejects.toMatchObject({ status: 400 });
  });

  /*
   * Vérifie qu'une recharge de 20 TND est acceptée et ajoutée au solde existant.
   */
  test("accepte une recharge de 20 TND", async () => {
    const { service, repository } = createTestContext();
    repository.findCard.mockResolvedValue(card("sara@test.tn", 1000));

    await expect(
      service.topUp({ email: "sara@test.tn", amount: 20 }),
    ).resolves.toEqual({ email: "sara@test.tn", balance: 30 });
  });

  /*
   * Vérifie qu'un solde final exactement égal à 50 TND est autorisé.
   */
  test("accepte un solde final de 50 TND", async () => {
    const { service, repository } = createTestContext();
    repository.findCard.mockResolvedValue(card("sara@test.tn", 4500));

    await expect(
      service.topUp({ email: "sara@test.tn", amount: 5 }),
    ).resolves.toEqual({ email: "sara@test.tn", balance: 50 });
  });

  /*
   * Vérifie qu'une recharge dépassant le plafond de 50 TND est refusée.
   */
  test("refuse une recharge qui dépasse 50 TND", async () => {
    const { service, repository } = createTestContext();
    repository.findCard.mockResolvedValue(card("sara@test.tn", 4000));

    await expect(
      service.topUp({ email: "sara@test.tn", amount: 20 }),
    ).rejects.toMatchObject({ status: 409 });
  });

  /*
   * Vérifie qu'une commande sans article est refusée.
   */
  test("refuse une commande vide", async () => {
    const { service, repository } = createTestContext();
    repository.findCard.mockResolvedValue(card());

    await expect(
      service.placeOrder({ email: "sara@test.tn", items: [] }),
    ).rejects.toMatchObject({ status: 400 });
  });

  /*
   * Vérifie qu'une quantité nulle, négative ou non entière est refusée.
   */
  test.each([0, -1, 1.5])(
    "refuse la quantité invalide %s",
    async (quantity) => {
      const { service, repository } = createTestContext();
      repository.findCard.mockResolvedValue(card());

      await expect(
        service.placeOrder({
          email: "sara@test.tn",
          items: [{ dishId: 1, quantity }],
        }),
      ).rejects.toMatchObject({ status: 400 });
    },
  );

  /*
   * Vérifie que le nombre total d'articles est limité à cinq.
   */
  test("refuse plus de 5 articles", async () => {
    const { service, repository } = createTestContext();
    repository.findCard.mockResolvedValue(card());

    await expect(
      service.placeOrder({
        email: "sara@test.tn",
        items: [{ dishId: 1, quantity: 6 }],
      }),
    ).rejects.toMatchObject({ status: 400 });
  });

  /*
   * Vérifie qu'un même plat ne peut pas apparaître deux fois dans une commande.
   */
  test("refuse un plat en double", async () => {
    const { service, repository } = createTestContext();
    repository.findCard.mockResolvedValue(card());

    await expect(
      service.placeOrder({
        email: "sara@test.tn",
        items: [
          { dishId: 1, quantity: 1 },
          { dishId: 1, quantity: 1 },
        ],
      }),
    ).rejects.toMatchObject({ status: 400 });
  });

  /*
   * Vérifie qu'un plat absent du catalogue est refusé.
   */
  test("refuse un plat inconnu", async () => {
    const { service, repository } = createTestContext();
    repository.findCard.mockResolvedValue(card());
    repository.findDish.mockResolvedValue(null);

    await expect(
      service.placeOrder({
        email: "sara@test.tn",
        items: [{ dishId: 99, quantity: 1 }],
      }),
    ).rejects.toMatchObject({ status: 404 });
  });

  /*
   * Vérifie qu'une quantité égale au stock disponible est acceptée.
   */
  test("accepte une commande utilisant exactement le stock disponible", async () => {
    const { service, repository } = createTestContext();
    repository.findCard.mockResolvedValue(card("sara@test.tn", 8000));
    repository.findDish.mockResolvedValue({ ...sandwich, stock: 2 });
    repository.placeOrder.mockResolvedValue({ id: 1 });

    await expect(
      service.placeOrder({
        email: "sara@test.tn",
        items: [{ dishId: 1, quantity: 2 }],
      }),
    ).resolves.toMatchObject({ id: 1, total: 8, status: "preparing" });
  });

  /*
   * Vérifie qu'une commande dépassant le stock est refusée.
   */
  test("refuse une quantité supérieure au stock", async () => {
    const { service, repository } = createTestContext();
    repository.findCard.mockResolvedValue(card());
    repository.findDish.mockResolvedValue({ ...sandwich, stock: 2 });

    await expect(
      service.placeOrder({
        email: "sara@test.tn",
        items: [{ dishId: 1, quantity: 3 }],
      }),
    ).rejects.toMatchObject({ status: 409 });
  });

  /*
   * Vérifie qu'un solde insuffisant refuse la commande sans appeler le dépôt d'écriture.
   */
  test("refuse un paiement insuffisant sans débiter la carte", async () => {
    const { service, repository } = createTestContext();
    repository.findCard.mockResolvedValue(card("sara@test.tn", 100));
    repository.findDish.mockResolvedValue(sandwich);

    await expect(
      service.placeOrder({
        email: "sara@test.tn",
        items: [{ dishId: 1, quantity: 1 }],
      }),
    ).rejects.toMatchObject({ status: 409 });

    expect(repository.placeOrder).not.toHaveBeenCalled();
  });

  /*
   * Vérifie qu'un solde exactement égal au total permet le paiement.
   */
  test("accepte un solde exactement égal au total", async () => {
    const { service, repository } = createTestContext();
    repository.findCard.mockResolvedValue(card("sara@test.tn", 400));
    repository.findDish.mockResolvedValue(sandwich);
    repository.placeOrder.mockResolvedValue({ id: 7 });

    await expect(
      service.placeOrder({
        email: "sara@test.tn",
        items: [{ dishId: 1, quantity: 1 }],
      }),
    ).resolves.toMatchObject({ id: 7, total: 4 });
  });

  /*
   * Vérifie la formule café : seul le premier café est gratuit avec un plat.
   */
  test("offre uniquement le premier café avec un plat", async () => {
    const { service, repository } = createTestContext();
    repository.findCard.mockResolvedValue(card("sara@test.tn", 1000));
    repository.findDish
      .mockResolvedValueOnce(sandwich)
      .mockResolvedValueOnce(coffee);
    repository.placeOrder.mockResolvedValue({ id: 8 });

    await expect(
      service.placeOrder({
        email: "sara@test.tn",
        items: [
          { dishId: 1, quantity: 1 },
          { dishId: 4, quantity: 2 },
        ],
      }),
    ).resolves.toMatchObject({ total: 5.5 });
  });

  /*
   * Vérifie le code ETU10 et son calcul après la formule café.
   */
  test("applique ETU10 après la formule café", async () => {
    const { service, repository } = createTestContext();
    repository.findCard.mockResolvedValue(card("sara@test.tn", 1000));
    repository.findDish
      .mockResolvedValueOnce(sandwich)
      .mockResolvedValueOnce(coffee);
    repository.placeOrder.mockResolvedValue({ id: 9 });

    await expect(
      service.placeOrder({
        email: "sara@test.tn",
        items: [
          { dishId: 1, quantity: 1 },
          { dishId: 4, quantity: 1 },
        ],
        promoCode: "ETU10",
      }),
    ).resolves.toMatchObject({ total: 3.6 });
  });

  /*
   * Vérifie qu'un code promotionnel inconnu est refusé.
   */
  test("refuse un code promo inconnu", async () => {
    const { service, repository } = createTestContext();
    repository.findCard.mockResolvedValue(card());
    repository.findDish.mockResolvedValue(sandwich);

    await expect(
      service.placeOrder({
        email: "sara@test.tn",
        items: [{ dishId: 1, quantity: 1 }],
        promoCode: "UNKNOWN",
      }),
    ).rejects.toMatchObject({ status: 400 });
  });

  /*
   * Vérifie qu'un code promotionnel déjà consommé ne peut pas être réutilisé.
   */
  test("refuse un code promo déjà utilisé", async () => {
    const { service, repository } = createTestContext();
    repository.findCard.mockResolvedValue(card("sara@test.tn", 2000, true));
    repository.findDish.mockResolvedValue(sandwich);

    await expect(
      service.placeOrder({
        email: "sara@test.tn",
        items: [{ dishId: 1, quantity: 1 }],
        promoCode: "ETU10",
      }),
    ).rejects.toMatchObject({ status: 400 });
  });

  /*
   * Vérifie le contenu du reçu et le sujet du faux e-mail après une commande.
   */
  test("envoie un reçu avec le sujet, le total et le solde restant", async () => {
    const { service, repository, mailer } = createTestContext();
    repository.findCard.mockResolvedValue(card("sara@test.tn", 1000));
    repository.findDish.mockResolvedValue(sandwich);
    repository.placeOrder.mockResolvedValue({ id: 10 });

    await service.placeOrder({
      email: "sara@test.tn",
      items: [{ dishId: 1, quantity: 1 }],
    });

    expect(mailer.send).toHaveBeenCalledWith(
      expect.objectContaining({
        to: "sara@test.tn",
        subject: "Commande 10 confirmée",
        text: expect.stringContaining("Total payé : 4.00 TND"),
      }),
    );
    expect(mailer.send.mock.calls[0][0].text).toContain(
      "Solde restant : 6.00 TND",
    );
  });

  /*
   * Vérifie que la mention Solde faible est ajoutée sous le seuil de 5 TND.
   */
  test("ajoute la mention Solde faible quand le solde restant est inférieur à 5 TND", async () => {
    const { service, repository, mailer } = createTestContext();
    repository.findCard.mockResolvedValue(card("sara@test.tn", 800));
    repository.findDish.mockResolvedValue(sandwich);
    repository.placeOrder.mockResolvedValue({ id: 11 });

    await service.placeOrder({
      email: "sara@test.tn",
      items: [{ dishId: 1, quantity: 1 }],
    });

    expect(mailer.send.mock.calls[0][0].text).toContain("Solde faible");
  });

  /*
   * Vérifie qu'une panne d'e-mail ne rend pas la commande invalide.
   */
  test("conserve la commande et retourne emailSent à false si l’e-mail échoue", async () => {
    const { service, repository } = createTestContext({
      mailer: {
        send: jest.fn().mockRejectedValue(new Error("SMTP indisponible")),
      },
    });
    repository.findCard.mockResolvedValue(card("sara@test.tn", 1000));
    repository.findDish.mockResolvedValue(sandwich);
    repository.placeOrder.mockResolvedValue({ id: 12 });

    await expect(
      service.placeOrder({
        email: "sara@test.tn",
        items: [{ dishId: 1, quantity: 1 }],
      }),
    ).resolves.toMatchObject({
      id: 12,
      status: "preparing",
      emailSent: false,
    });
  });

  /*
   * Vérifie le passage d'une commande en préparation au statut servie.
   */
  test("passe une commande en préparation au statut served", async () => {
    const { service, repository } = createTestContext();
    repository.findOrder.mockResolvedValue({ id: 13, status: "preparing" });

    await expect(service.serveOrder({ id: 13 })).resolves.toEqual({
      id: 13,
      status: "served",
    });
    expect(repository.setStatus).toHaveBeenCalledWith(13, "served");
  });

  /*
   * Vérifie qu'une commande servie ne peut plus changer de statut.
   */
  test("refuse de servir une commande déjà servie", async () => {
    const { service, repository } = createTestContext();
    repository.findOrder.mockResolvedValue({ id: 14, status: "served" });

    await expect(service.serveOrder({ id: 14 })).rejects.toMatchObject({
      status: 409,
    });
  });

  /*
   * Vérifie qu'une commande en préparation peut être annulée et remboursée.
   */
  test("annule une commande en préparation et retourne son remboursement", async () => {
    const { service, repository } = createTestContext();
    repository.findOrder.mockResolvedValue({
      id: 15,
      status: "preparing",
      totalCents: 650,
    });

    await expect(service.cancelOrder({ id: 15 })).resolves.toEqual({
      id: 15,
      status: "cancelled",
      refund: 6.5,
    });
    expect(repository.cancelOrder).toHaveBeenCalledWith(15);
  });

  /*
   * Vérifie qu'une commande servie ou déjà annulée ne peut pas être annulée.
   */
  test.each(["served", "cancelled"])(
    "refuse l’annulation d’une commande %s",
    async (status) => {
      const { service, repository } = createTestContext();
      repository.findOrder.mockResolvedValue({
        id: 16,
        status,
        totalCents: 400,
      });

      await expect(service.cancelOrder({ id: 16 })).rejects.toMatchObject({
        status: 409,
      });
    },
  );

  /*
   * Vérifie que l'historique est demandé pour la carte normalisée et transformé en TND.
   */
  test("retourne l’historique de la carte dans le format attendu", async () => {
    const { service, repository } = createTestContext();
    repository.findCard.mockResolvedValue(card("sara@test.tn", 1000));
    repository.listOrdersByCard.mockResolvedValue([
      { id: 2, totalCents: 650, status: "preparing" },
      { id: 1, totalCents: 400, status: "cancelled" },
    ]);

    await expect(
      service.listOrders({ email: "SARA@TEST.TN" }),
    ).resolves.toEqual([
      { id: 2, total: 6.5, status: "preparing" },
      { id: 1, total: 4, status: "cancelled" },
    ]);
    expect(repository.listOrdersByCard).toHaveBeenCalledWith("sara@test.tn");
  });
});
