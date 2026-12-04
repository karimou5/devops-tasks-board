// Génère le hash d'un mot de passe pour la table users :
//   node scripts/hash-password.js 'MonMotDePasse'
import { hashPassword } from '../src/auth.js';

const password = process.argv[2];
if (!password) {
  console.error("Usage : node scripts/hash-password.js 'mot de passe'");
  process.exit(1);
}
console.log(await hashPassword(password));
