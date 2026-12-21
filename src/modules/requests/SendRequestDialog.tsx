"use client";
/**
 * "Send request" dialog: a buyer writes to a factory whose passport its company
 * has opened. Owned by the requests module; opened from the factory's passport
 * and from the map.
 *
 *   openSendRequest({ code: "T-2041", name: "Margilan Atlas Textile" }, "catalog", onSent)
 *
 * The request is created first (POST /api/requests); the files are then
 * attached one by one, so a file that fails does not lose the request.
 */
import { useState } from "react";
import { INCOTERMS, PAYMENTS, REQUEST_RULES, SPEC_FIELDS, type RequestDetails } from "@/data/requests";
import { FILE_RULES } from "@/data/passport";
import { ApiError, api, messageOf } from "@/core/api";
import { refreshCounts } from "@/core/store/counts";
import { closeModal, openModal, toast } from "@/core/store/ui";
import { ModalFrame, Select } from "@/ui";

type Sent = (request: RequestDetails["request"]) => void;

/** Opens the dialog for a factory. `source` says where it was opened from. */
export function openSendRequest(factory: { code: string; name: string }, source: "catalog" | "map" = "catalog", onSent?: Sent) {
  openModal(<SendRequestDialog factory={factory} source={source} onSent={onSent} />, { wide: true });
}

function SendRequestDialog({ factory, source, onSent }: { factory: { code: string; name: string }; source: "catalog" | "map"; onSent?: Sent }) {
  const [spec, setSpec] = useState<Record<string, string>>(() => Object.fromEntries(SPEC_FIELDS.map(([k]) => [k, ""])));
  const [inco, setInco] = useState<string>(INCOTERMS[0]);
  const [pay, setPay] = useState<string>(PAYMENTS[0]);
  const [files, setFiles] = useState<File[]>([]);
  const [error, setError] = useState("");
  const [progress, setProgress] = useState("");
  const busy = Boolean(progress);

  const send = async () => {
    if (busy) return;
    if (!spec.product.trim()) return setError(messageOf(new ApiError(400, "product_required")));
    if (files.length > REQUEST_RULES.maxFiles) return setError(`Attach at most ${REQUEST_RULES.maxFiles} files.`);
    if (files.some((f) => f.size > FILE_RULES.maxBytes)) return setError(messageOf(new ApiError(413, "file_too_large")));
    setError("");
    setProgress("Sending…");
    let created: RequestDetails;
    try {
      created = await api<RequestDetails>("/api/requests", { body: { factory: factory.code, spec, incoterms: inco, payment: pay, source } });
    } catch (e) {
      const field = e instanceof ApiError && e.code === "invalid_field" ? SPEC_FIELDS.find((f) => f[0] === e.info.field) : undefined;
      setError(field ? `Check the field: ${field[1]}` : messageOf(e));
      return setProgress("");
    }
    let failed = 0;
    for (const [i, file] of files.entries()) {
      setProgress(`Uploading ${i + 1} of ${files.length}…`);
      const form = new FormData();
      form.append("file", file);
      await api(`/api/requests/${encodeURIComponent(created.request.code)}/files`, { form }).catch(() => failed++);
    }
    closeModal();
    toast(failed ? "Request sent, but some files could not be attached. Add them on the request's page." : "Request sent · find it in My requests");
    refreshCounts();
    onSent?.(created.request);
  };

  return (
    <ModalFrame
      title="Send request"
      footer={
        <>
          <button className="btn" type="button" onClick={closeModal}>
            Cancel
          </button>
          <button className="btn m" type="button" disabled={busy} onClick={send}>
            {progress || "Send request"}
          </button>
        </>
      }
    >
      <p className="mut" style={{ marginBottom: 14 }}>
        {"Factory: "}
        <b data-noi18n>{factory.name}</b>
      </p>
      <div className="form">
        {SPEC_FIELDS.map(([key, label, example], i) => (
          <div key={key} className="fld">
            <label htmlFor={`sr-${key}`}>
              {label}
              {i ? null : (
                <>
                  {" "}
                  <em>*</em>
                </>
              )}
            </label>
            <input className="in" id={`sr-${key}`} placeholder={example || undefined} maxLength={REQUEST_RULES.specMax} value={spec[key]} onChange={(e) => setSpec((s) => ({ ...s, [key]: e.target.value }))} />
          </div>
        ))}
        <div className="fld">
          <label htmlFor="sr-inco">Incoterms</label>
          <Select id="sr-inco" value={inco} onChange={setInco} options={[...INCOTERMS]} />
        </div>
        <div className="fld">
          <label htmlFor="sr-pay">Payment</label>
          <Select id="sr-pay" value={pay} onChange={setPay} options={[...PAYMENTS]} />
        </div>
        <div className="fld w">
          <label htmlFor="sr-files">Tech pack and reference photos</label>
          <input className="in" id="sr-files" type="file" multiple accept={FILE_RULES.documentAccept} onChange={(e) => setFiles(Array.from(e.target.files ?? []))} />
          <div className="sm mut">{`PDF, JPEG, PNG, WebP, DOCX or XLSX, up to 10 MB each, at most ${REQUEST_RULES.maxFiles} files.`}</div>
        </div>
      </div>
      <p className="sm mut" style={{ marginTop: 10 }}>
        Free and without escrow. The factory answers in the request's chat, with an offer or with a reason for declining.
      </p>
      {error ? (
        <p className="login-err" role="alert" style={{ marginTop: 10 }}>
          {error}
        </p>
      ) : null}
    </ModalFrame>
  );
}
