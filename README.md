# OpsDesk — Smart Incident & Service Management System

OpsDesk is a full-stack **MERN (MongoDB, Express.js, React.js, Node.js)** IT incident and service management platform built for organizations to track employee technical issues from report to resolution.

> Developed as part of the Software Developer Intern technical assessment for **Frigga Cloud Labs**.

- **Live App (Render):** https://opsdesk-rm5h.onrender.com
- **API Health Check:** https://opsdesk-rm5h.onrender.com/api/health
- **GitHub Repository:** https://github.com/padarthithimothi/opsdesk

---

## Problem Statement

Growing teams often rely on scattered emails or chat threads to report hardware failures, software outages, VPN issues, and access requests. Without centralized ownership, priority tracking, or an audit trail, critical incidents are delayed, duplicated, or lost.

**OpsDesk** provides a single role-based workspace where employees report incidents, IT engineers troubleshoot and resolve assigned queues, and administrators monitor organization-wide workloads through live MongoDB analytics.

---

## Key Features by Role

### Administrator (`admin`)
- Claim the initial administrator account via a one-time setup screen when the database has no admin yet.
- View all users, search/filter team members, promote users to **IT Engineer**, deactivate accounts, or remove users (with self- and last-admin protection).
- View, edit, assign, reprioritize, update status on, and delete any incident ticket.
- Monitor live analytics: total/open/in-progress/resolved/critical counts, priority and status distributions, engineer workload, and recent activity.

### IT Engineer (`engineer`)
- View assigned incident queues (plus any tickets they personally reported).
- Update ticket status (`Open`, `Assigned`, `In Progress`, `On Hold`, `Resolved`, `Closed`).
- Document root causes in the resolution summary and post troubleshooting comments.
- Track personal workload counts and active critical incidents on the dashboard.

### Employee (`employee`)
- Register an account (always assigned the `employee` role on the backend) and sign in securely.
- Submit incident tickets across categories (`Hardware`, `Software`, `Network`, `Security`, `Access Management`, `Other`).
- Edit own ticket details while the status remains `Open`.
- Track progress, read resolution summaries, inspect activity history, and add comments on own tickets.

---

## Technology Stack

- **Database:** MongoDB / MongoDB Atlas with **Mongoose** ODM (schemas, validation, indexes, aggregation pipelines)
- **Backend:** **Node.js**, **Express.js**, **TypeScript**
- **Frontend:** **React.js** (Vite), **React Router**, **Tailwind CSS** (Light/Dark mode), **Recharts**, **Axios**, **React Hot Toast**, **Lucide React**
- **Security & Validation:** `bcryptjs`, `jsonwebtoken` (JWT Bearer auth held in memory), `helmet`, `cors` (explicit origin allowlist), `express-rate-limit`, `zod`

---

## System Architecture

```text
┌─────────────────────────────────────────────────────────────────────────┐
│                    React SPA (Vite + Tailwind CSS)                      │
│  React Router · Axios (in-memory JWT) · Recharts · React Hot Toast      │
│  Pages: Auth · Dashboard · Incidents · Create · Detail · Team Users     │
└─────────────────────────────────┬───────────────────────────────────────┘
                                  │  REST API over HTTPS (JSON)
                                  │  Authorization: Bearer <JWT>
                                  ▼
┌─────────────────────────────────────────────────────────────────────────┐
│                  Express.js API (Node.js · MVC Layout)                  │
│  Helmet → CORS Allowlist → Rate Limiter → Auth/Role Middleware →        │
│  Zod Validation → Controllers → Centralized Error Handler               │
└─────────────────────────────────┬───────────────────────────────────────┘
                                  │  Mongoose ODM & Aggregation Pipelines
                                  ▼
┌─────────────────────────────────────────────────────────────────────────┐
│                         MongoDB / MongoDB Atlas                         │
│  Collections: users · counters · tickets · comments · activitylogs      │
└─────────────────────────────────────────────────────────────────────────┘
```

---

## Folder Structure

