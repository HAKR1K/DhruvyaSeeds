# Dhruvya Seeds authentication

## Setup

1. In Supabase, open your project and go to **Connect**. Choose the **Session pooler** connection string (recommended for this Node server), using port `5432`.
2. Copy `.env.example` to `.env` and set `SUPABASE_DB_URL` to that connection string. URL-encode special characters in the database password if needed. Set a private `JWT_SECRET` of at least 32 characters.
3. Install backend dependencies from `backend/` with `npm install`.
4. Install frontend dependencies from `frontend/` with `npm install`.
5. Frontend and backend run separately. The frontend port and API proxy live in `frontend/.env` (`FRONTEND_PORT`, default 3005, and `API_PROXY_TARGET`, default `http://localhost:3006`). The backend listens on `PORT` in `backend/.env` (default 3006) and serves only the API.
6. For development, start the backend with `npm start` from `backend/`, then run `npm run dev` from `frontend/`. Open `http://localhost:3005`. Vite proxies `/api` to the backend.
7. For a production build, run `npm run build` in `frontend/`, then `npm run preview` in `frontend/` (same frontend port, still proxying `/api`) while the backend stays on its own port with `npm start`.

The server connects to Supabase PostgreSQL over TLS and creates the `organizers`, `employees`, `farmers`, `paddy_varieties`, `fertilizers`, and `fertilizer_issues` tables on startup. Organizers store `username` and `org_id` (plus the phone number and password hash used for sign-in). Employees store `username`, `organizer_name`, and `organizer_id`, which points at the organizer’s `org_id`. Paddy varieties and fertilizer warehouse stock are stored separately for each Organizer. Fertilizer stock is tracked by name and package size; historical issue records feed the sales and profit statistics. Any rows still in the old `users` table are copied into the account tables, and then `users` is removed. If Node reports a certificate-chain error, download the database CA certificate from your Supabase project's database SSL settings, save it in the backend directory (for example `backend/certs/supabase-ca.crt`), and set `DATABASE_SSL_CA=certs/supabase-ca.crt` in `.env`. The server will use that CA while keeping certificate verification enabled. Do not turn off TLS certificate verification. `DATABASE_URL` is also supported as a fallback for other PostgreSQL providers.

## Account flow

- Organizers register with both a username and phone number plus a password. Registration generates and saves a unique random five-digit Organizer ID from 60000 through 90000; the ID is not shown on the registration screen and appears in the signed-in profile menu.
- After sign-in, the dashboard navigation profile menu shows the user's display name, account role, and profile ID. Employees also see their Organizer ID there.
- After signing in, an Organizer can create employee accounts (username, phone number, and password) in the team dashboard. Only Organizer JWTs can create or list employees.
- Employees sign in with their Organizer ID, username, and password. Employee usernames are scoped to their Organizer.
- Successful sign-in returns a JWT. Protected API calls use `Authorization: Bearer <token>`.

## API

- `POST /api/auth/register/organizer` — create an Organizer
- `POST /api/auth/login` — Organizer sign-in with `identifier` (username or phone number) and `password`, or Employee sign-in with `organizerId`, `username`, and `password`
- `POST /api/auth/employees` — Organizer-only employee creation (`username`, `phoneNumber`, `password`)
- `GET /api/auth/employees` — Organizer-only employee listing
- `GET /api/auth/me` — current authenticated account
- `GET /api/paddy-varieties` — list paddy varieties for the authenticated user's Organizer
- `POST /api/paddy-varieties` — add a paddy variety to the authenticated user's Organizer (`companyName`, `variety`)
- `GET /api/fertilizers` — list fertilizer stock and purchase, sales, profit, and remaining-stock statistics; item rows include cumulative purchase GST and cumulative purchase cost excluding GST
- `POST /api/fertilizers` — add or restock by name, package size, cost, and sell price (`fertilizerName`, `packageAmount`, `packageUnit`, `cost`, `sellPrice`, `quantityBought`) with `gstMode` (`percentage` or `amount`) and `gstValue`; matching name, size, and prices accumulate quantity, GST, and purchase cost in one row, while different prices create a separate row. GST is tracked separately and excluded from purchase-cost and profit figures. Units are `kg`, `g`, `L`, and `ml`
- `DELETE /api/fertilizers/:fertilizerId` — delete one stock row for the authenticated Organizer; rows with recorded sales cannot be deleted
- `GET /api/records/:farmerUuid` — return the selected farmer's ledger, available warehouse stock, and account summary for the authenticated Organizer
- `POST /api/records/:farmerUuid/transactions` — record loans, repayments, fertilizer issues, labour, harvesting costs, yield credits, and other costs. Loan interest is simple daily interest on outstanding principal; repayments reduce principal, fertilizer issues reduce warehouse stock atomically, and yield is quantity × rate and credits the balance.
