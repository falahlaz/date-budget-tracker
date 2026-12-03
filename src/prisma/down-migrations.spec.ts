import { readdirSync, readFileSync, existsSync } from 'fs';
import { join } from 'path';

// Each down.sql refuses an unsafe rollback by selecting from a table that does not exist,
// so MySQL prints the table name as the explanation. MySQL/MariaDB cap identifiers at 64
// characters: a longer name turns ERROR 1146 "Table '...' doesn't exist" into ERROR 1103
// "Incorrect table name", and the operator never sees why the rollback was refused.
const MYSQL_MAX_IDENTIFIER = 64;
const MIGRATIONS_DIR = join(__dirname, '..', '..', 'prisma', 'migrations');

const downFiles = readdirSync(MIGRATIONS_DIR, { withFileTypes: true })
  .filter((entry) => entry.isDirectory())
  .map((entry) => join(MIGRATIONS_DIR, entry.name, 'down.sql'))
  .filter((file) => existsSync(file));

describe('down.sql rollback guards', () => {
  it('finds down.sql files to check', () => {
    expect(downFiles.length).toBeGreaterThan(0);
  });

  it.each(downFiles)('%s keeps every guard identifier within 64 characters', (file) => {
    const names = readFileSync(file, 'utf8').match(/REFUSING_TO_ROLL_BACK__\w+/g) ?? [];
    const tooLong = names.filter((name) => name.length > MYSQL_MAX_IDENTIFIER);
    expect(tooLong).toEqual([]);
  });
});
