# Tables and Relations (the project's ER diagram)

The Slot Booking Management System stores its data in **3 tables** in the SQLite database file `backend/data/slot-booking.db`. This page explains each table, its fields, primary and foreign keys, and how the tables relate to one another. It is the relational-database version of an ER diagram.

The schema below is taken from `backend/src/config/database.js`, and the relationship behavior is checked against the authentication, slot, and booking route implementations.

## Tables at a glance

| Table | What it holds | Created or changed when | Read when |
|---|---|---|---|
| `users` | Registered USER accounts and the seeded MANAGER account; login identity and role | A USER registers; the manager seed script creates the manager | Login, authentication, slot ownership, booking history and manager booking list |
| `slots` | Time-based availability for a named resource, including AVAILABLE, BOOKED or BLOCKED status | A MANAGER creates, blocks or unblocks a slot; a USER books a slot | Slot listing, booking, manager slot management and booking details |
| `bookings` | A record connecting one USER to one slot, including booking status and time | A USER successfully books an available slot | User booking history and manager's all-bookings view |

There are no separate `resources`, `roles`, `audit_logs`, or `token` tables in the current implementation. The resource name is stored directly in `slots.resource`, and the role is stored directly in `users.role`.

## Why each table exists

| Table | Why it exists (its job) | Without it | Important rules |
|---|---|---|---|
| `users` | Identifies who can log in and whether the account has the `USER` or `MANAGER` role. It stores the password hash, not the original password. | No registration, login, identity, or role-based access control. | Email is unique and compared without case sensitivity. Passwords are hashed with bcrypt. |
| `slots` | Represents a resource's time window and its current availability. | There is no schedule to display, book, block, or manage. | End time must be later than start time. A slot belongs to the manager who created it. Same-resource time overlaps are rejected by application logic. |
| `bookings` | Records which user booked which slot and the booking status. | The application cannot show booking history or identify who reserved a slot. | Each `slot_id` is unique, so a slot can have at most one booking row. A booking must reference an existing slot and user. |

## The diagram

### How to read it

- A **box** is a database table.
- `PK` means primary key: uniquely identifies a row.
- `FK` means foreign key: refers to a primary key in another table.
- `UK` means unique: duplicate values are not allowed.
- `||` means exactly one; `o|` means zero or one; `o{` means zero or many.
- A `1:M` relationship means one row on the first side can be related to many rows on the second side.
- SQLite foreign-key enforcement is enabled by the application using `PRAGMA foreign_keys = ON`.

```mermaid
erDiagram
    USERS {
        INTEGER id PK
        TEXT name
        TEXT email UK
        TEXT password_hash
        TEXT role "USER or MANAGER"
        TEXT created_at
    }

    SLOTS {
        INTEGER id PK
        TEXT resource
        TEXT start_time
        TEXT end_time
        TEXT status "AVAILABLE, BOOKED, BLOCKED"
        INTEGER created_by FK
        TEXT created_at
    }

    BOOKINGS {
        INTEGER id PK
        INTEGER slot_id FK,UK
        INTEGER user_id FK
        TEXT status "CONFIRMED or CANCELLED"
        TEXT booked_at
    }

    USERS ||--o{ SLOTS : "creates · created_by"
    USERS ||--o{ BOOKINGS : "makes · user_id"
    SLOTS ||--o| BOOKINGS : "reserved by · slot_id"
```