```text
opsdesk/
├── .env.example                 # Safe environment variable template
├── .gitignore                   # Ignores node_modules, dist, .env*
├── index.html                   # HTML entry point & fonts
├── package.json                 # Dependencies & scripts
├── server.ts                    # Express server entry (mounts Vite in dev)
├── server/
│   ├── config/
│   │   ├── constants.ts         # Shared role/category/priority/status enums
│   │   └── db.ts                # Mongoose connection manager
│   ├── controllers/             # Auth, Users, Tickets, Comments, Activity, Dashboard
│   ├── middleware/              # authMiddleware, validateMiddleware, errorMiddleware
│   ├── models/                  # User, Counter, Ticket, Comment, ActivityLog
│   ├── routes/                  # authRoutes, userRoutes, ticketRoutes, dashboardRoutes
│   └── utils/                   # ApiError, asyncHandler, activityLogger, generateToken
├── src/
│   ├── api/axios.ts             # Axios client with in-memory Bearer token
│   ├── components/              # Layout shell, ProtectedRoute, Modal, Pagination, etc.
│   ├── context/                 # AuthContext, ThemeContext (Light/Dark)
│   ├── pages/                   # Auth, Dashboard, TicketsList, CreateTicket, Detail, Users
│   ├── types/index.ts           # Shared TypeScript interfaces
│   ├── App.tsx                  # Router, providers, toaster
│   └── index.css                # Tailwind v4 + @custom-variant dark
└── docs/
    ├── TESTING_CHECKLIST.md     # End-to-end & Postman test guide
    └── CODE0_LOG_TEMPLATE.md    # Template for real Code0 VS Code entries
```

---

## Installation & Environment Setup

### Prerequisites
- **Node.js** 20+ (22+ recommended)
- **MongoDB Atlas** cluster (or local MongoDB server)

### 1. Clone and install dependencies
```bash
git clone <your-repo-url>
cd opsdesk
npm install
```

### 2. Configure environment variables
Copy `.env.example` to `.env` (never commit `.env` to Git):
```bash
cp .env.example .env
```

Set these values in `.env`:
```env
PORT=3000
NODE_ENV=development
MONGODB_URI=mongodb+srv://<username>:<password>@<cluster>.mongodb.net/opsdesk?retryWrites=true&w=majority
JWT_SECRET=<your-long-random-secret>
JWT_EXPIRES_IN=7d
CLIENT_URL=http://localhost:3000
```

> Generate a strong `JWT_SECRET` locally with:
> `node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"`

### 3. Run in development
Starts **both** the Express REST API and the Vite React frontend on `http://localhost:3000`:
```bash
npm run dev
```

### 4. Build and run in production
```bash
npm run build
NODE_ENV=production npm start
```

### 5. First-time setup
1. Open `http://localhost:3000`.
2. When MongoDB is connected and no admin account exists yet, the **Create Administrator Account** screen appears automatically.
3. Submit your chosen admin email and password (minimum 8 characters). This setup route permanently locks once the first admin exists.

---

## REST API Documentation

All endpoints return a consistent JSON structure:
- **Success:** `{ "success": true, "message": "...", "data": ..., "meta": { ... } }`
- **Error:** `{ "success": false, "message": "...", "errors": [{ "field": "...", "message": "..." }] }`

### Health
| Method | Endpoint | Access | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/health` | Public | Reports API status and live MongoDB connection state |

### Authentication (`/api/auth`)
| Method | Endpoint | Access | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/auth/setup-status` | Public | Returns `{ needsAdminSetup: boolean }` |
| `POST` | `/api/auth/bootstrap-admin` | One-time (no admin) | Creates initial admin account; returns `409` after claimed |
| `POST` | `/api/auth/register` | Public | Registers a new user (always `employee` role) |
| `POST` | `/api/auth/login` | Public | Authenticates user and returns JWT + safe profile |
| `GET` | `/api/auth/me` | Authenticated | Returns currently authenticated user |
| `POST` | `/api/auth/logout` | Authenticated | Confirms logout; client discards in-memory token |

### Users (`/api/users`) — Admin Only
| Method | Endpoint | Description |
| :--- | :--- | :--- |
| `GET` | `/api/users` | List users with `search`, `role`, `isActive`, `page`, `limit` |
| `GET` | `/api/users/engineers` | List active IT engineers for ticket assignment |
| `PATCH` | `/api/users/:id/role` | Update user `role`, `isActive`, or `department` |
| `DELETE` | `/api/users/:id` | Delete a user (prevents deleting self or last active admin) |

### Tickets, Comments & Activity (`/api/tickets`)
| Method | Endpoint | Access | Description |
| :--- | :--- | :--- | :--- |
| `POST` | `/api/tickets` | Authenticated | Create ticket with atomic `OPD-XXXX` ID + log `TICKET_CREATED` |
| `GET` | `/api/tickets` | Scoped by role | Search (`title`/ID), filter (`status`, `priority`, `category`, `assignedTo`, `dateFrom`, `dateTo`), sort, paginate |
| `GET` | `/api/tickets/:id` | Owner / Assigned / Admin | Fetch full ticket details |
| `PATCH` | `/api/tickets/:id` | Owner (`Open` only) / Admin | Edit `title`, `description`, `category` |
| `PATCH` | `/api/tickets/:id/assign` | Admin | Assign/unassign active IT engineer (`Open` → `Assigned` automatically) |
| `PATCH` | `/api/tickets/:id/priority` | Admin | Change ticket priority and log change |
| `PATCH` | `/api/tickets/:id/status` | Assigned Engineer / Admin | Update status & resolution summary (auto-sets/clears `resolvedAt`) |
| `DELETE` | `/api/tickets/:id` | Admin | Cascade-delete ticket, comments, and activity logs |
| `GET` | `/api/tickets/:id/comments` | Owner / Assigned / Admin | List comments chronologically |
| `POST` | `/api/tickets/:id/comments` | Owner / Assigned / Admin | Add comment + log `COMMENT_ADDED` |
| `GET` | `/api/tickets/:id/activity` | Owner / Assigned / Admin | List audit history for ticket |

