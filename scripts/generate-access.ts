import { randomBytes } from "node:crypto";
import { hashAdminAccessCode } from "../apps/server/src/account-session";

const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const random = randomBytes(16);
const characters = Array.from(random, (value) => alphabet[value % alphabet.length]);
const accessCode = `PGA-${characters.slice(0, 4).join("")}-${characters.slice(4, 8).join("")}-${characters.slice(8, 12).join("")}-${characters.slice(12, 16).join("")}`;

console.log("Code administrateur de secours (à conserver dans votre gestionnaire de mots de passe) :");
console.log(accessCode);
console.log("\nVariable serveur :");
console.log(`OWNER_ACCESS_CODE_HASH=${hashAdminAccessCode(accessCode)}`);
