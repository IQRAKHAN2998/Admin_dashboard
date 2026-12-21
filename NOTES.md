# Admin Dashboard — Development Roadmap

## Project Overview

**Stack**
- Frontend: React, Vite, TypeScript, Tailwind CSS v4
- Backend: Python, FastAPI
- Database: PostgreSQL 16
- ORM: SQLAlchemy
- Migrations: Alembic

**Project Path:** `D:\downloads\admin-dashboard`

## Current Progress

| Steps | Status |
|---|---|
| Step 1–5 | Complete |
| Step 6 | Complete and tested |
| Step 7 | COMPLETE. Verified: permission matrix 44 passed; PostgreSQL tests 33 passed; full backend suite with PostgreSQL enabled 319 passed, 0 skipped; service coverage 98.42% (threshold 90%) |
| Step 8 | Complete and manually verified |
| Step 9 | Complete and verified |
| Step 10 | Complete and verified |
| Step 11 | Implemented, automated checks passed; manual verification pending |
| Step 12 | Complete (Phases 1–3 automated tests passing; manual browser verification and owner sign-off completed) |
| Step 13 | Complete (backend and frontend automated tests passing; manual verification and owner sign-off completed) |
| Step 14 | Manual verification completed by owner; automated checks not yet reported |
| Step 15 | Complete and manually verified (backend pytest, migrations and `alembic check`, frontend typecheck, tests and build, and owner sign-off completed) |
| Step 16 | Pending. IN PROGRESS: Phases 1–5 verified; Phases 6–7 pending (see Step 16 section) |
| Step 17 | Pending |

---

# Phase 1 — Backend

## Step 1: Project Foundation

**Status: Complete**

- Project structure created.
- Backend and frontend initialized.
- Environment configuration and `.gitignore` added.
- Initial README created.

## Step 2: Database Foundation

**Status: Complete**

- SQLAlchemy database connection and sessions.
- Database configuration.
- Base model and naming conventions.
- Health-check endpoints.
- Database configuration tests.

## Step 3: Database Models

**Status: Complete**

Seven models created:

1. Admins
2. Users
3. Products
4. Orders
5. Order Items
6. Transactions
7. Notifications

## Step 4: Authentication and Security

**Status: Complete**

- bcrypt password hashing.
- JWT authentication.
- Role-based access control.
- Roles: `super_admin`, `admin`, `viewer`.
- Authentication and security tests.

## Step 5: Core Backend APIs

**Status: Complete**

- User APIs.
- Product APIs.
- Order APIs.
- Transaction/payment APIs.
- Notification APIs.
- Pagination and role permissions.
- Core API tests.

## Step 6: Database Setup and Migrations

**Status: COMPLETE — VERIFIED**

**Goal:** Reproducible PostgreSQL schema and database testing.

### Completed Features

- Initial Alembic migration for all seven tables.
- `updated_at` added to admins, users, products, and orders.
- PostgreSQL 16.16 installed and configured locally.
- Development database: `admin_dashboard`.
- Test database: `admin_dashboard_test`.
- Docker Compose and PostgreSQL initialization files created.
- Demo seed script created.
- Live PostgreSQL migration tests implemented.
- Environment configuration updated.

### Important Files

- `backend/alembic/versions/6f2d9c1b8a40_initial_schema.py`
- `backend/scripts/seed_demo.py`
- `backend/tests/test_migrations.py`
- `docker-compose.yml`
- `docker/postgres/init/01-create-test-db.sql`
- `backend/app/models/mixins.py`
- `.env.example`
- `README.md`

### Verified Results

- Full test suite: 97 passed, 5 skipped.
- Live database and migration tests: 12 passed, 0 failed.
- Alembic upgrade successful.
- Demo data seeded successfully.
- Migration upgrade/downgrade tests successful.
- `updated_at` behavior verified.

**Note:** Local PostgreSQL is used for development. Docker is not required for the current local workflow.

---

## Step 7: Backend API Completion

**Status: COMPLETE — verified (permission matrix, PostgreSQL tests, full backend suite, and service coverage)**

**Goal:** Every endpoint the frontend needs, with a consistent API contract.

### Features

- Admin management:
  - `GET /admins`
  - `GET /admins/{id}`
  - `PATCH /admins/{id}`
- Prevent self-demotion and self-deactivation.
- Prevent removing the last active super admin.
- `PATCH /auth/me` to update display name.
- `POST /auth/change-password`, requiring current password.
- `GET /users/{id}/orders` for customer order history.
- Product low-stock filter.
- `GET /products/categories`.
- Order date filters: `created_from`, `created_to`.
- Standard error response structure.
- Consistent 422 validation errors for frontend form mapping.

### Expected Files

New:
- `backend/app/services/admin_service.py`
- `backend/tests/test_admins.py`

Modified:
- `backend/app/api/admins.py`
- `backend/app/api/auth.py`
- `backend/app/api/users.py`
- `backend/app/api/products.py`
- `backend/app/api/orders.py`
- `backend/app/services/auth_service.py`
- `backend/app/services/user_service.py`
- `backend/app/services/product_service.py`
- `backend/app/services/order_service.py`
- `backend/app/schemas/admin.py`
- `backend/app/schemas/auth.py`
- `backend/tests/test_auth.py`

### Testing

- API contract tests.
- Permission tests.
- Last active super admin protection.
- Password change tests.
- Standard error response tests.
- At least 90% service test coverage.

**Status review (checked against the code and tests, Step 15 follow-up):**

Implemented, with evidence:
- Admin management list, read, and update: `api/admins.py`, `services/admin_service.py`, `tests/test_admins.py`.
- Self-demotion and self-deactivation prevention, and the last active super admin rule: `services/admin_service.py`, `tests/test_admins.py` (the concurrency test needs `RUN_DB_TESTS=1`).
- Admin tests for permission (super admins only): `tests/test_admins.py`.
- `PATCH /auth/me` (display name): `api/auth.py`, `schemas/auth.py` (`ProfileUpdate`). Tests: `tests/test_auth.py` (trims the name, rejects a blank name, requires authentication).
- `POST /auth/change-password` with the current password required: `api/auth.py`. Tests: `tests/test_auth.py` (wrong current password, reuse of the current password, policy, authentication) and `tests/test_session_invalidation.py` (session invalidation).
- `GET /users/{id}/orders`: `api/users.py` (`list_user_orders`). Its tests were not audited in this review.
- Product low-stock filter and `GET /products/categories`: implemented in Step 11.
- Order date filters `created_from` and `created_to`: `api/orders.py`, with the date-range error covered in `tests/test_error_responses.py`.
- Standard error shapes and consistent 422 field errors: `main.py`, `tests/test_error_responses.py`.

Items that were open and are now closed:
- At least 90% service test coverage: measured at 98.42%.

Step 7 audit (permission and contract checks, performed against `api/users.py`, `api/products.py`, `api/orders.py`, and their tests). Gaps identified, now covered by `backend/tests/test_permission_matrix.py` (44 passed):

Permission checks missing:
- Viewer is not tested as denied on PATCH `/users/{id}`, PATCH `/products/{id}`, PATCH `/orders/{id}/status`, and POST `/orders/{id}/transactions`. Viewer denial is tested only for POST `/users`, POST `/products`, and POST `/orders`.
- Viewer read access is not tested directly for GET `/users/{id}`, GET `/products`, GET `/products/{id}`, GET `/orders`, GET `/orders/{id}`, and GET `/orders/{id}/transactions`.
- Unauthenticated 401 is not tested on the write routes (POST, PATCH, DELETE) for users, products, and orders.
- Super admin write access is not tested explicitly for users, products, and orders.

Contract checks missing:
- GET `/users/{id}`, GET `/products/{id}`, and GET `/orders/{id}` have no direct response-shape test. The products and orders routes have no 404 test.
- PATCH `/users/{id}`: duplicate email (409) and unknown user (404) are not tested.
- PATCH `/products/{id}`: invalid price on update (422) and unknown product (404) are not tested.
- PATCH `/orders/{id}/status`: unknown order (404) and invalid status value (422) are not tested.
- POST `/orders/{id}/transactions`: unknown order (404) is not tested.
- DELETE `/products/{id}`: unknown product (404) is not tested.

**Verification (Step 7, completed):**
- Permission matrix (`backend/tests/test_permission_matrix.py`): 44 passed.
- PostgreSQL-specific tests: 33 passed. The owner reported this result; the exact command selection was not recorded.
- Full backend suite with PostgreSQL enabled (`RUN_DB_TESTS=1`): 319 passed, 0 skipped.
- Count reconciliation: the Step 15 backend run recorded 267 passed and 8 skipped. Adding the 44 permission-matrix tests gives 311 passed and 8 skipped. Adding the 8 PostgreSQL-only tests gives 319 passed and 0 skipped.
- Service coverage (`python -m pytest --cov=app/services --cov-report=term-missing`): 98.42% across 13 service files. The threshold of 90% (`fail_under` in `.coveragerc`) is met.
- The SQLAlchemy `TypeError: 'InternalTraversal' object is not callable` seen earlier did not recur. It did not reproduce with `--cov=app/services`, which is the form used for the final coverage run. The earlier failure was seen only with `--cov=app.services`. Its root cause was not investigated further, because it did not recur under the final configuration.

**Remaining limitations (not blocking Step 7):**
- The concurrency test for the last super admin in `tests/test_admins.py` guards only the `_test` suffix. It does not confirm the connected database or compare the test name with `DB_NAME`, as `tests/test_order_concurrency.py` does. Hardening it is a recommended follow-up that needs approval.
- `app/__init__.py` contains the models package's docstring and imports. It should be empty. It did not affect the Step 7 results.
- `backend/pip` is an empty stray file. It should be removed with approval.
- `requirements.txt` still has open-ended version pins (`sqlalchemy>=2.1.10`, `pytest-cov>=6.0.0`, and no pin for `coverage`). Pinning the verified versions is a recommended follow-up that needs approval.

