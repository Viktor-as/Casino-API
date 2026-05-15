# Mock API

## Description

This is a RESTful API developed with Express.js that simulates the management of a digital wallet for a betting platform. It allows users to register players, log in, place bets, view bets and transactions, and cancel bets.

## Requirements

- Node.js >= 14.x
- pnpm, npm, or yarn

## Installation

1. Clone this repository:

   ```bash
   git clone
   cd mock-api
   ```

2. Navigate to the project directory:

   ```bash
   cd /path/mock-api
   ```

3. Install dependencies:

   ```bash
   pnpm install
   ```

4. Copy `.env.example` to `.env` and set your values:
   - `JWT_SECRET` — long random string used to sign JWTs
   - `CORS_ORIGIN` — frontend origin(s), comma-separated (e.g. `http://localhost:3001`)

## Running the API

1. To run the API in a local environment:

   ```bash
   pnpm start
   ```

The server will be available at: http://localhost:3000.

## Swagger Documentation

The API documentation can be accessed at the /docs endpoint:
http://localhost:3000/docs

Protected routes use an httpOnly cookie; Swagger UI does not send cookies by default. Test authenticated flows from your frontend or a REST client that stores cookies.

## Authentication

Register and login set a JWT in an httpOnly cookie (`token`). The JWT and cookie expire after **10 minutes**. Protected routes read that cookie automatically when the client sends credentialed requests.

Use `GET /me` on app load to restore session state: it validates the cookie and returns the current player (same shape as login). It does not issue a new token. After expiry, the client must log in again.

Frontend examples:

```js
fetch("http://localhost:3000/me", {
  credentials: "include",
});
```

```js
fetch("http://localhost:3000/bet", {
  method: "POST",
  credentials: "include",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ amount: 10 }),
});
```

## Endpoints

1. Player Registration

- **Route**: `/register`
- **Method**: `POST`
- **Description**: Creates a new player and sets the auth cookie.
- **Body**:
  - `name`: Player’s name
  - `email`: Player’s email
  - `password`: Player’s password
  - `confirmPassword`: Password confirmation

2. Player Login

- **Route**: `/login`
- **Method**: `POST`
- **Description**: Logs in a player and sets the auth cookie.
- **Body**:
  - `email`: Player’s email
  - `password`: Player’s password
- **Response**:
  - `id`: Player ID
  - `name`: Player’s name
  - `balance`: Current balance
  - `currency`: Wallet currency

3. Current Player

- **Route**: `/me`
- **Method**: `GET`
- **Description**: Returns the logged-in player (requires auth cookie). Use to restore session state on page load.
- **Response**: Same as login (`id`, `name`, `balance`, `currency`)
- **Errors**: `401` if the cookie is missing or invalid

4. Player Logout

- **Route**: `/logout`
- **Method**: `POST`
- **Description**: Clears the auth cookie.

5. Place a Bet

- **Route**: `/bet`
- **Method**: `POST`
- **Description**: Places a bet (requires auth cookie).
- **Body**:
  - `amount`: Bet amount

6. View Bets

- **Route**: `/my-bets`
- **Method**: `GET`
- **Description**: Retrieves the player’s bets (requires auth cookie).
- **Query Params**:
  - `page`: Page number
  - `limit`: Number of results per page
  - `id` (optional): Bet ID
  - `status` (optional): Bet status (win, lost, canceled)

7. Cancel a Bet

- **Route**: `/my-bet/:id`
- **Method**: `DELETE`
- **Description**: Cancels a bet (requires auth cookie).
- **Params**:
  - `id`: ID of the bet to be canceled

8. View Transactions

- **Route**: `/my-transactions`
- **Method**: `GET`
- **Description**: Retrieves the player’s transactions (requires auth cookie).
- **Query Params**:
  - `page`: Page number
  - `limit`: Number of results per page
  - `id` (optional): Transaction ID
  - `type` (optional): Transaction type (bet, win, cancel)

9. EuroLeague Events

- **Route**: `/events/euroleague`
- **Method**: `GET`
- **Description**: Returns mock EuroLeague playoff matches (no auth required).
- **Response**: `category`, `description`, `matches` (teams, win rates, multipliers, `eventDate` as display text)

10. Eurovision Events

- **Route**: `/events/eurovision`
- **Method**: `GET`
- **Description**: Returns mock Eurovision winner predictions (no auth required).
- **Response**: `category`, `predictions` (country, artists, song, win rate, bet multiplier)

## Technologies Used

- Node.js
- Express.js
- bcryptjs
- jsonwebtoken
- cookie-parser
- cors
- dotenv
- Faker.js
- Swagger

## Notes

This API is a mock created specifically to assist and simplify the development of front-end testing. Feel free to make any modifications or improvements as needed.

Event listings (`/events/euroleague`, `/events/eurovision`) are static mock data loaded from JSON files. Placing bets still uses `POST /bet` with `{ amount }` only.