### Dashboard (`/api/dashboard`)
| Method | Endpoint | Access | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/dashboard/summary` | Scoped by role | Live MongoDB aggregation: summary counts, byPriority, byStatus, byCategory, engineerWorkload, recentActivity |

---

## Testing

See [`docs/TESTING_CHECKLIST.md`](docs/TESTING_CHECKLIST.md) for step-by-step Postman and browser test cases covering all 10 required workflows (auth, ticket creation, assignment, status resolution, comments, filtering/search, unauthorized access attempts, invalid input handling, and live dashboard analytics).

> **Note:** Record actual pass/fail results after executing each test against your live MongoDB Atlas instance. Do not mark tests as passed until verified.

---

## Screenshots

Add screenshots of your running application here after testing:

- `docs/screenshots/login-dark-light.png` — Sign in & Light/Dark mode
- `docs/screenshots/dashboard.png` — Live analytics dashboard & engineer workload
- `docs/screenshots/tickets-list.png` — Search, filter, and pagination view
- `docs/screenshots/ticket-detail.png` — Ticket workbench, comments & activity timeline
- `docs/screenshots/users-admin.png` — Admin team role management

---

## Code0 AI Development Experience

Use [`docs/CODE0_LOG_TEMPLATE.md`](docs/CODE0_LOG_TEMPLATE.md) to record **3–5 genuine development activities** where you used the **Code0 VS Code extension** (architecture, React components, Express APIs, MongoDB integration, debugging/testing). Include the exact prompt used, what Code0 assisted with, what you independently verified, and the final outcome.

---

## Known Limitations

- **In-memory JWT session:** For stronger protection against browser-storage exposure, the Bearer token is stored in React memory; refreshing the browser tab requires signing in again. (A future enhancement can introduce `HttpOnly; Secure` refresh token cookies.)
- **No file attachments or email notifications:** Incidents are text-based; attachment uploads (S3/Cloudinary) and email alerts (SMTP/Resend) are outside this initial scope.
- **Single-organization workspace:** All accounts share one OpsDesk tenant.
- **No automated test suite committed yet:** End-to-end verification is documented via the Postman & browser testing checklist in `docs/TESTING_CHECKLIST.md`.

---

## Deployment Guide

### 1. Database — MongoDB Atlas
1. Create a free **M0** cluster on [MongoDB Atlas](https://www.mongodb.com/atlas).
2. Create a database user and strong password (URL-encode special characters in the URI).
3. Under **Network Access**, allow your hosting provider IPs (or `0.0.0.0/0` during initial assessment testing).
4. Copy the connection string including the database name: `.../opsdesk?retryWrites=true&w=majority`.

### 2. Full-Stack Single Service — Render (Simplest Option)
Because Express serves both `/api/*` and the built React `dist/` folder:
- **Build command:** `npm install && npm run build`
- **Start command:** `npm start`
- **Environment variables:** `NODE_ENV=production`, `MONGODB_URI`, `JWT_SECRET`, `JWT_EXPIRES_IN=7d`, `CLIENT_URL=https://<your-render-service>.onrender.com`

### 3. Split Hosting — Render (Backend) + Vercel (Frontend)
- **Backend (Render):** same build/start commands above; set `CLIENT_URL=https://<your-vercel-app>.vercel.app`.
- **Frontend (Vercel):** build command `vite build`, output directory `dist`. Add a `vercel.json` rewrite proxying `/api/:path*` to `https://<your-render-service>.onrender.com/api/:path*` (or configure Axios `baseURL` to `import.meta.env.VITE_API_URL` and list your Vercel origin in Render's `CLIENT_URL`).

### Pre-Submission Security Checklist
- Confirm `.env` is **not** committed (`git status` / `git ls-files`).
- Rotate `JWT_SECRET` and Atlas credentials if ever exposed.
- Verify `GET /api/health` returns `"database": "connected"` on your live URL.
- Confirm `POST /api/auth/bootstrap-admin` has already been claimed on your deployed instance.
