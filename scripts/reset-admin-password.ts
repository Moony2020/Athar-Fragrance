import { createInterface } from "node:readline/promises";
import { stdin as input, stdout as output } from "node:process";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { MongoClient } from "mongodb";
import argon2 from "argon2";

function loadEnvFile(filename: string, overwrite = false): void {
  const path = resolve(process.cwd(), filename);
  if (!existsSync(path)) return;
  const content = readFileSync(path, "utf-8");
  for (const line of content.split("\n")) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eqIdx = trimmed.indexOf("=");
    if (eqIdx <= 0) continue;
    const key = trimmed.slice(0, eqIdx).trim();
    let val = trimmed.slice(eqIdx + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    if (overwrite || !process.env[key]) {
      process.env[key] = val;
    }
  }
}

// Development config overrides local defaults
loadEnvFile(".env.local");
loadEnvFile(".env.development.local", true);

function parseArgs(args: string[]): { email: string; password?: string; dbName?: string } {
  let email = "u3811698473@gmail.com";
  let password: string | undefined;
  let dbName = process.env.MONGODB_DB_NAME || "athar_development";

  for (let i = 0; i < args.length; i++) {
    if (args[i] === "--email" && args[i + 1]) {
      email = args[++i];
    } else if (args[i] === "--password" && args[i + 1]) {
      password = args[++i];
    } else if (args[i] === "--db" && args[i + 1]) {
      dbName = args[++i];
    }
  }
  return { email, password, dbName };
}

function validatePassword(password: string): void {
  if (!password || password.length < 12) {
    throw new Error("Password must be at least 12 characters long.");
  }
  if (password.length > 128) {
    throw new Error("Password must be at most 128 characters long.");
  }
  if (!/[A-Za-z]/.test(password)) {
    throw new Error("Password must contain at least one letter.");
  }
}

async function main(): Promise<void> {
  const { email, password: cliPassword, dbName } = parseArgs(process.argv.slice(2));
  let password = cliPassword;

  if (!password) {
    const rl = createInterface({ input, output });
    try {
      console.log(`\n--- ATHAR Admin Password Reset ---`);
      console.log(`Target account: ${email}`);
      console.log(`Target database: ${dbName}`);
      console.log(`Requirements: Min 12 characters, contains at least one letter.\n`);
      password = await rl.question("Enter new password: ");
    } finally {
      rl.close();
    }
  }

  validatePassword(password);

  const uri = process.env.MONGODB_URI;
  if (!uri) {
    throw new Error("MONGODB_URI is not set. Ensure .env.local exists.");
  }

  console.log("\nConnecting to MongoDB...");
  const client = new MongoClient(uri);
  await client.connect();

  try {
    const database = client.db(dbName);
    const users = database.collection("users");
    const credentials = database.collection("user_credentials");

    const normalizedEmail = email.toLowerCase().trim();
    const user = await users.findOne({ normalizedEmail });

    if (!user) {
      throw new Error(`User with email "${normalizedEmail}" was not found in database "${dbName}".`);
    }

    if (user.role !== "admin") {
      throw new Error(`User "${normalizedEmail}" exists but has role "${user.role}" (expected "admin").`);
    }

    console.log(`Hashing password with Argon2id...`);
    const passwordHash = await argon2.hash(password, {
      type: argon2.argon2id,
      timeCost: 3,
      memoryCost: 65536,
      parallelism: 4,
    });

    const updateResult = await credentials.updateOne(
      { userId: user.userId },
      {
        $set: { passwordHash, disabledAt: null, updatedAt: new Date() },
        $inc: { securityVersion: 1 },
      },
      { upsert: true }
    );

    console.log("\n[SUCCESS] Admin password has been updated successfully!");
    console.log(`Admin email: ${normalizedEmail}`);
    console.log(`User ID:     ${user.userId}`);
    console.log(`Database:    ${dbName}`);
    console.log(`Credentials: Updated (securityVersion incremented)\n`);
    console.log(`You can now sign in at: http://localhost:3000/admin/login\n`);
  } finally {
    await client.close();
  }
}

main().catch((error: unknown) => {
  console.error("\n[ERROR]", error instanceof Error ? error.message : error);
  process.exit(1);
});
