const { PostgreSqlContainer } = require('@testcontainers/postgresql');
const { Pool } = require('pg');
const request = require('supertest');
const { createApp } = require('../../src/app');
const { initDb } = require('../../src/db/init');

jest.setTimeout(60_000);

/*
 * Ces tests utilisent un vrai serveur PostgreSQL lancé dans un conteneur.
 * Seul l'envoi d'e-mail est remplacé par un faux service, car il ne fait pas
 * partie de l'intégration avec la base de données.
 */
describe('API BuvetteCampus avec PostgreSQL', () => {
  let container;
  let pool;
  let app;
  let mailer;

  /*
   * Démarre PostgreSQL, initialise le schéma et construit l'application API.
   */
  beforeAll(async () => {
    container = await new PostgreSqlContainer('postgres:16-alpine').start();

    pool = new Pool({
      host: container.getHost(),
      port: container.getPort(),
      database: container.getDatabase(),
      user: container.getUsername(),
      password: container.getPassword(),
    });

    mailer = { send: jest.fn().mockResolvedValue(undefined) };
    await initDb(pool);
    app = createApp({ pool, mailer });
  });

  /*
   * Recrée les données de départ avant chaque test pour isoler les scénarios.
   */
  beforeEach(async () => {
    await initDb(pool);
    mailer.send.mockClear();
  });

  /*
   * Ferme la connexion PostgreSQL et arrête le conteneur après les tests.
   */
  afterAll(async () => {
    await pool.end();
    await container.stop();
  });

  /*
   * Vérifie que l'API retourne le menu réellement lu depuis PostgreSQL.
   */
  test('GET /menu retourne les quatre plats du menu', async () => {
    const response = await request(app)
      .get('/menu')
      .expect(200);

    expect(response.body).toHaveLength(4);
    expect(response.body[0]).toEqual({
      id: 1,
      name: 'Sandwich thon',
      type: 'plat',
      price: 4,
      stock: 20,
    });
  });

  /*
   * Vérifie qu'une recharge est persistée dans la vraie base PostgreSQL.
   */
  test('POST /cards/:email/topups crée et recharge une carte', async () => {
    const topUpResponse = await request(app)
      .post('/cards/Sara@Test.tn/topups')
      .send({ amount: 10 })
      .expect(200);

    expect(topUpResponse.body).toEqual({
      email: 'sara@test.tn',
      balance: 10,
    });

    const cardResponse = await request(app)
      .get('/cards/sara@test.tn')
      .expect(200);

    expect(cardResponse.body).toEqual({
      email: 'sara@test.tn',
      balance: 10,
    });
  });

  /*
   * Vérifie qu'une commande est enregistrée, payée et visible dans l'historique.
   */
  test('POST /orders débite la carte et GET /cards/:email/orders retourne la commande', async () => {
    await request(app)
      .post('/cards/student@test.tn/topups')
      .send({ amount: 10 })
      .expect(200);

    const orderResponse = await request(app)
      .post('/orders')
      .send({
        email: 'student@test.tn',
        items: [{ dishId: 1, quantity: 1 }],
      })
      .expect(201);

    expect(orderResponse.body).toMatchObject({
      email: 'student@test.tn',
      total: 4,
      status: 'preparing',
    });
    expect(orderResponse.body.id).toEqual(expect.any(Number));

    const cardResponse = await request(app)
      .get('/cards/student@test.tn')
      .expect(200);
    expect(cardResponse.body.balance).toBe(6);

    const historyResponse = await request(app)
      .get('/cards/student@test.tn/orders')
      .expect(200);
    expect(historyResponse.body).toEqual([
      {
        id: orderResponse.body.id,
        total: 4,
        status: 'preparing',
      },
    ]);
  });

  /*
   * Vérifie le changement de statut d'une commande avec l'API.
   */
  test('PATCH /orders/:id/serve passe une commande au statut served', async () => {
    await request(app)
      .post('/cards/serve@test.tn/topups')
      .send({ amount: 10 })
      .expect(200);

    const orderResponse = await request(app)
      .post('/orders')
      .send({
        email: 'serve@test.tn',
        items: [{ dishId: 4, quantity: 1 }],
      })
      .expect(201);

    const serveResponse = await request(app)
      .patch(`/orders/${orderResponse.body.id}/serve`)
      .expect(200);

    expect(serveResponse.body).toEqual({
      id: orderResponse.body.id,
      status: 'served',
    });
  });

  /*
   * Vérifie qu'une annulation rembourse la carte et remet le stock du plat.
   */
  test('DELETE /orders/:id annule la commande, rembourse et restaure le stock', async () => {
    await request(app)
      .post('/cards/cancel@test.tn/topups')
      .send({ amount: 10 })
      .expect(200);

    const orderResponse = await request(app)
      .post('/orders')
      .send({
        email: 'cancel@test.tn',
        items: [{ dishId: 1, quantity: 1 }],
      })
      .expect(201);

    const cancelResponse = await request(app)
      .delete(`/orders/${orderResponse.body.id}`)
      .expect(200);

    expect(cancelResponse.body).toEqual({
      id: orderResponse.body.id,
      status: 'cancelled',
      refund: 4,
    });

    const cardResponse = await request(app)
      .get('/cards/cancel@test.tn')
      .expect(200);
    expect(cardResponse.body.balance).toBe(10);

    const menuResponse = await request(app)
      .get('/menu')
      .expect(200);
    expect(menuResponse.body.find((dish) => dish.id === 1).stock).toBe(20);
  });
});
