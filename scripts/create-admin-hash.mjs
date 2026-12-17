// Generate ADMIN_PASSWORD_HASH locally. Read the password from standard input, never a command-line argument.
import { pbkdf2Sync, randomBytes } from 'node:crypto';
import { createInterface } from 'node:readline';
const rl = createInterface({input: process.stdin, output: process.stdout});
rl.question('Enter a long unique admin password (input is visible): ', password => {
  rl.close();
  if (password.length < 16) { console.error('Use at least 16 characters.'); process.exitCode=1; return; }
  const salt = randomBytes(16);
  const hash = pbkdf2Sync(password, salt, 600000, 32, 'sha256');
  console.log(`ADMIN_PASSWORD_HASH=pbkdf2-sha256$600000$${salt.toString('hex')}$${hash.toString('hex')}`);
});