---

# Phase 2 — Frontend

## Step 8: Frontend Dashboard Layout and Auth Shell

**Status: COMPLETE — MANUALLY VERIFIED**

**Goal:** Build the application shell with routing, authentication, API client, and responsive layout.

### Features

- `/login` route.
- Protected `/dashboard/*` routes.
- 404 page.
- Login form with client-side validation.
- Authentication context.
- HttpOnly cookie-based session handling.
- API client with HttpOnly cookie-based sessions and CSRF protection on unsafe requests.
- Normalized API errors.
- Automatic logout on 401.
- TanStack Query for server state.
- Responsive sidebar, topbar, and mobile drawer.
- Role-based navigation and write permissions.
- Shared UI components:
  - Button
  - Input
  - Card
  - Badge
  - Modal
  - Table with pagination
  - EmptyState
  - Spinner

### Expected Files

New:
- `frontend/src/routes.tsx`
- `frontend/src/lib/api.ts`
- `frontend/src/lib/auth.tsx`
- `frontend/src/lib/queryClient.ts`
- `frontend/src/lib/roles.ts`
- `frontend/src/types/api.ts`
- `frontend/src/components/layout/AppLayout.tsx`
- `frontend/src/components/layout/Sidebar.tsx`
- `frontend/src/components/layout/Topbar.tsx`
- `frontend/src/components/ui/`
- `frontend/src/pages/LoginPage.tsx`
- `frontend/src/pages/NotFoundPage.tsx`

Modified:
- `frontend/package.json`
- `frontend/vite.config.ts`
- `frontend/src/main.tsx`
- `frontend/src/App.tsx`
- `frontend/src/index.css`

### Testing

- Login validation.
- Protected-route redirects.
- Role-based UI visibility.
- API client cookie-based authentication, CSRF header, and 401 handling.
- Production build and TypeScript checks.

### Verified Results

**Manual browser verification (completed by the project owner):**

- Sign-in works.
- Dashboard opens correctly.
- Sidebar navigation is visible.
- Refresh preserves the authenticated session.
- Logout redirects to the login page.

**Automated checks:**

- Frontend tests: 56 passed, 0 failed.
- TypeScript typecheck: passed.
- Production build: passed.
- Backend tests: 170 passed, 6 skipped, 0 failed. The 6 skipped backend tests are skipped by the test run and are not failures.

**Implementation notes:**

- Authentication uses an HttpOnly session cookie, a CSRF cookie, and the `X-CSRF-Token` header on unsafe methods. No bearer token and no browser storage is used for authentication. The only value kept in `localStorage` is the theme choice.
- The session state lives in TanStack Query under `['auth', 'me']`. Clearing cached data keeps that query attached so the session status keeps updating.
- The test setup (`frontend/src/test/setup.ts`) includes a `Request` compatibility shim for the jsdom `AbortSignal` mismatch.
- Token storage (HttpOnly cookies) and theme (light and dark) are implemented and confirmed in the Decisions to Confirm table.

**Files created beyond the expected list:**

- `frontend/src/components/auth/ProtectedRoute.tsx`
- `frontend/src/pages/PlaceholderPage.tsx`
- `frontend/src/lib/theme.tsx`, with `theme.test.tsx`
- `frontend/src/components/ui/components.test.tsx`
- `frontend/src/lib/api.test.ts`, `frontend/src/lib/roles.test.ts`
- `frontend/src/routes.test.tsx`, `frontend/src/pages/LoginPage.test.tsx`
- `frontend/src/test/` (`mockApi.ts`, `renderApp.tsx`, `setup.ts`)

**Known gaps for later steps:**

- `canWrite()` exists in `roles.ts`, but no UI uses it yet. Write-permission controls belong to the feature steps that add forms and actions.

## Step 9: Overview Dashboard

**Status: COMPLETE — VERIFIED**

**Goal:** An at-a-glance dashboard for the admin.

### Features

Backend summary:
- Total users.
- Active users.
- Total products.
- Low-stock products.
- Orders today.
- Pending orders.
- Unread notifications.

Frontend:
- KPI cards.
- Recent orders table.
- Low-stock product list.
- Recent unread notifications.
- Quick actions based on role.

Revenue card will be added in Step 13.

### Expected Files

New:
- `backend/app/api/dashboard.py`
- `backend/app/services/dashboard_service.py`
- `backend/app/schemas/dashboard.py`
- `backend/tests/test_dashboard.py`
- `frontend/src/pages/OverviewPage.tsx`
- `frontend/src/features/overview/`

Modified:
- `backend/app/main.py`
- `frontend/src/routes.tsx`

### Testing

- Summary counts match database records.
- Empty database returns zero counts.
- Viewer can read the summary.
- Frontend loading, error, empty, and populated states.

### Verified Results

**Automated checks:**

- Backend tests: 10 passed.
- Frontend tests: 63 passed.
- TypeScript typecheck: passed.
- Production build: passed.

**Manual browser verification (completed by the project owner):**

- All 7 KPI cards, recent orders, low-stock products, and unread notifications display correctly.
- Dark mode: passed.
- Responsive and mobile layout: passed.
- Sidebar menu opens and closes correctly.
- Orders quick action navigates to the Step 12 placeholder.

**Implementation notes:**

- `GET /dashboard/summary` is read-only and open to every active admin, including viewers.
- Low-stock uses the existing `LOW_STOCK_THRESHOLD` (5) from the product service.
- "Orders today" uses the UTC day, matching the orders API. The display timezone decision for Steps 13 and 15 is still open.
- Unread notifications and the notification list cover the calling admin only.
- Amounts show two decimals with no currency symbol until the Step 11 currency decision.
- Quick actions link only to existing routes. Create-order and add-product actions belong to later steps.
- The overview test waits up to 5,000 ms for the first summary response, because the first full render in a run can exceed the default 1,000 ms.

**Files created:**

- `backend/app/schemas/dashboard.py`
- `backend/app/services/dashboard_service.py`
- `backend/app/api/dashboard.py`
- `backend/tests/test_dashboard.py`
- `frontend/src/features/overview/` (`types.ts`, `useDashboardSummary.ts`, `formatters.ts`, `KpiCards.tsx`, `RecentOrdersTable.tsx`, `LowStockList.tsx`, `RecentNotifications.tsx`, `QuickActions.tsx`)
- `frontend/src/pages/OverviewPage.tsx`
- `frontend/src/pages/OverviewPage.test.tsx`

**Files modified:**

- `backend/app/main.py` (registers the dashboard router)
- `frontend/src/routes.tsx` (the `/dashboard` index route renders `OverviewPage`)

## Step 10: Users Management

**Status: COMPLETE — VERIFIED**

**Goal:** Full customer management interface.

### Features

- Users list.
- Search, status filter, and pagination.
- User detail page.
- Customer profile and order history.
- Create and edit forms.
- Block and unblock actions.
- Delete with confirmation.
- Delete restricted to super admins.
- Explain when deletion is blocked by existing orders.

### Expected Files

New:
- `frontend/src/pages/users/UsersPage.tsx`
- `frontend/src/pages/users/UserDetailPage.tsx`
- `frontend/src/components/users/UserForm.tsx`
- `frontend/src/features/users/useUsers.ts`

Modified:
- `backend/app/api/users.py`
- `backend/app/services/user_service.py`
- `backend/tests/test_users.py`

### Testing

- Order history pagination.
- Access permissions.
- Form validation.
- Delete confirmation.
- Role-based actions.

### Verification (Step 10)

**Automated checks (project owner):**
- `npm test`: 94 passed (11 test files).
- `npm run typecheck`: passed with no errors.
- `npm run build`: passed (123 modules transformed).
- No backend files changed. Backend tests not run for this step.

**Manual checks:**
1. Viewer access on Users list: PASS.
2. Admin-level access as super admin (`root@example.com`), including create-form validation and cancel: PASS. No customer created.
3. Valid customer creation (ID 6, `check3@example.com`): PASS. Duplicate email rejected. `check3@example.test` was rejected by the backend, and the form gave no warning beforehand. Behavior kept unchanged.
4. Edit, duplicate email on edit, block and unblock: PASS.
5. Order history and empty history, pagination footer: PASS.
6. Super admin delete rules (409 when orders exist, cancel, successful delete): PASS.
7. Mobile layout at 365 px: PASS after the fixes below. Desktop layout (Overview and customer detail side by side, notifications full width below on Overview): PASS. Dark mode (Users list, customer detail, New customer form, delete dialog): PASS.
8. Regular admin role (`admin@example.com`): login, Users list, New customer and Edit/Block visible, Delete hidden, customer and new-customer routes accessible: PASS. The regular admin password was reset with the project owner's approval, after a fresh database backup, and login was verified. The password and hash are not recorded here.

**Fixes made during Step 10 verification:**
- `frontend/src/pages/users/UserDetailPage.tsx`: grid set to one column below the desktop breakpoint, and `min-w-0` on the Order history card, to stop horizontal page overflow on mobile.
- `frontend/src/pages/OverviewPage.tsx` (a Step 9 file): same two class changes on the Recent orders card. The overflow had the same cause.
- `frontend/src/components/ui/Table.tsx` (shared): pagination footer uses `flex-wrap`.
- Desktop layout: the side-by-side grids on `frontend/src/pages/OverviewPage.tsx` (Recent orders with Low-stock products, Unread notifications full width) and `frontend/src/pages/users/UserDetailPage.tsx` (Customer profile with Order history) were changed from the `xl` breakpoint (1280 px) to `lg` (1024 px). Mobile and tablet widths keep the single-column stack.

