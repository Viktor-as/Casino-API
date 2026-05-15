require("dotenv").config();

const express = require("express");
const cors = require("cors");
const cookieParser = require("cookie-parser");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const { faker } = require("@faker-js/faker");
const swaggerJsdoc = require("swagger-jsdoc");
const swaggerUi = require("swagger-ui-express");
const euroleagueEvents = require("./data/euroleague.json");
const eurovisionEvents = require("./data/eurovision.json");

if (!process.env.JWT_SECRET) {
  console.error("JWT_SECRET is required in .env");
  process.exit(1);
}

if (!process.env.CORS_ORIGIN) {
  console.error("CORS_ORIGIN is required in .env");
  process.exit(1);
}

const JWT_SECRET = process.env.JWT_SECRET;
const allowedOrigins = process.env.CORS_ORIGIN.split(",").map((o) => o.trim());
const COOKIE_NAME = process.env.COOKIE_NAME || "token";
const JWT_EXPIRES_IN = process.env.JWT_EXPIRES_IN || "10m";
const BCRYPT_ROUNDS = Number(process.env.BCRYPT_ROUNDS) || 12;
// Keep aligned with JWT_EXPIRES_IN (default 10 minutes)
const COOKIE_MAX_AGE = 10 * 60 * 1000;

const cookieOptions = {
  httpOnly: true,
  secure: process.env.NODE_ENV === "production",
  sameSite: "strict",
  path: "/",
  maxAge: COOKIE_MAX_AGE,
};

const app = express();
const port = 3000;

app.use(
  cors({
    origin: (origin, cb) => {
      if (!origin || allowedOrigins.includes(origin)) return cb(null, true);
      cb(new Error("Not allowed by CORS"));
    },
    credentials: true,
  }),
);
app.use(express.json());
app.use(cookieParser());

const players = [];

function hashPassword(plain) {
  return bcrypt.hash(plain, BCRYPT_ROUNDS);
}

function verifyPassword(plain, hash) {
  return bcrypt.compare(plain, hash);
}

function signToken(playerId) {
  return jwt.sign({ sub: playerId }, JWT_SECRET, { expiresIn: JWT_EXPIRES_IN });
}

function setAuthCookie(res, token) {
  res.cookie(COOKIE_NAME, token, cookieOptions);
}

function clearAuthCookie(res) {
  res.clearCookie(COOKIE_NAME, { path: "/", httpOnly: true, sameSite: "strict" });
}

function playerAuthResponse(player) {
  return {
    name: player.name,
    email: player.email,
    balance: player.balance,
    currency: player.currency,
    bets: player.bets,
    transactions: player.transactions,
  };
}

function authenticatePlayer(req, res, next) {
  const token = req.cookies[COOKIE_NAME];
  if (!token) return res.status(401).json({ message: "Invalid token" });

  try {
    const payload = jwt.verify(token, JWT_SECRET);
    const player = players.find((p) => p.id === payload.sub);
    if (!player) return res.status(401).json({ message: "Invalid token" });
    req.player = player;
    next();
  } catch {
    return res.status(401).json({ message: "Invalid token" });
  }
}

app.post("/register", async (req, res) => {
  const { name, email, password, confirmPassword } = req.body;
  const id = faker.string.uuid();

  if (players.find((player) => player.email === email))
    return res.status(400).json({ message: "Email already registered" });

  if (password !== confirmPassword)
    return res.status(400).json({ message: "Passwords do not match" });

  const passwordHash = await hashPassword(password);

  const player = {
    id,
    name,
    email,
    password: passwordHash,
    balance: 1000,
    currency: "EUR",
    bets: [],
    transactions: [],
  };

  players.push(player);

  setAuthCookie(res, signToken(id));

  res.json(playerAuthResponse(player));
});

app.post("/login", async (req, res) => {
  const { email, password } = req.body;

  const player = players.find((p) => p.email === email);

  if (!player || !(await verifyPassword(password, player.password)))
    return res.status(400).json({ message: "Invalid email or password" });

  setAuthCookie(res, signToken(player.id));

  res.json(playerAuthResponse(player));
});

app.get("/me", authenticatePlayer, (req, res) => {
  res.json(playerAuthResponse(req.player));
});

app.post("/logout", (req, res) => {
  clearAuthCookie(res);
  res.json({ message: "Logged out" });
});

app.post("/bet", authenticatePlayer, (req, res) => {
  const { amount } = req.body;
  const player = req.player;

  if (player.balance < amount) return res.status(400).json({ message: "Insufficient balance" });

  if (amount < 1) return res.status(400).json({ message: "Minimum bet amount is 1" });

  const isWin = Math.random() < 0.3;
  const betTransactionId = faker.string.uuid();

  player.balance = player.balance - amount;

  if (isWin) player.balance = player.balance + amount * 2;

  player.transactions.push({
    id: betTransactionId,
    amount,
    type: "bet",
    createdAt: new Date(),
  });

  if (isWin)
    player.transactions.push({
      id: faker.string.uuid(),
      amount: amount * 2,
      type: "win",
      createdAt: new Date(),
    });

  player.bets.push({
    id: betTransactionId,
    amount,
    status: isWin ? "win" : "lost",
    createdAt: new Date(),
    winAmount: isWin ? amount * 2 : null,
  });

  res.json({
    transactionId: betTransactionId,
    currency: "EUR",
    balance: player.balance,
    winAmount: isWin ? amount * 2 : null,
  });
});

