const endpoint = process.env.PCBOX_CDP_WEBSOCKET;
if (!endpoint) throw new Error("PCBOX_CDP_WEBSOCKET is required.");
const expression =
  process.env.PCBOX_CDP_EXPRESSION ??
  "JSON.stringify({text:document.body.innerText.slice(0,500),pcbox:typeof window.pcbox,rootChildren:document.querySelector('#root')?.childElementCount??0,background:getComputedStyle(document.body).backgroundColor,color:getComputedStyle(document.body).color,width:document.body.getBoundingClientRect().width,height:document.body.getBoundingClientRect().height})";

const socket = new WebSocket(endpoint);
const timeoutMs = Number(process.env.PCBOX_CDP_TIMEOUT_MS ?? "5000");
const timeout = setTimeout(
  () => {
    console.error("Timed out waiting for the PCbox renderer.");
    process.exit(2);
  },
  Number.isFinite(timeoutMs) ? timeoutMs : 5_000,
);

socket.addEventListener("open", () => {
  socket.send(
    JSON.stringify({
      id: 1,
      method: "Runtime.evaluate",
      params: {
        expression,
        awaitPromise: true,
        returnByValue: true,
      },
    }),
  );
});

socket.addEventListener("message", (event) => {
  const message = JSON.parse(event.data);
  if (message.id !== 1) return;
  clearTimeout(timeout);
  if (message.result?.exceptionDetails) {
    console.error(JSON.stringify(message.result.exceptionDetails));
    process.exit(1);
  }
  console.log(message.result?.result?.value ?? "");
  process.exit(0);
});