**Known gaps:**
- The search input is not debounced; each keystroke sends a request.
- Blocking a customer has no confirmation step.
- The form does not warn about reserved domains such as `.test`, which the backend rejects.
- Regular-admin password setup and backup are reported by the project owner as completed and verified (see Manual Check 8).

**Files created:**
- `frontend/src/pages/users/UsersPage.tsx`
- `frontend/src/pages/users/UserDetailPage.tsx`
- `frontend/src/pages/users/NewUserPage.tsx` (approved as an addition to the expected list)
- `frontend/src/pages/users/UsersPage.test.tsx`
- `frontend/src/pages/users/UserDetailPage.test.tsx`
- `frontend/src/pages/users/NewUserPage.test.tsx`
- `frontend/src/components/users/UserForm.test.tsx`

**Files modified:**
- `frontend/src/routes.tsx`
- `frontend/src/pages/users/UserDetailPage.tsx` (mobile overflow fix)
- `frontend/src/pages/OverviewPage.tsx` (mobile overflow fix)
- `frontend/src/components/ui/Table.tsx` (pagination wrap)

**Status:** Complete and verified. All automated checks, Manual Checks 1 to 8, and the desktop layout fixes passed. Step 11 had not been started at that point.

## Step 11: Products Management

**Status: IMPLEMENTED — AUTOMATED CHECKS PASSED, MANUAL VERIFICATION PENDING**

**Goal:** Catalog and inventory management.

### Features

- Products list.
- Search and category filter.
- Low-stock badge.
- Pagination.
- Create and edit forms.
- Product detail page.
- Stock edit control.
- Sales history from order items.
- Delete restricted to super admins.
- Explain when deletion is blocked by existing orders.
- Currency formatting.

### Expected Files

New:
- `frontend/src/pages/products/ProductsPage.tsx`
- `frontend/src/pages/products/ProductDetailPage.tsx`
- `frontend/src/components/products/ProductForm.tsx`
- `frontend/src/lib/money.ts`

Modified:
- `backend/app/api/products.py`
- `backend/app/services/product_service.py`
- `backend/app/schemas/product.py`
- `backend/tests/test_products.py`

### Testing

- Decimal price validation.
- Currency formatting.
- Low-stock filtering.
- Category list.

### Implementation Details (Step 11)

**Backend:**
- `GET /products` supports `search`, `category`, `low_stock`, and pagination.
- `GET /products/categories` returns distinct categories in alphabetical order.
- `GET /products/{id}/sales` returns paginated order lines, newest first: order ID, order date, order status, customer name, quantity, unit price, and subtotal. All order statuses are included.
- Viewers can read. Admins and super admins can create and edit. Only super admins can delete.
- Deleting a product that appears in orders returns 409.
- Price must be greater than zero, with at most 10 digits and 2 decimal places. Stock must be 0 to 1,000,000.
- Low stock means 5 units or fewer.

**Frontend:**
- Routes `/dashboard/products` and `/dashboard/products/:productId`.
- Products list with name search, category filter, low-stock filter, pagination, and Low badge. Create form opens in a dialog.
- Detail page with profile, edit form, stock control, sales history, and delete confirmation that shows the server's 409 message.
- Currency is PKR with two decimals, through `formatMoney` in `lib/money.ts`. The overview `formatAmount` helper uses it too.

**Files confirmed by review:**
- Backend: `app/api/products.py`, `app/services/product_service.py`, `app/schemas/product.py`, `tests/test_products.py`.
- Frontend pages and form: `pages/products/ProductsPage.tsx`, `pages/products/ProductDetailPage.tsx`, `components/products/ProductForm.tsx`.
- Frontend support: `lib/money.ts`, `features/products/types.ts`, `features/products/useProducts.ts`, `routes.tsx`, `features/overview/formatters.ts`.
- Frontend tests: `lib/money.test.ts`, `components/products/ProductForm.test.tsx`, `pages/products/ProductsPage.test.tsx`, `pages/products/ProductDetailPage.test.tsx`.
- This list comes from reading the code, not from a Git diff, so it may not include every modified file.

**Overlap with Step 7:** the category list and low-stock filter listed under Step 7 are now implemented. Step 7 has not been reviewed as a whole.

### Verification (Step 11)

**Automated checks before the stock overwrite fix (run and reported by the project owner):**
- `python -m pytest`: 185 passed, 6 skipped, 0 failed, 630 deprecation warnings.
- `npm test`: 127 passed (15 test files).
- `npm run typecheck`: passed with no errors.
- `npm run build`: successful (129 modules transformed).

The source of the deprecation warnings has not been investigated.

**Manual browser verification:** pending.

**Known gaps:**
- The stock control sets an absolute value, so it replaces any stock change made since the page loaded. Editing the stock field in the edit form does the same.
- The product search is not debounced; each keystroke sends a request.

**Fix: stock overwrite on edit (implemented and tested):**
- Problem: the edit form sent every field, so saving could restore an old stock value.
- The edit form now sends only fields that differ from their values when the form opened. If nothing changed, no request is sent.
- The create form and the separate Update stock control are unchanged. No backend files changed.
- Files: `features/products/types.ts`, `components/products/ProductForm.tsx`, `pages/products/ProductDetailPage.tsx`, and the tests `ProductForm.test.tsx` and `ProductDetailPage.test.tsx`.
- Tests: 4 added and 1 updated.
- Automated checks after the fix (run and reported by the project owner):
  - `npm test`: 131 passed (15 test files).
  - `npm run typecheck`: passed.
  - `npm run build`: passed (129 modules transformed).
- Backend tests were not re-run because no backend files changed.
- Manual browser check of this fix: pending.

## Step 12: Orders and Payments

**Status: COMPLETE — VERIFIED (manual browser verification and owner sign-off completed by the project owner)**

**Goal:** Order and payment operations.

**Progress notes:**

- Decisions applied: balance due counts only succeeded payments; pending payments are shown separately from the existing transactions endpoint, and `pending_amount` is not on `OrderRead`; the payment cap still counts succeeded plus pending; no refunds in Step 12.

- **Phase 1, backend implementation and tests: complete.**
  - Added `POST /orders/preview` (read-only, warns about insufficient stock, reserves nothing).
  - Added `customer_name`, `paid_amount`, `balance_due`, and `allowed_transitions` to order responses.
  - Test file: `backend/tests/test_order_preview_and_balances.py`, 11 tests: `test_preview_total_matches_the_order_created_from_it`, `test_preview_reserves_no_stock_and_creates_no_order`, `test_preview_warns_about_insufficient_stock_without_reserving`, `test_preview_unknown_product_returns_404`, `test_preview_rejects_duplicate_products`, `test_viewer_cannot_preview_orders`, `test_order_exposes_customer_name_and_allowed_transitions`, `test_pending_payment_does_not_reduce_balance_due`, `test_succeeded_payment_reduces_balance_due`, `test_failed_payment_does_not_reduce_balance_due`, `test_list_includes_balance_and_customer_fields`.
  - Targeted run (`test_orders.py` and `test_order_preview_and_balances.py`): 29 passed (18 existing + 11 new).
  - Full backend suite: 196 passed, 6 skipped, 661 warnings.

- **Phase 2, PostgreSQL concurrency tests: complete.**
  - Test file: `backend/tests/test_order_concurrency.py`. Runs only with `RUN_DB_TESTS=1`. Drops and recreates the `public` schema of `TEST_DB_NAME` only, after checking that the name ends in `_test`, differs from `DB_NAME`, and matches the live connection.
  - Tests: `test_last_unit_goes_to_exactly_one_customer`, `test_concurrent_payments_never_exceed_the_order_total`.
  - Result: 2 passed, 155 deprecation warnings.
  - Skip count: the original full suite had 6 skipped tests. This file adds 2 tests that skip by default unless `RUN_DB_TESTS=1`, so a future default full run is expected to show 8 skipped.

- **Phase 3, frontend Orders, Payments, and Create Order: implemented, verification pending.**
  - Implemented: shared order types and amount helpers (`features/orders/`), order hooks, the `CustomerPicker`, `OrderStatusControls`, and `RecordPaymentForm` components, and the `OrdersPage`, `OrderDetailPage`, and `CreateOrderPage` pages. Routes: `/dashboard/orders`, `/dashboard/orders/new` (admin and super admin only), and `/dashboard/orders/:orderId`.
  - Fixed in this pass: duplicate `PKR 10.00` queries in the detail tests; payment history test now targets a named table; pending payments and amount still payable show Unavailable, not Loading, when the payments list fails; a reversed date range is no longer sent to the server; a stale submit error is cleared when quantities or lines change.
  - Tests: the Phase 3 test files (`OrdersPage`, `OrderDetailPage`, `CreateOrderPage`, `RecordPaymentForm`, `OrderStatusControls`, `CustomerPicker`, `routes`) and `amounts.test.ts`, with helpers `test/renderWithQuery.tsx` (new) and `test/renderApp.tsx` (optional query client). All were run in the automated verification below.
  - Backend checked by reading, not changed: cancellation releases stock for each item and is allowed only from pending; create-order rejects inactive customers with 409; the payment cap counts pending and succeeded payments with 409; validation and date-range errors use the 422 shape `{detail, errors: [{field, message}]}`.
  - Fix pass 2: the owner's run reported 6 failing tests. CreateOrderPage (5 tests) failed because the tests read the customer search field before the signed-in page had loaded; they now wait for the page heading. OrdersPage (1 test) read order links before data loaded; it now waits for the link. The customer picker's Clear and select actions now clear a stale submit error. Added viewer and admin route-access tests in `routes.test.tsx`; the existing `RoleGate` is unchanged.
  - Automated verification (run by the project owner): `npm test`: 187 passed (22 test files). `npm run typecheck`: passed. `npm run build`: passed (139 modules).
  - Manual browser verification: completed by the project owner. Step 12 is complete.
  - Order detail product names: each order line now shows the product name as a link to `/dashboard/products/:id`, instead of `Product #ID`. The name comes from the existing `GET /products/{id}` through the shared `useProduct` hook (new component `components/orders/OrderItemProduct.tsx`). If that lookup fails, the line keeps the `Product #ID` label and still links. No backend change was made.
  - Order detail layout: the page is now one two-column grid on desktop (1024 px and up) and a single column below that. Section order: Customer and Items; Payment history and Payments; Status and Record payment. Sections are cards that stretch to match their row. Form, validation, and API behavior are unchanged. A viewer now sees a short note in the Record payment slot. No backend change was made.
  - Known gaps: none recorded for Step 12 at sign-off.

