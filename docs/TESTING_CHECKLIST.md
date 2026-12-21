# OpsDesk — Testing Checklist (10 Required Workflows)

Use **Postman** (backend API) and your **browser** (React UI) against a live MongoDB Atlas connection. Record the **actual** status code, response note, and pass/fail result as you run each test.

> Base URL (local): `http://localhost:3000/api`
> Header for protected calls: `Authorization: Bearer <token>`

---

## Test Accounts to Prepare

1. **Admin:** Claim via `POST /api/auth/bootstrap-admin` (or the initial Sign In setup screen).
2. **Employee A:** Register via `POST /api/auth/register`.
3. **Employee B:** Register a second employee account (used for unauthorized cross-user tests).
4. **IT Engineer:** Register an account via `/register`, then promote it to `"engineer"` using Admin (`PATCH /api/users/:id/role`).

---

## Workflow Test Matrix

| # | Workflow | Request / Action | Expected Result | Actual Result | Status |
| :---: | :--- | :--- | :--- | :--- | :---: |
| 1a | Admin Bootstrap | `POST /api/auth/bootstrap-admin` (first time) | `201 Created`, returns `token` + `user` (no `password`) | _Fill after test_ | Pending |
| 1b | Bootstrap Lock | `POST /api/auth/bootstrap-admin` (second time) | `409 Conflict` | _Fill after test_ | Pending |
| 1c | User Registration | `POST /api/auth/register` (even with `"role":"admin"`) | `201 Created`, saved role is `"employee"` | _Fill after test_ | Pending |
| 1d | User Login | `POST /api/auth/login` with valid credentials | `200 OK`, JWT returned, no `password` field | _Fill after test_ | Pending |
| 1e | Bad Login | `POST /api/auth/login` with wrong password | `401 Unauthorized`, generic message | _Fill after test_ | Pending |
| 2 | Employee Creates Ticket | `POST /api/tickets` (Employee A token) | `201 Created`, `ticketId: "OPD-1001"`, `status: "Open"`, `TICKET_CREATED` log | _Fill after test_ | Pending |
| 3 | Admin Assigns Ticket | `PATCH /api/tickets/:id/assign` (Admin token) | `200 OK`, `assignedTo` updated, status becomes `"Assigned"`, logs recorded | _Fill after test_ | Pending |
| 4 | Engineer Updates Status | `PATCH /api/tickets/:id/status` → `"In Progress"` then `"Resolved"` with `resolutionSummary` | `200 OK`, `resolvedAt` timestamp populated | _Fill after test_ | Pending |
| 5 | Employee Tracks Progress | `GET /api/tickets/:id` & `GET /api/tickets/:id/activity` (Employee A token) | `200 OK`, sees updated status, resolution summary, and audit trail | _Fill after test_ | Pending |
| 6 | Comments | `POST /api/tickets/:id/comments` then `GET /api/tickets/:id/comments` | `201 Created`, comment persists and `COMMENT_ADDED` log written | _Fill after test_ | Pending |
| 7 | Search & Filtering | `GET /api/tickets?search=OPD-1001&status=Resolved&priority=High&page=1&limit=10` | `200 OK`, filtered results + accurate `meta` pagination | _Fill after test_ | Pending |
| 8a | Unauthenticated Request | `GET /api/tickets` (no header) | `401 Unauthorized` | _Fill after test_ | Pending |
| 8b | Employee → Admin Route | `GET /api/users` (Employee A token) | `403 Forbidden` | _Fill after test_ | Pending |
| 8c | Cross-User Access (IDOR) | `GET /api/tickets/:employeeATicketId` (Employee B token) | `403 Forbidden` | _Fill after test_ | Pending |
| 8d | Employee Assign Attempt | `PATCH /api/tickets/:id/assign` (Employee A token) | `403 Forbidden` | _Fill after test_ | Pending |
| 9a | Invalid MongoDB ID | `GET /api/tickets/not-a-valid-id` | `400 Bad Request` (`Invalid MongoDB ID format`) | _Fill after test_ | Pending |
| 9b | Short Title / Bad Enum | `POST /api/tickets` with `title: "Hi"`, `priority: "Urgent"` | `400 Bad Request` with Zod field errors | _Fill after test_ | Pending |
| 10 | Live Dashboard Analytics | `GET /api/dashboard/summary` (Admin, Engineer, Employee) | `200 OK`, counts match real MongoDB documents for each role scope | _Fill after test_ | Pending |

---

## Extra Edge-Case Checks
- Verify **Admin cannot delete or demote themselves** (`400 Bad Request`).
- Verify **tickets cannot be assigned to an Employee** (`400 Bad Request`).
- Verify **deleting a ticket removes its comments and activity logs** (`Comment.find({ ticket })` returns empty).
- Verify **Light / Dark mode toggle** stays readable across Sign In, Dashboard charts, tables, modals, and forms.
- Verify **responsive mobile drawer navigation** works cleanly below `1024px`.
