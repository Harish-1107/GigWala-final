# GigWala Deployment & Infrastructure Guide

## 1. Local Development Mode (No Docker / External Services Needed)

1. Copy `.env.example` to `.env`:
   - Keep `APP_ENV=development`, `DB_BACKEND=sqlite`, `KEYDB_MODE=memory`, `DRUNIX_MODE=SIMULATION`.
2. Run database migrations & seed synthetic demo accounts:
   ```powershell
   cd gigwala\backend
   python app/core/database.py
   python seed_demo.py
   ```
3. Start backend & frontend:
   ```powershell
   python app/server.py
   # In another terminal:
   cd ..\frontend
   npm run dev
   ```

---

## 2. Railway Managed Demo Deployment

This deploys the frontend and API as separate Railway services. It is a **demo configuration**, not a production deployment: the API runs with SQLite, in-memory KeyDB behavior, and simulated DRUNIX. Do not collect real financial or identity documents with this deployment. The production requirements below still apply for real use.

### Create the API service

1. Create a Railway project from this GitHub repository and add a service using the repository source.
2. Set the service root directory to `/backend`; Railway will build `backend/Dockerfile`.
3. Add a Railway volume mounted at `/data` so the SQLite database survives service restarts.
4. Configure these service variables:

   | Variable | Value |
   | --- | --- |
   | `APP_ENV` | `development` |
   | `DB_BACKEND` | `sqlite` |
   | `SQLITE_DB_PATH` | `/data/gigwala.db` |
   | `KEYDB_MODE` | `memory` |
   | `DRUNIX_MODE` | `SIMULATION` |
   | `GIGWALA_SECRET_KEY` | Generate a unique secret of at least 32 characters |
   | `GIGWALA_DATA_SALT` | Generate a unique secret of at least 16 characters |
   | `CORS_ALLOWED_ORIGINS` | The frontend's public HTTPS origin, set after creating its domain |

5. Generate a public domain for the API service. Check `https://<api-domain>/api/health`.

### Create the frontend service

1. Add another service from the same GitHub repository and set its root directory to `/frontend`.
2. Set `VITE_API_BASE_URL` to `https://<api-domain>/api` using the API domain from the previous step. This value is used during the frontend build, so redeploy after changing it.
3. Generate a public domain for the frontend, then set the API service's `CORS_ALLOWED_ORIGINS` to that exact origin (scheme and hostname, no path or trailing slash). Redeploy the API.

The frontend service builds with `npm run build` and serves the generated `dist` directory with `npm start`. The API initializes its schema when it starts; demo seed accounts are not created automatically.

For production, use the [full infrastructure deployment](#3-production--full-infrastructure-mode-yugabytedb--keydb--drunix-fabric-gateway) below, including real YugabyteDB, KeyDB, and Hyperledger Fabric services and production credentials.

---

## 3. Production / Full Infrastructure Mode (YugabyteDB + KeyDB + DRUNIX Fabric Gateway)

### Step A: Start YugabyteDB & KeyDB
```bash
cd gigwala/deploy
docker compose -f docker-compose.infra.yml up -d yugabyte keydb
```

### Step B: Start DRUNIX Hyperledger Fabric Network & Deploy Chaincode
1. Use the reproducible deployment artifacts in `deploy/drunix/` (see [deploy/drunix/README.md](../deploy/drunix/README.md)) to bring up the orderer, Org1/Org2 peers, and channel `gigwala-channel`, and deploy `backend/chaincode/assessment_registry.go` with `deploy/drunix/collections_config.json` (`./setup_drunix_network.sh`).
2. Install Node dependencies for the Fabric Gateway bridge with Node 22:
   ```bash
   cd gigwala/backend/drunix-gateway
   npm ci --omit=dev
   ```

### Step C: Configure `.env` for Production
Set all required variables from `.env.example`:
- `APP_ENV=production`
- `GIGWALA_SECRET_KEY=<at least 32 random chars>`
- `GIGWALA_DATA_SALT=<at least 16 random chars>`
- `CORS_ALLOWED_ORIGINS=https://your-domain.example` (never `*`)
- `DB_BACKEND=yugabyte` + `YB_HOST`, `YB_PORT=5433`, `YB_USER`, `YB_PASSWORD`, `YB_DATABASE`
- `KEYDB_MODE=keydb` + `KEYDB_HOST`, `KEYDB_PORT=6479`, `KEYDB_PASSWORD`
- `DRUNIX_MODE=REAL_NETWORK` + `DRUNIX_PEER_ENDPOINT`, `DRUNIX_PEER_HOST_ALIAS`, `DRUNIX_TLS_CERT_PATH`, `DRUNIX_CERT_DIR`, `DRUNIX_KEY_DIR`, plus Lender MSP paths (`DRUNIX_LENDER_*`).

### Step D: Run SQL Migrations (and Optional SQLite -> YugabyteDB Data Migration)
```bash
cd gigwala/backend
python app/core/database.py
# Optional if migrating existing local SQLite data (safe idempotent skip or upsert + count/checksum verification):
python scripts/migrate_sqlite_to_yugabyte.py gigwala.db --on-conflict skip
```

### Step E: Provision Admin & Lender Accounts Securely
Public `/api/auth/register` creates **worker** accounts only. Provision privileged accounts via CLI (passwords are prompted interactively via `getpass`, never passed via CLI args):
```bash
python scripts/provision_user.py --role admin --email admin@yourorg.in --name "System Admin"
python scripts/provision_user.py --role lender --email lender@bank.in --name "Credit Officer" --institution "Partner Bank"
```

### Step F: Verify `/api/health`
`GET http://localhost:8000/api/health` checks live YugabyteDB connectivity, KeyDB `PING`, and DRUNIX Gateway `GetContractVersion`.