- **Step 12 sign-off:** all Phase 1–3 automated checks and the manual browser verification passed, and the project owner signed off.

### Features

- Orders list.
- Status, customer, and date filters.
- Order detail page.
- Line items and payment history.
- Balance due.
- Backend-controlled status transitions.
- Record payment form.
- Payment amount validation.
- Create-order page.
- Customer picker.
- Product line items.
- Live total calculated by backend preview endpoint.
- Optional refund flow, subject to decision.

### Expected Files

New:
- Backend order preview endpoint.
- `frontend/src/pages/orders/OrdersPage.tsx`
- `frontend/src/pages/orders/OrderDetailPage.tsx`
- `frontend/src/pages/orders/CreateOrderPage.tsx`
- `frontend/src/components/orders/`

Modified:
- `backend/app/services/order_service.py`
- `backend/app/schemas/order.py`
- `backend/tests/test_orders.py`

### Testing

- Concurrent orders for the last unit.
- Concurrent payments cannot exceed order total.
- Status transitions.
- Preview total matches actual order total.

## Step 13: Analytics and Revenue

**Status: COMPLETE — VERIFIED (automated checks and manual verification completed by the project owner)**

**Implementation (Step 13):**

- Backend: `GET /analytics/report` (read-only; super admin, admin, and viewer). Query parameters: `date_from`, `date_to` (inclusive Asia/Karachi calendar dates, default: the last 30 Karachi days ending today), `grouping` (`day`, `week` Monday-start, or `month`). A range may be at most 366 days, and `date_to` before `date_from` is a 422.
- Revenue: sum of `succeeded` payments on orders that are not cancelled. Pending, failed, and refunded payments are excluded. Decimal amounts are summed exactly and returned as strings.
- Periods: Asia/Karachi calendar days, weeks, and months, zero-filled across the range. Karachi is UTC+05:00 with no daylight saving, so a fixed offset is used and no timezone database is needed.
- Orders placed counts every order created in the range, whatever its status. Order status breakdown includes every status, with zero counts.
- Customers: new means the customer's first non-cancelled order is inside the range; returning means they ordered before the range too.
- Top products: ranked by revenue and by quantity from non-cancelled orders in the range. See the known gap below.
- Frontend: `/dashboard/analytics` (listed in the navigation for every role). Date-range and grouping filters with validation, headline totals, revenue area chart, top-products tables, order status bar chart, and customer split. Overview gets a "Revenue, last 30 days" card that links to the Analytics page.
- Charts use Recharts (`recharts` 2.15 in `frontend/package.json`, approved). Run `npm install` locally to update the lockfile.
- Files: backend `app/services/analytics_service.py`, `app/schemas/analytics.py`, `app/api/analytics.py`, `app/main.py` (router registered), `tests/test_analytics.py`. Frontend `features/analytics/` (types, period helpers, hook, summary, top-products table, Overview card), `components/charts/RevenueChart.tsx`, `components/charts/OrderStatusChart.tsx`, `pages/analytics/AnalyticsPage.tsx`, `routes.tsx`, `lib/roles.ts` (nav item), `pages/OverviewPage.tsx`, `pages/OverviewPage.test.tsx` (analytics mock and revenue card test), `package.json`.
- Not changed: `backend/app/services/dashboard_service.py` (the Overview revenue card reads the analytics endpoint instead). CSV export is deferred.
- Top products by revenue: confirmed by the project owner. The figures stay as the order value of non-cancelled orders in the range (line subtotals), not successful-payment revenue. The page labels them accordingly. Payments are not tied to individual products, so no allocation is applied.
- Automated checks (run by the project owner): backend tests 228 passed; frontend tests 214 passed; TypeScript typecheck passed; production build passed.
- Manual verification (completed by the project owner): daily, weekly, and monthly grouping; date-range filtering; invalid date range validation; 366-day maximum validation; Overview revenue card and Analytics link; Admin, Super Admin, and Viewer access; read-only access for all roles; dark mode; mobile responsive layout; empty-data state. Revenue rule confirmed: only successful payments on non-cancelled orders count toward Total Revenue; pending and failed payments are excluded.

**Goal:** Revenue reporting and business insights.

### Features

- Revenue over time.
- Daily, weekly, and monthly grouping.
- Selectable date range.
- Top products by revenue.
- Top products by quantity sold.
- Order status breakdown.
- New versus returning customers.
- Revenue card on overview.
- Optional CSV export.

### Expected Files

New:
- `backend/app/api/analytics.py`
- `backend/app/services/analytics_service.py`
- `backend/app/schemas/analytics.py`
- `backend/tests/test_analytics.py`
- `frontend/src/pages/analytics/AnalyticsPage.tsx`
- `frontend/src/components/charts/`

Modified:
- `backend/app/services/dashboard_service.py`
- `frontend/src/pages/OverviewPage.tsx`
- `frontend/package.json`

### Testing

- Exact decimal revenue totals.
- Date boundary handling.
- Timezone handling.
- Empty chart data.

## Step 14: Notifications and Messages

**Status: IMPLEMENTED — MANUAL VERIFICATION COMPLETED BY PROJECT OWNER; AUTOMATED CHECKS NOT YET REPORTED**

**Scope (approved):** notifications only. Admin-to-admin messaging is not implemented.

**Implementation (Step 14):**

- Recipients: active super admins and admins. Viewers never receive event notifications.
- Events, each written once in the same database transaction as the change that caused it (a rollback removes the notifications too):
  - Large order: an order whose total is PKR 50,000.00 or more (`events.LARGE_ORDER_THRESHOLD`).
  - Low stock: a write that moves stock from above 5 to 5 or below. This covers order reservations and product updates. A newly created product with 5 or fewer units also notifies. A product that stays low does not notify again.
  - Failed payment: any payment recorded with status `failed`.
  - Account change (customers only): customer created, status changed (for example block, unblock, inactive), and customer deleted. Ordinary profile edits do not notify. Admin account changes wait for admin management (Steps 7 and 15).
- Notification model: new `type` (`general`, `low_stock`, `large_order`, `failed_payment`, `account_change`; existing and hand-sent notifications are `general`) and optional `link` to the related in-app page.
- Endpoints: `GET /notifications` gains a `type` filter. New `GET /notifications/unread-count` (polled by the bell) and `POST /notifications/read-all`. Existing create and mark-read endpoints are unchanged.
- Frontend: topbar bell with unread badge (polls every 30 seconds; stops when the bell unmounts, including on logout). `/dashboard/notifications` page with type and read filters, mark as read, and mark all as read. Notifications are visible to every signed-in role, and each admin sees only their own.
- Files: backend `app/models/enums.py` (`NotificationType`), `app/models/notification.py`, `app/schemas/notification.py`, `app/services/events.py` (new), `app/services/notification_service.py`, `app/api/notifications.py`, `app/services/product_service.py`, `app/services/order_service.py`, `app/services/user_service.py`, `alembic/versions/b7e4c2a91d35_notification_type_and_link.py` (new migration), `tests/test_notification_events.py` (new), `tests/test_migrations.py` (head revision updated). Frontend `features/notifications/` (new), `components/notifications/NotificationBell.tsx` and its test (new), `pages/notifications/NotificationsPage.tsx` and its test (new), `components/layout/Topbar.tsx`, `routes.tsx`.
- Existing completed features changed: order creation and payment recording (Step 12), product create and update (Step 11), customer create, update, and delete (Step 10). Their existing behaviour and tests are unchanged apart from the new notifications.
- Automated checks: not yet run. Expected commands: backend `pytest` (full suite, including `tests/test_migrations.py`; live migration tests need `RUN_DB_TESTS=1`); frontend `npm test`, `npm run typecheck`, `npm run build`.
- Manual verification: completed by the project owner, including the Low Stock, Large Order, and other notification types.

**Goal:** System event notifications and optional admin messaging.

### Features

Notification types:
- Low stock.
- New large order.
- Failed payment.
- Account changes.

Other features:
- Notification bell.
- Unread count.
- Polling every 30 seconds.
- Notifications page.
- Filters.
- Mark as read.
- Mark all as read.
- Optional admin-to-admin messaging.
- Inbox, sent list, and compose form if approved.
- Each event creates exactly one notification.

### Expected Files

New:
- `backend/app/models/message.py`
- `backend/app/services/events.py`
- `backend/app/api/messages.py`
- Migration for new columns and table.
- `frontend/src/components/notifications/`
- `frontend/src/pages/notifications/`
- `frontend/src/pages/messages/`

