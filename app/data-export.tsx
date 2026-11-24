"use client";

import { useState } from "react";

type SaveHandle = {createWritable():Promise<WritableStream<Uint8Array>>};
type Picker = (options:{suggestedName:string})=>Promise<SaveHandle>;

export default function DataExport() {
  const [cursor,setCursor]=useState("");
  const [busy,setBusy]=useState(false);
  const [finished,setFinished]=useState(false);
  const [message,setMessage]=useState("");

  async function download(part:"all"|"db"|"files") {
    const url=new URL("/api/export",location.origin);
    if(part!=="all") url.searchParams.set("part",part);
    if(part==="files" && cursor.trim()) url.searchParams.set("cursor",cursor.trim());
    const picker=(window as Window & {showSaveFilePicker?:Picker}).showSaveFilePicker;
    if(!picker) {
      const link=document.createElement("a");
      link.href=url.href; link.download=""; link.click();
      setMessage(part==="files" ? "After this download, paste nextCursor from manifest.json to continue. A null cursor means this was the last page." : "Check the download in your browser.");
      return;
    }
    setBusy(true); setMessage("");
    try {
      const stamp=new Date().toISOString().slice(0,19).replace(/[-:]/g,"").replace("T","-");
      const handle=await picker.call(window,{suggestedName:"rnp-export-"+stamp+".zip"});
      const response=await fetch(url,{cache:"no-store"});
      if(!response.ok || !response.body || !response.headers.get("content-type")?.includes("application/zip")) throw new Error("Export failed. Please check your Admin access and retry.");
      await response.body.pipeTo(await handle.createWritable());
      if(part==="files") {
        const next=response.headers.get("X-Export-Next-Cursor");
        setCursor(next??""); setFinished(!next);
        setMessage(next ? "Page saved. Select Files only to continue." : "Final page saved.");
      } else setMessage("ZIP saved.");
    } catch(error) {
      if(!(error instanceof DOMException && error.name==="AbortError")) setMessage("The export did not finish. Retry this page or use a smaller export.");
    } finally { setBusy(false); }
  }

  return <section className="panel user-form" aria-labelledby="export-heading">
    <h3 id="export-heading">Data export</h3>
    <p>Downloads may take several minutes. File pages contain up to 200 objects.</p>
    <label className="field"><span>File page cursor (leave blank for the first page)</span>
      <input value={cursor} disabled={busy} onChange={e=>{setCursor(e.target.value);setFinished(false);}}/>
    </label>
    <div className="modal-actions">
      <button type="button" className="primary-button" disabled={busy} onClick={()=>void download("all")}>Export everything (ZIP)</button>
      <button type="button" className="outline-button" disabled={busy} onClick={()=>void download("db")}>Database only</button>
      <button type="button" className="outline-button" disabled={busy || finished} onClick={()=>void download("files")}>Files only (next page)</button>
    </div>
    {finished && <button type="button" className="row-action" onClick={()=>{setCursor("");setFinished(false);setMessage("");}}>Start file pages again</button>}
    <p role="status">{busy ? "Export in progress…" : message}</p>
  </section>;
}

