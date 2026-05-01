process.env.DATABASE_URL ??=
  "postgresql://supportdesk:supportdesk@localhost:5433/test_supportdesk?schema=public";
process.env.JWT_ACCESS_SECRET ??= "test-access-secret";
process.env.JWT_REFRESH_SECRET ??= "test-refresh-secret";
process.env.JWT_ACCESS_EXPIRES_IN ??= "15m";
process.env.JWT_REFRESH_EXPIRES_IN ??= "7d";
process.env.BCRYPT_SALT_ROUNDS ??= "4";