Modified:
- `backend/app/models/notification.py`
- `backend/app/services/notification_service.py`
- `backend/app/api/notifications.py`
- `backend/app/services/order_service.py`
- `frontend/src/components/layout/Topbar.tsx`

### Testing

- Exactly one notification per event.
- Unread count matches list.
- Messages visible only to sender and recipient.
- Polling stops on logout.

## Step 15: Admin Profile and Settings

**Status: COMPLETE — VERIFIED (automated checks and manual verification completed by the project owner)**

**Resolved decisions for Step 15:**

- Display timezone: the setting accepts `UTC` or `Asia/Karachi` (the options in the decisions table). Default `Asia/Karachi` (Step 13). Stored and validated in Step 15. Applied to date display in Step 16 (Timezone formatting). Report boundaries stay Asia/Karachi (Step 13).
- Default currency: accepts `PKR` only (Step 11 decision).
- Low-stock threshold: a non-negative integer. Default 5 (the existing `LOW_STOCK_THRESHOLD`). Negative values are rejected. Used by the product low-stock filter, the dashboard count, and the Step 14 low-stock notification rule.
- Password change: increments the admin's token version, which invalidates every other session. Bearer-token API clients are signed out too and must sign in again (`POST /auth/token`). The calling browser session stays signed in because its cookie is reissued. The `POST /auth/change-password` response stays 204.
- Password reset: not a Step 15 feature. Step 15 covers changing one's own password only.
- Settings (`GET` and `PATCH /settings`): super admins only. Viewers and admins cannot access them.
- Admin management (Step 7 endpoints in `admin_service.py` and `api/admins.py`): already implemented, including the self-demotion, self-deactivation, and last-super-admin checks. Step 15 adds the frontend page. The Step 7 status line is unchanged until owner review.

**Goal:** Self-service account management and system settings.

### Features

- Profile page.
- Display name update.
- Password change.
- Invalidate other sessions after password change.
- Admin management page for super admins.
- Admin list and creation.
- Role changes.
- Deactivation.
- Last-super-admin protection.
- System settings:
  - Low-stock threshold.
  - Default currency.
  - Display timezone.
- Token version for session invalidation.

### Expected Files

New:
- `backend/app/models/app_setting.py`
- `backend/app/services/settings_service.py`
- `backend/app/api/settings.py`
- Migration for settings and token_version.
- `frontend/src/pages/profile/ProfilePage.tsx`
- `frontend/src/pages/settings/SettingsPage.tsx`
- `frontend/src/pages/admins/AdminsPage.tsx`

Modified:
- `backend/app/models/admin.py`
- `backend/app/core/security.py`
- `backend/app/api/auth.py`
- `backend/app/services/auth_service.py`
- `backend/app/api/deps.py`

### Testing

- Old token rejected after password change.
- Last super admin cannot be demoted or deactivated.
- Invalid timezone and negative thresholds rejected.
- Viewers and admins cannot access settings.

### Implementation Details (Step 15)

**Backend:**
- Session invalidation: `admins.token_version` is bumped on every password change. Access tokens carry it as the `tv` claim, and `get_current_admin` rejects any token whose version no longer matches the database.
- `POST /auth/change-password` (204). The calling browser keeps its session because its cookie is reissued. Other browser sessions and bearer-token clients are signed out and must sign in again.
- `PATCH /auth/me` updates the caller's display name. These two endpoints are the Step 7 items for account self-service, implemented here.
- Admin management (`/admins`, super admins only): list, filters, read, and update of name, role, and active status. Self-demotion and self-deactivation are rejected. The last active super admin is protected. The acting super admin's status is re-checked against the database after row locks are taken. Concurrent updates are serialised on PostgreSQL.
- System settings (`GET` and `PATCH /settings`, super admins only): `display_timezone` accepts `UTC` or `Asia/Karachi` (default `Asia/Karachi`). `default_currency` accepts `PKR` only. `low_stock_threshold` is a whole number of 0 or more (default 5). A setting with no saved row takes its default.
- Saved settings drive the low-stock product filter, the dashboard low-stock count, and the Step 14 low-stock notification rule.
- Migrations: `c2d9f4a8e317` adds `admins.token_version` and creates `app_settings`. `d8b3f1a6c502` rebuilds `app_settings` with an integer `id` primary key and a unique `key`, keeping existing rows. Migration head: `d8b3f1a6c502`.

**Frontend:**
- `/dashboard/profile` (all roles): read-only account details, display name form, and password change form. The signed-in name in the top bar links here.
- `/dashboard/admins` (super admins only): admin list with search and filters, role changes, activate and deactivate, and new admin creation.
- `/dashboard/settings` (super admins only): timezone, currency, and low-stock threshold. Listed in the navigation for super admins only.
- Password rules are shared through `lib/password.ts`.

### Verification (Step 15)

**Automated checks (reported by the project owner):**
- Backend `pytest`: 267 passed, 8 skipped, 0 failed.
- Migrations at head (`d8b3f1a6c502`). `alembic check` reported no schema drift.
- Frontend typecheck, tests, and production build: passed. Frontend: 29 test files passed, 270 tests passed. `npm run typecheck` passed. `npm run build` passed, with a chunk-size warning that is not a build failure.

**Manual verification:** completed by the project owner.

**Checked against the Step 15 testing list (by code review):**
- Old token rejected after password change: `tests/test_session_invalidation.py`.
- Last super admin cannot be demoted or deactivated: `tests/test_admins.py`, including the PostgreSQL concurrency test.
- Invalid timezone and negative threshold rejected: `tests/test_settings.py`.
- Viewers and admins cannot access settings: `tests/test_settings.py`, `tests/test_admins.py`, and `routes.test.tsx`.

**Known gaps (not blocking Step 15 completion):**
- The 8 database tests were run against the test PostgreSQL database and passed. Results are recorded in the Step 7 verification section.
- Frontend tests for `AdminsPage` (`pages/admins/AdminsPage.test.tsx`) and `SettingsPage` (`pages/settings/SettingsPage.test.tsx`) are included in the verified frontend run above (29 test files, 270 tests, all passed).
- `frontend/src/pages/PlaceholderPage.tsx` was deleted after a full source search found no references to it. The full frontend suite after deletion: 29 test files passed, 270 tests passed. No frontend regressions were detected.
- Step 7 status is recorded in the Step 7 section. Step 7 is COMPLETE.
- Display timezone: verified as Step 16 work. Step 15 stores and validates the setting. Step 16 applies it to date display, which is not implemented yet.

---

# Phase 3 — Integration and Finalization

## Step 16: Frontend-Backend Integration

**Status: Pending** (work is IN PROGRESS: Phases 1–5 verified; Phases 6–7 pending). This stays Pending until all seven phases are implemented and the project owner has verified the final tests.

**Goal:** Consistent API contracts and end-to-end functionality.

### Progress (Step 16)

Approved decisions: add `openapi-typescript` and `@playwright/test` as dev dependencies; build an in-app toast component with no toast library; add `display_timezone` to `/auth/me` while `/settings` stays super admin only; consolidate `messageFor` into `lib/errors.ts`; add `.github/workflows/ci.yml` with frontend checks and backend tests on PostgreSQL.

| Phase | Scope | Status |
|---|---|---|
| 1 | OpenAPI TypeScript generation and backend contract test | VERIFIED |
| 2 | Shared error handling and toast notifications | VERIFIED |
| 3 | URL-based filters and pagination | VERIFIED |
| 4 | Timezone-aware date formatting and `/auth/me` update | VERIFIED |
| 5 | Loading, empty, error states and accessibility audit | VERIFIED — Owner Approved. Screen reader testing (NVDA/VoiceOver) NOT TESTED by owner decision. |
| 6 | Playwright E2E tests | Pending |
| 7 | GitHub Actions CI workflow with PostgreSQL | Pending |

**Phase 1 (verified; results run and reported by the project owner):**
- Files created: `backend/scripts/export_openapi.py`, `backend/tests/test_openapi_contract.py`.
- Files modified: `frontend/package.json` (`openapi-typescript` dev dependency and the `gen:api` script).
- Files generated by local commands: `frontend/openapi.json`, `frontend/src/types/api.gen.ts`, and `frontend/package-lock.json` (updated by `npm install`).
- Backend contract tests: passed (3 tests).
- OpenAPI export (`python -m scripts.export_openapi ..\frontend\openapi.json`): successful.
- Backend regression: 322 passed, 957 warnings in 179.44s.
- Frontend `npm install`: successful. `npm run gen:api`: successful. `npm run typecheck`: passed. `npm test`: 29 files passed, 270 tests passed. `npm run build`: successful, with one non-blocking JavaScript chunk-size warning (780.79 kB).
- `npm install` reported 6 vulnerabilities (3 moderate, 3 critical). `npm audit fix --force` has not been run and needs owner approval first.
- Regenerate the types after any backend API change: `python -m scripts.export_openapi ..\frontend\openapi.json` from `backend/`, then `npm run gen:api` from `frontend/`.

