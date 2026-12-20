import "./pdf-worker-offline";
import { parsePdfWorkerRequest } from "./boundaries/pdf-worker-messages";
import { answerPdfRequest } from "./pdf-worker-handler";
import type { PdfWorkerReply } from "./pdf-worker-protocol";

const port = process.parentPort;

port.on("message", (event) => {
  const request = parsePdfWorkerRequest(event.data);
  if (request === undefined) {
    process.exit(2);
  }
  void answerPdfRequest(request).then((answer) => {
    const reply: PdfWorkerReply = { id: request.id, answer };
    port.postMessage(reply);
  });
});