app.get("/my-bets", authenticatePlayer, (req, res) => {
  const { id, status, page, limit } = req.query;
  const player = req.player;

  if (!page || !limit) return res.status(400).json({ message: "Invalid parameters" });

  const bets = player.bets
    .filter((bet) => (!id || bet.id === id) && (!status || bet.status === status) && bet)
    .sort((a, b) => b.createdAt - a.createdAt);

  const total = bets.length;
  const data = bets.slice((page - 1) * limit, page * limit);

  res.json({
    data,
    total,
    page: Number(page),
    limit: Number(limit),
  });
});

app.delete("/my-bet/:id", authenticatePlayer, (req, res) => {
  const { id } = req.params;
  const player = req.player;

  const bet = player.bets.find((bet) => bet.id === id);

  if (!bet) return res.status(404).json({ message: "Bet not found" });

  if (bet.status === "canceled") return res.status(400).json({ message: "Bet already canceled" });

  if (bet.status === "win" && player.balance < bet.amount)
    return res.status(400).json({ message: "Bet already completed" });

  player.balance += bet.amount;
  bet.status = "canceled";

  player.transactions.push({
    id: faker.string.uuid(),
    amount: bet.amount,
    type: "cancel",
    createdAt: new Date(),
  });

  res.json({
    transactionId: id,
    balance: player.balance,
    currency: player.currency,
  });
});

app.get("/my-transactions", authenticatePlayer, (req, res) => {
  const { id, type, page, limit } = req.query;
  const player = req.player;

  if (!page || !limit) return res.status(400).json({ message: "Invalid parameters" });

  const transactions = player.transactions
    .filter(
      (transaction) =>
        (!id || transaction.id === id) && (!type || transaction.type === type) && transaction,
    )
    .sort((a, b) => b.createdAt - a.createdAt);

  const total = transactions.length;
  const data = transactions.slice((page - 1) * limit, page * limit);

  res.json({
    data,
    total,
    page: Number(page),
    limit: Number(limit),
  });
});

app.get("/events/euroleague", (req, res) => {
  res.json(euroleagueEvents);
});

app.get("/events/eurovision", (req, res) => {
  res.json(eurovisionEvents);
});

app.use(
  "/docs",
  swaggerUi.serve,
  swaggerUi.setup(
    swaggerJsdoc({
      swaggerDefinition: {
        openapi: "3.0.0",
        info: {
          title: "Wallet Mock API",
          version: "1.0.0",
        },
      },
      apis: ["api.js"],
    }),
  ),
);

app.listen(port, () => console.log(`Listening: http://localhost:${port}! ✨👋🌍`));

