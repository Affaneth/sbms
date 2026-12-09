# Slot Booking Management System

A full-stack implementation of the T.I.M.E. FSD-02 assignment.

## Features
- User registration and login with bcrypt password hashing and JWT authentication.
- `USER` and `MANAGER` role-based authorization on both API and UI.
- Manager can create time-based slots, view all bookings, and block/unblock slots.
- Users can browse availability, book available slots, and view their booking history.
- Persistent SQLite database (`backend/data/slot-booking.db`).
- Prevents overlapping slots for the same resource. Booking is atomic: only one user can claim a slot.
- Sensitive settings are loaded from environment variables.

## Tech stack
- Frontend: React, Vite, React Router, Axios
- Backend: Node.js, Express
- Database: SQLite via better-sqlite3
- Authentication: JWT, bcryptjs

## Requirements
- Node.js 18.18+ (Node 20 LTS recommended)
- npm

## Run locally

### 1. Backend
```bash
cd backend
npm install
cp .env.example .env
```
Set a long random `JWT_SECRET` in `.env`. Then:
```bash
npm run seed-manager
npm run dev
```
The API runs at `http://localhost:5000`.

The seed command creates a manager using `MANAGER_NAME`, `MANAGER_EMAIL`, and `MANAGER_PASSWORD` from `.env`. Change the example credentials before running it. It is safe to run again; it will not duplicate the manager.

### 2. Frontend
In another terminal:
```bash
cd frontend
npm install
cp .env.example .env
npm run dev
```
Open `http://localhost:5173`.

## Environment variables

### backend/.env
| Variable | Description | Default |
|---|---|---|
| PORT | API port | 5000 |
| JWT_SECRET | Secret used to sign JWTs | required; set your own |
| JWT_EXPIRES_IN | Token lifetime | 1d |
| CLIENT_ORIGIN | Allowed frontend origin | http://localhost:5173 |
| DB_FILE | SQLite database file | ./data/slot-booking.db |
| MANAGER_NAME | Initial manager name | System Manager |
| MANAGER_EMAIL | Initial manager email | manager@example.com |
| MANAGER_PASSWORD | Initial manager password | ChangeMe123! |

### frontend/.env
`VITE_API_URL=http://localhost:5000/api`

## Roles and permissions
| Capability | USER | MANAGER |
|---|:---:|:---:|
| Register/login | Yes | Manager account seeded |
| View available slots | Yes | Yes |
| Book an available slot | Yes | No |
| View own booking history | Yes | No |
| Create slots | No | Yes |
| View all bookings | No | Yes |
| Block/unblock slots | No | Yes |

## API endpoints
All endpoints except registration, login, and health require `Authorization: Bearer <token>` where indicated.

| Method | Endpoint | Access | Purpose |
|---|---|---|---|
| GET | `/api/health` | Public | Health check |
| POST | `/api/auth/register` | Public | Create USER account |
| POST | `/api/auth/login` | Public | Login |
| GET | `/api/auth/me` | Authenticated | Current account |
| GET | `/api/slots` | Authenticated | List slots; optional `?date=YYYY-MM-DD&resource=...` |
| POST | `/api/slots` | MANAGER | Create slot |
| PATCH | `/api/slots/:id/block` | MANAGER | Block slot |
| PATCH | `/api/slots/:id/unblock` | MANAGER | Unblock slot |
| POST | `/api/bookings` | USER | Book a slot: `{ "slotId": 1 }` |
| GET | `/api/bookings/me` | USER | Own booking history |
| GET | `/api/bookings` | MANAGER | All bookings |

## Database schema
- `users`: id, name, email (unique), password_hash, role, created_at
- `slots`: id, resource, start_time, end_time, status, created_by, created_at
- `bookings`: id, slot_id (unique), user_id, status, booked_at

Times are stored as ISO-8601 UTC strings. A slot's `end_time` must be later than `start_time`. The overlap rule is:
`existing.start_time < new.end_time AND existing.end_time > new.start_time`
for the same resource. Adjacent slots are allowed. Slot creation runs in a database transaction. Booking uses a conditional database update so concurrent users cannot reserve the same slot.

## Notes
- The database file is created automatically on first backend start.
- Do not commit `.env`, database files, or `node_modules`.
- This package contains source code and local run instructions. A live deployment URL and GitHub commit history must be created from your own accounts; no public deployment is claimed here.
