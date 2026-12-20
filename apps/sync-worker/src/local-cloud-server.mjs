import { startLocalCloud } from "./local-cloud.ts";

const cloud = await startLocalCloud();
let stopping = false;

async function stop() {
  if (stopping) {
    return;
  }
  stopping = true;
  await cloud.dispose();
  process.exit(0);
}

process.stdin.on("end", () => {
  void stop();
});
process.stdin.on("close", () => {
  void stop();
});
process.on("SIGTERM", () => {
  void stop();
});
process.stdin.resume();
process.stdout.write(`${cloud.baseUrl} ${cloud.token}\n`);
