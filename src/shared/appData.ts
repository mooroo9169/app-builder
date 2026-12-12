/**
 * Generated apps run in a sandboxed frame with no origin of their own, so
 * they can't reach this app's server. `appData` posts each call to the page
 * around the frame, which runs it (the builder through a server function,
 * the published page through the public data API) and posts the answer back.
 */
const BRIDGE_SCRIPT = `<script>(function(){var n=0,p={};addEventListener("message",function(e){var m=e.data;if(!m||!m.__appDataReply||!p[m.id])return;var c=p[m.id];delete p[m.id];m.ok?c[0](m.result):c[1](new Error(m.error||"Request failed"));});function call(op,table,data){return new Promise(function(res,rej){var id=++n;p[id]=[res,rej];parent.postMessage({__appData:true,id:id,op:op,table:String(table),data:data},"*");});}window.appData={list:function(t){return call("list",t)},create:function(t,d){return call("create",t,d)}};})();</script>`;

/** The generated page with the bridge in front of its own scripts. */
export function withBridge(html: string): string {
  const head = html.match(/<head[^>]*>/i);
  if (head?.index !== undefined) {
    const at = head.index + head[0].length;
    return html.slice(0, at) + BRIDGE_SCRIPT + html.slice(at);
  }
  return BRIDGE_SCRIPT + html;
}

/** Only scripts run; no same-origin access, no top navigation. */
export const FRAME_SANDBOX = "allow-scripts allow-forms allow-modals allow-popups";

interface BridgeCall {
  __appData: true;
  id: number;
  op: "list" | "create";
  table: string;
  data?: unknown;
}

export function isBridgeCall(value: unknown): value is BridgeCall {
  const m = value as Partial<BridgeCall> | null;
  return (
    !!m &&
    m.__appData === true &&
    typeof m.id === "number" &&
    (m.op === "list" || m.op === "create") &&
    typeof m.table === "string"
  );
}

function escapeAttribute(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

/** The page a visitor opens at /s/<slug>: the app in a sandboxed frame. */
export function publishedPage({ slug, name, html }: { slug: string; name: string; html: string }): string {
  const base = JSON.stringify(`/s/${slug}/api/`).replace(/</g, "\\u003c");
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeAttribute(name)}</title>
<style>html,body{margin:0;height:100%}iframe{display:block;border:0;width:100%;height:100%}</style>
</head><body>
<iframe data-testid="published-frame" title="${escapeAttribute(name)}" sandbox="${FRAME_SANDBOX}" srcdoc="${escapeAttribute(withBridge(html))}"></iframe>
<script>(function(){var frame=document.querySelector("iframe"),base=${base};
addEventListener("message",function(e){var m=e.data;if(e.source!==frame.contentWindow||!m||m.__appData!==true||(m.op!=="list"&&m.op!=="create"))return;
var url=base+encodeURIComponent(String(m.table));
var init=m.op==="create"?{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify(m.data||{})}:{};
fetch(url,init).then(function(r){return r.json().catch(function(){return {}}).then(function(b){
if(!r.ok)throw new Error(b.error||"Request failed");return m.op==="list"?b.records:b.record;});})
.then(function(result){frame.contentWindow.postMessage({__appDataReply:true,id:m.id,ok:true,result:result},"*");},
function(err){frame.contentWindow.postMessage({__appDataReply:true,id:m.id,ok:false,error:String(err.message||err)},"*");});});})();</script>
</body></html>`;
}