**Phase 2 (implemented and verified; results run and reported by the project owner):**
- Verification: `npm run typecheck` passed. The new tests (`errors.test.ts`, `toast.test.tsx`, `queryClient.test.ts`) passed. The full frontend test suite passed. `npm run build` succeeded, with the existing non-blocking chunk-size warning. Exact test counts were not reported. No backend files changed, so no backend run was made.
- `frontend/src/lib/errors.ts` (new): the single home for `messageFor`, `GENERIC_ERROR_MESSAGE`, `hasFieldErrors`, and `shouldToast` (no toast for a 401, which the session handler deals with, or for 422 field errors, which forms show next to their inputs).
- `frontend/src/lib/toast.ts` (new): in-app toast store with no library. Kinds: success, info, error. Auto-dismiss (5 s, errors 8 s), at most 4 visible (oldest dropped), identical visible messages are not stacked (the timer restarts). Callable from outside React.
- `frontend/src/components/ui/ToastViewport.tsx` (new): renders the toasts bottom-right with a dismiss button. Errors use `role="alert"`; success and info use `role="status"`. Mounted in `App.tsx` and in `test/renderApp.tsx`.
- `frontend/src/lib/queryClient.ts`: a `MutationCache` error handler shows a toast for a failed mutation only when the mutation sets `meta: TOAST_ON_ERROR` (opt-in) and `shouldToast` allows it. No existing mutation opts in, because every current page already shows its own inline error and existing tests assert those messages. Adopting toasts for specific flows is a later decision.
- Consolidation: ten files now import `messageFor` from `lib/errors` (AdminsPage, AnalyticsPage, NotificationsPage, CreateOrderPage, OrderDetailPage, OrdersPage, ProfilePage, SettingsPage, OrderStatusControls, RecordPaymentForm). The duplicate local copies in `ProductDetailPage` and `UserDetailPage` were removed. `LoginPage`, `ProductForm`, and `UserForm` use `GENERIC_ERROR_MESSAGE` instead of a repeated string.
- `frontend/src/features/orders/messages.ts` is now a one-line re-export of `lib/errors`, kept so that any import not found by reading keeps working. Deleting it needs owner approval.
- New tests: `lib/errors.test.ts`, `lib/toast.test.tsx`, `lib/queryClient.test.ts`.
- Left alone on purpose: page-specific load-failure fallbacks in `OverviewPage`, `ProductsPage`, and `UsersPage` (they use their own wording, not the generic message).

