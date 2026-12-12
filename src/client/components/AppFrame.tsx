import { useEffect, useMemo, useRef, useState } from "react";
import { FRAME_SANDBOX, isBridgeCall, withBridge } from "@/shared/appData";
import { previewData } from "@/serverFunctions/app";

/**
 * A generated app, live in a sandboxed frame. Its `appData` calls come here
 * and run against the project's tables as the signed-in member.
 */
export function AppFrame({
  projectId,
  html,
  title,
  testId,
  className,
}: {
  projectId: string;
  html: string;
  title: string;
  testId: string;
  className?: string;
}) {
  const frame = useRef<HTMLIFrameElement>(null);
  const srcDoc = useMemo(() => withBridge(html), [html]);
  // The frame loads only once the listener is in place, so no call is lost.
  const [listening, setListening] = useState(false);

  useEffect(() => {
    function onMessage(event: MessageEvent) {
      const target = frame.current?.contentWindow;
      if (!target || event.source !== target || !isBridgeCall(event.data)) return;
      const call = event.data;
      previewData({ data: { projectId, op: call.op, table: call.table, data: call.data } }).then(
        (result) => target.postMessage({ __appDataReply: true, id: call.id, ok: true, result }, "*"),
        (error: unknown) =>
          target.postMessage(
            { __appDataReply: true, id: call.id, ok: false, error: error instanceof Error ? error.message : "Request failed" },
            "*",
          ),
      );
    }
    window.addEventListener("message", onMessage);
    setListening(true);
    return () => window.removeEventListener("message", onMessage);
  }, [projectId]);

  if (!listening) return <div className={className ?? "h-full w-full rounded-lg border border-border bg-background"} />;
  return (
    <iframe
      ref={frame}
      title={title}
      data-testid={testId}
      sandbox={FRAME_SANDBOX}
      srcDoc={srcDoc}
      className={className ?? "h-full w-full rounded-lg border border-border bg-background"}
    />
  );
}