/**
 * @swagger
 * components:
 *   securitySchemes:
 *    cookieAuth:
 *     type: apiKey
 *     in: cookie
 *     name: token
 *   schemas:
 *     RegisterPlayerDto:
 *       type: object
 *       required:
 *         - name
 *         - email
 *         - password
 *         - confirmPassword
 *       properties:
 *         name:
 *           type: string
 *         email:
 *           type: string
 *         password:
 *           type: string
 *         confirmPassword:
 *           type: string
 *     PlayerAuthResponseDto:
 *       type: object
 *       properties:
 *         name:
 *           type: string
 *         email:
 *           type: string
 *         balance:
 *           type: integer
 *         currency:
 *           type: string
 *         bets:
 *           type: array
 *           items:
 *             $ref: '#/components/schemas/MyBetsResponseDto'
 *         transactions:
 *           type: array
 *           items:
 *             $ref: '#/components/schemas/MyTransactionResponseDto'
 *     LoginDto:
 *       type: object
 *       required:
 *         - email
 *         - password
 *       properties:
 *         email:
 *           type: string
 *         password:
 *           type: string
 *     BetDto:
 *       type: object
 *       required:
 *         - amount
 *       properties:
 *         amount:
 *           type: number
 *           description: Bet amount
 *     BetResponseDto:
 *       type: object
 *       properties:
 *         transactionId:
 *           type: string
 *         currency:
 *           type: string
 *         balance:
 *           type: number
 *         winAmount:
 *           type: number
 *     MyBetsResponseDto:
 *        type: object
 *        properties:
 *         id:
 *           type: string
 *         createdAt:
 *           type: string
 *         amount:
 *           type: number
 *         winAmount:
 *           type: number
 *         status:
 *           type: string
 *     MyTransactionResponseDto:
 *        type: object
 *        properties:
 *         id:
 *           type: string
 *         createdAt:
 *           type: string
 *         amount:
 *           type: number
 *         type:
 *           type: string
 *     PaginateTransactionResponseDto:
 *        type: object
 *        properties:
 *         data:
 *           type: array
 *           items:
 *            $ref: '#/components/schemas/MyTransactionResponseDto'
 *         total:
 *           type: number
 *         page:
 *           type: number
 *         limit:
 *           type: number
 *     PaginateResponseDto:
 *        type: object
 *        properties:
 *         data:
 *           type: array
 *           items:
 *            $ref: '#/components/schemas/MyBetsResponseDto'
 *         total:
 *           type: number
 *         page:
 *           type: number
 *         limit:
 *           type: number
 *     CancelBetResponseDto:
 *        type: object
 *        properties:
 *         transactionId:
 *           type: string
 *         balance:
 *           type: number
 *         currency:
 *           type: string
 *     EuroleagueMatchDto:
 *       type: object
 *       properties:
 *         team1:
 *           type: string
 *         team1WinRate:
 *           type: number
 *         team1BetMultiplier:
 *           type: number
 *         team2:
 *           type: string
 *         team2WinRate:
 *           type: number
 *         team2BetMultiplier:
 *           type: number
 *         eventDate:
 *           type: string
 *     EuroleagueEventsDto:
 *       type: object
 *       properties:
 *         category:
 *           type: string
 *         description:
 *           type: string
 *         matches:
 *           type: array
 *           items:
 *             $ref: '#/components/schemas/EuroleagueMatchDto'
 *     EurovisionPredictionDto:
 *       type: object
 *       properties:
 *         country:
 *           type: string
 *         artists:
 *           type: string
 *         song:
 *           type: string
 *         winRatePercentage:
 *           type: number
 *         betMultiplier:
 *           type: number
 *     EurovisionEventsDto:
 *       type: object
 *       properties:
 *         category:
 *           type: string
 *         predictions:
 *           type: array
 *           items:
 *             $ref: '#/components/schemas/EurovisionPredictionDto'
 *
 * /register:
 *   post:
 *     summary: Creates a new player
 *     tags: [Auth]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/RegisterPlayerDto'
 *     responses:
 *       201:
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/PlayerAuthResponseDto'
 * /login:
 *   post:
 *     summary: Logs in the player
 *     tags: [Auth]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/LoginDto'
 *     responses:
 *       201:
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/PlayerAuthResponseDto'
 * /me:
 *   get:
 *     summary: Returns the current logged-in player
 *     tags: [Auth]
 *     security:
 *       - cookieAuth: []
 *     responses:
 *       200:
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/PlayerAuthResponseDto'
 *       401:
 *         description: Invalid token
 * /logout:
 *   post:
 *     summary: Logs out the player
 *     tags: [Auth]
 *     responses:
 *       200:
 *         description: Logged out
 *
 * /bet:
 *   post:
 *     summary: Places a bet
 *     tags: [Bet]
 *     security:
 *       - cookieAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/BetDto'
 *     responses:
 *       201:
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/BetResponseDto'
 * /my-bet/{id}:
 *   delete:
 *     summary: Cancels a bet
 *     tags: [Bet]
 *     security:
 *       - cookieAuth: []
 *     parameters:
 *      - in: path
 *        name: id
 *        schema:
 *          type: string
 *        required: true
 *     responses:
 *       201:
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/CancelBetResponseDto'
 * /my-bets:
 *   get:
 *     summary: Retrieves the player's bets
 *     tags: [Bet]
 *     security:
 *       - cookieAuth: []
 *     parameters:
 *      - in: query
 *        name: id
 *        schema:
 *          type: string
 *        required: false
 *      - in: query
 *        name: status
 *        schema:
 *          type: string
 *        required: false
 *      - in: query
 *        name: page
 *        schema:
 *          type: integer
 *        required: true
 *      - in: query
 *        name: limit
 *        schema:
 *          type: integer
 *        required: true
 *     responses:
 *       201:
 *         content:
 *           application/json:
 *             schema:
 *                $ref: '#/components/schemas/PaginateResponseDto'
 *
 * /my-transactions:
 *   get:
 *     summary: Retrieves the player's transactions
 *     tags: [Wallet]
 *     security:
 *       - cookieAuth: []
 *     parameters:
 *      - in: query
 *        name: id
 *        schema:
 *          type: string
 *        required: false
 *      - in: query
 *        name: type
 *        schema:
 *          type: string
 *        required: false
 *      - in: query
 *        name: page
 *        schema:
 *          type: integer
 *        required: true
 *      - in: query
 *        name: limit
 *        schema:
 *          type: integer
 *        required: true
 *     responses:
 *       201:
 *         content:
 *           application/json:
 *             schema:
 *                $ref: '#/components/schemas/PaginateTransactionResponseDto'
 *
 * /events/euroleague:
 *   get:
 *     summary: Returns EuroLeague playoff matches mock data
 *     tags: [Events]
 *     responses:
 *       200:
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/EuroleagueEventsDto'
 *
 * /events/eurovision:
 *   get:
 *     summary: Returns Eurovision winner predictions mock data
 *     tags: [Events]
 *     responses:
 *       200:
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/EurovisionEventsDto'
 */