**Phase 3 (VERIFIED; the project owner reported that all tests, the typecheck, and the production build passed):**
- Verified results (from the project owner's terminal run):
  - URL state tests (`src/lib/urlState.test.tsx`): 35 passed.
  - URL integration tests (`src/pages/listUrlState.test.tsx`): 32 passed.
  - Analytics page tests (`src/pages/analytics/AnalyticsPage.test.tsx`): 11 passed.
  - Six affected page folders (users, products, orders, admins, notifications, analytics): 111 passed.
  - Full frontend suite (`npm test`): 372 passed across 34 files.
  - `npm run typecheck`: passed.
  - `npm run build`: passed, with the non-blocking chunk-size warning.
  - These counts overlap (the page folders include the analytics file, and the full suite includes everything), so they are not added together.
- Shared helper (new): `frontend/src/lib/urlState.ts`. Reads and writes list filters and the page number in the URL, ignores invalid values, leaves defaults out of the URL, and provides `useSyncedText` (search box that keeps typed text while the URL updates) and `useClampPage` (moves a page past the end back to the last page).
- Helper tests (new): `frontend/src/lib/urlState.test.tsx`.
- Integration tests (new): `frontend/src/pages/listUrlState.test.tsx`. Covers opening from a URL, writing filters to the URL, Back and Forward, invalid values, and out-of-range pages for Users, Products, Orders, Admins, Notifications, and Analytics.
- Pages converted to URL state: `pages/users/UsersPage.tsx`, `pages/products/ProductsPage.tsx`, `pages/orders/OrdersPage.tsx`, `pages/admins/AdminsPage.tsx`, `pages/notifications/NotificationsPage.tsx`, `pages/analytics/AnalyticsPage.tsx`. Their hooks (`useUsers.ts`, `useProducts.ts`, `useOrders.ts`, `useAdmins.ts`, `useNotifications.ts`, `useAnalyticsReport.ts`) were checked and accept the URL-driven filters.
- Fixes made during Phase 3 verification (test-side only; no app behavior changed):
  - `frontend/src/pages/listUrlState.test.tsx`: the test `empties the search box when the address changes to the plain page` now waits for the page with `findByRole` before reading the search box, and re-queries the box after navigation. Cause: the first query ran while the session check still showed "Checking your session".
  - `frontend/src/pages/analytics/AnalyticsPage.test.tsx`: the first test `shows the headline totals from the report` now waits up to 5,000 ms for the totals list, matching the Overview test's first-render budget. Cause: the first full render in a run, including the chart library, can exceed the default 1,000 ms wait.
- Not changed: no assertion was weakened or removed, and no unrelated functionality was altered.
- Not committed and not pushed.

**Phase 4 (VERIFIED; the project owner confirmed the results below):**

Decisions applied (approved by the project owner):
- `/auth/me` returns a separate `CurrentAdminRead` schema. `display_timezone` is not added to `AdminRead`, so `/admins` rows do not carry it.
- "Orders today" and the order date filters stay on the UTC calendar day. Step 9 backend logic is unchanged. See the timezone distinction below.
- Token expiry handling is not part of Phase 4. See the open item below.
- Other admins see a changed timezone after their session refreshes (30-second cache, or a reload). Acceptable to the owner.
- The browser's locale is kept. Only the timezone changes.

Timezone distinction (must be read with the figures in the dashboard):
- Display timezone (saved setting: `Asia/Karachi` by default, or `UTC`) applies to date-time display only: order, customer, product, notification, and payment timestamps shown in tables and detail pages.
- Stays on UTC: "Orders today" on the Overview (Step 9 summary, UTC day, unchanged) and the order list's `Created from` and `Created to` filters (UTC calendar days, labelled on the form).
- Stays on Asia/Karachi: analytics reports and their period labels (Step 13).
- Consequence: an order placed near midnight can show a different date from the one it is counted under in "Orders today" or in the date filters. This is accepted by the owner.

Backend:
- `backend/app/schemas/auth.py`: new `CurrentAdminRead(AdminRead)` with `display_timezone` (type `DisplayTimezone`, UTC or Asia/Karachi).
- `backend/app/api/auth.py`: `GET /auth/me` and `PATCH /auth/me` return `CurrentAdminRead`. A helper `_current_admin_view` reads the saved setting through `settings_service.read_settings` on each call.
- `backend/app/schemas/admin.py` and the `/admins` endpoints: unchanged.
- `/settings`: unchanged, still super admin only.
- New tests: `backend/tests/test_me_display_timezone.py` (default value, saved value reflected for every role, PATCH returns the value, admin list does not carry it, sign-in required, `/settings` still 403 for admins).
- Existing `backend/tests/test_auth.py` checks individual fields, not the whole `/auth/me` body, so it is not expected to change.

Frontend:
- `frontend/src/lib/timezone.ts` (new): `DEFAULT_DISPLAY_TIMEZONE` (`Asia/Karachi`) and `resolveTimeZone`, which returns a zone only if the browser knows it.
- `frontend/src/features/overview/formatters.ts`: `formatDateTime(iso, timeZone?)`. With no timezone, output is unchanged. The browser's locale is always used.
- `frontend/src/types/api.ts`: new `CurrentAdmin` type (`Admin` plus `display_timezone`).
- `frontend/src/lib/auth.tsx`: session typed as `CurrentAdmin`. The context exposes `displayTimezone`, from the saved setting or Asia/Karachi when it is not yet known.
- `frontend/src/features/settings/useSettings.ts`: a successful save refreshes the signed-in session (`ME_QUERY_KEY`), so the saving admin sees the new timezone at once.
- `frontend/src/features/profile/useProfile.ts`: type only (`CurrentAdmin`). The PATCH response already carries the timezone, so it is kept in the cached session.
- Call sites switched to the display timezone (11 files): `pages/users/UsersPage.tsx`, `pages/products/ProductsPage.tsx`, `pages/orders/OrdersPage.tsx`, `pages/admins/AdminsPage.tsx`, `pages/notifications/NotificationsPage.tsx`, `pages/users/UserDetailPage.tsx`, `pages/products/ProductDetailPage.tsx`, `pages/orders/OrderDetailPage.tsx`, `components/users/UserOrderTable.tsx`, `features/overview/RecentOrdersTable.tsx`, `features/overview/RecentNotifications.tsx`.
- Five module-level column definitions became functions of the timezone (`buildColumns` in `UsersPage`, `ProductsPage`, `OrdersPage`, `UserOrderTable`; `buildSalesColumns` in `ProductDetailPage`). Their columns and behaviour are otherwise unchanged.
- Calendar-date labels (analytics period labels and the revenue card) are not timestamps and are unchanged.
- New tests: `frontend/src/lib/timezone.test.ts`, `frontend/src/features/overview/formatters.test.ts` (the same instant in UTC and Asia/Karachi; the locale is taken from the browser so the tests do not depend on wording), `frontend/src/lib/auth.test.tsx` (saved value, fallback, and signed-out fallback), `frontend/src/features/settings/useSettings.test.tsx` (a save refreshes the session).

Required after the backend change:
- From `backend/`: `python -m scripts.export_openapi ..\frontend\openapi.json`, then from `frontend/`: `npm run gen:api`. This keeps the generated types in step with `/auth/me`. These steps were part of the owner's verification run (Stage 2).

Verification results (reported by the project owner):
- Backend auth and settings tests (`tests/test_me_display_timezone.py`, `tests/test_auth.py`, `tests/test_settings.py`): 66 passed.
- OpenAPI contract tests (`tests/test_openapi_contract.py`): 3 passed.
- New frontend tests (`lib/timezone.test.ts`, `features/overview/formatters.test.ts`, `lib/auth.test.tsx`, `features/settings/useSettings.test.tsx`): 11 passed.
- Changed frontend areas (`src/pages`, `src/features`, `src/components`): 267 passed.
- Full frontend suite (`npm test`): passed. The owner did not report a count, so none is recorded here.
- `npm run typecheck`: passed.
- `npm run build`: passed.
- Full backend suite (`python -m pytest -q`): 328 passed.
- Backend deprecation warnings: 971 reported during the full backend run. These are warnings, not failures. Their source has not been investigated.

Known risks (after verification):
- Existing frontend tests that assert formatted date text were checked by the full frontend run, which passed. No failure was reported.
- The Phase 1 contract test checks route presence only, so it does not detect the new response field. The new field is covered by `tests/test_me_display_timezone.py`.

Open item: token expiry handling (not a Phase 4 task; still open after Phase 4 verification):
- The Step 16 feature list includes "Token expiry handling". No phase in the Step 16 phase table covers it explicitly.
- Current behaviour (Step 8): when the server answers 401, the session is cleared and the login page shows "Your session has ended. Please sign in again." Phase 2 excludes 401 from toasts for this reason.
- Not yet tested end to end, and not covered by Phases 5–7 as currently written. Needs an owner decision: add it to Phase 5 (states and accessibility), to Phase 6 (E2E), or as a new phase.

**Phase 5 (VERIFIED — Owner Approved):**

Approved decisions (project owner):
- Add `axe-core` as a dev dependency and write automated accessibility tests.
- Keep the spinners and give them visible loading labels. No skeleton rows.
- Retry buttons on every relevant list and overview error state.
- Meaningful per-page document titles.
- Token expiry stays a separate open item and is not part of Phase 5.

Shared components (done, not yet verified):
- `frontend/package.json`: `axe-core` `^4.10.3` added to devDependencies. `npm install` must be run to update `package-lock.json`. This has not been run.
- `components/ui/Spinner.tsx`: the label is shown on screen by default and announced to screen readers. New `showLabel` prop. Spinner rotation uses `motion-safe:` so it stops for users who prefer reduced motion. The accessible name is unchanged, so existing name-based tests still match.
- `components/ui/Button.tsx`: the spinner inside buttons passes `showLabel={false}`, so busy buttons keep their compact look.
- `components/ui/ErrorState.tsx` (new): `role="alert"` message with an optional "Try again" button, which shows its busy state while retrying.
- `components/ui/Modal.tsx`: Tab and Shift+Tab stay inside the dialog. Focus returns to the element that opened it when the dialog closes. The close handler is read from a ref, so a parent re-render no longer moves focus. Escape and backdrop behaviour are unchanged.
- `components/ui/Table.tsx`: new props `loadingLabel` (default "Loading rows", unchanged), `onRetry`, and `retrying`. The error state now uses `ErrorState`. Without `onRetry`, the error has no retry button, as before.
- `components/layout/AppLayout.tsx`: a "Skip to main content" link, shown when focused, as the first focusable control. `<main>` is a focus target.
- `test/axe.ts` (new): runs axe-core on a rendered element and returns the problems. Two rules are off in jsdom: `color-contrast` (jsdom has no layout, so contrast must be checked in a browser) and `region` (component-level tests have no page landmarks).
- `components/ui/accessibility.test.tsx` (new): spinner labels, modal focus trap and focus return, `ErrorState` retry and busy state, `PaginatedTable` retry and loading label, and axe checks on buttons, form fields, selects, empty/loading/error states, and an open dialog.
- `components/layout/AppLayout.test.tsx` (new): the skip link is the first focusable control and points at `#main-content`.

Mobile drawer check (manual, owner, reported):
- Result: PASS. At 375 px width, with the sidebar closed, the owner pressed Tab repeatedly. Focus moved through the visible page controls and did not reach the hidden sidebar links. Hidden sidebar links are not keyboard-focusable while the drawer is closed.
- Reading the code had suggested the links might be reachable. That was not borne out by the check. The closed-state check passed. The open-drawer fixes (focus trap, Escape, focus return) are recorded in Manual Check 4 below.
- Not covered by this check: whether a screen reader announces the hidden links. This stays on the manual list below.

No further sidebar work is planned in Phase 5.

Page-level work (IMPLEMENTED — NOT VERIFIED):
- Loading labels passed to the table spinners: Users "Loading customers", Products "Loading products", Orders "Loading orders", Admins "Loading admins", Notifications "Loading notifications", customer order history "Loading order history", product sales history "Loading sales history". Labels that were already specific ("Loading overview", "Loading settings", "Loading analytics", "Loading payments", and similar) are unchanged.
- Retry ("Try again", which calls the query's refetch) on: the Overview summary (the recent orders, low-stock, and notifications cards come from the same request), the revenue card, the Users, Products, Orders, Admins, and Notifications lists, the customer detail (profile and order history), the product detail (profile and sales history), the order detail (order and payments list), the analytics report, the settings load, the create-order product list, and the customer picker. Not offered on "not found" pages, where a retry cannot help. The Orders date-range message has no retry, because no request is made for it.
- Row action names now include the record: Admins "Deactivate Bob" / "Activate Cal"; Notifications `Mark "<title>" as read` and `Open <title>`.
- Document titles (`lib/documentTitle.ts`, `useDocumentTitle`): Overview, Users, Products, Orders, New order, Admins, Analytics, Notifications, Profile, Settings, New customer, the customer detail (customer name), the product detail (product name), the order detail ("Order #n"), Sign in, and Page not found. Each matches its page heading. The previous title is restored when the page goes away.
- Existing tests whose expected names changed. Only the names were updated. No assertion was removed or weakened:
  - `pages/admins/AdminsPage.test.tsx`: the loading status is now "Loading admins" (was "Loading rows"). The Activate and Deactivate buttons are matched by "Deactivate Bob", "Activate Cal", and the patterns `/^Deactivate /` and `/^Activate /`.
  - `pages/notifications/NotificationsPage.test.tsx`: the Open link is matched as "Open Low stock: Mug" (was "Open"). The Mark as read button is matched as `Mark "Low stock: Mug" as read` (was "Mark as read").
- New tests: `lib/documentTitle.test.tsx`; `pages/states-and-accessibility.test.tsx` (retry for the customer list, the overview, and the analytics report; document titles for Overview, Users, and Products; automated accessibility checks on the eight main pages and the sign-in page, with the `region` rule on, and `color-contrast` still off).
- The page-level axe checks have not been run. If they report a real problem, it will be recorded here and fixed, not hidden.
- Stage 2 result (reported by the project owner): 3 test files passed, 1 test file failed; 41 tests passed, 2 failed. Both failures were in `pages/states-and-accessibility.test.tsx`, on `/dashboard/notifications` and `/dashboard/admins`, with the axe rule `empty-table-header` (1 element each).
- Fix: the action column in `pages/admins/AdminsPage.tsx` and `pages/notifications/NotificationsPage.tsx` had an empty header (`header: ''`). Both headers are now "Actions", so each column has a name. The header is visible text, which also tells sighted keyboard users what the buttons in that column do. The rule was not disabled and no assertion was weakened.
- Regression test added to `pages/states-and-accessibility.test.tsx` ("Table column headers have names"): for both pages, every column header has non-empty text and the action column is named "Actions".
- Automated results (reported by the project owner; test counts were not supplied, so none are recorded):
  - Stage 2 accessibility and document-title tests: passed, after the empty "Actions" table headers were fixed.
  - Stage 3 affected-area tests: passed.
  - Full frontend test suite (`npm test`): passed.
  - `npm run typecheck`: passed.
  - `npm run build`: passed.
- Mobile sidebar keyboard check at 375 px (manual): PASS. With the drawer closed, Tab did not reach the hidden sidebar links.
- Phase 5 is VERIFIED (owner approved). Screen reader testing is NOT TESTED by owner decision. Token expiry handling remains a separate open item and is not part of Phase 5.

Manual checks for Phase 5 (results recorded below; Manual Check 5 is NOT TESTED by owner decision):

1. Colour contrast, light and dark mode. Open a main page, use the Dark mode button in the top bar to switch, and run an automated checker in the browser (for example the free axe DevTools extension, or Lighthouse). Look only at colour-contrast results. Normal text needs a ratio of at least 4.5:1. Check the grey secondary text (for example descriptions and table dates) in both modes.
2. Keyboard walk, page by page. Start with the Overview: press Tab from the top of the page, confirm each control shows a visible focus ring, and confirm Enter or Space activates buttons. Repeat for Customers, Products, Orders, Admins, Notifications, Settings, and Profile. Note any control that cannot be reached or that hides its focus ring.
3. Dialogs by keyboard. Open the New product dialog on Products, then press Tab repeatedly, and confirm focus stays inside the dialog. Press Escape and confirm focus returns to the New product button. Repeat for one dialog that asks for confirmation (for example Delete customer on a super admin account, then Cancel).
4. Mobile drawer, beyond the closed state. At 375 px, open the drawer with the Menu button. Check whether keyboard focus moves into the drawer, whether Tab reaches the sidebar links once the drawer is open, and whether Escape closes it. Report what happens. Escape is not implemented in the drawer, so a FAIL on Escape is expected and will need a decision.
5. Screen reader announcements (NVDA on Windows or VoiceOver on a Mac). Check: a list shows "Loading customers" (or the matching label) while loading; a failed load is announced as an alert, and "Try again" is announced by name; opening a dialog announces its title; the row buttons on Admins are announced with the admin's name (for example "Deactivate Bob"); and with the drawer closed on a phone-width screen, the hidden sidebar links are not announced.
6. Focus after deleting a record. As a super admin, open a customer, delete it, and note where focus lands after the page moves to the customer list. Do the same for a product. Report the focused element. Focus may land on the page body, which would be a FAIL to be decided on.
7. Document titles. On each main page, read the browser tab title and check it matches the heading, for example "Orders · Admin Dashboard".
8. Error states, optional. Stop the backend, reload a list, confirm the error message appears with a "Try again" button, start the backend, and click "Try again". Confirm the list loads.

Phase 5 verified by owner approval (see the status below).

**Manual check results so far (reported by the project owner):**

- Manual Check 1, colour contrast, light and dark mode: PASS.
- Manual Check 2, keyboard navigation, Overview page: PASS. Tab reaches every button and link on the page, and the blue focus border shows on each one. The Tab order runs View analytics, View orders, View products, View notifications, Manage customers, Manage admins, View order list, and then leaves the page.
- Skip to main content link: PASS, after owner confirmation. Enter on the skip link moves focus to the first control in the main content (View analytics), so the next Tab goes to View analytics. In an earlier test, Enter first moved the page to the top only; the owner then confirmed that the expected behaviour is focus moving into the main content, and the later test showed that behaviour.
- "Total users" card: PASS. The card is not a control and no longer takes focus. A Ctrl+F search for `tabindex` in the Elements panel was reported as PASS by the owner (count not recorded).
- Manual Check 2, Customers page (keyboard navigation): PASS, with these exact results:
  - First Tab: focus moved to the Menu button, blue focus outline visible.
  - Second Tab: focus moved to the New Customer button, blue focus outline visible.
- Manual Check 2, keyboard navigation, all dashboard pages: PASS, manually verified by the owner. The owner checked every dashboard page and every interactive element, including lists, buttons, links, and dialogs. Tab moves through the available buttons, links, and dialog controls, and visible focus outlines appear. This confirms Tab navigation only. Escape-to-close, focus trapping, and focus restoration were not separately confirmed by this statement. The owner's per-page results:
  - Overview: PASS.
  - Customers / Users: PASS.
  - Products: PASS.
  - Orders: PASS.
  - Admins: PASS.
  - Notifications: PASS.
  - Settings: PASS.
  - Profile: PASS.
- Manual Check 3, dialogs by keyboard: PASS (owner-confirmed).
  - Tab and Shift+Tab stay inside the dialog: PASS.
  - Focus remains inside the open dialog: PASS.
  - Escape closes dialogs: PASS.
  - Focus returns to the button that opened the dialog: PASS.
- Manual Check 4, mobile drawer: PASS (owner-confirmed at 375 px).
  - Focus moves inside the drawer when opened: PASS.
  - Tab stays inside the drawer: PASS.
  - Shift+Tab stays inside the drawer: PASS.
  - Escape closes the drawer: PASS.
  - Focus returns to the Menu button after closing: PASS.
  - Fix made in `components/layout/Sidebar.tsx`. Automated tests in `components/layout/Sidebar.test.tsx` passed in the full suite run.
- Manual Check 5, screen reader announcements: NOT TESTED (owner decision). The owner chose not to run screen reader testing. No screen reader tools or features were added, and no accessibility implementation was changed for this item.
- Verification limitation: screen reader behaviour is not manually verified. Automated accessibility checks (axe-core) and keyboard checks cover the rest of Phase 5.
- Manual Check 6, focus after deleting a record: PASS (owner-confirmed). Customer delete: focus moved to the next customer. Product delete: focus moved correctly after deletion.
  - Cause: the Delete button lived on the detail page, which unmounts on delete. The page navigated to the list and focus was lost to the page body. The dialog's focus-return also had no target, because the opener was gone.
  - Fix applied (not yet manually retested): after a successful delete, `pages/users/UserDetailPage.tsx` and `pages/products/ProductDetailPage.tsx` navigate to the list with `focusAfterDelete` in the route state. `pages/users/UsersPage.tsx` and `pages/products/ProductsPage.tsx` then move focus to the first row's name link, or to New customer / New product when the list is empty. The flag is cleared afterwards so it does not fire again.
  - Automated regression tests (`pages/delete-focus.test.tsx`, 4 tests): PASS (included in the full suite run).

- Manual Check 7, document titles (IN PROGRESS): Orders page, tab title matches the heading: PASS (owner-reported). Users page, tab title matches the heading: PASS (owner-reported). Products page, tab title matches the heading: PASS (owner-reported). Settings page, tab title matches the heading: PASS (owner-reported). Profile page, tab title matches the heading: PASS (owner-reported). Customer detail page: tab title shows the customer's name (for example "Alice Adams · Admin Dashboard"): PASS (owner-confirmed). The URL shows the customer ID (`/dashboard/users/1`), which is the expected route. Product detail page: tab title shows the product's name ("Wireless Mouse · Admin Dashboard"): PASS (owner-confirmed). Order detail page: tab title shows "Order #7 · Admin Dashboard": PASS (owner-confirmed). Manual Check 7 is complete.

- Manual Check 8, error states and retry: PASS (owner-confirmed). With the backend unreachable, the Customers list shows an error with a "Try again" button. After the backend was started and "Try again" was clicked, the list loaded.

Phase 5 VERIFIED — Owner Approved (screen reader testing NOT TESTED by owner decision).

Full frontend suite (owner run, latest): Test Files 44 passed (44). Tests 424 passed (424). This run includes `components/layout/Sidebar.test.tsx` (drawer keyboard tests) and `pages/delete-focus.test.tsx` (delete focus, 4 tests); both are PASS. The AdminsPage fix (paste instead of per-character typing; assertions and timeout unchanged) is confirmed by this run. Earlier failure: `AdminsPage.test.tsx` timed out at 5000 ms before the fix.

Phase 5 VERIFIED — Owner Approved. Screen reader testing (Manual Check 5, NVDA/VoiceOver) is NOT TESTED by owner decision and is not required for this project. Automated accessibility tests and all owner-confirmed manual checks are accepted. Automated retry, loading and empty-state coverage is accepted.

### Features

- Generate TypeScript types from OpenAPI.
- Shared API error handler.
- Map 422 errors to form fields.
- Toasts for other errors.
- Token expiry handling.
- URL-based filters and pagination.
- Consistent money and date formatting.
- Timezone formatting: implemented in Phase 4 (see the Phase 4 section below).
- Loading, empty, and error states across all pages.
- Accessibility review.
- Playwright end-to-end tests.

### Expected Files

New:
- `frontend/src/types/api.gen.ts`
- `frontend/src/lib/errors.ts`
- `frontend/playwright.config.ts`
- `frontend/e2e/`

Modified:
- `frontend/src/lib/api.ts`
- `frontend/vite.config.ts`
- `backend/app/main.py`

### Testing

Complete workflow:
1. Log in.
2. View overview.
3. Create user.
4. Create product.
5. Place order.
6. Record payment.
7. View revenue analytics.
8. Receive notification.

Also verify generated API types match OpenAPI.

## Step 17: Security and Final Testing

**Status: Pending**

**Goal:** Production readiness.

### Features

- Login rate limiting per IP and email.
- Account lockout after repeated failed logins.
- Security headers.
- Production CORS restrictions.
- Strong secret validation.
- Audit log for admin, user, order, and payment changes.
- Redacted logs.
- Dependency scanning.
- Ruff and Bandit checks.
- SQL injection review.
- Production Dockerfiles.
- Production Docker Compose.
- Load testing.
- Database backup and restore drill.
- OWASP ZAP baseline scan.

### Expected Files

New:
- `backend/app/models/audit_log.py`
- `backend/app/services/audit_service.py`
- `backend/app/middleware/security.py`
- Rate-limit module.
- Migration for audit and lockout columns.
- `backend/Dockerfile`
- `frontend/Dockerfile`
- `docker-compose.prod.yml`
- `backend/tests/test_security_hardening.py`
- `backend/tests/test_audit.py`

Modified:
- `backend/app/main.py`
- `backend/app/core/config.py`
- `backend/app/services/auth_service.py`
- `backend/app/api/auth.py`
- `backend/requirements.txt`
- `README.md`

### Testing

- Rate-limit tests.
- Account lockout tests.
- Security headers.
- Audit entry for every admin write.
- Backend coverage at least 85%.
- Frontend coverage configured.
- Playwright tests pass.
- No high-severity dependency issues.
- Release checklist signed off.

---

# Decisions to Confirm

These decisions must be finalized before implementing dependent steps.

| Decision | Needed By | Options |
|---|---|---|
| Token storage | Step 8 | **Confirmed and finalized: HttpOnly cookies** |
| Messages | Step 14 | **Confirmed and finalized: notifications only (no admin-to-admin messaging)** |
| Currency | Step 11 | **Confirmed and finalized: PKR** |
| Refund support | Step 12 | No refunds or refund status flow |
| Revenue recognition | Step 13 | **Confirmed and finalized: successful payments only, on non-cancelled orders** |
| Display timezone | Steps 13 and 15 | **Step 13 confirmed: Asia/Karachi for reports. Step 15 resolved: setting accepts UTC or Asia/Karachi, default Asia/Karachi; applied to date display in Step 16.** |
| Password reset | Step 15 | **Resolved: not in Step 15 scope. Reset is not a Step 15 feature; changing one's own password is.** |
| Dark mode | Step 8 | **Confirmed and finalized: light and dark** |

---

# Working Rules

1. Work on only one numbered step at a time.
2. Read this NOTES.md before starting each step.
3. Inspect existing files before changing them.
4. Preserve completed work and existing project structure.
5. Do not make unrelated changes.
6. Do not delete files without explicit approval.
7. Do not commit or push to GitHub.
8. Do not create ZIP files.
9. Use the Filesystem connector to work directly in the project folder.
10. Report files created and modified.
11. Report tests and their actual results.
12. Do not mark a step complete until manual verification is done.
13. Ask for approval before making changes when requested.
14. Do not start the next step until the current step is verified.

