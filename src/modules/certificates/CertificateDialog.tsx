"use client";
/**
 * The form of a certificate, for the manufacturer: adding one, changing a
 * draft or a returned one, and adding the renewed version of a confirmed one
 * (`renewOf`: the kind, issuer, site and registry link are carried over).
 *
 * "Save draft" keeps it with the factory; "Send to moderation" also sends it
 * to B2Tex, which needs the number, the issuer and the file.
 *
 * Data: POST /api/certificates, POST /api/certificates/{code} (a form with the file).
 */
import { useState } from "react";
import { CERTIFICATE_RULES, CERTIFICATE_TYPES, type Certificate, type CertificateList } from "@/data/certificates";
import { FILE_RULES, fileSize } from "@/data/passport";
import { api, messageOf } from "@/core/api";
import { closeModal, toast } from "@/core/store/ui";
import { ModalFrame, Select } from "@/ui";
import { FormError } from "@/modules/companies/real";

const OTHER = "other";

interface Props {
  /** The certificate being changed; none when adding. */
  certificate?: Certificate;
  /** Adding the renewed version of this one. */
  renewOf?: Certificate;
  /** The list after saving, and the code of the certificate saved. */
  onDone: (list: Certificate[], code: string) => void;
}

export function CertificateDialog({ certificate, renewOf, onDone }: Props) {
  const from = certificate ?? renewOf;
  const listed = (name: string) => CERTIFICATE_TYPES.includes(name);
  const [type, setType] = useState(from ? (listed(from.name) ? from.name : OTHER) : CERTIFICATE_TYPES[0]);
  const [name, setName] = useState(from && !listed(from.name) ? from.name : "");
  const [number, setNumber] = useState(certificate?.number ?? "");
  const [issuer, setIssuer] = useState(from?.issuer ?? "");
  const [site, setSite] = useState(from?.site ?? "");
  const [issuedOn, setIssuedOn] = useState(certificate?.issuedOn ?? "");
  const [expiresOn, setExpiresOn] = useState(certificate?.expiresOn ?? "");
  const [link, setLink] = useState(from?.registryUrl ?? "");
  const [file, setFile] = useState<File | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const kept = certificate?.file ?? null;

  /** Wraps a setter so that typing clears the error under the form. */
  const typing = (set: (v: string) => void) => (v: string) => {
    set(v);
    setError("");
  };

  const save = async (send: boolean) => {
    if (busy) return;
    const finalName = (type === OTHER ? name : type).trim();
    if (!finalName) return setError("Choose the kind of certificate, or type its name.");
    if (file && file.size > FILE_RULES.maxBytes) return setError("The file is larger than 10 MB.");
    if (send && (!number.trim() || !issuer.trim() || !(file || kept))) return setError("To send it, fill in the number and who issued it, and attach the file.");
    const form = new FormData();
    form.set("name", finalName);
    form.set("number", number);
    form.set("issuer", issuer);
    form.set("site", site);
    form.set("issuedOn", issuedOn);
    form.set("expiresOn", expiresOn);
    form.set("registryUrl", link);
    if (file) form.set("file", file);
    if (send) form.set("send", "1");
    setBusy(true);
    try {
      const answer = await api<CertificateList & { code?: string }>(certificate ? `/api/certificates/${certificate.code}` : "/api/certificates", { form });
      closeModal();
      onDone(answer.certificates, certificate?.code ?? answer.code ?? "");
      toast(send ? "Certificate sent to moderation" : "Draft saved");
    } catch (e) {
      setError(messageOf(e));
      setBusy(false);
    }
  };

  return (
    <ModalFrame
      title={certificate ? "Edit certificate" : renewOf ? "Add renewed certificate" : "Add certificate"}
      footer={
        <>
          <button className="btn" type="button" disabled={busy} onClick={() => save(false)}>
            Save draft
          </button>
          <button className="btn m" type="button" disabled={busy} onClick={() => save(true)}>
            Send to moderation
          </button>
        </>
      }
    >
      <div className="form">
        <div className="fld">
          <label htmlFor="ct">
            Type <em>*</em>
          </label>
          <Select id="ct" value={type} onChange={typing(setType)} options={[...CERTIFICATE_TYPES.map((t): [string, string] => [t, t]), [OTHER, "Other certificate"]]} />
        </div>
        {type === OTHER ? (
          <div className="fld">
            <label htmlFor="cname">
              Certificate name <em>*</em>
            </label>
            <input className="in" id="cname" maxLength={CERTIFICATE_RULES.name} placeholder="ISO 14001" value={name} onChange={(e) => typing(setName)(e.target.value)} />
          </div>
        ) : null}
        <div className="fld">
          <label htmlFor="cno">
            Certificate no. <em>*</em>
          </label>
          <input className="in" id="cno" maxLength={CERTIFICATE_RULES.number} value={number} onChange={(e) => typing(setNumber)(e.target.value)} />
        </div>
        <div className="fld">
          <label htmlFor="corg">
            Issued by <em>*</em>
          </label>
          <input className="in" id="corg" maxLength={CERTIFICATE_RULES.issuer} placeholder="Control Union" value={issuer} onChange={(e) => typing(setIssuer)(e.target.value)} />
        </div>
        <div className="fld">
          <label htmlFor="csite">Production site</label>
          <input className="in" id="csite" maxLength={CERTIFICATE_RULES.site} value={site} onChange={(e) => typing(setSite)(e.target.value)} />
        </div>
        <div className="fld">
          <label htmlFor="ciss">Issue date</label>
          <input className="in" id="ciss" type="date" value={issuedOn} onChange={(e) => typing(setIssuedOn)(e.target.value)} />
        </div>
        <div className="fld">
          <label htmlFor="cexp">Expiry date</label>
          <input className="in" id="cexp" type="date" value={expiresOn} onChange={(e) => typing(setExpiresOn)(e.target.value)} />
          <div className="sm mut">Leave empty if the certificate has no end date.</div>
        </div>
        <div className="fld w">
          <label htmlFor="cfile">
            File (PDF, JPG, PNG) <em>*</em>
          </label>
          <input
            className="in"
            id="cfile"
            type="file"
            accept={CERTIFICATE_RULES.accept}
            onChange={(e) => {
              setFile(e.target.files?.[0] ?? null);
              setError("");
            }}
          />
          <div className="sm mut">
            {kept ? (
              <>
                {"Attached now:"} <bdi data-noi18n>{`${kept.name} · ${fileSize(kept.size)}`}</bdi>
                <br />
                {"Choose a file only to replace it."}
              </>
            ) : (
              "Up to 10 MB. Only B2Tex moderators see the file; buyers do not."
            )}
          </div>
        </div>
        <div className="fld w">
          <label htmlFor="creg">Link to official registry</label>
          <input className="in" id="creg" placeholder="https://" maxLength={300} value={link} onChange={(e) => typing(setLink)(e.target.value)} />
        </div>
      </div>
      <FormError text={error} />
    </ModalFrame>
  );
}
