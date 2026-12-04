import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import jwt from 'jsonwebtoken';

const scryptAsync = promisify(scrypt);
const KEY_LENGTH = 64;
const TOKEN_TTL = '8h';

// Format stocké : scrypt$<sel>$<hash>. scrypt est lent exprès : une fuite de la base
// ne permet pas de retrouver les mots de passe par force brute à bas coût.
export async function hashPassword(password, salt = randomBytes(16).toString('hex')) {
  const hash = await scryptAsync(password, salt, KEY_LENGTH);
  return `scrypt$${salt}$${hash.toString('hex')}`;
}

// Hash factice : un utilisateur inconnu coûte le même temps de calcul qu'un mauvais
// mot de passe, donc on ne peut pas deviner quels comptes existent en chronométrant.
const DUMMY_HASH = await hashPassword('compte-inexistant');

export async function verifyPassword(password, stored) {
  const [algo, salt, hex] = String(stored ?? DUMMY_HASH).split('$');
  if (algo !== 'scrypt' || !salt || !hex) return false;
  const expected = Buffer.from(hex, 'hex');
  const actual = await scryptAsync(password, salt, expected.length);
  return timingSafeEqual(actual, expected) && stored != null;
}

export function signToken(user, secret) {
  return jwt.sign({ sub: String(user.id), username: user.username }, secret, {
    algorithm: 'HS256',
    expiresIn: TOKEN_TTL,
  });
}

// Middleware Express : exige "Authorization: Bearer <jeton>" valide.
export function requireAuth(secret) {
  return (req, res, next) => {
    const [scheme, token] = (req.get('authorization') || '').split(' ');
    if (scheme !== 'Bearer' || !token) return res.status(401).json({ error: 'non_authentifie' });
    try {
      // algorithms imposé : refuse un jeton signé autrement (ex. "none").
      const payload = jwt.verify(token, secret, { algorithms: ['HS256'] });
      req.user = { id: Number(payload.sub), username: payload.username };
      next();
    } catch {
      res.status(401).json({ error: 'session_expiree' });
    }
  };
}
