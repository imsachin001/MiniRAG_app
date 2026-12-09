const healthUrl = 'http://localhost:3001/api/health';
const deadline = Date.now() + 30_000;
let lastError = 'no successful health response';

while (Date.now() < deadline) {
  try {
    const response = await fetch(healthUrl, { signal: AbortSignal.timeout(1_000) });
    if (response.ok) {
      const health = await response.json();
      if (health.status === 'ok') process.exit(0);
      lastError = 'health endpoint returned an unexpected response';
    } else {
      lastError = `health endpoint returned HTTP ${response.status}`;
    }
  } catch (error) {
    lastError = error instanceof Error ? error.message : String(error);
  }

  await new Promise((resolve) => setTimeout(resolve, 250));
}

console.error(`API did not become ready at ${healthUrl} within 30 seconds: ${lastError}`);
process.exitCode = 1;
