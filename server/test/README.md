# Integration Tests

This directory contains integration tests for the API endpoints using Vitest and Supertest.

## Setup

### Prerequisites

- PostgreSQL database for testing
- Node.js and pnpm installed

### Test Database

The tests use a separate test database to ensure isolation from development data. By default, it uses:

- Database: `test_supportdesk`
- Connection: `postgresql://supportdesk:supportdesk@localhost:5433/test_supportdesk`

You can override this by setting the `DATABASE_URL` environment variable.

### Environment Variables

The test setup automatically configures the following environment variables:

```bash
DATABASE_URL=postgresql://supportdesk:supportdesk@localhost:5433/test_supportdesk?schema=public
JWT_ACCESS_SECRET=test-access-secret
JWT_REFRESH_SECRET=test-refresh-secret
JWT_ACCESS_EXPIRES_IN=15m
JWT_REFRESH_EXPIRES_IN=7d
BCRYPT_SALT_ROUNDS=4
```

## Running Tests

### All Tests

```bash
pnpm test
```

### Integration Tests Only

```bash
pnpm test:integration
```

### Unit Tests Only

```bash
pnpm test:unit
```

### Watch Mode

```bash
pnpm test --watch
```

## Test Structure

- `test/integration/` - Integration tests for API endpoints
- `test/setup.ts` - Global test setup and database configuration
- `test/test-utils.ts` - Test utilities and helper functions

## Test Coverage

### Auth Endpoints

- `POST /auth/register` - User registration
- `POST /auth/login` - User login
- `POST /auth/refresh` - Token refresh
- `POST /auth/logout` - User logout
- `GET /auth/me` - Get current user

### Ticket Endpoints

- `GET /projects/:id/tickets` - List tickets
- `POST /projects/:id/tickets` - Create ticket
- `POST /projects/:id/tickets/bulk` - Create multiple tickets
- `PATCH /projects/:id/tickets/:ticketId` - Update ticket
- `DELETE /projects/:id/tickets/:ticketId` - Delete ticket

## Database Cleanup

The test setup automatically cleans the database before and after each test to ensure test isolation. The cleanup order respects foreign key constraints:

1. Refresh tokens
2. Tickets
3. Projects
4. Users

## CI/CD

The tests are configured to run in GitHub Actions using a PostgreSQL service container. The CI configuration:

1. Sets up a PostgreSQL database
2. Installs dependencies
3. Generates Prisma client
4. Runs database migrations
5. Executes integration tests

## Writing New Tests

When adding new integration tests:

1. Use the test utilities from `test-utils.ts`
2. Follow the existing test patterns
3. Test both success and error cases
4. Ensure proper cleanup (handled automatically by setup)
5. Use descriptive test names

Example test structure:

```typescript
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import request from "supertest";
import { createTestApp, createTestUser, registerUser } from "../test-utils.js";

describe("New Feature Tests", () => {
  let app: any;
  let accessToken: string;

  beforeEach(async () => {
    app = await createTestApp();
    const authResult = await registerUser(app);
    accessToken = authResult.accessToken;
  });

  it("should test new feature", async () => {
    const response = await request(app)
      .post("/new-endpoint")
      .set("Authorization", `Bearer ${accessToken}`)
      .send({ data: "test" })
      .expect(200);

    expect(response.body).toBeDefined();
  });
});
```
