// Local runs keep secrets in a git-ignored .env. Node throws when the file is missing.
try {
  process.loadEnvFile();
} catch {
  // No .env file: the real environment supplies the values.
}
