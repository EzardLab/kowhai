const checks = [
  { name: "GOOGLE_OAUTH_CLIENT_ID", pattern: /^[0-9]+-[a-z0-9]+\.apps\.googleusercontent\.com$/ },
  { name: "GOOGLE_OAUTH_CLIENT_SECRET", pattern: /^[A-Za-z0-9_-]{20,}$/ },
];

let missing = 0;
for (const { name, pattern } of checks) {
  const value = process.env[name] ?? "";
  if (value === "") {
    missing += 1;
    console.log(`::warning::${name} is not set. Builds will not offer Google sign-in.`);
  } else if (!pattern.test(value)) {
    console.log(`::error::${name} is set but does not look like a Google Desktop OAuth client value.`);
    process.exitCode = 1;
  } else {
    console.log(`${name} is set and has the expected shape.`);
  }
}

if (missing === checks.length) {
  console.log("Neither Google OAuth secret is readable here. Pull requests from forks never get secrets.");
}