The Mermaid source is included so the diagram can be rendered in GitHub, VS Code (with Mermaid support), or [Mermaid Live Editor](https://mermaid.live).

## Every relation, one row each

| # | Relation | Type | Field | Kind | Meaning |
|---|---|---|---|---|---|
| 1 | users → slots | **1:M** | `slots.created_by` | Foreign key | Each slot is created by exactly one user account; one manager can create many slots. |
| 2 | users → bookings | **1:M** | `bookings.user_id` | Foreign key | Each booking belongs to exactly one user; a user can make many bookings. |
| 3 | slots → bookings | **1:0..1** | `bookings.slot_id` | Unique foreign key | A slot can have no booking or one booking row. The unique constraint prevents a second booking row for the same slot. |

## 1:1 and 1:M in this project

| Type | Meaning | Example here | How SQLite stores it |
|---|---|---|---|
| **1:M** | One row in A can be related to many rows in B; each B row points to one A row. | One manager creates many slots. | `slots.created_by` references `users.id`. |
| **1:M** | One row in A can be related to many rows in B; each B row points to one A row. | One user makes many bookings. | `bookings.user_id` references `users.id`. |
| **1:0..1** | One A row can have zero or one related B row. | One slot has at most one booking row. | `bookings.slot_id` references `slots.id` and has a `UNIQUE` constraint. |

There is no many-to-many relationship between users and slots in the current schema: each booking points to one user and one slot, and `bookings.slot_id` is unique. A user can book multiple different slots, but a slot can be booked only once.

## Embed or reference: why each choice

This project uses a relational database, so it does not embed nested documents as MongoDB does. Related records are connected using foreign keys.

| Data | Choice | Why |
|---|---|---|
| Slot creator | **Foreign key** (`slots.created_by`) | Identifies the manager account that created the slot. The slot listing joins `users` to show the manager's name. |
| Booking user | **Foreign key** (`bookings.user_id`) | Connects each booking to the account that made it; supports the user's personal booking history. |
| Booked slot | **Unique foreign key** (`bookings.slot_id`) | Connects a booking to its slot and prevents more than one booking row for that slot. |
| Resource | **Text value in `slots.resource`** | The current implementation stores the resource name directly in each slot; there is no separate resource table. |

## Important business rules represented by the database and application

### 1. Slot time validation

The `slots` table has this check:

```sql
CHECK(end_time > start_time)
```

A slot cannot end at or before its start time.

### 2. No overlapping slots for the same resource

When a manager creates a slot, the backend checks for an existing slot with the same resource and an intersecting time range:

```sql
SELECT id
FROM slots
WHERE resource = ?
  AND start_time < ?
  AND end_time > ?
LIMIT 1;
```

The backend supplies the proposed end time as the second parameter and the proposed start time as the third parameter. If a row is found, creation is rejected with a conflict response.

This is an application-level overlap check executed inside a database transaction. The schema also creates an index on `(resource, start_time, end_time)` to support this lookup. Adjacent slots are allowed because the overlap comparisons are strict (`<` and `>`).

### 3. A slot can be booked only once

Booking is performed inside a transaction. The backend changes the slot from `AVAILABLE` to `BOOKED` only if it is still available, then inserts the booking row:

```sql
UPDATE slots
SET status = 'BOOKED'
WHERE id = ?
  AND status = 'AVAILABLE';
```

If the update does not affect exactly one row, the booking is rejected. The unique constraint on `bookings.slot_id` provides an additional database-level safeguard against duplicate booking rows.

### 4. Blocking and unblocking

A MANAGER can change a slot's status between `AVAILABLE` and `BLOCKED`. A slot with `BOOKED` status cannot be blocked or unblocked through the current manager routes.

## Database indexes and constraints

| Table | Index or constraint | Purpose |
|---|---|---|
| `users` | `PRIMARY KEY (id)` | Unique user identifier. |
| `users` | `UNIQUE` on `email` with `COLLATE NOCASE` | Prevents duplicate email addresses regardless of letter case. |
| `slots` | `PRIMARY KEY (id)` | Unique slot identifier. |
| `slots` | `idx_slots_resource_time (resource, start_time, end_time)` | Speeds up resource/time overlap checks. |
| `slots` | `idx_slots_status (status)` | Supports filtering by slot availability status. |
| `slots` | `FOREIGN KEY (created_by) REFERENCES users(id)` | Ensures the creator account exists. |
| `slots` | `CHECK (end_time > start_time)` | Rejects invalid time ranges. |
| `bookings` | `PRIMARY KEY (id)` | Unique booking identifier. |
| `bookings` | `UNIQUE (slot_id)` | Allows at most one booking row per slot. |
| `bookings` | `idx_bookings_user (user_id)` | Speeds up a user's booking-history lookup. |
| `bookings` | Foreign keys to `slots(id)` and `users(id)` | Ensures the referenced slot and user exist. |

## Check the relations yourself

Run these commands from the project root after starting the backend at least once (the database file is created automatically).

Open the SQLite database:

```bash
cd backend
```

If the SQLite command-line tool is installed:

```bash
sqlite3 data/slot-booking.db
```

### 1. View the table definitions

```sql
.schema
```

### 2. List slots with the manager who created them

```sql
SELECT
    s.id,
    s.resource,
    s.start_time,
    s.end_time,
    s.status,
    u.name AS manager_name
FROM slots s
JOIN users u ON u.id = s.created_by
ORDER BY s.start_time;
```

### 3. View a user's bookings with slot details

```sql
SELECT
    b.id AS booking_id,
    b.status AS booking_status,
    b.booked_at,
    s.resource,
    s.start_time,
    s.end_time
FROM bookings b
JOIN slots s ON s.id = b.slot_id
WHERE b.user_id = 1
ORDER BY b.booked_at DESC;
```

Replace `1` with the relevant user's `id`.

### 4. Manager view: all bookings and the users who made them

```sql
SELECT
    b.id AS booking_id,
    b.status,
    b.booked_at,
    s.resource,
    s.start_time,
    s.end_time,
    u.name AS user_name,
    u.email AS user_email
FROM bookings b
JOIN slots s ON s.id = b.slot_id
JOIN users u ON u.id = b.user_id
ORDER BY b.booked_at DESC;
```

### 5. Check for duplicate bookings per slot

The unique constraint should prevent this query from returning any rows:

```sql
SELECT slot_id, COUNT(*) AS booking_count
FROM bookings
GROUP BY slot_id
HAVING COUNT(*) > 1;
```

## Notes about the current implementation

- The database is SQLite (`better-sqlite3`), not MongoDB.
- The database file is created automatically when the backend starts.
- `users.role` accepts `USER` and `MANAGER`.
- New public registrations are assigned the `USER` role. The manager account is created by the seed script.
- `bookings.status` permits `CONFIRMED` and `CANCELLED`, but the current API routes implement booking creation and listing; they do not currently expose a cancellation endpoint.
- The current schema does not include a separate audit history table, cancellation history, recurring schedules, or a separate resources table.
- The overlap rule is checked by backend transaction logic; it is not expressed as a native SQLite exclusion constraint.

This document describes the schema and behavior present in the current project source. If the project database or API is extended later, update this page and the Mermaid diagram to match.
